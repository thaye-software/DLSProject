import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ResendMailer } from "../../src/mailer/resend-mailer.js";
import { resendTestEnv } from "../support/resend-env.js";


const testEmail = {
  to: "delivered@resend.dev",
  subject: "Notif integration test",
  html: "<p>Sent by the Notif integration tests.</p>",
};

describe("ResendMailer", () => {
  it("sends to Resend's delivered test inbox", async () => {
    const mailer = new ResendMailer(resendTestEnv());

    await expect(mailer.send({ ...testEmail, idempotencyKey: randomUUID() })).resolves.toBeUndefined();
  });

  it("throws when Resend rejects the API key", async () => {
    const mailer = new ResendMailer({ apiKey: "re_invalid_key_for_tests", fromEmail: "onboarding@resend.dev" });

    await expect(mailer.send(testEmail)).rejects.toThrow(/Resend/);
  });
});
