/**
 * Copyright (c) 2023, Hypermine Pvt. Ltd.
 * All rights reserved.
 * Author: Hypermine Core Team
 */

import { JCS } from 'jcs';
import vc from 'vc-js';
import jsonSigs from 'jsonld-signatures';
import HypersignDID from '../did/did';
import { DidDocument as Did, VerificationMethod } from '../../libs/generated/ssi/did';
import { Ed25519Signature2020 } from '@digitalbazaar/ed25519-signature-2020';
import { Ed25519VerificationKey2020 } from '@digitalbazaar/ed25519-verification-key-2020';
import Utils from '../utils';
import HypersignVerifiableCredential from '../credential/vc';
import { IVerifiableCredential } from '../credential/ICredential';
const { AuthenticationProofPurpose, AssertionProofPurpose } = jsonSigs.purposes;
import { VP, DID } from '../constants';
import { IPresentationMethods, IVerifiablePresentation, IVerifiableUnsignedPresentation } from './IPresentation';
import customLoader from '../../libs/w3cache/v1';
import { purposes } from 'jsonld-signatures';
import { EthereumEip712Signature2021 } from 'ethereumeip712signature2021suite';
import HyperSignBJJVP from './bjjVp';

const documentLoader = jsonSigs.extendContextLoader(customLoader);

export default class HypersignVerifiablePresentation implements IPresentationMethods, IVerifiablePresentation {
  private hsDid: HypersignDID | null;
  private vc: HypersignVerifiableCredential;
  public bjjVp: HyperSignBJJVP;
  id: string;
  type: Array<string>;
  verifiableCredential: Array<IVerifiableCredential>;
  holder: string;
  proof: object;
  namespace: string;
  constructor(
    params: {
      namespace?: string;
      nodeRpcEndpoint?: string;
      nodeRestEndpoint?: string;
    } = {}
  ) {
    const { namespace, nodeRpcEndpoint, nodeRestEndpoint } = params;

    this.namespace = namespace && namespace != '' ? namespace : '';
    const nodeRPCEp = nodeRpcEndpoint ? nodeRpcEndpoint : 'MAIN';
    const nodeRestEp = nodeRestEndpoint ? nodeRestEndpoint : '';
    const offlineConstuctorParams = { nodeRpcEndpoint: nodeRPCEp, nodeRestEndpoint: nodeRestEp };
    this.vc = new HypersignVerifiableCredential(offlineConstuctorParams);
    this.hsDid = new HypersignDID(offlineConstuctorParams);

    this.id = '';
    this.type = [];
    this.verifiableCredential = [];
    this.holder = '';
    this.proof = {};
    this.bjjVp = new HyperSignBJJVP(params);
  }

  private async _getId(): Promise<string> {
    const uuid = await Utils.getUUID();
    let id;
    if (this.namespace && this.namespace != '') {
      id = `${VP.SCHEME}:${VP.METHOD}:${this.namespace}:${uuid}`;
    } else {
      id = `${VP.SCHEME}:${VP.METHOD}:${uuid}`;
    }
    return id;
  }

