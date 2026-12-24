import { DidDocument as Did } from '../libs/generated/ssi/did';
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