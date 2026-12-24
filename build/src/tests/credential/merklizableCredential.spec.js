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
 * Offline tests (no chain, no mnemonic needed) for hashing self-signed credentials,
 * where the issuer DID is also credentialSubject.id.
 */
const chai_1 = require("chai");
const jsonld_signatures_1 = require("jsonld-signatures");
const v1_1 = __importDefault(require("../../../libs/w3cache/v1"));
const utils_1 = __importDefault(require("../../utils"));
const constants_1 = require("../../constants");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Merklizer } = require('@iden3/js-jsonld-merklization');
const documentLoader = (0, jsonld_signatures_1.extendContextLoader)(v1_1.default);
const ISSUER_DID = 'did:hid:testnet:z6MkfPZGvRJxXoLzsfXoSeC3xKqEuwxQRNqeyoFnvpyV7TGf';
const SUBJECT_DID = 'did:hid:testnet:z6MkqwbB3dGJzwhC5Bs3fNGAMFR6M1wzD8RiTkWrNG6t4nAD';
function buildCredential(issuer, subjectDid, name = 'Vishwas') {
    return {
        '@context': [
            constants_1.VC.CREDENTAIL_BASE_CONTEXT,
            constants_1.VC.CONTEXT_HypersignCredentialStatus2023,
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
function merkleRoot(doc) {
    return __awaiter(this, void 0, void 0, function* () {
        const merklized = yield Merklizer.merklizeJSONLD(JSON.stringify(doc), { documentLoader });
        const root = yield merklized.mt.root();
        return Buffer.from(root.bytes).toString('hex');
    });
}
describe('Utils.toMerklizableCredential()', function () {
    it('should express a string issuer as a plain literal', function () {
        const credential = buildCredential(ISSUER_DID, SUBJECT_DID);
        const copy = utils_1.default.toMerklizableCredential(credential);
        (0, chai_1.expect)(copy.issuer).to.deep.equal({ '@value': ISSUER_DID });
    });
    it('should express an object issuer as a plain literal of its id', function () {
        const credential = buildCredential({ id: ISSUER_DID }, SUBJECT_DID);
        const copy = utils_1.default.toMerklizableCredential(credential);
        (0, chai_1.expect)(copy.issuer).to.deep.equal({ '@value': ISSUER_DID });
    });
    it('should not modify the original credential', function () {
        const credential = buildCredential(ISSUER_DID, ISSUER_DID);
        const before = JSON.stringify(credential);
        const copy = utils_1.default.toMerklizableCredential(credential);
        (0, chai_1.expect)(JSON.stringify(credential)).to.be.equal(before);
        (0, chai_1.expect)(credential.issuer).to.be.equal(ISSUER_DID);
        (0, chai_1.expect)(copy).to.not.equal(credential);
    });
    it('should return the credential unchanged when it has no issuer', function () {
        const credential = buildCredential(undefined, SUBJECT_DID);
        (0, chai_1.expect)(utils_1.default.toMerklizableCredential(credential)).to.be.equal(credential);
    });
});
describe('Merkle root hash of credentials', function () {
    it('should produce the same merkle root as before for a credential whose issuer and subject differ', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const credential = buildCredential(ISSUER_DID, SUBJECT_DID);
            const rootBefore = yield merkleRoot(credential);
            const rootNow = yield merkleRoot(utils_1.default.toMerklizableCredential(credential));
            (0, chai_1.expect)(rootNow).to.be.equal(rootBefore);
            (0, chai_1.expect)(rootNow).to.match(/^[0-9a-f]{64}$/);
        });
    });
    it('should fail with "multiple parents found" for a self-signed credential hashed as is', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const credential = buildCredential(ISSUER_DID, ISSUER_DID);
            let error;
            try {
                yield merkleRoot(credential);
            }
            catch (e) {
                error = e;
            }
            (0, chai_1.expect)(error).to.be.an('error');
            (0, chai_1.expect)(error.message).to.be.equal('error: multiple parents found');
        });
    });
    it('should produce a 32 byte merkle root for a self-signed credential', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const credential = buildCredential(ISSUER_DID, ISSUER_DID);
            const root = yield merkleRoot(utils_1.default.toMerklizableCredential(credential));
            (0, chai_1.expect)(root).to.match(/^[0-9a-f]{64}$/);
        });
    });
    it('should produce a deterministic merkle root for a self-signed credential', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const rootA = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
            const rootB = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
            (0, chai_1.expect)(rootA).to.be.equal(rootB);
        });
    });
    it('should change the merkle root of a self-signed credential when a subject field changes', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const rootA = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID, 'Vishwas')));
            const rootB = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID, 'Varsha')));
            (0, chai_1.expect)(rootA).to.not.be.equal(rootB);
        });
    });
    it('should keep the issuer covered by the merkle root of a self-signed credential', function () {
        return __awaiter(this, void 0, void 0, function* () {
            const selfSigned = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(ISSUER_DID, ISSUER_DID)));
            const otherIssuer = yield merkleRoot(utils_1.default.toMerklizableCredential(buildCredential(SUBJECT_DID, ISSUER_DID)));
            (0, chai_1.expect)(selfSigned).to.not.be.equal(otherIssuer);
        });
    });
});
