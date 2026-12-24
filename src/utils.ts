import { DidDocument as Did, VerificationMethod } from '../libs/generated/ssi/did';
import * as constants from './constants';
const { encode, decode } = require('base58-universal');
import { Ed25519VerificationKey2020 } from '@digitalbazaar/ed25519-verification-key-2020';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Merklizer } = require('@iden3/js-jsonld-merklization');

export default class Utils {
  public static async getUUID(): Promise<string> {
    const edKeyPair = await Ed25519VerificationKey2020.generate();
    const exportedKp = await edKeyPair.export({ publicKey: true });
    return exportedKp.publicKeyMultibase;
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
  public static toMerklizableCredential<T extends { issuer?: unknown }>(credential: T): T {
    const issuerId = Utils.getIssuerId(credential.issuer);
    if (!issuerId) {
      return credential;
    }
    return { ...credential, issuer: { '@value': issuerId } };
  }

  /**
   * Returns the DID of a credential issuer, whether `issuer` is a string or an object with an `id`.
   */
  public static getIssuerId(issuer: unknown): string | undefined {
    if (typeof issuer === 'string') {
      return issuer;
    }
    if (issuer && typeof issuer === 'object') {
      return (issuer as { id?: string }).id;
    }
    return undefined;
  }

  /**
   * Computes the credential merkle root hash registered on chain (credentialMerkleRootHash): the hex encoded
   * root of the iden3 JSON-LD merkle tree of the credential without its proof.
   * issue() and the status check at verification time both use this, so they always hash the same document.
   */
  public static async computeCredentialMerkleRootHash(credential: object, documentLoader: unknown): Promise<string> {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { proof, ...unsignedCredential } = credential as { proof?: unknown; issuer?: unknown };
    const merklized = await Merklizer.merklizeJSONLD(
      JSON.stringify(Utils.toMerklizableCredential(unsignedCredential)),
      { documentLoader }
    );
    const root = await merklized.mt.root();
    return Buffer.from(root.bytes).toString('hex');
  }

  /**
   * Checks that a credential status registered on chain really belongs to the given credential.
   * The chain looks credential statuses up by credential id only, and anyone with a DID can register a status
   * for an id that is not registered yet. So the status must name the credential's issuer (the chain only
   * accepts a status signed by its issuer) and carry the merkle root hash of exactly this credential.
   */
  public static async verifyCredentialStatusBinding(
    credential: { id?: string; issuer?: unknown },
    credentialStatusDocument: { id?: string; issuer?: string; credentialMerkleRootHash?: string } | undefined,
    documentLoader: unknown
  ): Promise<{ verified: boolean; error?: string }> {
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
    let credentialMerkleRootHash: string;
    try {
      credentialMerkleRootHash = await Utils.computeCredentialMerkleRootHash(credential, documentLoader);
    } catch (e) {
      return { verified: false, error: 'could not compute the credential merkle root hash: ' + (e as Error).message };
    }
    if (credentialMerkleRootHash !== credentialStatusDocument.credentialMerkleRootHash) {
      return {
        verified: false,
        error:
          'credential merkle root hash does not match the one registered on chain: the credential was not attested by its issuer',
      };
    }
    return { verified: true };
  }

  /**
   * Throws a clear error when `didDocument` is not a usable DID document. Resolving a DID that is not registered on
   * chain gives an empty document, which would otherwise fail later with "cannot read properties of undefined".
   */
  public static assertDidDocumentResolved(didDocument: unknown, did: string | undefined, role = 'issuer'): Did {
    const doc = didDocument as Did | undefined | null;
    if (!doc || !Array.isArray(doc.verificationMethod)) {
      throw new Error(
        `HID-SSI-SDK:: Error: ${role} DID ${did} could not be resolved: no DID document with a verificationMethod was found on chain or given`
      );
    }
    return doc;
  }

  /**
   * Returns the verification method `verificationMethodId` of `didDocument`, or throws a clear error.
   */
  public static findVerificationMethod(
    didDocument: Did,
    verificationMethodId: string,
    role = 'issuer'
  ): VerificationMethod {
    const verificationMethod = (didDocument.verificationMethod || []).find((x) => x.id == verificationMethodId);
    if (!verificationMethod) {
      throw new Error(
        `HID-SSI-SDK:: Error: verification method ${verificationMethodId} not found in ${role} DID document ${didDocument.id}`
      );
    }
    return verificationMethod;
  }

  /**
   * Returns the DID document of `did`: the one with that id in `didDocuments` (supplied by the caller, e.g. for a DID
   * that is not registered on chain) if there is one, otherwise the one `resolve` finds on chain.
   */
  public static async getDidDocument(
    did: string,
    didDocuments: Array<Did> | undefined,
    resolve: (did: string) => Promise<unknown>,
    role = 'issuer'
  ): Promise<Did> {
    const given = (didDocuments || []).find((doc) => doc && doc.id === did);
    return Utils.assertDidDocumentResolved(given || (await resolve(did)), did, role);
  }

  /**
   * Returns the issuer DID document to verify a credential with. A given `issuerDidDocument` is used instead of the
   * chain lookup; its id must then be `issuerDid` when that is given too, else the credential's issuer.
   */
  public static async getIssuerDidDocumentForVerify(
    params: { credential: { issuer?: unknown }; issuerDid?: string; issuerDidDocument?: Did },
    resolve: (did: string) => Promise<unknown>
  ): Promise<Did> {
    if (params.issuerDidDocument) {
      const expectedId = params.issuerDid || Utils.getIssuerId(params.credential.issuer);
      if (params.issuerDidDocument.id !== expectedId) {
        throw new Error(
          `HID-SSI-SDK:: Error: params.issuerDidDocument.id ${params.issuerDidDocument.id} does not match ` +
            `${params.issuerDid ? 'params.issuerDid' : 'the credential issuer'} ${expectedId}`
        );
      }
      return Utils.assertDidDocumentResolved(params.issuerDidDocument, expectedId);
    }
    if (!params.issuerDid) {
      throw new Error('HID-SSI-SDK:: Error: params.issuerDid or params.issuerDidDocument is required to verify credential');
    }
    return Utils.assertDidDocumentResolved(await resolve(params.issuerDid), params.issuerDid);
  }

  public static checkUrl(url: string) {
    // TODO: check if the url is a valid url
    if (url.charAt(url.length - 1) === '/') {
      return url;
    } else {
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

  public static _bufToMultibase(pubKeyBuf: Uint8Array) {
    return 'z' + encode(pubKeyBuf);
  }


  public static jsonToLdConvertor(json: any) {
    const ld = {} as Did;
    for (const key in json) {
      if (key === 'context') {
        ld['@' + key] = json[key];
      } else {
        ld[key] = json[key];
      }
    }
    return ld;
  }

  public static ldToJsonConvertor(ld: any) {
    const json = {};
    for (const key in ld) {
      if (key === '@context') {
        json['context'] = ld[key];
      } else {
        json[key] = ld[key];
      }
    }
    return json;
  }

  // TODO: need to find a way to make it dynamic
  public static getFee() {
    return 'auto';
  }

  public static removeEmptyString(obj: object): object {
    if (Array.isArray(obj)) {
      for (let i = obj.length - 1; i >= 0; i--) {
        if (obj[i] === '' || (typeof obj[i] === 'object' && Object.keys(obj[i]).length === 0)) {
          obj.splice(i, 1);
        } else if (typeof obj[i] === 'object') {
          this.removeEmptyString(obj[i])
        }
      }
    } else if (typeof obj === 'object' && obj !== null) {
      for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          if (obj[key] === '') {
            delete obj[key]
          } else if (Array.isArray(obj[key])) {
            this.removeEmptyString(obj[key]);
          } else if (typeof obj[key] === 'object') {
            this.removeEmptyString(obj[key])
          }
        }
      }
    }
    return obj
  }
  public static async fetchFee(methodName: string,baseUrl) {
    const url = constants.GAS_FEE_API_URL(baseUrl);
    
    const feeStructure = await fetch(url)
    const fee = await feeStructure.json()
    if (fee && fee[methodName]) {
      const amount = fee[methodName].amount;
      return amount;
    } else {
      throw new Error(`Fee not found for method: ${methodName}`);
    }
  }
}
