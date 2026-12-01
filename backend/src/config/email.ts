import { config } from './config.js';
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
    host:"smtp-relay.brevo.com",
    port:587,
    secure:false,
    auth:{
        user: config.brevo_user,
        pass: config.brevo_key
    }
})

await transporter.verify();

console.log("SMTP connection successful");
export default transporter;