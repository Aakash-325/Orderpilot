import nodemailer from "nodemailer";
import { config } from "./config.js";

const hasSmtpCredentials = Boolean(config.brevo_user && config.brevo_key);

export const transporter = hasSmtpCredentials
  ? nodemailer.createTransport({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      auth: {
        user: config.brevo_user,
        pass: config.brevo_key,
      },
    })
  : null;

export default transporter;
