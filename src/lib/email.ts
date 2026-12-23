import { env } from "../config/env.js";

export async function sendEmailNotification(input: {
  to: string;
  subject: string;
  text: string;
}) {
  if (!env.RESEND_API_KEY || !input.to) return;

  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // Email failures must never break the triggering API action.
    console.error("Email notification failed:", err);
  }
}
