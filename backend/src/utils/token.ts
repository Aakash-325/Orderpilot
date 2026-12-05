import crypto from "node:crypto";

/**
 * Hashes an opaque token with SHA-256 for safe database storage and lookup.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Generates a cryptographically secure 256-bit random token and its SHA-256 hash.
 */
export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
  };
}
