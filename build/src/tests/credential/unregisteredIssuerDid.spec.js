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
 * Offline tests (no chain, no mnemonic needed): credentials and presentations whose issuer DID is not registered on
 * chain. The caller supplies the DID documents, and turns the credential status check off, since a status can only
 * be registered on chain by a registered issuer. The chain is replaced by an in-memory DID registry that resolves an
 * unknown DID the way the SDK does against a real node: to an empty document.
 */
const chai_1 = require("chai");
const did_1 = __importDefault(require("../../did/did"));
const bjjdid_1 = __importDefault(require("../../did/bjjdid"));
const vc_1 = __importDefault(require("../../credential/vc"));
const bjjvc_1 = __importDefault(require("../../credential/bjjvc"));
const vp_1 = __importDefault(require("../../presentation/vp"));
const bjjVp_1 = __importDefault(require("../../presentation/bjjVp"));
const utils_1 = __importDefault(require("../../utils"));
const constants_1 = require("../../constants");
const REST = 'https://api.example.org';
const SCHEMA_CONTEXT = [constants_1.VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'];
const CHALLENGE = '1231231231';
/** In-memory replacement for the chain. Nothing is registered unless a test adds it. */
function fakeChain() {
    const dids = new Map();
    const statuses = new Map();
    return {
        dids,
        statuses,
        // Like HypersignDID.resolve() for a DID the node does not know: didDocument is {} (jsonToLdConvertor(null)).
        hsDid: { resolve: ({ did }) => __awaiter(this, void 0, void 0, function* () { return ({ didDocument: utils_1.default.jsonToLdConvertor(dids.get(did) || null) }); }) },
        credStatusRPC: {
            credentialRestEP: `${REST}/hypersign-protocol/hidnode/ssi/credential`,
            resolveCredentialStatus: (id) => __awaiter(this, void 0, void 0, function* () {
                const credentialStatusDocument = statuses.get(id);
                if (!credentialStatusDocument) {
                    // What CredentialRPC.resolveCredentialStatus() does when the node has no status for the id.
                    throw new Error('No credential status found. Probably invalid credentialId');
                }
                return { credentialStatusDocument };
            }),
        },
    };
}
function wire(target, chain) {
    target['hsDid'] = chain.hsDid;
    target['credStatusRPC'] = chain.credStatusRPC;
}
const copy = (o) => JSON.parse(JSON.stringify(o));
function newDid(keyType) {
    return __awaiter(this, void 0, void 0, function* () {
        const hsDid = keyType === 'Ed25519' ? new did_1.default() : new bjjdid_1.default();
        const keys = yield hsDid.generateKeys({});
        const doc = yield hsDid.generate({ publicKeyMultibase: keys.publicKeyMultibase });
        return { did: doc.id, vm: doc.verificationMethod[0].id, key: keys.privateKeyMultibase, doc };
    });
}
function rejection(promise) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            yield promise;
        }
        catch (e) {
            return e;
        }
        throw new Error('expected a rejection');
    });
}
for (const keyType of ['Ed25519', 'BJJ']) {
    describe(`${keyType} credential from an issuer DID not registered on chain`, function () {
        let chain;
        let hsVc;
        let issuer;
        let signedCredential;
        before(function () {
            return __awaiter(this, void 0, void 0, function* () {
                chain = fakeChain();
                hsVc =
                    keyType === 'Ed25519'
                        ? new vc_1.default({ nodeRestEndpoint: REST })
                        : new bjjvc_1.default({ nodeRestEndpoint: REST });
                wire(hsVc, chain);
                issuer = yield newDid(keyType);
                const subject = yield newDid(keyType);
                const credential = yield hsVc.generate({
                    schemaContext: SCHEMA_CONTEXT,
                    type: ['Person'],
                    subjectDid: subject.did,
                    issuerDid: issuer.did,
                    expirationDate: new Date('12/11/2027').toString(),
                    fields: { name: 'Alice' },
                });
                const issued = yield hsVc.issue({
                    credential,
                    issuerDid: issuer.did,
                    issuerDidDoc: issuer.doc,
                    verificationMethodId: issuer.vm,
                    privateKeyMultibase: issuer.key,
                    registerCredential: false,
                });
                signedCredential = copy(issued.signedCredential);
            });
        });
        it('should verify with the issuer DID document given and the status check off', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const result = yield hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                });
                (0, chai_1.expect)(result['verified']).to.be.equal(true);
            });
        });
        it('should use the given DID document over the chain lookup when issuerDid is given too', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const result = yield hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDid: issuer.did,
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                });
                (0, chai_1.expect)(result['verified']).to.be.equal(true);
            });
        });
        it('should not verify a tampered credential with the issuer DID document given', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const tampered = copy(signedCredential);
                tampered.credentialSubject.name = 'Mallory';
                const result = yield hsVc.verify({
                    credential: tampered,
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                });
                (0, chai_1.expect)(result['verified']).to.be.equal(false);
            });
        });
        it('should fail on the status check when it is left on, as no status can be on chain', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.vm,
                }));
                (0, chai_1.expect)(error.message).to.contain('No credential status found');
            });
        });
        it('should throw a clear error when the issuer DID is not on chain and no document is given', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDid: issuer.did,
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                }));
                (0, chai_1.expect)(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
            });
        });
        it('should throw a clear error for a given DID document with no verificationMethod', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const doc = copy(issuer.doc);
                delete doc.verificationMethod;
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDidDocument: doc,
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                }));
                (0, chai_1.expect)(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
            });
        });
        it('should throw a clear error when the verification method is not in the DID document', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.did + '#key-99',
                    credentialStatusCheck: false,
                }));
                (0, chai_1.expect)(error.message).to.contain(`verification method ${issuer.did}#key-99 not found`);
            });
        });
        it('should not accept a DID document that belongs to another DID', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const other = yield newDid(keyType);
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDidDocument: copy(other.doc),
                    verificationMethodId: other.vm,
                    credentialStatusCheck: false,
                }));
                (0, chai_1.expect)(error.message).to.contain('does not match the credential issuer');
            });
        });
        it('should not accept a DID document whose id is not issuerDid', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const error = yield rejection(hsVc.verify({
                    credential: copy(signedCredential),
                    issuerDid: 'did:hid:testnet:zSomeoneElse',
                    issuerDidDocument: copy(issuer.doc),
                    verificationMethodId: issuer.vm,
                    credentialStatusCheck: false,
                }));
                (0, chai_1.expect)(error.message).to.contain('does not match params.issuerDid');
            });
        });
        it('should still resolve a registered issuer DID on chain', function () {
            return __awaiter(this, void 0, void 0, function* () {
                chain.dids.set(issuer.did, issuer.doc);
                try {
                    const result = yield hsVc.verify({
                        credential: copy(signedCredential),
                        issuerDid: issuer.did,
                        verificationMethodId: issuer.vm,
                        credentialStatusCheck: false,
                    });
                    (0, chai_1.expect)(result['verified']).to.be.equal(true);
                }
                finally {
                    chain.dids.delete(issuer.did);
                }
            });
        });
    });
}
describe('Ed25519 presentation of a credential from an issuer DID not registered on chain', function () {
    let chain;
    let hsVp;
    let holder;
    /** Issues a credential to the holder with `signer`'s key and returns a presentation of it signed by the holder. */
    function present(issuerDid, signer, issuerDidDoc) {
        return __awaiter(this, void 0, void 0, function* () {
            const hsVc = new vc_1.default({ nodeRestEndpoint: REST });
            wire(hsVc, chain);
            const credential = yield hsVc.generate({
                schemaContext: SCHEMA_CONTEXT,
                type: ['Person'],
                subjectDid: holder.did,
                issuerDid,
                expirationDate: new Date('12/11/2027').toString(),
                fields: { name: 'Alice' },
            });
            const { signedCredential } = yield hsVc.issue({
                credential,
                issuerDid: signer.did,
                issuerDidDoc,
                verificationMethodId: signer.vm,
                privateKeyMultibase: signer.key,
                registerCredential: false,
            });
            const presentation = yield hsVp.generate({
                verifiableCredentials: [copy(signedCredential)],
                holderDid: holder.did,
            });
            return hsVp.sign({
                presentation: presentation,
                holderDidDocSigned: copy(holder.doc),
                verificationMethodId: holder.vm,
                privateKeyMultibase: holder.key,
                challenge: CHALLENGE,
            });
        });
    }
    function verify(signedPresentation, issuer, extra) {
        return hsVp.verify(Object.assign({ signedPresentation: copy(signedPresentation), challenge: CHALLENGE, issuerDid: issuer.did, holderDidDocSigned: copy(holder.doc), holderVerificationMethodId: holder.vm, issuerVerificationMethodId: issuer.vm }, extra));
    }
    beforeEach(function () {
        return __awaiter(this, void 0, void 0, function* () {
            chain = fakeChain();
            hsVp = new vp_1.default({ nodeRestEndpoint: REST });
            wire(hsVp, chain);
            wire(hsVp['vc'], chain);
            holder = yield newDid('Ed25519');
        });
    });
    it('should verify with the issuer DID document given and the status check off', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const issuer = yield newDid('Ed25519');
            const signedPresentation = yield present(issuer.did, issuer, issuer.doc);
            const result = yield verify(signedPresentation, issuer, {
                issuerDidDocuments: [copy(issuer.doc)],
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
        });
    });
    it('should take the method from the given controller DID document when the issuer is controlled by another DID', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const controller = yield newDid('Ed25519');
            const issuer = yield newDid('Ed25519');
            issuer.doc.controller = [issuer.did, controller.did];
            issuer.doc.assertionMethod = [...issuer.doc.assertionMethod, controller.vm];
            // The controller signs a credential issued in the name of `issuer`.
            const signedPresentation = yield present(issuer.did, controller, controller.doc);
            const result = yield verify(signedPresentation, Object.assign(Object.assign({}, issuer), { vm: controller.vm }), {
                issuerDidDocuments: [copy(issuer.doc), copy(controller.doc)],
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
        });
    });
    it('should throw a clear error when the controller DID document is needed but not given', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const controller = yield newDid('Ed25519');
            const issuer = yield newDid('Ed25519');
            issuer.doc.controller = [issuer.did, controller.did];
            issuer.doc.assertionMethod = [...issuer.doc.assertionMethod, controller.vm];
            const signedPresentation = yield present(issuer.did, controller, controller.doc);
            const error = yield rejection(verify(signedPresentation, Object.assign(Object.assign({}, issuer), { vm: controller.vm }), {
                issuerDidDocuments: [copy(issuer.doc)],
                credentialStatusCheck: false,
            }));
            (0, chai_1.expect)(error.message).to.contain(`controller DID ${controller.did} could not be resolved`);
        });
    });
    it('should not verify the credential when the status check is left on', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const issuer = yield newDid('Ed25519');
            const signedPresentation = yield present(issuer.did, issuer, issuer.doc);
            let verified;
            try {
                verified = (yield verify(signedPresentation, issuer, { issuerDidDocuments: [copy(issuer.doc)] })).verified;
            }
            catch (e) {
                verified = false;
            }
            (0, chai_1.expect)(verified).to.be.equal(false);
        });
    });
    it('should throw a clear error when the issuer DID is not on chain and no document is given', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const issuer = yield newDid('Ed25519');
            const signedPresentation = yield present(issuer.did, issuer, issuer.doc);
            const error = yield rejection(verify(signedPresentation, issuer, { credentialStatusCheck: false }));
            (0, chai_1.expect)(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
        });
    });
    it('should treat a given issuer DID document without controller as controlled by the issuer itself', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const issuer = yield newDid('Ed25519');
            const signedPresentation = yield present(issuer.did, issuer, issuer.doc);
            const doc = copy(issuer.doc);
            delete doc.controller;
            const result = yield verify(signedPresentation, issuer, {
                issuerDidDocuments: [doc],
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
        });
    });
});
describe('BJJ presentation of credentials from an issuer DID not registered on chain', function () {
    let chain;
    let bjjVc;
    let bjjVp;
    let issuer;
    let holder;
    let signedCredential;
    function present(credential) {
        return __awaiter(this, void 0, void 0, function* () {
            const presentation = yield bjjVp.generate({ verifiableCredentials: [copy(credential)], holderDid: holder.did });
            return bjjVp.sign({
                presentation: presentation,
                holderDidDocSigned: copy(holder.doc),
                verificationMethodId: holder.vm,
                privateKeyMultibase: holder.key,
                challenge: CHALLENGE,
            });
        });
    }
    function verify(signedPresentation, extra) {
        return bjjVp.verify(Object.assign({ signedPresentation: copy(signedPresentation), challenge: CHALLENGE, issuerDid: issuer.did, holderDidDocSigned: copy(holder.doc), holderVerificationMethodId: holder.vm, issuerVerificationMethodId: issuer.vm }, extra));
    }
    const credentialResults = (result) => result.results.find((r) => r.credentialResult).credentialResult;
    before(function () {
        return __awaiter(this, void 0, void 0, function* () {
            chain = fakeChain();
            bjjVc = new bjjvc_1.default({ nodeRestEndpoint: REST });
            wire(bjjVc, chain);
            bjjVp = new bjjVp_1.default({ nodeRestEndpoint: REST });
            wire(bjjVp, chain);
            wire(bjjVp['vc'].bjjVC, chain);
            issuer = yield newDid('BJJ');
            holder = yield newDid('BJJ');
            const credential = yield bjjVc.generate({
                schemaContext: SCHEMA_CONTEXT,
                type: ['Person'],
                subjectDid: holder.did,
                issuerDid: issuer.did,
                expirationDate: new Date('12/11/2027').toString(),
                fields: { name: 'Alice', email: 'alice@example.org' },
            });
            const issued = yield bjjVc.issue({
                credential,
                issuerDid: issuer.did,
                issuerDidDoc: issuer.doc,
                verificationMethodId: issuer.vm,
                privateKeyMultibase: issuer.key,
                registerCredential: false,
            });
            signedCredential = copy(issued.signedCredential);
        });
    });
    it('should verify a full credential with the issuer DID document given and the status check off', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const result = yield verify(yield present(signedCredential), {
                issuerDidDocuments: [copy(issuer.doc)],
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
            (0, chai_1.expect)(credentialResults(result).map((r) => r.verified)).to.deep.equal([true]);
        });
    });
    it('should fail on the status check of a full credential when it is left on', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const error = yield rejection(verify(yield present(signedCredential), { issuerDidDocuments: [copy(issuer.doc)] }));
            (0, chai_1.expect)(error.message).to.contain('No credential status found');
        });
    });
    it('should derive and verify a selective disclosure with the issuer DID document given', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const selectiveDisclosure = yield bjjVc.generateSeletiveDisclosure({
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
            (0, chai_1.expect)(selectiveDisclosure.proof.type).to.be.equal('BabyJubJubSignatureProof2021');
            (0, chai_1.expect)(selectiveDisclosure.credentialSubject.email).to.be.equal(undefined);
            const result = yield verify(yield present(selectiveDisclosure), {
                issuerDidDocuments: [copy(issuer.doc)],
                credentialStatusCheck: false,
            });
            (0, chai_1.expect)(result.verified).to.be.equal(true);
            (0, chai_1.expect)(credentialResults(result).map((r) => r.verified)).to.deep.equal([true]);
        });
    });
    it('should throw a clear error when the issuer DID is not on chain and no document is given', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const error = yield rejection(verify(yield present(signedCredential), { credentialStatusCheck: false }));
            (0, chai_1.expect)(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
        });
    });
    it('should throw a clear error for selective disclosure when no document is given', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const error = yield rejection(bjjVc.generateSeletiveDisclosure({
                verifiableCredential: copy(signedCredential),
                frame: { type: ['VerifiableCredential', 'Person'], credentialSubject: { '@explicit': true, id: {} } },
                verificationMethodId: issuer.vm,
                issuerDid: issuer.did,
                checkCredentialStatus: false,
            }));
            (0, chai_1.expect)(error.message).to.contain(`issuer DID ${issuer.did} could not be resolved`);
        });
    });
});
