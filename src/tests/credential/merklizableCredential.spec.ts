/**
 * Offline tests (no chain, no mnemonic needed) for hashing self-signed credentials,
 * where the issuer DID is also credentialSubject.id.
 */
import { expect } from 'chai';
import { extendContextLoader } from 'jsonld-signatures';
import customLoader from '../../../libs/w3cache/v1';
import Utils from '../../utils';
import { VC } from '../../constants';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Merklizer } = require('@iden3/js-jsonld-merklization');

const documentLoader = extendContextLoader(customLoader);

const ISSUER_DID = 'did:hid:testnet:z6MkfPZGvRJxXoLzsfXoSeC3xKqEuwxQRNqeyoFnvpyV7TGf';
const SUBJECT_DID = 'did:hid:testnet:z6MkqwbB3dGJzwhC5Bs3fNGAMFR6M1wzD8RiTkWrNG6t4nAD';

function buildCredential(issuer: unknown, subjectDid: string, name = 'Vishwas') {
  return {
    '@context': [
      VC.CREDENTAIL_BASE_CONTEXT,
      VC.CONTEXT_HypersignCredentialStatus2023,
      { name: 'https://schema.org/name' },
    ],
    id: 'vc:hid:testnet:z6MkwCmdXyQc6UnMQoKG1oe3F3fN2nZJAkG5jHQ8cBDZFkHe',
    type: ['VerifiableCredential'],
    issuer,
    issuanceDate: '2026-12-24T00:00:00Z',
    expirationDate: '2027-12-31T00:00:00Z',
    credentialSubject: { id: subjectDid, name },
    credentialStatus: {
      id: 'https://api.example/hypersign-protocol/hidnode/ssi/credential/vc:hid:testnet:z6MkwCmdXyQc6UnMQoKG1oe3F3fN2nZJAkG5jHQ8cBDZFkHe',
      type: 'HypersignCredentialStatus2023',
    },
  };
}

async function merkleRoot(doc: object): Promise<string> {
  const merklized = await Merklizer.merklizeJSONLD(JSON.stringify(doc), { documentLoader });
  const root = await merklized.mt.root();
  return Buffer.from(root.bytes).toString('hex');
}

describe('Utils.toMerklizableCredential()', function () {
  it('should express a string issuer as a plain literal', function () {
    const credential = buildCredential(ISSUER_DID, SUBJECT_DID);
    const copy = Utils.toMerklizableCredential(credential);
    expect(copy.issuer).to.deep.equal({ '@value': ISSUER_DID });
  });

  it('should express an object issuer as a plain literal of its id', function () {
    const credential = buildCredential({ id: ISSUER_DID }, SUBJECT_DID);
    const copy = Utils.toMerklizableCredential(credential);
    expect(copy.issuer).to.deep.equal({ '@value': ISSUER_DID });
  });

  it('should not modify the original credential', function () {
    const credential = buildCredential(ISSUER_DID, ISSUER_DID);
    const before = JSON.stringify(credential);
    const copy = Utils.toMerklizableCredential(credential);
    expect(JSON.stringify(credential)).to.be.equal(before);
    expect(credential.issuer).to.be.equal(ISSUER_DID);
    expect(copy).to.not.equal(credential);
  });

  it('should return the credential unchanged when it has no issuer', function () {
    const credential = buildCredential(undefined, SUBJECT_DID);
    expect(Utils.toMerklizableCredential(credential)).to.be.equal(credential);
  });
});

describe('Merkle root hash of credentials', function () {
  it('should produce the same merkle root as before for a credential whose issuer and subject differ', async function () {
    const credential = buildCredential(ISSUER_DID, SUBJECT_DID);
    const rootBefore = await merkleRoot(credential);
    const rootNow = await merkleRoot(Utils.toMerklizableCredential(credential));
    expect(rootNow).to.be.equal(rootBefore);
    expect(rootNow).to.match(/^[0-9a-f]{64}$/);
  });

  it('should fail with "multiple parents found" for a self-signed credential hashed as is', async function () {
    const credential = buildCredential(ISSUER_DID, ISSUER_DID);
    let error;
    try {
      await merkleRoot(credential);
    } catch (e) {
      error = e;
    }
    expect(error).to.be.an('error');
    expect(error.message).to.be.equal('error: multiple parents found');
  });

  it('should produce a 32 byte merkle root for a self-signed credential', async function () {
    const credential = buildCredential(ISSUER_DID, ISSUER_DID);
    const root = await merkleRoot(Utils.toMerklizableCredential(credential));
    expect(root).to.match(/^[0-9a-f]{64}$/);
  });

  it('should produce a deterministic merkle root for a self-signed credential', async function () {
    const rootA = await merkleRoot(Utils.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
    const rootB = await merkleRoot(Utils.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
    expect(rootA).to.be.equal(rootB);
  });

  it('should change the merkle root of a self-signed credential when a subject field changes', async function () {
    const rootA = await merkleRoot(Utils.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID, 'Vishwas')));
    const rootB = await merkleRoot(Utils.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID, 'Varsha')));
    expect(rootA).to.not.be.equal(rootB);
  });

  it('should keep the issuer covered by the merkle root of a self-signed credential', async function () {
    const selfSigned = await merkleRoot(Utils.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
    const otherIssuer = await merkleRoot(Utils.toMerklizableCredential(buildCredential(SUBJECT_DID, ISSUER_DID)));
    expect(selfSigned).to.not.be.equal(otherIssuer);
  });
});
