import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTPayload } from "jose";
import type { RequestIdentity } from "./domain.js";

declare global {
  namespace Express { interface Request { identity?: RequestIdentity | null } }
}

export function extractBearer(value: string | undefined): string | null {
  return value?.match(/^Bearer\s+([^\s]+)$/i)?.[1] ?? null;
}

export function stableIdentityId(claims: JWTPayload): string | null {
  const value = claims.suncoast_identity_id;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function createOptionalAuthenticate(options: { issuers: string[]; audiences: string[] }) {
  const jwksByIssuer = new Map(options.issuers.map((issuer) => [issuer, createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`))]));
  return async function optionalAuthenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    const token = extractBearer(req.header("authorization"));
    if (!token) { req.identity = null; next(); return; }
    try {
      const unverified = decodeJwt(token);
      const issuer = typeof unverified.iss === "string" ? unverified.iss.replace(/\/$/, "") : "";
      const jwks = jwksByIssuer.get(issuer);
      if (!jwks) { res.status(401).json({ error: "unsupported_token_issuer" }); return; }
      const verified = await jwtVerify(token, jwks, options.audiences.length ? { issuer, audience: options.audiences } : { issuer });
      const userId = stableIdentityId(verified.payload);
      if (!verified.payload.sub || !userId) { res.status(401).json({ error: "stable_identity_missing" }); return; }
      req.identity = { userId, subject: verified.payload.sub, issuer };
      next();
    } catch (error) {
      console.warn("[participation-service] token validation failed", error instanceof Error ? error.message : error);
      res.status(401).json({ error: "invalid_bearer_token" });
    }
  };
}
