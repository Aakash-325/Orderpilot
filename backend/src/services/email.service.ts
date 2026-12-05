import { config } from "../config/config.js";
import { transporter } from "../config/email.js";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a transactional email via the configured SMTP transporter.
 * In non-production environments without SMTP credentials, logs a warning and returns.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
}: SendEmailInput): Promise<void> {
  if (!transporter) {
    if (config.node_env === "production") {
      throw new Error("SMTP transporter is not configured");
    }

    console.warn(
      `[EmailService] SMTP not configured; skipped sending "${subject}" to ${to}`,
    );
    return;
  }

  await transporter.sendMail({
    from: config.email_from,
    to,
    subject,
    html,
    text,
  });
}

/**
 * Sends an account verification email containing a one-time verification link.
 */
export async function sendVerificationEmail(params: {
  to: string;
  name: string;
  rawToken: string;
}): Promise<void> {
  const verificationUrl = `${config.frontend_url}/verify-email?token=${encodeURIComponent(params.rawToken)}`;
  const ttlHours = config.email_verification_ttl_hours;
  const safeName = escapeHtml(params.name);
  const safeUrl = escapeHtml(verificationUrl);

  const subject = "Verify your OrderPilot email address";
  const text = [
    `Hi ${params.name},`,
    "",
    "Thanks for registering with OrderPilot. Please verify your email address by visiting the link below:",
    verificationUrl,
    "",
    `This link expires in ${ttlHours} hour${ttlHours === 1 ? "" : "s"}.`,
    "If you did not create an OrderPilot account, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
      <h2 style="margin-bottom: 16px;">Verify your email address</h2>
      <p>Hi ${safeName},</p>
      <p>Thanks for registering with OrderPilot. Please confirm your email address to activate your account:</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="background-color: #111827; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">
          Verify Email Address
        </a>
      </p>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all;"><a href="${safeUrl}">${safeUrl}</a></p>
      <p style="color: #6b7280; font-size: 14px;">
        This link expires in ${ttlHours} hour${ttlHours === 1 ? "" : "s"}. If you did not create an account, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  await sendEmail({
    to: params.to,
    subject,
    html,
    text,
  });
}
