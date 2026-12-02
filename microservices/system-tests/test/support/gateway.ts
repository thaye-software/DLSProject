import { services } from "./stack.js";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiResponse<T = any> = { status: number; body: T };

export type CallOptions = { body?: unknown; headers?: Record<string, string> };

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
