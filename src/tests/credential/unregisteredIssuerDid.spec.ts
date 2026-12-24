/**
 * Offline tests (no chain, no mnemonic needed): credentials and presentations whose issuer DID is not registered on
 * chain. The caller supplies the DID documents, and turns the credential status check off, since a status can only
 * be registered on chain by a registered issuer. The chain is replaced by an in-memory DID registry that resolves an
 * unknown DID the way the SDK does against a real node: to an empty document.
 */
import { expect } from 'chai';
import HypersignDID from '../../did/did';
import HypersignBJJDID from '../../did/bjjdid';
import HypersignVerifiableCredential from '../../credential/vc';
import HypersignBJJVerifiableCredential from '../../credential/bjjvc';
import HypersignVerifiablePresentation from '../../presentation/vp';
import HyperSignBJJVP from '../../presentation/bjjVp';
import Utils from '../../utils';
import { VC } from '../../constants';

const REST = 'https://api.example.org';
const SCHEMA_CONTEXT = [VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'];
const CHALLENGE = '1231231231';

type Key = { did: string; vm: string; key: string; doc };

/** In-memory replacement for the chain. Nothing is registered unless a test adds it. */
function fakeChain() {
  const dids = new Map<string, object>();
  const statuses = new Map<string, object>();
  return {
    dids,
    statuses,
    // Like HypersignDID.resolve() for a DID the node does not know: didDocument is {} (jsonToLdConvertor(null)).
    hsDid: { resolve: async ({ did }) => ({ didDocument: Utils.jsonToLdConvertor(dids.get(did) || null) }) },
    credStatusRPC: {
      credentialRestEP: `${REST}/hypersign-protocol/hidnode/ssi/credential`,
      resolveCredentialStatus: async (id: string) => {
        const credentialStatusDocument = statuses.get(id);
        if (!credentialStatusDocument) {
          // What CredentialRPC.resolveCredentialStatus() does when the node has no status for the id.
          throw new Error('No credential status found. Probably invalid credentialId');
        }
        return { credentialStatusDocument };
      },
    },
  };
}

function wire(target: object, chain: ReturnType<typeof fakeChain>) {
  target['hsDid'] = chain.hsDid;
  target['credStatusRPC'] = chain.credStatusRPC;
}

const copy = (o) => JSON.parse(JSON.stringify(o));

async function newDid(keyType: string): Promise<Key> {
  const hsDid = keyType === 'Ed25519' ? new HypersignDID() : new HypersignBJJDID();
  const keys = await hsDid.generateKeys({});
  const doc = await hsDid.generate({ publicKeyMultibase: keys.publicKeyMultibase });
  return { did: doc.id as string, vm: doc.verificationMethod![0].id as string, key: keys.privateKeyMultibase, doc };
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (e) {
    return e as Error;
  }
  throw new Error('expected a rejection');
}

for (const keyType of ['Ed25519', 'BJJ']) {
  describe(`${keyType} credential from an issuer DID not registered on chain`, function () {
    let chain: ReturnType<typeof fakeChain>;
    let hsVc: HypersignVerifiableCredential | HypersignBJJVerifiableCredential;
    let issuer: Key;
    let signedCredential;

    before(async function () {
      chain = fakeChain();
      hsVc =
        keyType === 'Ed25519'
          ? new HypersignVerifiableCredential({ nodeRestEndpoint: REST })
          : new HypersignBJJVerifiableCredential({ nodeRestEndpoint: REST });
      wire(hsVc, chain);
      issuer = await newDid(keyType);
      const subject = await newDid(keyType);
      const credential = await hsVc.generate({
        schemaContext: SCHEMA_CONTEXT,
        type: ['Person'],
        subjectDid: subject.did,
        issuerDid: issuer.did,
        expirationDate: new Date('12/11/2027').toString(),
        fields: { name: 'Alice' },
      });
      const issued = await hsVc.issue({
        credential,
        issuerDid: issuer.did,
        issuerDidDoc: issuer.doc,
        verificationMethodId: issuer.vm,
        privateKeyMultibase: issuer.key,
        registerCredential: false,
      } as never);
      signedCredential = copy(issued.signedCredential);
    });

    it('should verify with the issuer DID document given and the status check off', async function () {
      const result = await hsVc.verify({
        credential: copy(signedCredential),
        issuerDidDocument: copy(issuer.doc),
        verificationMethodId: issuer.vm,
        credentialStatusCheck: false,
      });
      expect(result['verified']).to.be.equal(true);
    });

    it('should use the given DID document over the chain lookup when issuerDid is given too', async function () {
      const result = await hsVc.verify({
        credential: copy(signedCredential),
        issuerDid: issuer.did,
        issuerDidDocument: copy(issuer.doc),
        verificationMethodId: issuer.vm,
        credentialStatusCheck: false,
      });
      expect(result['verified']).to.be.equal(true);
    });

    it('should not verify a tampered credential with the issuer DID document given', async function () {
      const tampered = copy(signedCredential);
      tampered.credentialSubject.name = 'Mallory';
      const result = await hsVc.verify({
        credential: tampered,
        issuerDidDocument: copy(issuer.doc),
        verificationMethodId: issuer.vm,
        credentialStatusCheck: false,
      });
      expect(result['verified']).to.be.equal(false);
    });

    it('should fail on the status check when it is left on, as no status can be on chain', async function () {
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDidDocument: copy(issuer.doc),
          verificationMethodId: issuer.vm,
        })
      );
      expect(error.message).to.contain('No credential status found');
    });

    it('should throw a clear error when the issuer DID is not on chain and no document is given', async function () {
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDid: issuer.did,
          verificationMethodId: issuer.vm,
          credentialStatusCheck: false,
        })
      );
      expect(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
    });

    it('should throw a clear error for a given DID document with no verificationMethod', async function () {
      const doc = copy(issuer.doc);
      delete doc.verificationMethod;
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDidDocument: doc,
          verificationMethodId: issuer.vm,
          credentialStatusCheck: false,
        })
      );
      expect(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
    });

    it('should throw a clear error when the verification method is not in the DID document', async function () {
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDidDocument: copy(issuer.doc),
          verificationMethodId: issuer.did + '#key-99',
          credentialStatusCheck: false,
        })
      );
      expect(error.message).to.contain(`verification method ${issuer.did}#key-99 not found`);
    });

    it('should not accept a DID document that belongs to another DID', async function () {
      const other = await newDid(keyType);
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDidDocument: copy(other.doc),
          verificationMethodId: other.vm,
          credentialStatusCheck: false,
        })
      );
      expect(error.message).to.contain('does not match the credential issuer');
    });

    it('should not accept a DID document whose id is not issuerDid', async function () {
      const error = await rejection(
        hsVc.verify({
          credential: copy(signedCredential),
          issuerDid: 'did:hid:testnet:zSomeoneElse',
          issuerDidDocument: copy(issuer.doc),
          verificationMethodId: issuer.vm,
          credentialStatusCheck: false,
        })
      );
      expect(error.message).to.contain('does not match params.issuerDid');
    });

    it('should still resolve a registered issuer DID on chain', async function () {
      chain.dids.set(issuer.did, issuer.doc);
      try {
        const result = await hsVc.verify({
          credential: copy(signedCredential),
          issuerDid: issuer.did,
          verificationMethodId: issuer.vm,
          credentialStatusCheck: false,
        });
        expect(result['verified']).to.be.equal(true);
      } finally {
        chain.dids.delete(issuer.did);
      }
    });
  });
}

