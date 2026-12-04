import { afterEach, describe, expect, it } from "vitest";
import { sendEmail } from "@/lib/email";
import { sendDocumentEmail } from "@/lib/email/send-document";

const original = { ...process.env };
afterEach(() => { process.env = { ...original }; });

describe("email delivery", () => {
  it("blocks all outbound auth mail in demo mode", async () => {
    process.env.DEMO_MODE = "true";
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    await expect(sendEmail({
      to: "external-customer@example.test",
      subject: "Test",
      text: "This message must not be delivered",
    })).rejects.toThrow("EMAIL_DELIVERY_DISABLED_IN_DEMO");
  });

  it("blocks queued document delivery before reading or sending customer data in demo mode", async () => {
    process.env.DEMO_MODE = "true";
    await expect(sendDocumentEmail("nonexistent-email-log"))
      .rejects.toThrow("DOCUMENT_EMAIL_DELIVERY_DISABLED_IN_DEMO");
  });
});
