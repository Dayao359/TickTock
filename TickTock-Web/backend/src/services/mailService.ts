import nodemailer from 'nodemailer';
import { AppError } from '../utils/AppError';

interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

let transporter: ReturnType<typeof createTransporter> | null = null;

function parseBool(value?: string) {
  return (value || '').toLowerCase() === 'true';
}

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = parseBool(process.env.SMTP_SECURE);

  if (!host || !user || !pass) {
    throw new AppError(500, '邮件服务未配置，请联系管理员', 'MAIL_NOT_CONFIGURED');
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

function getTransporter() {
  if (!transporter) {
    transporter = createTransporter();
  }
  return transporter;
}

export async function sendMail(input: SendMailInput) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (!from) {
    throw new AppError(500, '邮件服务未配置，请联系管理员', 'MAIL_NOT_CONFIGURED');
  }

  try {
    await getTransporter().sendMail({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
  } catch (err) {
    console.error('[Mail] Send failed:', err);
    throw new AppError(500, '邮件发送失败，请稍后重试', 'MAIL_SEND_FAILED');
  }
}
