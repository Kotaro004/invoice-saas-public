import { Resend } from "resend";

type SendEmailInput = { to: string; subject: string; text: string };

export async function sendEmail({ to, subject, text }: SendEmailInput): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (process.env.DEMO_MODE === "true") {
    throw new Error("EMAIL_DELIVERY_DISABLED_IN_DEMO");
  }

  if (!apiKey || !from || apiKey === "re_replace_me") {
    if (process.env.NODE_ENV === "development") {
      console.info("[email:development-only]", { to, subject });
      return;
    }
    throw new Error("Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM.");
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({ from, to, subject, text });
  if (error) throw new Error(`Email delivery failed: ${error.message}`);
}
