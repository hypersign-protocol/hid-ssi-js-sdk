"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Offline tests (no chain, no mnemonic needed) for BJJ self-signed credentials,
 * where the issuer DID is also credentialSubject.id.
 *
 * Needs a babyjubjubsignature2021 build that includes toMerklizableDocument(): without it the
 * BJJ signature suite throws "multiple parents found" while signing.
 */
const chai_1 = require("chai");
const bjjdid_1 = __importDefault(require("../../../did/bjjdid"));
const bjjvc_1 = __importDefault(require("../../../credential/bjjvc"));
const bjjVp_1 = __importDefault(require("../../../presentation/bjjVp"));
const constants_1 = require("../../../constants");
const MNEMONIC = 'liberty taste budget never right tent whip menu fog shine angle habit view between art perfect razor burger fence found scatter bounce laptop cruise';
let bjjDID;
let bjjVC;
let bjjVP;
let privateKeyMultibase;
let didDocument;
let didDocId;
let verificationMethodId;
let selfSignedVC;
function issueSelfSigned(name = 'self signed') {
    return __awaiter(this, void 0, void 0, function* () {
        const credential = yield bjjVC.generate({
            // generate() with schemaContext does not add the credential status context itself
            schemaContext: [constants_1.VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'],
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
    });
}
describe('BJJ self-signed credential (issuer DID is also the subject DID), offline', function () {
    before(function () {
        return __awaiter(this, void 0, void 0, function* () {
            bjjDID = new bjjdid_1.default();
            // Never called here: only used to build an absolute credentialStatus.id (a relative one fails JSON-LD safe mode)
            bjjVC = new bjjvc_1.default({ nodeRestEndpoint: 'https://api.example.org' });
            bjjVP = new bjjVp_1.default();
            const keys = yield bjjDID.generateKeys({ mnemonic: MNEMONIC });
            privateKeyMultibase = keys.privateKeyMultibase;
            didDocument = yield bjjDID.generate({ publicKeyMultibase: keys.publicKeyMultibase });
            didDocId = didDocument.id;
            verificationMethodId = didDocument.verificationMethod[0].id;
        });
    });
    it('should be able to generate and issue a self-signed credential', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const { signedCredential, credentialStatus } = yield issueSelfSigned();
            selfSignedVC = signedCredential;
            (0, chai_1.expect)(signedCredential.issuer).to.be.equal(didDocId);
            (0, chai_1.expect)(signedCredential.credentialSubject['id']).to.be.equal(didDocId);
            (0, chai_1.should)().exist(signedCredential.proof);
            (0, chai_1.expect)(credentialStatus.issuer).to.be.equal(didDocId);
            (0, chai_1.expect)(credentialStatus.credentialMerkleRootHash).to.match(/^[0-9a-f]{64}$/);
        });
    });
    it('should be able to verify a self-signed credential', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const result = yield bjjVC.verify({
                credential: JSON.parse(JSON.stringify(selfSignedVC)),
                issuerDidDocument: didDocument,
                verificationMethodId,
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
        });
    });
    it('should not verify a self-signed credential whose subject field was tampered with', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const tampered = JSON.parse(JSON.stringify(selfSignedVC));
            tampered.credentialSubject.name = 'someone else';
            const result = yield bjjVC.verify({
                credential: tampered,
                issuerDidDocument: didDocument,
                verificationMethodId,
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(false);
        });
    });
    it('should register different credential merkle root hashes for different subject fields', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const a = yield issueSelfSigned('Vishwas');
            const b = yield issueSelfSigned('Varsha');
            (0, chai_1.expect)(a.credentialStatus.credentialMerkleRootHash).to.not.be.equal(b.credentialStatus.credentialMerkleRootHash);
        });
    });
    it('should be able to present a self-signed credential with the same DID as holder', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const presentation = yield bjjVP.generate({
                verifiableCredentials: [JSON.parse(JSON.stringify(selfSignedVC))],
                holderDid: didDocId,
            });
            const signedPresentation = yield bjjVP.sign({
                presentation: presentation,
                holderDidDocSigned: didDocument,
                verificationMethodId,
                privateKeyMultibase,
                challenge: '1231231231',
            });
            (0, chai_1.expect)(signedPresentation['holder']).to.be.equal(didDocId);
            (0, chai_1.should)().exist(signedPresentation['proof']);
        });
    });
});
