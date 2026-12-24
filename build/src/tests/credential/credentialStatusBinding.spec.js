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
 * Offline tests (no chain, no mnemonic needed): verify() must check that the credential status found on chain
 * belongs to the credential being verified, i.e. it was registered by the credential's issuer with the merkle
 * root hash of exactly this credential. The chain is replaced by an in-memory status store and DID registry,
 * so a test can register a status the way an attacker would.
 */
const chai_1 = require("chai");
const did_1 = __importDefault(require("../../did/did"));
const bjjdid_1 = __importDefault(require("../../did/bjjdid"));
const vc_1 = __importDefault(require("../../credential/vc"));
const bjjvc_1 = __importDefault(require("../../credential/bjjvc"));
const utils_1 = __importDefault(require("../../utils"));
const constants_1 = require("../../constants");
const v1_1 = __importDefault(require("../../../libs/w3cache/v1"));
const jsonld_signatures_1 = require("jsonld-signatures");
const documentLoader = (0, jsonld_signatures_1.extendContextLoader)(v1_1.default);
const REST = 'https://api.example.org';
const SCHEMA_CONTEXT = [constants_1.VC.CONTEXT_HypersignCredentialStatus2023, 'https://schema.org'];
/** In-memory replacement for the chain: DID documents and credential statuses. */
function fakeChain() {
    const dids = new Map();
    const statuses = new Map();
    return {
        dids,
        statuses,
        hsDid: { resolve: ({ did }) => __awaiter(this, void 0, void 0, function* () { return ({ didDocument: dids.get(did) }); }) },
        credStatusRPC: {
            credentialRestEP: `${REST}/hypersign-protocol/hidnode/ssi/credential`,
            resolveCredentialStatus: (id) => __awaiter(this, void 0, void 0, function* () { return ({ credentialStatusDocument: statuses.get(id) }); }),
        },
    };
}
function wire(vc, chain) {
    vc['hsDid'] = chain.hsDid;
    vc['credStatusRPC'] = chain.credStatusRPC;
}
const copy = (o) => JSON.parse(JSON.stringify(o));
describe('Utils.computeCredentialMerkleRootHash()', function () {
    it('should ignore the proof, so a signed credential hashes like the unsigned one', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const credential = {
                '@context': ['https://www.w3.org/2018/credentials/v1', { name: 'https://schema.org/name' }],
                id: 'urn:uuid:1',
                type: ['VerifiableCredential'],
                issuer: 'did:hid:testnet:zIssuer',
                issuanceDate: '2026-12-24T00:00:00Z',
                credentialSubject: { id: 'did:hid:testnet:zSubject', name: 'Alice' },
            };
            const signed = Object.assign(Object.assign({}, credential), { proof: { type: 'Ed25519Signature2020', proofValue: 'z123' } });
            (0, chai_1.expect)(yield utils_1.default.computeCredentialMerkleRootHash(signed, documentLoader)).to.be.equal(yield utils_1.default.computeCredentialMerkleRootHash(credential, documentLoader));
        });
    });
});
for (const keyType of ['Ed25519', 'BJJ']) {
    describe(`${keyType} credential: verify() checks that the on-chain status belongs to the credential`, function () {
        let chain;
        let hsVc;
        let issuer;
        let attacker;
        let subject;
        function newDid() {
            return __awaiter(this, void 0, void 0, function* () {
                const hsDid = keyType === 'Ed25519' ? new did_1.default() : new bjjdid_1.default();
                const keys = yield hsDid.generateKeys({});
                const didDocument = yield hsDid.generate({ publicKeyMultibase: keys.publicKeyMultibase });
                const did = didDocument.id;
                chain.dids.set(did, didDocument);
                return { did, vm: didDocument.verificationMethod[0].id, key: keys.privateKeyMultibase };
            });
        }
        /** Generates and signs a credential, and registers its status on the fake chain like issue() does. */
        function issue(signer, fields, subjectDid) {
            return __awaiter(this, void 0, void 0, function* () {
                const credential = yield hsVc.generate({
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
                if (keyType === 'BJJ')
                    issueParams['issuerDidDoc'] = chain.dids.get(signer.did);
                const { signedCredential, credentialStatus } = yield hsVc.issue(issueParams);
                return { signedCredential: copy(signedCredential), credentialStatus: copy(credentialStatus) };
            });
        }
        function verify(credential, signer = issuer) {
            return __awaiter(this, void 0, void 0, function* () {
                const params = { credential: copy(credential), issuerDid: signer.did, verificationMethodId: signer.vm };
                return hsVc.verify(params);
            });
        }
        beforeEach(function () {
            return __awaiter(this, void 0, void 0, function* () {
                chain = fakeChain();
                hsVc =
                    keyType === 'Ed25519'
                        ? new vc_1.default({ nodeRestEndpoint: REST })
                        : new bjjvc_1.default({ nodeRestEndpoint: REST });
                wire(hsVc, chain);
                issuer = yield newDid();
                attacker = yield newDid();
                subject = yield newDid();
            });
        });
        it('should verify a credential whose status was registered by its issuer', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' });
                chain.statuses.set(credentialStatus.id, credentialStatus);
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.verified).to.be.equal(true);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(true);
            });
        });
        it('should verify a self-signed credential whose status was registered by its issuer', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' }, issuer.did);
                chain.statuses.set(credentialStatus.id, credentialStatus);
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(true);
            });
        });
        it('should not accept a status for the credential id registered by another DID', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' });
                // The attacker registers a status for the same credential id under their own DID before the issuer does.
                chain.statuses.set(credentialStatus.id, Object.assign(Object.assign({}, credentialStatus), { issuer: attacker.did }));
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(false);
                (0, chai_1.expect)(result.statusResult.error).to.contain(attacker.did);
            });
        });
        it('should not accept a status whose merkle root hash belongs to another credential', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' });
                const other = yield issue(issuer, { name: 'Mallory' });
                chain.statuses.set(credentialStatus.id, Object.assign(Object.assign({}, credentialStatus), { credentialMerkleRootHash: other.credentialStatus.credentialMerkleRootHash }));
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(false);
                (0, chai_1.expect)(result.statusResult.error).to.contain('merkle root hash does not match');
            });
        });
        it('should not accept a status registered for another credential id', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' });
                chain.statuses.set(credentialStatus.id, Object.assign(Object.assign({}, credentialStatus), { id: 'vc:hid:testnet:zSomethingElse' }));
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(false);
            });
        });
        it('should not verify a credential that has no status registered on chain', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential } = yield issue(issuer, { name: 'Alice' });
                // Unchanged behaviour: checkCredentialStatus() throws when no status is found. Either way, never verified.
                let statusVerified;
                try {
                    statusVerified = (yield verify(signedCredential)).statusResult.verified;
                }
                catch (e) {
                    statusVerified = false;
                }
                (0, chai_1.expect)(statusVerified).to.be.equal(false);
            });
        });
        it('should still report a revoked credential as not verified', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { signedCredential, credentialStatus } = yield issue(issuer, { name: 'Alice' });
                chain.statuses.set(credentialStatus.id, Object.assign(Object.assign({}, credentialStatus), { revoked: true }));
                const result = yield verify(signedCredential);
                (0, chai_1.expect)(result.statusResult.verified).to.be.equal(false);
            });
        });
        it('should keep checkCredentialStatus() by id only working as before', function () {
            return __awaiter(this, void 0, void 0, function* () {
                const { credentialStatus } = yield issue(issuer, { name: 'Alice' });
                chain.statuses.set(credentialStatus.id, Object.assign(Object.assign({}, credentialStatus), { issuer: attacker.did }));
                const result = yield hsVc.checkCredentialStatus({ credentialId: credentialStatus.id });
                (0, chai_1.expect)(result.verified).to.be.equal(true);
            });
        });
    });
}
