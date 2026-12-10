// Every redirect target that comes from the URL or a form (login `redirect`, `/auth/confirm` `next`,
// `/welcome` `redirect`) goes through safePath, so the site only ever redirects to its own pages.
const BASE = "http://x.invalid";

// Browsers read a backslash as a slash and drop tabs and newlines, so `/\evil.com` and `/<tab>/evil.com`
// would become `//evil.com`. Any such character makes the path unsafe.
function hasUnsafeCharacter(path: string): boolean {
  for (const char of path) {
    const code = char.charCodeAt(0);
    if (char === "\\" || code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function safePath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || hasUnsafeCharacter(value)) return fallback;
  try {
    return new URL(value, BASE).origin === BASE ? value : fallback;
  } catch {
    return fallback;
  }
}
