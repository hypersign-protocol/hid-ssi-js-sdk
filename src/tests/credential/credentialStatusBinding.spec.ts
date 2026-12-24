/**
 * Offline tests (no chain, no mnemonic needed): verify() must check that the credential status found on chain
 * belongs to the credential being verified, i.e. it was registered by the credential's issuer with the merkle
 * root hash of exactly this credential. The chain is replaced by an in-memory status store and DID registry,
 * so a test can register a status the way an attacker would.
 */
import { expect } from 'chai';
import HypersignDID from '../../did/did';
import HypersignBJJDID from '../../did/bjjdid';
import HypersignVerifiableCredential from '../../credential/vc';
import HypersignBJJVerifiableCredential from '../../credential/bjjvc';
import Utils from '../../utils';
import { VC } from '../../constants';
import customLoader from '../../../libs/w3cache/v1';
import { extendContextLoader } from 'jsonld-signatures';

const documentLoader = extendContextLoader(customLoader);
const REST = 'https://api.example.org';
const SCHEMA_CONTEXT = [VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'];

/** In-memory replacement for the chain: DID documents and credential statuses. */
function fakeChain() {
  const dids = new Map<string, object>();
  const statuses = new Map<string, object>();
  return {
    dids,
    statuses,
    hsDid: { resolve: async ({ did }) => ({ didDocument: dids.get(did) }) },
    credStatusRPC: {
      credentialRestEP: `${REST}/hypersign-protocol/hidnode/ssi/credential`,
      resolveCredentialStatus: async (id: string) => ({ credentialStatusDocument: statuses.get(id) }),
    },
  };
}

function wire(vc: object, chain: ReturnType<typeof fakeChain>) {
  vc['hsDid'] = chain.hsDid;
  vc['credStatusRPC'] = chain.credStatusRPC;
}

const copy = (o) => JSON.parse(JSON.stringify(o));

describe('Utils.computeCredentialMerkleRootHash()', function () {
  it('should ignore the proof, so a signed credential hashes like the unsigned one', async function () {
    const credential = {
      '@context': ['https://www.w3.org/2018/credentials/v1', { name: 'https://schema.org/name' }],
      id: 'urn:uuid:1',
      type: ['VerifiableCredential'],
      issuer: 'did:hid:testnet:zIssuer',
      issuanceDate: '2026-12-24T00:00:00Z',
      credentialSubject: { id: 'did:hid:testnet:zSubject', name: 'Alice' },
    };
    const signed = { ...credential, proof: { type: 'Ed25519Signature2020', proofValue: 'z123' } };
    expect(await Utils.computeCredentialMerkleRootHash(signed, documentLoader)).to.be.equal(
      await Utils.computeCredentialMerkleRootHash(credential, documentLoader)
    );
  });
});

for (const keyType of ['Ed25519', 'BJJ']) {
  describe(`${keyType} credential: verify() checks that the on-chain status belongs to the credential`, function () {
    let chain: ReturnType<typeof fakeChain>;
    let hsVc: HypersignVerifiableCredential | HypersignBJJVerifiableCredential;
    let issuer: { did: string; vm: string; key: string };
    let attacker: { did: string; vm: string; key: string };
    let subject: { did: string; vm: string; key: string };

    async function newDid() {
      const hsDid = keyType === 'Ed25519' ? new HypersignDID() : new HypersignBJJDID();
      const keys = await hsDid.generateKeys({});
      const didDocument = await hsDid.generate({ publicKeyMultibase: keys.publicKeyMultibase });
      const did = didDocument.id as string;
      chain.dids.set(did, didDocument);
      return { did, vm: didDocument.verificationMethod![0].id as string, key: keys.privateKeyMultibase };
    }

    /** Generates and signs a credential, and registers its status on the fake chain like issue() does. */
    async function issue(signer: { did: string; vm: string; key: string }, fields: object, subjectDid?: string) {
      const credential = await hsVc.generate({
        schemaContext: SCHEMA_CONTEXT,
        type: ['Person'],
        subjectDid: subjectDid || subject.did,
        issuerDid: signer.did,
        expirationDate: new Date('12/11/2027').toString(),
        fields,
      });
      const issueParams = {
        credential,
        issuerDid: signer.did,
        verificationMethodId: signer.vm,
        privateKeyMultibase: signer.key,
        registerCredential: false,
      };
      if (keyType === 'BJJ') issueParams['issuerDidDoc'] = chain.dids.get(signer.did);
      const { signedCredential, credentialStatus } = await hsVc.issue(issueParams);
      return { signedCredential: copy(signedCredential), credentialStatus: copy(credentialStatus) };
    }

    async function verify(credential, signer = issuer) {
      const params = { credential: copy(credential), issuerDid: signer.did, verificationMethodId: signer.vm };
      return hsVc.verify(params) as Promise<{ verified: boolean; statusResult: { verified: boolean; error?: string } }>;
    }

    beforeEach(async function () {
      chain = fakeChain();
      hsVc =
        keyType === 'Ed25519'
          ? new HypersignVerifiableCredential({ nodeRestEndpoint: REST })
          : new HypersignBJJVerifiableCredential({ nodeRestEndpoint: REST });
      wire(hsVc, chain);
      issuer = await newDid();
      attacker = await newDid();
      subject = await newDid();
    });

    it('should verify a credential whose status was registered by its issuer', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' });
      chain.statuses.set(credentialStatus.id, credentialStatus);

      const result = await verify(signedCredential);
      expect(result.verified).to.be.equal(true);
      expect(result.statusResult.verified).to.be.equal(true);
    });

    it('should verify a self-signed credential whose status was registered by its issuer', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' }, issuer.did);
      chain.statuses.set(credentialStatus.id, credentialStatus);

      const result = await verify(signedCredential);
      expect(result.statusResult.verified).to.be.equal(true);
    });

    it('should not accept a status for the credential id registered by another DID', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' });
      // The attacker registers a status for the same credential id under their own DID before the issuer does.
      chain.statuses.set(credentialStatus.id, { ...credentialStatus, issuer: attacker.did });

      const result = await verify(signedCredential);
      expect(result.statusResult.verified).to.be.equal(false);
      expect(result.statusResult.error).to.contain(attacker.did);
    });

    it('should not accept a status whose merkle root hash belongs to another credential', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' });
      const other = await issue(issuer, { name: 'Mallory' });
      chain.statuses.set(credentialStatus.id, {
        ...credentialStatus,
        credentialMerkleRootHash: other.credentialStatus.credentialMerkleRootHash,
      });

      const result = await verify(signedCredential);
      expect(result.statusResult.verified).to.be.equal(false);
      expect(result.statusResult.error).to.contain('merkle root hash does not match');
    });

    it('should not accept a status registered for another credential id', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' });
      chain.statuses.set(credentialStatus.id, { ...credentialStatus, id: 'vc:hid:testnet:zSomethingElse' });

      const result = await verify(signedCredential);
      expect(result.statusResult.verified).to.be.equal(false);
    });

    it('should not verify a credential that has no status registered on chain', async function () {
      const { signedCredential } = await issue(issuer, { name: 'Alice' });

      // Unchanged behaviour: checkCredentialStatus() throws when no status is found. Either way, never verified.
      let statusVerified: boolean | undefined;
      try {
        statusVerified = (await verify(signedCredential)).statusResult.verified;
      } catch (e) {
        statusVerified = false;
      }
      expect(statusVerified).to.be.equal(false);
    });

    it('should still report a revoked credential as not verified', async function () {
      const { signedCredential, credentialStatus } = await issue(issuer, { name: 'Alice' });
      chain.statuses.set(credentialStatus.id, { ...credentialStatus, revoked: true });

      const result = await verify(signedCredential);
      expect(result.statusResult.verified).to.be.equal(false);
    });

    it('should keep checkCredentialStatus() by id only working as before', async function () {
      const { credentialStatus } = await issue(issuer, { name: 'Alice' });
      chain.statuses.set(credentialStatus.id, { ...credentialStatus, issuer: attacker.did });

      const result = await hsVc.checkCredentialStatus({ credentialId: credentialStatus.id });
      expect(result.verified).to.be.equal(true);
    });
  });
}
