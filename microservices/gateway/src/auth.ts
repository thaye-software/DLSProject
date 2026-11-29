import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

export type Identity = { userId: string; email: string };
export type VerifyToken = (token: string) => Promise<Identity>;

export class InvalidTokenError extends Error {}

const AUDIENCE = "authenticated";

const claimsSchema = z.object({
  sub: z.uuid(),
  email: z.string().min(1),
});

export function createTokenVerifier(options: {
  supabaseUrl: string;
  issuer?: string;
  jwtSecret: string | null;
  jwks?: JWTVerifyGetKey;
}): VerifyToken {
  const issuer = options.issuer ?? `${options.supabaseUrl}/auth/v1`;
  const jwks = options.jwks ?? createRemoteJWKSet(new URL(`${options.supabaseUrl}/auth/v1/.well-known/jwks.json`));
  const secret = options.jwtSecret === null ? null : new TextEncoder().encode(options.jwtSecret);

  return async (token) => {
    try {
      const { alg } = decodeProtectedHeader(token);
      const verifyOptions = { issuer, audience: AUDIENCE };
      let payload;
      if (alg === "HS256") {
        if (secret === null) throw new Error("HS256 not enabled");
        ({ payload } = await jwtVerify(token, secret, { ...verifyOptions, algorithms: ["HS256"] }));
      } else {
        ({ payload } = await jwtVerify(token, jwks, { ...verifyOptions, algorithms: ["ES256", "RS256"] }));
      }
      const claims = claimsSchema.parse(payload);
      return { userId: claims.sub, email: claims.email };
    } catch (cause) {
      throw new InvalidTokenError("Invalid token", { cause });
    }
  };
}
