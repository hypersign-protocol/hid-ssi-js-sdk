/**
 * Offline tests (no chain, no mnemonic needed) for BJJ self-signed credentials,
 * where the issuer DID is also credentialSubject.id.
 *
 * Needs a babyjubjubsignature2021 build that includes toMerklizableDocument(): without it the
 * BJJ signature suite throws "multiple parents found" while signing.
 */
import { expect, should } from 'chai';
import HypersignBJJDID from '../../../did/bjjdid';
import HypersignBJJVerifiableCredential from '../../../credential/bjjvc';
import HyperSignBJJVP from '../../../presentation/bjjVp';
import { VC } from '../../../constants';

const MNEMONIC =
  'liberty taste budget never right tent whip menu fog shine angle habit view between art perfect razor burger fence found scatter bounce laptop cruise';

let bjjDID: HypersignBJJDID;
let bjjVC: HypersignBJJVerifiableCredential;
let bjjVP: HyperSignBJJVP;
let privateKeyMultibase: string;
let didDocument;
let didDocId: string;
let verificationMethodId: string;
let selfSignedVC;

async function issueSelfSigned(name = 'self signed') {
  const credential = await bjjVC.generate({
    // generate() with schemaContext does not add the credential status context itself
    schemaContext: [VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'],
    type: ['Person'],
    subjectDid: didDocId,
    issuerDid: didDocId,
    expirationDate: new Date('12/11/2027').toString(),
    fields: { name },
  });
  return bjjVC.issue({
    credential,
    issuerDid: didDocId,
    issuerDidDoc: didDocument,
    verificationMethodId,
    privateKeyMultibase,
    registerCredential: false,
  });
}

describe('BJJ self-signed credential (issuer DID is also the subject DID), offline', function () {
  before(async function () {
    bjjDID = new HypersignBJJDID();
    // Never called here: only used to build an absolute credentialStatus.id (a relative one fails JSON-LD safe mode)
    bjjVC = new HypersignBJJVerifiableCredential({ nodeRestEndpoint: 'https://api.example.org' });
    bjjVP = new HyperSignBJJVP();
    const keys = await bjjDID.generateKeys({ mnemonic: MNEMONIC });
    privateKeyMultibase = keys.privateKeyMultibase;
    didDocument = await bjjDID.generate({ publicKeyMultibase: keys.publicKeyMultibase });
    didDocId = didDocument.id;
    verificationMethodId = didDocument.verificationMethod[0].id;
  });

  it('should be able to generate and issue a self-signed credential', async function () {
    const { signedCredential, credentialStatus } = await issueSelfSigned();
    selfSignedVC = signedCredential;

    expect(signedCredential.issuer).to.be.equal(didDocId);
    expect(signedCredential.credentialSubject['id']).to.be.equal(didDocId);
    should().exist(signedCredential.proof);
    expect(credentialStatus.issuer).to.be.equal(didDocId);
    expect(credentialStatus.credentialMerkleRootHash).to.match(/^[0-9a-f]{64}$/);
  });

  it('should be able to verify a self-signed credential', async function () {
    const result = await bjjVC.verify({
      credential: JSON.parse(JSON.stringify(selfSignedVC)),
      issuerDidDocument: didDocument,
      verificationMethodId,
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(true);
  });

  it('should not verify a self-signed credential whose subject field was tampered with', async function () {
    const tampered = JSON.parse(JSON.stringify(selfSignedVC));
    tampered.credentialSubject.name = 'someone else';
    const result = await bjjVC.verify({
      credential: tampered,
      issuerDidDocument: didDocument,
      verificationMethodId,
      credentialStatusCheck: false,
    });
    expect(result.verified).to.be.equal(false);
  });

  it('should register different credential merkle root hashes for different subject fields', async function () {
    const a = await issueSelfSigned('Vishwas');
    const b = await issueSelfSigned('Varsha');
    expect(a.credentialStatus.credentialMerkleRootHash).to.not.be.equal(b.credentialStatus.credentialMerkleRootHash);
  });

  it('should be able to present a self-signed credential with the same DID as holder', async function () {
    const presentation = await bjjVP.generate({
      verifiableCredentials: [JSON.parse(JSON.stringify(selfSignedVC))],
      holderDid: didDocId,
    });
    const signedPresentation = await bjjVP.sign({
      presentation: presentation as any,
      holderDidDocSigned: didDocument,
      verificationMethodId,
      privateKeyMultibase,
      challenge: '1231231231',
    });
    expect(signedPresentation['holder']).to.be.equal(didDocId);
    should().exist(signedPresentation['proof']);
  });
});
