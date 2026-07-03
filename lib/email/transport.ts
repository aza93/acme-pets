import nodemailer from 'nodemailer';

// SMTP transporter configuration. Single instance, lazy-resolved per env at
// module load. `tls.rejectUnauthorized=false` is restricted to non-production
// so MailHog/dev SMTP keeps working without a self-signed cert.
export const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'localhost',
  port: parseInt(process.env.SMTP_PORT || '1025'),
  secure: parseInt(process.env.SMTP_PORT || '1025') === 465,
  auth: process.env.SMTP_USER
    ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      }
    : undefined,
  tls: {
    rejectUnauthorized: process.env.NODE_ENV === 'production',
  },
});
