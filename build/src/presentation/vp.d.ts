/**
 * Copyright (c) 2023, Hypermine Pvt. Ltd.
 * All rights reserved.
 * Author: Hypermine Core Team
 */
import { DidDocument as Did } from '../../libs/generated/ssi/did';
import { IVerifiableCredential } from '../credential/ICredential';
import { IPresentationMethods, IVerifiablePresentation, IVerifiableUnsignedPresentation } from './IPresentation';
import HyperSignBJJVP from './bjjVp';
export default class HypersignVerifiablePresentation implements IPresentationMethods, IVerifiablePresentation {
    private hsDid;
    private vc;
    bjjVp: HyperSignBJJVP;
    id: string;
    type: Array<string>;
    verifiableCredential: Array<IVerifiableCredential>;
    holder: string;
    proof: object;
    namespace: string;
    constructor(params?: {
        namespace?: string;
        nodeRpcEndpoint?: string;
        nodeRestEndpoint?: string;
    });
    private _getId;
    /**
     * Generates a new presentation document
     * @params
     *  - params.verifiableCredentials: Array of Verifiable Credentials
     *  - params.holderDid            : DID of the subject
     * @returns {Promise<IVerifiableUnsignedPresentation>}
     */
    generate(params: {
        verifiableCredentials: Array<IVerifiableCredential>;
        holderDid: string;
    }): Promise<IVerifiableUnsignedPresentation>;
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
    sign(params: {
        presentation: IVerifiablePresentation;
        holderDid?: string;
        holderDidDocSigned?: JSON;
        verificationMethodId: string;
        privateKeyMultibase: string;
        challenge: string;
        domain?: string;
    }): Promise<IVerifiablePresentation>;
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
    verify(params: {
        signedPresentation: IVerifiablePresentation;
        challenge: string;
        domain?: string;
        issuerDid: string;
        holderDid?: string;
        holderDidDocSigned?: JSON;
        holderVerificationMethodId: string;
        issuerVerificationMethodId: string;
        issuerDidDocuments?: Array<Did>;
        credentialStatusCheck?: boolean;
    }): Promise<object>;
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
    signByClientSpec(params: {
        presentation: IVerifiablePresentation;
        holderDid?: string;
        verificationMethodId: string;
        web3Obj: any;
        domain?: string;
        challenge: string;
    }): Promise<IVerifiablePresentation>;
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
    verifyByClientSpec(params: {
        signedPresentation: IVerifiablePresentation;
        challenge?: string;
        domain?: string;
        issuerDid: string;
        holderDid?: string;
        holderDidDocSigned?: JSON;
        holderVerificationMethodId: string;
        issuerVerificationMethodId: string;
        web3Obj: any;
    }): Promise<{
        verified: boolean;
        credentialResults: any[];
        presentationResult: {};
        error: unknown;
    }>;
}
//# sourceMappingURL=vp.d.ts.map