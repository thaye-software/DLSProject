// The Resend integration tests send real emails to Resend's test inbox, so they fail without a key and a sender.
export function resendTestEnv(): { apiKey: string; fromEmail: string } {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  const missing = [!apiKey && "RESEND_API_KEY", !fromEmail && "RESEND_FROM_EMAIL"].filter(Boolean);
  if (!apiKey || !fromEmail) {
    throw new Error(
      `${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not set. The Resend integration tests send to Resend's test inbox and need an API key (re_...) and a sender ` +
        "(onboarding@resend.dev works). Locally they are read from emails/.env, in CI from the repository secrets of the same name.",
    );
  }
  return { apiKey, fromEmail };
}
