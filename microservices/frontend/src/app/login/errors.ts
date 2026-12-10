// Codes `/auth/confirm` and the Google action put in `/login?error=`. Only these fixed texts are shown,
// never anything from the URL, so a crafted link cannot put its own words on the login page.
export type LoginErrorCode = "oauth_cancelled" | "oauth_unavailable" | "auth_failed";

const GENERIC = "Sign-in didn't complete, or the link has expired. Please try again.";

const MESSAGES: Record<LoginErrorCode, string> = {
  oauth_cancelled: "Google sign-in was cancelled.",
  oauth_unavailable: "Google sign-in isn't available right now. Try again later or use your email and password.",
  auth_failed: GENERIC,
};

export function loginErrorMessage(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code as LoginErrorCode] : GENERIC;
}
