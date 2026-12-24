"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
const constants = __importStar(require("./constants"));
const { encode, decode } = require('base58-universal');
const ed25519_verification_key_2020_1 = require("@digitalbazaar/ed25519-verification-key-2020");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Merklizer } = require('@iden3/js-jsonld-merklization');
class Utils {
    static getUUID() {
        return __awaiter(this, void 0, void 0, function* () {
            const edKeyPair = yield ed25519_verification_key_2020_1.Ed25519VerificationKey2020.generate();
            const exportedKp = yield edKeyPair.export({ publicKey: true });
            return exportedKp.publicKeyMultibase;
        });
    }
    /**
     * Returns a copy of the credential to feed into the iden3 JSON-LD merklizer.
     *
     * The W3C credentials context types `issuer` as an IRI (`@type: @id`). When the issuer DID is also
     * `credentialSubject.id` (a self-signed credential), the subject node ends up with two parents
     * (`issuer` and `credentialSubject`) and the merklizer throws "multiple parents found".
     * Expressing the issuer as a plain string literal (`@value`) turns it into a leaf, which keeps the
     * RDF graph a tree. The merklizer hashes an IRI object and an xsd:string literal of the same value
     * identically, so the merkle root of every non self-signed credential is unchanged.
     *
     * The returned copy is only for hashing: never sign or share it.
     */
    static toMerklizableCredential(credential) {
        const issuerId = Utils.getIssuerId(credential.issuer);
        if (!issuerId) {
            return credential;
        }
        return Object.assign(Object.assign({}, credential), { issuer: { '@value': issuerId } });
    }
    /**
     * Returns the DID of a credential issuer, whether `issuer` is a string or an object with an `id`.
     */
    static getIssuerId(issuer) {
        if (typeof issuer === 'string') {
            return issuer;
        }
        if (issuer && typeof issuer === 'object') {
            return issuer.id;
        }
        return undefined;
    }
    /**
     * Computes the credential merkle root hash registered on chain (credentialMerkleRootHash): the hex encoded
     * root of the iden3 JSON-LD merkle tree of the credential without its proof.
     * issue() and the status check at verification time both use this, so they always hash the same document.
     */
    static computeCredentialMerkleRootHash(credential, documentLoader) {
        return __awaiter(this, void 0, void 0, function* () {
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const _a = credential, { proof } = _a, unsignedCredential = __rest(_a, ["proof"]);
            const merklized = yield Merklizer.merklizeJSONLD(JSON.stringify(Utils.toMerklizableCredential(unsignedCredential)), { documentLoader });
            const root = yield merklized.mt.root();
            return Buffer.from(root.bytes).toString('hex');
        });
    }
    /**
     * Checks that a credential status registered on chain really belongs to the given credential.
     * The chain looks credential statuses up by credential id only, and anyone with a DID can register a status
     * for an id that is not registered yet. So the status must name the credential's issuer (the chain only
     * accepts a status signed by its issuer) and carry the merkle root hash of exactly this credential.
     */
    static verifyCredentialStatusBinding(credential, credentialStatusDocument, documentLoader) {
        return __awaiter(this, void 0, void 0, function* () {
            if (!credentialStatusDocument) {
                return { verified: false, error: 'credential status is not registered on chain' };
            }
            if (credentialStatusDocument.id !== credential.id) {
                return {
                    verified: false,
                    error: `credential status id ${credentialStatusDocument.id} does not match credential id ${credential.id}`,
                };
            }
            const issuerId = Utils.getIssuerId(credential.issuer);
            if (!issuerId || credentialStatusDocument.issuer !== issuerId) {
                return {
                    verified: false,
                    error: `credential status was registered by ${credentialStatusDocument.issuer}, not by the credential issuer ${issuerId}`,
                };
            }
            let credentialMerkleRootHash;
            try {
                credentialMerkleRootHash = yield Utils.computeCredentialMerkleRootHash(credential, documentLoader);
            }
            catch (e) {
                return { verified: false, error: 'could not compute the credential merkle root hash: ' + e.message };
            }
            if (credentialMerkleRootHash !== credentialStatusDocument.credentialMerkleRootHash) {
                return {
                    verified: false,
                    error: 'credential merkle root hash does not match the one registered on chain: the credential was not attested by its issuer',
                };
            }
            return { verified: true };
        });
    }
    /**
     * Throws a clear error when `didDocument` is not a usable DID document. Resolving a DID that is not registered on
     * chain gives an empty document, which would otherwise fail later with "cannot read properties of undefined".
     */
    static assertDidDocumentResolved(didDocument, did, role = 'issuer') {
        const doc = didDocument;
        if (!doc || !Array.isArray(doc.verificationMethod)) {
            throw new Error(`HID-SSI-SDK:: Error: ${role} DID ${did} could not be resolved: no DID document with a verificationMethod was found on chain or given`);
        }
        return doc;
    }
    /**
     * Returns the verification method `verificationMethodId` of `didDocument`, or throws a clear error.
     */
    static findVerificationMethod(didDocument, verificationMethodId, role = 'issuer') {
        const verificationMethod = (didDocument.verificationMethod || []).find((x) => x.id == verificationMethodId);
        if (!verificationMethod) {
            throw new Error(`HID-SSI-SDK:: Error: verification method ${verificationMethodId} not found in ${role} DID document ${didDocument.id}`);
        }
        return verificationMethod;
    }
    /**
     * Returns the DID document of `did`: the one with that id in `didDocuments` (supplied by the caller, e.g. for a DID
     * that is not registered on chain) if there is one, otherwise the one `resolve` finds on chain.
     */
    static getDidDocument(did, didDocuments, resolve, role = 'issuer') {
        return __awaiter(this, void 0, void 0, function* () {
            const given = (didDocuments || []).find((doc) => doc && doc.id === did);
            return Utils.assertDidDocumentResolved(given || (yield resolve(did)), did, role);
        });
    }
    /**
     * Returns the issuer DID document to verify a credential with. A given `issuerDidDocument` is used instead of the
     * chain lookup; its id must then be `issuerDid` when that is given too, else the credential's issuer.
     */
    static getIssuerDidDocumentForVerify(params, resolve) {
        return __awaiter(this, void 0, void 0, function* () {
            if (params.issuerDidDocument) {
                const expectedId = params.issuerDid || Utils.getIssuerId(params.credential.issuer);
                if (params.issuerDidDocument.id !== expectedId) {
                    throw new Error(`HID-SSI-SDK:: Error: params.issuerDidDocument.id ${params.issuerDidDocument.id} does not match ` +
                        `${params.issuerDid ? 'params.issuerDid' : 'the credential issuer'} ${expectedId}`);
                }
                return Utils.assertDidDocumentResolved(params.issuerDidDocument, expectedId);
            }
            if (!params.issuerDid) {
                throw new Error('HID-SSI-SDK:: Error: params.issuerDid or params.issuerDidDocument is required to verify credential');
            }
            return Utils.assertDidDocumentResolved(yield resolve(params.issuerDid), params.issuerDid);
        });
    }
    static checkUrl(url) {
        // TODO: check if the url is a valid url
        if (url.charAt(url.length - 1) === '/') {
            return url;
        }
        else {
            return (url = url + '/');
        }
    }
    static _encodeMbKey(header, key) {
        const mbKey = new Uint8Array(header.length + key.length);
        mbKey.set(header);
        mbKey.set(key, header.length);
        return 'z' + encode(mbKey);
    }
    static _decodeMbKey(header, key) {
        let mbKey = new Uint8Array(key); //header + orginaley
        mbKey = mbKey.slice(header.length);
        return mbKey; //Buffer.from(mbKey).toString('base64');
    }
    static _decodeMbPubKey(header, key) {
        let mbKey = new Uint8Array(key); //header + orginaley
        mbKey = mbKey.slice(header.length);
        return 'z' + encode(mbKey); //Buffer.from(mbKey).toString('base64');
    }
    static _bufToMultibase(pubKeyBuf) {
        return 'z' + encode(pubKeyBuf);
    }
    static jsonToLdConvertor(json) {
        const ld = {};
        for (const key in json) {
            if (key === 'context') {
                ld['@' + key] = json[key];
            }
            else {
                ld[key] = json[key];
            }
        }
        return ld;
    }
    static ldToJsonConvertor(ld) {
        const json = {};
        for (const key in ld) {
            if (key === '@context') {
                json['context'] = ld[key];
            }
            else {
                json[key] = ld[key];
            }
        }
        return json;
    }
    // TODO: need to find a way to make it dynamic
    static getFee() {
        return 'auto';
    }
    static removeEmptyString(obj) {
        if (Array.isArray(obj)) {
            for (let i = obj.length - 1; i >= 0; i--) {
                if (obj[i] === '' || (typeof obj[i] === 'object' && Object.keys(obj[i]).length === 0)) {
                    obj.splice(i, 1);
                }
                else if (typeof obj[i] === 'object') {
                    this.removeEmptyString(obj[i]);
                }
            }
        }
        else if (typeof obj === 'object' && obj !== null) {
            for (const key in obj) {
                if (Object.prototype.hasOwnProperty.call(obj, key)) {
                    if (obj[key] === '') {
                        delete obj[key];
                    }
                    else if (Array.isArray(obj[key])) {
                        this.removeEmptyString(obj[key]);
                    }
                    else if (typeof obj[key] === 'object') {
                        this.removeEmptyString(obj[key]);
                    }
                }
            }
        }
        return obj;
    }
    static fetchFee(methodName, baseUrl) {
        return __awaiter(this, void 0, void 0, function* () {
            const url = constants.GAS_FEE_API_URL(baseUrl);
            const feeStructure = yield fetch(url);
            const fee = yield feeStructure.json();
            if (fee && fee[methodName]) {
                const amount = fee[methodName].amount;
                return amount;
            }
            else {
                throw new Error(`Fee not found for method: ${methodName}`);
            }
        });
    }
}
exports.default = Utils;
