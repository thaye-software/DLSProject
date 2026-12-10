/** @jest-environment node */
import { loginErrorMessage } from "@/app/login/errors";
import { safePath } from "@/lib/safeRedirect";

// Security: open-redirect protection for every redirect target taken from a URL or form.
describe("safePath", () => {
  it.each(["/", "/orders", "/orders?x=1#y", "/settings", "/welcome?redirect=%2Forders"])("keeps the local path %s", (path) => {
    expect(safePath(path)).toBe(path);
  });

  it.each([
    { row: "empty", value: "" },
    { row: "missing", value: null },
    { row: "not a string", value: 42 },
    { row: "relative", value: "orders" },
    { row: "another site", value: "https://evil.com" },
    { row: "protocol-relative", value: "//evil.com" },
    { row: "backslash", value: "/\\evil.com" },
    { row: "tab", value: "/\t/evil.com" },
    { row: "newline", value: "/\n/evil.com" },
    { row: "javascript URL", value: "javascript:alert(1)" },
  ])("rejects $row", ({ value }) => {
    expect(safePath(value)).toBe("/");
  });

  it("stays on the site for an encoded newline", () => {
    const result = safePath("/%0a/evil.com");
    expect(new URL(result, "https://shop.example").origin).toBe("https://shop.example");
  });

  it("uses the given fallback", () => {
    expect(safePath("https://evil.com", "/welcome")).toBe("/welcome");
  });
});

describe("loginErrorMessage", () => {
  it.each(["oauth_cancelled", "oauth_unavailable", "auth_failed"])("has a message for %s", (code) => {
    expect(loginErrorMessage(code)).toEqual(expect.any(String));
  });

  it("says Google sign-in was cancelled", () => {
    expect(loginErrorMessage("oauth_cancelled")).toMatch(/cancelled/);
  });

  it("shows nothing without a code", () => {
    expect(loginErrorMessage(null)).toBeUndefined();
    expect(loginErrorMessage("")).toBeUndefined();
  });

  // Security: a crafted link cannot put its own text on the login page.
  it("shows the generic message for an unknown code, never the code itself", () => {
    const code = "Call 12345678 to restore your account";
    expect(loginErrorMessage(code)).toBe(loginErrorMessage("auth_failed"));
    expect(loginErrorMessage("toString")).toBe(loginErrorMessage("auth_failed"));
  });
});
