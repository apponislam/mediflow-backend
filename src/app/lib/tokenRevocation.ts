import crypto from "crypto";

const revokedTokens = new Map<string, number>();

const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [hash, expiresAt] of revokedTokens.entries()) {
        if (expiresAt <= now) {
            revokedTokens.delete(hash);
        }
    }
}, 5 * 60 * 1000);
cleanup.unref();

export const hashToken = (token: string): string =>
    crypto.createHash("sha256").update(token).digest("hex");

/**
 * Marks a refresh token as revoked until its natural expiration time.
 * Stores only the SHA-256 digest, never the raw token.
 */
export const revokeRefreshToken = (token: string, expSeconds?: number): void => {
    const expiresAt = expSeconds ? expSeconds * 1000 : Date.now() + 30 * 24 * 60 * 60 * 1000;
    if (expiresAt > Date.now()) {
        revokedTokens.set(hashToken(token), expiresAt);
    }
};

export const isRefreshTokenRevoked = (token: string): boolean => {
    const hash = hashToken(token);
    const expiresAt = revokedTokens.get(hash);
    if (!expiresAt) return false;
    if (expiresAt <= Date.now()) {
        revokedTokens.delete(hash);
        return false;
    }
    return true;
};

export const clearRevokedTokens = (): void => {
    revokedTokens.clear();
};
