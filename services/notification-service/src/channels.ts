/** Notification channels: Slack webhook + SMTP. */
import nodemailer from 'nodemailer';

export async function sendSlack(text: string): Promise<void> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return; // dev: silently skip
  await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export async function sendEmail(msg: { to: string; subject: string; text: string }): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'mailhog',
    port: Number(process.env.SMTP_PORT ?? 1025),
  });
  await transporter.sendMail({ from: process.env.SMTP_FROM ?? 'omran@omran.local', ...msg });
}
