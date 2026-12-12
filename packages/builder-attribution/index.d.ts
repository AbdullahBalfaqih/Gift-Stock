export type Hex = `0x${string}`;

/** Base Builder Code registered for StockGifts. */
export declare const BUILDER_CODE: string;

/** ERC-8021 Schema 0 calldata suffix for `BUILDER_CODE`. */
export declare const DATA_SUFFIX: Hex;

/** Returns true when `data` already ends with `DATA_SUFFIX`. */
export declare function hasDataSuffix(data?: string | null): boolean;

/**
 * Appends the ERC-8021 suffix to calldata (idempotent).
 * Use only for contract calls — never for deployments or plain value transfers.
 */
export declare function appendDataSuffix(data?: string | null): Hex;

/** Returns `DATA_SUFFIX`, or `undefined` when `data` already carries it. */
export declare function dataSuffixFor(data?: string | null): Hex | undefined;
