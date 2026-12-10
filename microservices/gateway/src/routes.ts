import type { ServiceName } from "./config.js";

export type AuthMode = "required" | "optional" | "none";
export type Route = { prefix: string; service: ServiceName; auth: AuthMode };

export const ROUTES: readonly Route[] = [
  { prefix: "/v1/orders", service: "orders", auth: "required" },
  { prefix: "/v1/payments", service: "payment", auth: "required" },
  { prefix: "/webhooks/stripe", service: "payment", auth: "none" },
  { prefix: "/webhooks/supabase/email-confirmed", service: "users", auth: "none" },
  { prefix: "/v1/users/username-available", service: "users", auth: "none" },
  { prefix: "/v1/users", service: "users", auth: "required" },
  { prefix: "/v1/contact", service: "notif", auth: "none" },
  { prefix: "/v1/products", service: "catalog", auth: "optional" },
  { prefix: "/v1/search", service: "search", auth: "optional" },
  { prefix: "/v1/conversations", service: "messaging", auth: "required" },
];

// Matches on a normalised copy of the path; the proxy still forwards the original URL.
export function matchRoute(path: string): Route | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path.split("?")[0]!);
  } catch {
    return null;
  }
  const normalised = decoded.toLowerCase().replace(/\/{2,}/g, "/");
  const segments = normalised.split("/").filter((segment) => segment !== "");
  if (segments.some((segment) => segment === ".." || segment === ".") || segments[1] === "internal") return null;
  return ROUTES.find((r) => normalised === r.prefix || normalised.startsWith(`${r.prefix}/`)) ?? null;
}
