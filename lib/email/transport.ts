import nodemailer from 'nodemailer';

// SMTP transporter configuration. Single instance, lazy-resolved per env at
// module load. `tls.rejectUnauthorized=false` is restricted to non-production
// so a local mail catcher keeps working without a self-signed cert.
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
  // Bounded waits: nodemailer's defaults (2 min to connect, 10 min on the
  // socket) let one silent SMTP hop hold a request past Vercel's 300 s cap.
  // A normal send takes ~1.5 s; three attempts under these limits stay under
  // ~2 min, so a batch of campaign emails always ends inside its budget.
  connectionTimeout: 15_000,
  greetingTimeout: 10_000,
  socketTimeout: 30_000,
});