  /**
   * Generates a new presentation document
   * @params
   *  - params.verifiableCredentials: Array of Verifiable Credentials
   *  - params.holderDid            : DID of the subject
   * @returns {Promise<IVerifiableUnsignedPresentation>}
   */
  async generate(params: {
    verifiableCredentials: Array<IVerifiableCredential>;
    holderDid: string;
  }): Promise<IVerifiableUnsignedPresentation> {
    const id = await this._getId();
    const presentation = vc.createPresentation({
      verifiableCredential: params.verifiableCredentials,
      id: id,
      holder: params.holderDid,
    });
    return presentation;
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
  async sign(params: {
    presentation: IVerifiablePresentation;
    holderDid?: string;
    holderDidDocSigned?: JSON;
    verificationMethodId: string;
    privateKeyMultibase: string;
    challenge: string;
    domain?: string;
  }): Promise<IVerifiablePresentation> {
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
      throw new Error(
        'HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized'
      );
    }

    let resolvedDidDoc;
    if (params.holderDid) {
      resolvedDidDoc = await this.hsDid.resolve({ did: params.holderDid });
    } else if (params.holderDidDocSigned) {
      resolvedDidDoc = {};
      resolvedDidDoc.didDocument = params.holderDidDocSigned;
    } else {
      throw new Error(
        'HID-SSI-SDK:: params.holderDid or params.holderDidDocSigned is required for signing a presentation'
      );
    }
    const { didDocument: signerDidDoc } = resolvedDidDoc;

    // TODO: take verification method from params
    const publicKeyId = params.verificationMethodId; // TODO: bad idea -  should not hardcode it.
    const publicKeyVerMethod: VerificationMethod = signerDidDoc['verificationMethod'].find(
      (x) => x.id == publicKeyId
    ) as VerificationMethod;

    const keyPair = await Ed25519VerificationKey2020.from({
      privateKeyMultibase: params.privateKeyMultibase,
      ...publicKeyVerMethod,
    });

    const suite = new Ed25519Signature2020({
      verificationMethod: publicKeyId,
      key: keyPair,
    });

    const signedVP = await vc.signPresentation({
      presentation: params.presentation,
      suite,
      challenge: params.challenge,
      documentLoader,
      domain: params.domain,
    });

    return signedVP;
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
  async verify(params: {
    signedPresentation: IVerifiablePresentation;
    challenge: string;
    domain?: string;
    issuerDid: string;
    holderDid?: string;
    holderDidDocSigned?: JSON;
    holderVerificationMethodId: string; // verificationMethodId of holder for authentication
    issuerVerificationMethodId: string; // verificationMethodId of issuer for assertion
    issuerDidDocuments?: Array<Did>;
    credentialStatusCheck?: boolean;
  }): Promise<object> {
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
      throw new Error(
        'HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized'
      );
    }

    if (!params.signedPresentation.proof) {
      throw new Error('HID-SSI-SDK:: params.signedPresentation must be signed');
    }

    ///---------------------------------------
    /// Holder
    let resolvedDidDoc;
    if (params.holderDid) {
      resolvedDidDoc = await this.hsDid.resolve({ did: params.holderDid });
    } else if (params.holderDidDocSigned) {
      resolvedDidDoc = {};
      resolvedDidDoc.didDocument = params.holderDidDocSigned;
    } else {
      throw new Error('Either holderDid or holderDidDocSigned should be provided');
    }
    const { didDocument: holderDID } = resolvedDidDoc;

    const holderDidDoc: Did = Utils.assertDidDocumentResolved(holderDID, params.holderDid || holderDID?.id, 'holder');
    const holderPublicKeyId = params.holderVerificationMethodId;

    const holderPublicKeyVerMethod: VerificationMethod = Utils.findVerificationMethod(
      holderDidDoc,
      holderPublicKeyId,
      'holder'
    );

    const holderController = {
      '@context': DID.CONTROLLER_CONTEXT,
      id: holderDidDoc.id,
      authentication: holderDidDoc.authentication,
    };

    // TODO:  need to use domainname.
    const presentationPurpose = new AuthenticationProofPurpose({
      controller: holderController,
      challenge: params.challenge,
      domain: params.domain,
    });

    const keyPair = await Ed25519VerificationKey2020.from({
      privateKeyMultibase: '',
      ...holderPublicKeyVerMethod,
    });

    const vpSuite_holder = new Ed25519Signature2020({
      verificationMethod: holderPublicKeyId,
      key: keyPair,
    });

    ///---------------------------------------
    /// Issuer
    // A DID document in params.issuerDidDocuments is used instead of the chain lookup for the DID it belongs to.
    const hsDid = this.hsDid as HypersignDID;
    const resolveOnChain = async (did: string) => (await hsDid.resolve({ did })).didDocument;
    const issuerDidDoc: Did = await Utils.getDidDocument(params.issuerDid, params.issuerDidDocuments, resolveOnChain);
    // A DID document without a controller is controlled by its own DID only.
    const controllerProperty = issuerDidDoc.controller as unknown;
    const issuerDidDocController = (
      Array.isArray(controllerProperty)
        ? controllerProperty
        : controllerProperty
        ? [controllerProperty]
        : [issuerDidDoc.id]
    ) as string[];
    const issuerDidDocControllerVerificationMethod = params.issuerVerificationMethodId.split('#')[0];

    if (!issuerDidDocController.includes(issuerDidDocControllerVerificationMethod)) {
      throw new Error(issuerDidDocControllerVerificationMethod + ' is not a controller of ' + params.issuerDid);
    }

    const issuerPublicKeyId = params.issuerVerificationMethodId;

    let issuerPublicKeyVerMethod: VerificationMethod = (issuerDidDoc.verificationMethod as VerificationMethod[]).find(
      (x) => x.id == issuerPublicKeyId
    ) as VerificationMethod;

    if (issuerPublicKeyVerMethod === null || issuerPublicKeyVerMethod === undefined) {
      // The method belongs to the issuer's controller: take it from the controller's DID document.
      const controllerDidDoc: Did = await Utils.getDidDocument(
        issuerDidDocControllerVerificationMethod,
        params.issuerDidDocuments,
        resolveOnChain,
        'controller'
      );
      issuerPublicKeyVerMethod = Utils.findVerificationMethod(controllerDidDoc, issuerPublicKeyId, 'controller');
    }

    const issuerController = {
      '@context': DID.CONTROLLER_CONTEXT,
      id: issuerDidDoc.id,
      assertionMethod: issuerDidDoc.assertionMethod,
    };

    const purpose = new AssertionProofPurpose({
      controller: issuerController,
    });

    const issuerKeyPair = await Ed25519VerificationKey2020.from({
      privateKeyMultibase: '',
      ...issuerPublicKeyVerMethod,
    });

    const vcSuite_issuer = new Ed25519Signature2020({
      verificationMethod: issuerPublicKeyId,
      key: issuerKeyPair,
    });

    /* eslint-disable */
    const that = this;
    /* eslint-enable */
    const result = await vc.verify({
      presentation: params.signedPresentation,
      presentationPurpose,
      purpose,
      suite: [vpSuite_holder, vcSuite_issuer],
      documentLoader,
      unsignedPresentation: false,
      // vc-js requires a checkStatus function for credentials that have a credentialStatus, so when the check is
      // turned off this one reports the status as verified without looking it up.
      checkStatus: async function (options) {
        if (params.credentialStatusCheck === false) {
          return { verified: true };
        }
        return await that.vc.checkCredentialStatus({
          credentialId: options.credential.id,
          credential: options.credential,
        });
      },
    });

    return result;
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
  async signByClientSpec(params: {
    presentation: IVerifiablePresentation;
    holderDid?: string;
    verificationMethodId: string;
    web3Obj;
    domain?: string;
    challenge: string;
  }): Promise<IVerifiablePresentation> {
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
      throw new Error(
        'HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized'
      );
    }
    let resolvedDidDoc;
    if (params.holderDid) {
      resolvedDidDoc = await this.hsDid.resolve({ did: params.holderDid });
    } else {
      throw new Error('holderDid should be provided');
    }
    const vcs: Array<string> = [];
    params.presentation.verifiableCredential.forEach((vc) => {
      return vcs.push(JCS.cannonicalize(vc));
    });
    // params.presentation.verifiableCredential = Array<string>();
    // params.presentation.verifiableCredential = vcs;
    const EthereumEip712Signature2021obj = new EthereumEip712Signature2021({}, params.web3Obj);
    const proof = await EthereumEip712Signature2021obj.createProof({
      document: params.presentation,
      purpose: new purposes.AuthenticationProofPurpose({
        challenge: params.challenge,
        domain: params.domain,
        controller: {
          '@context': DID.CONTROLLER_CONTEXT,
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

  async verifyByClientSpec(params: {
    signedPresentation: IVerifiablePresentation;
    challenge?: string;
    domain?: string;
    issuerDid: string;
    holderDid?: string;
    holderDidDocSigned?: JSON;
    holderVerificationMethodId: string; // verificationMethodId of holder for authentication
    issuerVerificationMethodId: string;
    web3Obj;
  }) {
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
        throw new Error(
          'HID-SSI-SDK:: Error: HypersignVerifiableCredential class is not instantiated with Offlinesigner or have not been initilized'
        );
      }

      if (!params.signedPresentation.proof) {
        throw new Error('HID-SSI-SDK:: params.signedPresentation must be signed');
      }

      // Holder DID
      let resolvedDidDoc;
      if (params.holderDid) {
        resolvedDidDoc = await this.hsDid.resolve({ did: params.holderDid });
      } else if (params.holderDidDocSigned) {
        resolvedDidDoc = {};
        resolvedDidDoc.didDocument = params.holderDidDocSigned;
      } else {
        throw new Error('Either holderDid or holderDidDocSigned should be provided');
      }

      // Issuer DID

      const { didDocument: issuerDID } = await this.hsDid.resolve({ did: params.issuerDid });
      if (issuerDID === null || issuerDID === undefined) {
        throw new Error('Issuer DID is not registered');
      }
      const publicKeyId = params.issuerVerificationMethodId;
      const issuerDidDoc: Did = issuerDID as Did;

      const publicKeyVerMethod: VerificationMethod = (issuerDidDoc.verificationMethod as VerificationMethod[]).find(
        (x) => x.id == publicKeyId
      ) as VerificationMethod;

      const assertionController = {
        '@context': ['DID.CONTROLLER_CONTEXT'],
        id: issuerDidDoc.id,
        assertionMethod: issuerDidDoc.assertionMethod,
      };

      const keyPair = await Ed25519VerificationKey2020.from({
        privateKeyMultibase: '',
        ...publicKeyVerMethod,
      });

      const suite = new Ed25519Signature2020({
        verificationMethod: publicKeyId,
        key: keyPair,
      });

      const EthereumEip712Signature2021obj = new EthereumEip712Signature2021({}, params.web3Obj);
      /* eslint-disable */
      const that = this;
      const checkStatus = async function (options) {
        return await that.vc.checkCredentialStatus({
          credentialId: options.credential.id,
          credential: options.credential,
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
          const VCs: Array<any> = params.signedPresentation.verifiableCredential;
          for (let i = 0; i < VCs.length; i++) {
            const result = await vc.verifyCredential({
              credential: JSON.parse(VCs[i]),
              controller: assertionController,
              suite,
              documentLoader,
              checkStatus,
            });
            res.push(result);
          }

          const proof = params.signedPresentation.proof;
          const document: any = {
            ...params.signedPresentation,
          };
          delete document.proof;

          const verificaitonResult = await EthereumEip712Signature2021obj.verifyProof({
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
    } catch (error) {
      return {
        verified: false,
        credentialResults: Array(),
        presentationResult: {},
        error: error,
      };
    }
  }
}
