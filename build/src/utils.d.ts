import { DidDocument as Did, VerificationMethod } from '../libs/generated/ssi/did';
export default class Utils {
    static getUUID(): Promise<string>;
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
    static toMerklizableCredential<T extends {
        issuer?: unknown;
    }>(credential: T): T;
    /**
     * Returns the DID of a credential issuer, whether `issuer` is a string or an object with an `id`.
     */
    static getIssuerId(issuer: unknown): string | undefined;
    /**
     * Computes the credential merkle root hash registered on chain (credentialMerkleRootHash): the hex encoded
     * root of the iden3 JSON-LD merkle tree of the credential without its proof.
     * issue() and the status check at verification time both use this, so they always hash the same document.
     */
    static computeCredentialMerkleRootHash(credential: object, documentLoader: unknown): Promise<string>;
    /**
     * Checks that a credential status registered on chain really belongs to the given credential.
     * The chain looks credential statuses up by credential id only, and anyone with a DID can register a status
     * for an id that is not registered yet. So the status must name the credential's issuer (the chain only
     * accepts a status signed by its issuer) and carry the merkle root hash of exactly this credential.
     */
    static verifyCredentialStatusBinding(credential: {
        id?: string;
        issuer?: unknown;
    }, credentialStatusDocument: {
        id?: string;
        issuer?: string;
        credentialMerkleRootHash?: string;
    } | undefined, documentLoader: unknown): Promise<{
        verified: boolean;
        error?: string;
    }>;
    /**
     * Throws a clear error when `didDocument` is not a usable DID document. Resolving a DID that is not registered on
     * chain gives an empty document, which would otherwise fail later with "cannot read properties of undefined".
     */
    static assertDidDocumentResolved(didDocument: unknown, did: string | undefined, role?: string): Did;
    /**
     * Returns the verification method `verificationMethodId` of `didDocument`, or throws a clear error.
     */
    static findVerificationMethod(didDocument: Did, verificationMethodId: string, role?: string): VerificationMethod;
    /**
     * Returns the DID document of `did`: the one with that id in `didDocuments` (supplied by the caller, e.g. for a DID
     * that is not registered on chain) if there is one, otherwise the one `resolve` finds on chain.
     */
    static getDidDocument(did: string, didDocuments: Array<Did> | undefined, resolve: (did: string) => Promise<unknown>, role?: string): Promise<Did>;
    /**
     * Returns the issuer DID document to verify a credential with. A given `issuerDidDocument` is used instead of the
     * chain lookup; its id must then be `issuerDid` when that is given too, else the credential's issuer.
     */
    static getIssuerDidDocumentForVerify(params: {
        credential: {
            issuer?: unknown;
        };
        issuerDid?: string;
        issuerDidDocument?: Did;
    }, resolve: (did: string) => Promise<unknown>): Promise<Did>;
    static checkUrl(url: string): string;
    static _encodeMbKey(header: any, key: any): string;
    static _decodeMbKey(header: any, key: any): Uint8Array;
    static _decodeMbPubKey(header: any, key: any): string;
    static _bufToMultibase(pubKeyBuf: Uint8Array): string;
    static jsonToLdConvertor(json: any): Did;
    static ldToJsonConvertor(ld: any): {};
    static getFee(): string;
    static removeEmptyString(obj: object): object;
    static fetchFee(methodName: string, baseUrl: any): Promise<any>;
}
//# sourceMappingURL=utils.d.ts.map