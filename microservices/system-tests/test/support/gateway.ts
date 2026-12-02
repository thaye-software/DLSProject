import { createHmac } from "node:crypto";
import { services } from "./stack.js";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiResponse<T = any> = { status: number; body: T };

export type CallOptions = { body?: unknown; headers?: Record<string, string> };

// compose.yml gives the gateway this Supabase URL and legacy HS256 secret, so tests can sign their own user tokens.
export const SUPABASE_URL = "http://supabase.invalid";
export const SUPABASE_JWT_SECRET = "system-tests-only-supabase-jwt-secret-0123456789";

export class Gateway {
  constructor(private readonly token: string | null) {}

  call(method: Method, path: string, options: CallOptions = {}): Promise<ApiResponse> {
    const authorization: Record<string, string> = this.token ? { authorization: `Bearer ${this.token}` } : {};
    return send(method, path, { ...options, headers: { ...options.headers, ...authorization } });
  }
}

export function publicCall(method: Method, path: string, options: CallOptions = {}): Promise<ApiResponse> {
  return send(method, path, options);
}

export function supabaseToken(userId: string, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub: userId,
    email,
    role: "authenticated",
    aud: "authenticated",
    iss: `${SUPABASE_URL}/auth/v1`,
    iat: now,
    exp: now + 3600,
  })}`;
  return `${unsigned}.${createHmac("sha256", SUPABASE_JWT_SECRET).update(unsigned).digest("base64url")}`;
}

async function send(method: Method, path: string, { body, headers }: CallOptions): Promise<ApiResponse> {
  const response = await fetch(`${services.gateway}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await bodyOf(response) };
}

async function bodyOf(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