describe('Ed25519 presentation of a credential from an issuer DID not registered on chain', function () {
  let chain: ReturnType<typeof fakeChain>;
  let hsVp: HypersignVerifiablePresentation;
  let holder: Key;

  /** Issues a credential to the holder with `signer`'s key and returns a presentation of it signed by the holder. */
  async function present(issuerDid: string, signer: Key, issuerDidDoc) {
    const hsVc = new HypersignVerifiableCredential({ nodeRestEndpoint: REST });
    wire(hsVc, chain);
    const credential = await hsVc.generate({
      schemaContext: SCHEMA_CONTEXT,
      type: ['Person'],
      subjectDid: holder.did,
      issuerDid,
      expirationDate: new Date('12/11/2027').toString(),
      fields: { name: 'Alice' },
    });
    const { signedCredential } = await hsVc.issue({
      credential,
      issuerDid: signer.did,
      issuerDidDoc,
      verificationMethodId: signer.vm,
      privateKeyMultibase: signer.key,
      registerCredential: false,
    } as never);
    const presentation = await hsVp.generate({
      verifiableCredentials: [copy(signedCredential)],
      holderDid: holder.did,
    });
    return hsVp.sign({
      presentation: presentation as never,
      holderDidDocSigned: copy(holder.doc),
      verificationMethodId: holder.vm,
      privateKeyMultibase: holder.key,
      challenge: CHALLENGE,
    });
  }

  function verify(signedPresentation, issuer: Key, extra: object) {
    return hsVp.verify({
      signedPresentation: copy(signedPresentation),
      challenge: CHALLENGE,
      issuerDid: issuer.did,
      holderDidDocSigned: copy(holder.doc),
      holderVerificationMethodId: holder.vm,
      issuerVerificationMethodId: issuer.vm,
      ...extra,
    }) as Promise<{ verified: boolean; error? }>;
  }

  beforeEach(async function () {
    chain = fakeChain();
    hsVp = new HypersignVerifiablePresentation({ nodeRestEndpoint: REST });
    wire(hsVp, chain);
    wire(hsVp['vc'], chain);
    holder = await newDid('Ed25519');
  });

  it('should verify with the issuer DID document given and the status check off', async function () {
    const issuer = await newDid('Ed25519');
    const signedPresentation = await present(issuer.did, issuer, issuer.doc);

    const result = await verify(signedPresentation, issuer, {
      issuerDidDocuments: [copy(issuer.doc)],
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(true);
  });

  it('should take the method from the given controller DID document when the issuer is controlled by another DID', async function () {
    const controller = await newDid('Ed25519');
    const issuer = await newDid('Ed25519');
    issuer.doc.controller = [issuer.did, controller.did];
    issuer.doc.assertionMethod = [...issuer.doc.assertionMethod, controller.vm];
    // The controller signs a credential issued in the name of `issuer`.
    const signedPresentation = await present(issuer.did, controller, controller.doc);

    const result = await verify(
      signedPresentation,
      { ...issuer, vm: controller.vm },
      {
        issuerDidDocuments: [copy(issuer.doc), copy(controller.doc)],
        credentialStatusCheck: false,
      }
    );
    expect(result.verified).to.be.equal(true);
  });

  it('should throw a clear error when the controller DID document is needed but not given', async function () {
    const controller = await newDid('Ed25519');
    const issuer = await newDid('Ed25519');
    issuer.doc.controller = [issuer.did, controller.did];
    issuer.doc.assertionMethod = [...issuer.doc.assertionMethod, controller.vm];
    const signedPresentation = await present(issuer.did, controller, controller.doc);

    const error = await rejection(
      verify(
        signedPresentation,
        { ...issuer, vm: controller.vm },
        {
          issuerDidDocuments: [copy(issuer.doc)],
          credentialStatusCheck: false,
        }
      )
    );
    expect(error.message).to.contain(`controller DID ${controller.did} could not be resolved`);
  });

  it('should not verify the credential when the status check is left on', async function () {
    const issuer = await newDid('Ed25519');
    const signedPresentation = await present(issuer.did, issuer, issuer.doc);

    let verified: boolean;
    try {
      verified = (await verify(signedPresentation, issuer, { issuerDidDocuments: [copy(issuer.doc)] })).verified;
    } catch (e) {
      verified = false;
    }
    expect(verified).to.be.equal(false);
  });

  it('should throw a clear error when the issuer DID is not on chain and no document is given', async function () {
    const issuer = await newDid('Ed25519');
    const signedPresentation = await present(issuer.did, issuer, issuer.doc);

    const error = await rejection(verify(signedPresentation, issuer, { credentialStatusCheck: false }));
    expect(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
  });

  it('should treat a given issuer DID document without controller as controlled by the issuer itself', async function () {
    const issuer = await newDid('Ed25519');
    const signedPresentation = await present(issuer.did, issuer, issuer.doc);
    const doc = copy(issuer.doc);
    delete doc.controller;

    const result = await verify(signedPresentation, issuer, {
      issuerDidDocuments: [doc],
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(true);
  });
});

describe('BJJ presentation of credentials from an issuer DID not registered on chain', function () {
  let chain: ReturnType<typeof fakeChain>;
  let bjjVc: HypersignBJJVerifiableCredential;
  let bjjVp: HyperSignBJJVP;
  let issuer: Key;
  let holder: Key;
  let signedCredential;

  async function present(credential) {
    const presentation = await bjjVp.generate({ verifiableCredentials: [copy(credential)], holderDid: holder.did });
    return bjjVp.sign({
      presentation: presentation as never,
      holderDidDocSigned: copy(holder.doc),
      verificationMethodId: holder.vm,
      privateKeyMultibase: holder.key,
      challenge: CHALLENGE,
    });
  }

  function verify(signedPresentation, extra: object) {
    return bjjVp.verify({
      signedPresentation: copy(signedPresentation),
      challenge: CHALLENGE,
      issuerDid: issuer.did,
      holderDidDocSigned: copy(holder.doc),
      holderVerificationMethodId: holder.vm,
      issuerVerificationMethodId: issuer.vm,
      ...extra,
    }) as Promise<{ verified: boolean; results: Array<{ credentialResult?: Array<{ verified: boolean }> }> }>;
  }

  const credentialResults = (result) => result.results.find((r) => r.credentialResult).credentialResult;

  before(async function () {
    chain = fakeChain();
    bjjVc = new HypersignBJJVerifiableCredential({ nodeRestEndpoint: REST });
    wire(bjjVc, chain);
    bjjVp = new HyperSignBJJVP({ nodeRestEndpoint: REST });
    wire(bjjVp, chain);
    wire(bjjVp['vc'].bjjVC, chain);
    issuer = await newDid('BJJ');
    holder = await newDid('BJJ');
    const credential = await bjjVc.generate({
      schemaContext: SCHEMA_CONTEXT,
      type: ['Person'],
      subjectDid: holder.did,
      issuerDid: issuer.did,
      expirationDate: new Date('12/11/2027').toString(),
      fields: { name: 'Alice', email: 'alice@example.org' },
    });
    const issued = await bjjVc.issue({
      credential,
      issuerDid: issuer.did,
      issuerDidDoc: issuer.doc,
      verificationMethodId: issuer.vm,
      privateKeyMultibase: issuer.key,
      registerCredential: false,
    });
    signedCredential = copy(issued.signedCredential);
  });

  it('should verify a full credential with the issuer DID document given and the status check off', async function () {
    const result = await verify(await present(signedCredential), {
      issuerDidDocuments: [copy(issuer.doc)],
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(true);
    expect(credentialResults(result).map((r) => r.verified)).to.deep.equal([true]);
  });

  it('should fail on the status check of a full credential when it is left on', async function () {
    const error = await rejection(verify(await present(signedCredential), { issuerDidDocuments: [copy(issuer.doc)] }));
    expect(error.message).to.contain('No credential status found');
  });

  it('should derive and verify a selective disclosure with the issuer DID document given', async function () {
    const selectiveDisclosure = await bjjVc.generateSeletiveDisclosure({
      verifiableCredential: copy(signedCredential),
      frame: {
        type: ['VerifiableCredential', 'Person'],
        expirationDate: {},
        issuanceDate: {},
        issuer: {},
        credentialSubject: { '@explicit': true, id: {}, name: {} },
      },
      verificationMethodId: issuer.vm,
      issuerDidDocument: copy(issuer.doc),
      checkCredentialStatus: false,
    });
    expect(selectiveDisclosure.proof.type).to.be.equal('BabyJubJubSignatureProof2021');
    expect(selectiveDisclosure.credentialSubject.email).to.be.equal(undefined);

    const result = await verify(await present(selectiveDisclosure), {
      issuerDidDocuments: [copy(issuer.doc)],
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(true);
    expect(credentialResults(result).map((r) => r.verified)).to.deep.equal([true]);
  });

  it('should throw a clear error when the issuer DID is not on chain and no document is given', async function () {
    const error = await rejection(verify(await present(signedCredential), { credentialStatusCheck: false }));
    expect(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
  });

  it('should throw a clear error for selective disclosure when no document is given', async function () {
    const error = await rejection(
      bjjVc.generateSeletiveDisclosure({
        verifiableCredential: copy(signedCredential),
        frame: { type: ['VerifiableCredential', 'Person'], credentialSubject: { '@explicit': true, id: {} } },
        verificationMethodId: issuer.vm,
        issuerDid: issuer.did,
        checkCredentialStatus: false,
      })
    );
    expect(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
  });
});
