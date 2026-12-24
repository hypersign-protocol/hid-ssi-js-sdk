"use strict";
/**
 * Copyright (c) 2023, Hypermine Pvt. Ltd.
 * All rights reserved.
 * Author: Hypermine Core Team
 */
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
const jcs_1 = require("jcs");
const vc_js_1 = __importDefault(require("vc-js"));
const jsonld_signatures_1 = __importDefault(require("jsonld-signatures"));
const did_1 = __importDefault(require("../did/did"));
const ed25519_signature_2020_1 = require("@digitalbazaar/ed25519-signature-2020");
const ed25519_verification_key_2020_1 = require("@digitalbazaar/ed25519-verification-key-2020");
const utils_1 = __importDefault(require("../utils"));
const vc_1 = __importDefault(require("../credential/vc"));
const { AuthenticationProofPurpose, AssertionProofPurpose } = jsonld_signatures_1.default.purposes;
const constants_1 = require("../constants");
const v1_1 = __importDefault(require("../../libs/w3cache/v1"));
const jsonld_signatures_2 = require("jsonld-signatures");
const ethereumeip712signature2021suite_1 = require("ethereumeip712signature2021suite");
const bjjVp_1 = __importDefault(require("./bjjVp"));
const documentLoader = jsonld_signatures_1.default.extendContextLoader(v1_1.default);
class HypersignVerifiablePresentation {
    constructor(params = {}) {
        const { namespace, nodeRpcEndpoint, nodeRestEndpoint } = params;
        this.namespace = namespace && namespace != '' ? namespace : '';
        const nodeRPCEp = nodeRpcEndpoint ? nodeRpcEndpoint : 'MAIN';
        const nodeRestEp = nodeRestEndpoint ? nodeRestEndpoint : '';
        const offlineConstuctorParams = { nodeRpcEndpoint: nodeRPCEp, nodeRestEndpoint: nodeRestEp };
        this.vc = new vc_1.default(offlineConstuctorParams);
        this.hsDid = new did_1.default(offlineConstuctorParams);
        this.id = '';
        this.type = [];
        this.verifiableCredential = [];
        this.holder = '';
        this.proof = {};
        this.bjjVp = new bjjVp_1.default(params);
    }
    _getId() {
        return __awaiter(this, void 0, void 0, function* () {
            const uuid = yield utils_1.default.getUUID();
            let id;
            if (this.namespace && this.namespace != '') {
                id = `${constants_1.VP.SCHEME}:${constants_1.VP.METHOD}:${this.namespace}:${uuid}`;
            }
            else {
                id = `${constants_1.VP.SCHEME}:${constants_1.VP.METHOD}:${uuid}`;
            }
            return id;
        });
    }
    /**
     * Generates a new presentation document
     * @params
     *  - params.verifiableCredentials: Array of Verifiable Credentials
     *  - params.holderDid            : DID of the subject
     * @returns {Promise<IVerifiableUnsignedPresentation>}
     */
    generate(params) {
        return __awaiter(this, void 0, void 0, function* () {
            const id = yield this._getId();
            const presentation = vc_js_1.default.createPresentation({
                verifiableCredential: params.verifiableCredentials,
                id: id,
                holder: params.holderDid,
            });
            return presentation;
        });
    }
    /**
     * Signs a new presentation document
     * @params
     *  - params.presentation         : Array of Verifiable Credentials
     *  - params.holderDid            : *Optional* DID of the subject
     *  - params.holderDidDocSigned   : *Optional* DID Doc of the subject
     *  - params.verificationMethodId : verificationMethodId of holder
     *  - params.privateKeyMultibase  : Private key associated with the verification method
     *  - params.challenge            : Any random challenge
     *  - params.domain               : Domain url
     * @returns {Promise<IVerifiablePresentation>}
     */
    sign(params) {
        return __awaiter(this, void 0, void 0, function* () {
            if (params.holderDid && params.holderDidDocSigned) {
                throw new Error('HID-SSI-SDK:: Either holderDid or holderDidDocSigned should be provided');
            }
            if (!params.privateKeyMultibase) {
                throw new Error('HID-SSI-SDK:: params.privateKeyMultibase is required for signing a presentation');
            }
            if (!params.presentation) {
                throw new Error('HID-SSI-SDK:: params.presentation is required for signing a presentation');
            }
            if (!params.challenge) {
                throw new Error('HID-SSI-SDK:: params.challenge is required for signing a presentation');
            }
            if (!params.verificationMethodId) {
                throw new Error('HID-SSI-SDK:: params.verificationMethodId is required for signing a presentation');
            }
            if (!this.hsDid) {
                throw new Error('HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized');
            }
            let resolvedDidDoc;
            if (params.holderDid) {
                resolvedDidDoc = yield this.hsDid.resolve({ did: params.holderDid });
            }
            else if (params.holderDidDocSigned) {
                resolvedDidDoc = {};
                resolvedDidDoc.didDocument = params.holderDidDocSigned;
            }
            else {
                throw new Error('HID-SSI-SDK:: params.holderDid or params.holderDidDocSigned is required for signing a presentation');
            }
            const { didDocument: signerDidDoc } = resolvedDidDoc;
            // TODO: take verification method from params
            const publicKeyId = params.verificationMethodId; // TODO: bad idea -  should not hardcode it.
            const publicKeyVerMethod = signerDidDoc['verificationMethod'].find((x) => x.id == publicKeyId);
            const keyPair = yield ed25519_verification_key_2020_1.Ed25519VerificationKey2020.from(Object.assign({ privateKeyMultibase: params.privateKeyMultibase }, publicKeyVerMethod));
            const suite = new ed25519_signature_2020_1.Ed25519Signature2020({
                verificationMethod: publicKeyId,
                key: keyPair,
            });
            const signedVP = yield vc_js_1.default.signPresentation({
                presentation: params.presentation,
                suite,
                challenge: params.challenge,
                documentLoader,
                domain: params.domain,
            });
            return signedVP;
        });
    }
    // https://github.com/digitalbazaar/vc-js/blob/44ca660f62ad3569f338eaaaecb11a7b09949bd2/lib/vc.js#L392
    /**
     * Verifies signed presentation document
     * @params
     *  - params.signedPresentation         : Signed presentation document
     *  - params.holderDid                  : DID of the subject
     *  - params.holderDidDocSigned         : DIDdocument of the subject
     *  - params.holderVerificationMethodId : verificationMethodId of holder
     *  - params.issuerDid                  : DID of the issuer
     *  - params.issuerDidDocuments         : (Optional) DID documents used instead of the chain lookup (e.g. for DIDs not registered on chain): the issuer's, and the controller's when issuerVerificationMethodId belongs to the issuer's controller
     *  - params.issuerVerificationMethodId : verificationMethodId of issuer
     *  - params.domain                     : Optional domain
     *  - params.challenge                  : Random challenge
     *  - params.credentialStatusCheck      : Check the status of the credentials on Hypersign blockchain, default is true (only an explicit false turns it off)
     * @returns {Promise<object>}
     */
    verify(params) {
        return __awaiter(this, void 0, void 0, function* () {
            if (params.holderDid && params.holderDidDocSigned) {
                throw new Error('HID-SSI-SDK:: Either holderDid or holderDidDocSigned should be provided');
            }
            if (!params.issuerDid) {
                throw new Error('HID-SSI-SDK:: params.issuerDid is required for verifying a presentation');
            }
            if (!params.challenge) {
                throw new Error('HID-SSI-SDK:: params.challenge is required for verifying a presentation');
            }
            if (!params.holderVerificationMethodId) {
                throw new Error('HID-SSI-SDK:: params.holderVerificationMethodId is required for verifying a presentation');
            }
            if (!params.issuerVerificationMethodId) {
                throw new Error('HID-SSI-SDK:: params.issuerVerificationMethodId is required for verifying a presentation');
            }
            if (!this.vc || !this.hsDid) {
                throw new Error('HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized');
            }
            if (!params.signedPresentation.proof) {
                throw new Error('HID-SSI-SDK:: params.signedPresentation must be signed');
            }
            ///---------------------------------------
            /// Holder
            let resolvedDidDoc;
            if (params.holderDid) {
                resolvedDidDoc = yield this.hsDid.resolve({ did: params.holderDid });
            }
            else if (params.holderDidDocSigned) {
                resolvedDidDoc = {};
                resolvedDidDoc.didDocument = params.holderDidDocSigned;
            }
            else {
                throw new Error('Either holderDid or holderDidDocSigned should be provided');
            }
            const { didDocument: holderDID } = resolvedDidDoc;
            const holderDidDoc = utils_1.default.assertDidDocumentResolved(holderDID, params.holderDid || (holderDID === null || holderDID === void 0 ? void 0 : holderDID.id), 'holder');
            const holderPublicKeyId = params.holderVerificationMethodId;
            const holderPublicKeyVerMethod = utils_1.default.findVerificationMethod(holderDidDoc, holderPublicKeyId, 'holder');
            const holderController = {
                '@context': constants_1.DID.CONTROLLER_CONTEXT,
                id: holderDidDoc.id,
                authentication: holderDidDoc.authentication,
            };
            // TODO:  need to use domainname.
            const presentationPurpose = new AuthenticationProofPurpose({
                controller: holderController,
                challenge: params.challenge,
                domain: params.domain,
            });
            const keyPair = yield ed25519_verification_key_2020_1.Ed25519VerificationKey2020.from(Object.assign({ privateKeyMultibase: '' }, holderPublicKeyVerMethod));
            const vpSuite_holder = new ed25519_signature_2020_1.Ed25519Signature2020({
                verificationMethod: holderPublicKeyId,
                key: keyPair,
            });
            ///---------------------------------------
            /// Issuer
            // A DID document in params.issuerDidDocuments is used instead of the chain lookup for the DID it belongs to.
            const hsDid = this.hsDid;
            const resolveOnChain = (did) => __awaiter(this, void 0, void 0, function* () { return (yield hsDid.resolve({ did })).didDocument; });
            const issuerDidDoc = yield utils_1.default.getDidDocument(params.issuerDid, params.issuerDidDocuments, resolveOnChain);
            // A DID document without a controller is controlled by its own DID only.
            const controllerProperty = issuerDidDoc.controller;
            const issuerDidDocController = (Array.isArray(controllerProperty)
                ? controllerProperty
                : controllerProperty
                    ? [controllerProperty]
                    : [issuerDidDoc.id]);
            const issuerDidDocControllerVerificationMethod = params.issuerVerificationMethodId.split('#')[0];
            if (!issuerDidDocController.includes(issuerDidDocControllerVerificationMethod)) {
                throw new Error(issuerDidDocControllerVerificationMethod + ' is not a controller of ' + params.issuerDid);
            }
            const issuerPublicKeyId = params.issuerVerificationMethodId;
            let issuerPublicKeyVerMethod = issuerDidDoc.verificationMethod.find((x) => x.id == issuerPublicKeyId);
            if (issuerPublicKeyVerMethod === null || issuerPublicKeyVerMethod === undefined) {
                // The method belongs to the issuer's controller: take it from the controller's DID document.
                const controllerDidDoc = yield utils_1.default.getDidDocument(issuerDidDocControllerVerificationMethod, params.issuerDidDocuments, resolveOnChain, 'controller');
                issuerPublicKeyVerMethod = utils_1.default.findVerificationMethod(controllerDidDoc, issuerPublicKeyId, 'controller');
            }
            const issuerController = {
                '@context': constants_1.DID.CONTROLLER_CONTEXT,
                id: issuerDidDoc.id,
                assertionMethod: issuerDidDoc.assertionMethod,
            };
            const purpose = new AssertionProofPurpose({
                controller: issuerController,
            });
            const issuerKeyPair = yield ed25519_verification_key_2020_1.Ed25519VerificationKey2020.from(Object.assign({ privateKeyMultibase: '' }, issuerPublicKeyVerMethod));
            const vcSuite_issuer = new ed25519_signature_2020_1.Ed25519Signature2020({
                verificationMethod: issuerPublicKeyId,
                key: issuerKeyPair,
            });
            /* eslint-disable */
            const that = this;
            /* eslint-enable */
            const result = yield vc_js_1.default.verify({
                presentation: params.signedPresentation,
                presentationPurpose,
                purpose,
                suite: [vpSuite_holder, vcSuite_issuer],
                documentLoader,
                unsignedPresentation: false,
                // vc-js requires a checkStatus function for credentials that have a credentialStatus, so when the check is
                // turned off this one reports the status as verified without looking it up.
                checkStatus: function (options) {
                    return __awaiter(this, void 0, void 0, function* () {
                        if (params.credentialStatusCheck === false) {
                            return { verified: true };
                        }
                        return yield that.vc.checkCredentialStatus({
                            credentialId: options.credential.id,
                            credential: options.credential,
                        });
                    });
                },
            });
            return result;
        });
    }
    /**
     * Sign a new presentation document generated using wallet
     * @param
     * - params.presentation            : Array of Verifiable Credentials
     * - params.holderDid               : *Optional* DID of the subject
     * - params.verificationMethodId    : verificationMethodId of holder
     * - params.web3obj                 : Web3 object
     * - params.domain                  : *Optional* Domain url
     * - params.challenge               : *Optional* Any rando challenge
     * @returns {Promise<IVerifiablePresentation>}
     */
    signByClientSpec(params) {
        return __awaiter(this, void 0, void 0, function* () {
            if (!params.holderDid) {
                throw new Error('HID-SSI-SDK:: params.holderDid is required to sign a presentation');
            }
            if (!params.presentation) {
                throw new Error('HID-SSI-SDK:: params.presentation is required for signing a presentation');
            }
            if (!params.challenge) {
                throw new Error('HID-SSI-SDK:: params.challenge is required for signing a presentation');
            }
            if (!params.verificationMethodId) {
                throw new Error('HID-SSI-SDK:: params.verificationMethodId is required for signing a presentation');
            }
            if (!params.web3Obj || Object.keys(params.web3Obj).length === 0) {
                throw new Error('HID-SSI-SDK:: Error: params.web3Obj is required to sign a presentation');
            }
            if (!this.hsDid) {
                throw new Error('HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized');
            }
            let resolvedDidDoc;
            if (params.holderDid) {
                resolvedDidDoc = yield this.hsDid.resolve({ did: params.holderDid });
            }
            else {
                throw new Error('holderDid should be provided');
            }
            const vcs = [];
            params.presentation.verifiableCredential.forEach((vc) => {
                return vcs.push(jcs_1.JCS.cannonicalize(vc));
            });
            // params.presentation.verifiableCredential = Array<string>();
            // params.presentation.verifiableCredential = vcs;
            const EthereumEip712Signature2021obj = new ethereumeip712signature2021suite_1.EthereumEip712Signature2021({}, params.web3Obj);
            const proof = yield EthereumEip712Signature2021obj.createProof({
                document: params.presentation,
                purpose: new jsonld_signatures_2.purposes.AuthenticationProofPurpose({
                    challenge: params.challenge,
                    domain: params.domain,
                    controller: {
                        '@context': constants_1.DID.CONTROLLER_CONTEXT,
                        id: resolvedDidDoc.didDocument.id,
                        authentication: resolvedDidDoc.didDocument.authentication,
                    },
                }),
                verificationMethod: params.verificationMethodId,
                date: new Date().toISOString(),
                documentLoader,
                domain: params.domain ? { name: params.domain } : undefined,
            });
            params.presentation.proof = proof;
            const signedVP = params.presentation;
            return signedVP;
        });
    }
    /**
     * Verifies signed presentation document
     * @param
     * - params.signedPresentation          : Signed presentation document
     * - params.challenge                   : *Optional* Random challenge
     * - params.domain                      : *Optional* domain url
     * - params.issuerDid                   : Did of the issuer
     * - params.holderDid                   : *Optional* Did of the subject
     * - params.holderDidDocSigned          : *Optional* DidDocument of the subject
     * - params.holderVerificationMethodId  : verificationMethodId of holder
     * - params.issuerVerificationMethodId  : verificationMethodId of issuer
     * - params.web3obj                     : Web3 object
     * @returns {Promise<{object}>}
     */
    verifyByClientSpec(params) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                if (params.holderDid && params.holderDidDocSigned) {
                    throw new Error('HID-SSI-SDK:: Either holderDid or holderDidDocSigned should be provided');
                }
                if (!params.issuerDid) {
                    throw new Error('HID-SSI-SDK:: params.issuerDid is required for verifying a presentation');
                }
                if (!params.challenge) {
                    throw new Error('HID-SSI-SDK:: params.challenge is required for verifying a presentation');
                }
                if (!params.holderVerificationMethodId) {
                    throw new Error('HID-SSI-SDK:: params.holderVerificationMethodId is required for verifying a presentation');
                }
                if (!params.issuerVerificationMethodId) {
                    throw new Error('HID-SSI-SDK:: params.issuerVerificationMethodId is required for verifying a presentation');
                }
                if (!this.vc || !this.hsDid) {
                    throw new Error('HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized');
                }
                if (!params.signedPresentation.proof) {
                    throw new Error('HID-SSI-SDK:: params.signedPresentation must be signed');
                }
                // Holder DID
                let resolvedDidDoc;
                if (params.holderDid) {
                    resolvedDidDoc = yield this.hsDid.resolve({ did: params.holderDid });
                }
                else if (params.holderDidDocSigned) {
                    resolvedDidDoc = {};
                    resolvedDidDoc.didDocument = params.holderDidDocSigned;
                }
                else {
                    throw new Error('Either holderDid or holderDidDocSigned should be provided');
                }
                // Issuer DID
                const { didDocument: issuerDID } = yield this.hsDid.resolve({ did: params.issuerDid });
                if (issuerDID === null || issuerDID === undefined) {
                    throw new Error('Issuer DID is not registered');
                }
                const publicKeyId = params.issuerVerificationMethodId;
                const issuerDidDoc = issuerDID;
                const publicKeyVerMethod = issuerDidDoc.verificationMethod.find((x) => x.id == publicKeyId);
                const assertionController = {
                    '@context': ['DID.CONTROLLER_CONTEXT'],
                    id: issuerDidDoc.id,
                    assertionMethod: issuerDidDoc.assertionMethod,
                };
                const keyPair = yield ed25519_verification_key_2020_1.Ed25519VerificationKey2020.from(Object.assign({ privateKeyMultibase: '' }, publicKeyVerMethod));
                const suite = new ed25519_signature_2020_1.Ed25519Signature2020({
                    verificationMethod: publicKeyId,
                    key: keyPair,
                });
                const EthereumEip712Signature2021obj = new ethereumeip712signature2021suite_1.EthereumEip712Signature2021({}, params.web3Obj);
                /* eslint-disable */
                const that = this;
                const checkStatus = function (options) {
                    return __awaiter(this, void 0, void 0, function* () {
                        return yield that.vc.checkCredentialStatus({
                            credentialId: options.credential.id,
                            credential: options.credential,
                        });
                    });
                };
                let finalResult = {
                    verified: false,
                    credentialResults: Array(),
                    presentationResult: {},
                    error: null,
                };
                switch (params.signedPresentation.proof['type']) {
                    case 'EthereumEip712Signature2021': {
                        const res = Array();
                        const VCs = params.signedPresentation.verifiableCredential;
                        for (let i = 0; i < VCs.length; i++) {
                            const result = yield vc_js_1.default.verifyCredential({
                                credential: JSON.parse(VCs[i]),
                                controller: assertionController,
                                suite,
                                documentLoader,
                                checkStatus,
                            });
                            res.push(result);
                        }
                        const proof = params.signedPresentation.proof;
                        const document = Object.assign({}, params.signedPresentation);
                        delete document.proof;
                        const verificaitonResult = yield EthereumEip712Signature2021obj.verifyProof({
                            document,
                            domain: params.domain ? { name: params.domain } : undefined,
                            proof,
                            types: params.signedPresentation.proof['eip712'].types,
                            purpose: new AuthenticationProofPurpose({
                                challenge: params.challenge,
                                domain: params.domain,
                                controller: {
                                    '@context': 'DID.CONTROLLER_CONTEXT',
                                    id: resolvedDidDoc.didDocument.id,
                                    authentication: resolvedDidDoc.didDocument.authentication,
                                },
                            }),
                            documentLoader,
                        });
                        if (!verificaitonResult.verified) {
                            throw verificaitonResult.error;
                        }
                        finalResult = {
                            verified: true,
                            credentialResults: res,
                            presentationResult: verificaitonResult,
                            error: null,
                        };
                        break;
                    }
                    case 'Ed25519Signature2020': {
                        throw new Error('HID-SSI-SDK:: Error: Ed25519Signature2020 is not supported yet');
                        break;
                    }
                    default: {
                        throw new Error('HID-SSI-SDK:: Error: Invalid proof type');
                    }
                }
                return finalResult;
            }
            catch (error) {
                return {
                    verified: false,
                    credentialResults: Array(),
                    presentationResult: {},
                    error: error,
                };
            }
        });
    }
}
exports.default = HypersignVerifiablePresentation;
