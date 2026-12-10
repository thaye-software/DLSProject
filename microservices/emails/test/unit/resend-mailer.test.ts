import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendMailer } from "../../src/mailer/resend-mailer.js";

const testEmail = {
  to: "delivered@resend.dev",
  subject: "Notif test",
  html: "<p>Sent by the Notif tests.</p>",
};

// Resend's API, answered in process: the free plan allows 100 emails a day, and the test runs used them up.
function stubResendApi(status: number, body: unknown) {
  const fetch = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ResendMailer", () => {
  it("posts the email to Resend with the API key and the idempotency key", async () => {
    const fetch = stubResendApi(200, { id: randomUUID() });
    const mailer = new ResendMailer({ apiKey: "re_test_key", fromEmail: "onboarding@resend.dev" });
    const idempotencyKey = randomUUID();

    await expect(mailer.send({ ...testEmail, idempotencyKey })).resolves.toBeUndefined();

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toMatch(/\/emails$/);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_test_key");
    expect(headers.get("idempotency-key")).toBe(idempotencyKey);
    expect(JSON.parse(init.body as string)).toMatchObject({ from: "onboarding@resend.dev", ...testEmail });
  });

  it("throws with Resend's status and error name when Resend rejects the email", async () => {
    stubResendApi(429, {
      statusCode: 429,
      name: "daily_quota_exceeded",
      message: "You have reached your daily email sending quota.",
    });
    const mailer = new ResendMailer({ apiKey: "re_test_key", fromEmail: "onboarding@resend.dev" });

    const sent = mailer.send(testEmail);

    await expect(sent).rejects.toThrow("Resend send email failed");
    await expect(sent).rejects.toMatchObject({ cause: new Error("Resend rejected the email (429 daily_quota_exceeded): You have reached your daily email sending quota.") });
  });
});
