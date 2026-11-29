const nodemailer = require('nodemailer');

let transporter = null;

if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendEmail(to, subject, html) {
  if (!transporter) {
    if (process.env.NODE_ENV === 'production' &&
        process.env.ALLOW_STUB_EMAIL !== 'true') {
      throw new Error('SMTP is not configured; refusing to silently drop email');
    }
    console.warn(`\n[email-stub] to=${to} subject="${subject}"\n${html}\n`);
    return { stub: true };
  }
  return transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject,
    html,
  });
}

module.exports = { sendEmail };