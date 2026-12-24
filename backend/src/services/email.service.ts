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

interface ActionEmailParams {
  to: string;
  name: string;
  actionUrl: string;
  subject: string;
  heading: string;
  textIntro: string;
  htmlIntro: string;
  buttonLabel: string;
  expiryText: string;
  ignoreNote: string;
}

/**
 * Formats and sends a standard transactional action-link email (text + HTML).
 */
async function sendActionEmail(params: ActionEmailParams): Promise<void> {
  const safeName = escapeHtml(params.name);
  const safeUrl = escapeHtml(params.actionUrl);

  const text = [
    `Hi ${params.name},`,
    "",
    params.textIntro,
    params.actionUrl,
    "",
    params.expiryText,
    params.ignoreNote,
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
      <h2 style="margin-bottom: 16px;">${escapeHtml(params.heading)}</h2>
      <p>Hi ${safeName},</p>
      <p>${escapeHtml(params.htmlIntro)}</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="background-color: #111827; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">
          ${escapeHtml(params.buttonLabel)}
        </a>
      </p>
      <p>Or copy and paste this link into your browser:</p>
      <p style="word-break: break-all;"><a href="${safeUrl}">${safeUrl}</a></p>
      <p style="color: #6b7280; font-size: 14px;">
        ${escapeHtml(params.expiryText)} ${escapeHtml(params.ignoreNote)}
      </p>
    </div>
  `.trim();

  await sendEmail({
    to: params.to,
    subject: params.subject,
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

  await sendActionEmail({
    to: params.to,
    name: params.name,
    actionUrl: verificationUrl,
    subject: "Verify your OrderPilot email address",
    heading: "Verify your email address",
    textIntro:
      "Thanks for registering with OrderPilot. Please verify your email address by visiting the link below:",
    htmlIntro:
      "Thanks for registering with OrderPilot. Please confirm your email address to activate your account:",
    buttonLabel: "Verify Email Address",
    expiryText: `This link expires in ${ttlHours} hour${ttlHours === 1 ? "" : "s"}.`,
    ignoreNote:
      "If you did not create an OrderPilot account, you can safely ignore this email.",
  });
}

/**
 * Sends a password reset email containing a one-time reset link.
 */
export async function resetPasswordEmail(params: {
  to: string;
  name: string;
  rawToken: string;
}): Promise<void> {
  const resetUrl = `${config.frontend_url}/reset-password?token=${encodeURIComponent(params.rawToken)}`;
  const ttlMinutes = config.password_reset_ttl_minutes;

  await sendActionEmail({
    to: params.to,
    name: params.name,
    actionUrl: resetUrl,
    subject: "Reset your OrderPilot password",
    heading: "Reset your password",
    textIntro:
      "We received a request to reset your OrderPilot password. Please choose a new password by visiting the link below:",
    htmlIntro:
      "We received a request to reset your OrderPilot password. Click the button below to choose a new password:",
    buttonLabel: "Reset Password",
    expiryText: `This link expires in ${ttlMinutes} minute${ttlMinutes === 1 ? "" : "s"}.`,
    ignoreNote:
      "If you did not request a password reset, you can safely ignore this email.",
  });
}

/**
 * Sends a workspace team invitation email containing a one-time acceptance link.
 */
export async function sendInvitationEmail(params: {
  to: string;
  businessName: string;
  inviterName: string;
  roleName: string;
  rawToken: string;
}): Promise<void> {
  const inviteUrl = `${config.frontend_url}/accept-invite?token=${encodeURIComponent(params.rawToken)}`;
  const ttlHours = config.tenant_invitation_ttl_hours;

  await sendActionEmail({
    to: params.to,
    name: params.to.split("@")[0] || "there",
    actionUrl: inviteUrl,
    subject: `You're invited to join ${params.businessName} on OrderPilot`,
    heading: `Join ${params.businessName} on OrderPilot`,
    textIntro: `${params.inviterName} has invited you to join ${params.businessName} as ${params.roleName}. Accept your invitation by visiting the link below:`,
    htmlIntro: `${params.inviterName} has invited you to join ${params.businessName} as ${params.roleName}. Click the button below to set up your account and get started:`,
    buttonLabel: "Accept Invitation",
    expiryText: `This invitation expires in ${ttlHours} hour${ttlHours === 1 ? "" : "s"}.`,
    ignoreNote:
      "If you were not expecting this invitation, you can safely ignore this email.",
  });
}
