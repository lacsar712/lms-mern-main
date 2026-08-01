/**
 * Transactional email service.
 *
 * Wraps `nodemailer` so the rest of the codebase can ask for "send the
 * verification email to user X" without knowing anything about SMTP.
 *
 * Behaviour:
 *  - The transporter is lazily created the first time a send is requested.
 *    This keeps test runs (which never send mail) free of nodemailer init
 *    overhead and lets a misconfigured SMTP block ONLY the email feature
 *    rather than the whole server boot.
 *  - When SMTP credentials are missing (typical local dev setup) every
 *    send call short-circuits to a console log so a developer can copy
 *    the verification / reset link straight from the terminal.
 *  - All HTML templates ship with a plain-text fallback (deliverability
 *    + accessibility).
 *  - Send failures NEVER bubble up to the request handler. Email is a
 *    side effect; the response the user is waiting on (register, reset
 *    request, etc.) MUST succeed even if our SMTP provider hiccups.
 *
 * SECURITY:
 *  - Email links are constructed from `env.CLIENT_URL`, never from
 *    request input. An attacker cannot poison the link by manipulating
 *    the Host or Origin header of the original request.
 *  - The raw token MUST come from the controller (and is then forgotten
 *    forever — only its hash is in the DB). This module never logs the
 *    raw token in production, only in dev as a copy-paste convenience.
 */

import nodemailer from 'nodemailer';

import { env } from '../config/env.js';
import { logger } from './logger.js';

let transporterPromise = null;

const createTransport = async () => {
  if (!env.MAIL_CONFIGURED) return null;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
};

const getTransporter = () => {
  if (!transporterPromise) transporterPromise = createTransport();
  return transporterPromise;
};

const wrapHtml = (title, bodyHtml) => `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"/><title>${title}</title></head>
  <body style="margin:0;padding:0;background:#f4f4f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2937;">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f4f4f7;padding:32px 0;">
      <tr><td align="center">
        <table width="560" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <tr><td style="background:#4f46e5;color:#fff;padding:20px 32px;font-weight:600;font-size:18px;">Lumen LMS</td></tr>
          <tr><td style="padding:32px;font-size:15px;line-height:1.55;">${bodyHtml}</td></tr>
          <tr><td style="padding:20px 32px;background:#f9fafb;color:#6b7280;font-size:12px;text-align:center;">如果您并未期望收到此邮件，可直接忽略。</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

const ctaButton = (label, url) =>
  `<p style="text-align:center;margin:28px 0;">
    <a href="${url}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600;">${label}</a>
  </p>
  <p style="font-size:12px;color:#6b7280;word-break:break-all;">如果按钮无法使用，请将此链接粘贴到浏览器中打开：<br/><a href="${url}" style="color:#4f46e5;">${url}</a></p>`;

const logFallback = (subject, to, link) => {
  if (env.isProd) return;
  logger.info({ to, subject, link }, '[email] (dev/no-smtp) — copy link from this log.');
};

/**
 * Generic send. Resolves to `{ ok, skipped }` so callers can branch in
 * tests if they really want to, but otherwise this is fire-and-forget.
 */
export const sendEmail = async ({ to, subject, html, text, devLink } = {}) => {
  if (!to || !subject) {
    return { ok: false, skipped: true, reason: 'missing-fields' };
  }
  try {
    const transporter = await getTransporter();
    if (!transporter) {
      logFallback(subject, to, devLink);
      return { ok: false, skipped: true, reason: 'smtp-not-configured' };
    }
    await transporter.sendMail({
      from: env.MAIL_FROM,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, skipped: false };
  } catch (err) {
    logger.error({ to, subject, err: err.message }, '[email] send failed.');
    return { ok: false, skipped: false, reason: 'smtp-error' };
  }
};

const buildVerificationLink = (rawToken) =>
  `${env.CLIENT_URL.replace(/\/$/, '')}/verify-email/${rawToken}`;

const buildPasswordResetLink = (rawToken) =>
  `${env.CLIENT_URL.replace(/\/$/, '')}/reset-password/${rawToken}`;

export const sendVerificationEmail = async (user, rawToken) => {
  const link = buildVerificationLink(rawToken);
  const ttlH = Math.round(env.EMAIL_VERIFICATION_TTL_MIN / 60);
  const subject = '验证您的 Lumen LMS 邮箱';
  const html = wrapHtml(
    subject,
    `<p>您好${user.name ? `，${user.name}` : ''}！</p>
     <p>欢迎加入 Lumen LMS！请确认您的邮箱地址，以便保护账户安全并解锁完整体验。</p>
     ${ctaButton('验证邮箱', link)}
     <p style="font-size:13px;color:#6b7280;">此链接将在 ${ttlH} 小时后失效。</p>`,
  );
  const text = `您好${user.name ? `，${user.name}` : ''}！

欢迎加入 Lumen LMS！请打开以下链接验证邮箱：
${link}

此链接将在 ${ttlH} 小时后失效。`;
  return sendEmail({ to: user.email, subject, html, text, devLink: link });
};

export const sendPasswordResetEmail = async (user, rawToken) => {
  const link = buildPasswordResetLink(rawToken);
  const ttlMin = env.PASSWORD_RESET_TTL_MIN;
  const subject = '重置您的 Lumen LMS 密码';
  const html = wrapHtml(
    subject,
    `<p>您好${user.name ? `，${user.name}` : ''}！</p>
     <p>我们收到了重置密码的请求。请点击下方按钮设置新密码。如果您并未发起此请求，可直接忽略本邮件。</p>
     ${ctaButton('重置密码', link)}
     <p style="font-size:13px;color:#6b7280;">此链接将在 ${ttlMin} 分钟后失效，且只能使用一次。</p>`,
  );
  const text = `您好${user.name ? `，${user.name}` : ''}！

请打开以下链接重置密码（${ttlMin} 分钟内有效）：
${link}

如果您并未发起此请求，可忽略本邮件。`;
  return sendEmail({ to: user.email, subject, html, text, devLink: link });
};

export const sendWelcomeEmail = async (user) => {
  const subject = '欢迎加入 Lumen LMS';
  const dashboard = `${env.CLIENT_URL.replace(/\/$/, '')}/dashboard`;
  const html = wrapHtml(
    subject,
    `<p>您好${user.name ? `，${user.name}` : ''}！</p>
     <p>邮箱已验证——欢迎加入！进入控制台，查看基于兴趣为您推荐的课程。</p>
     ${ctaButton('打开控制台', dashboard)}`,
  );
  const text = `您好${user.name ? `，${user.name}` : ''}！

邮箱已验证。打开您的控制台：
${dashboard}`;
  return sendEmail({ to: user.email, subject, html, text });
};

export const sendPasswordChangedEmail = async (user) => {
  const subject = '您的 Lumen LMS 密码已更改';
  const html = wrapHtml(
    subject,
    `<p>您好${user.name ? `，${user.name}` : ''}！</p>
     <p>确认通知：您的账户密码刚刚已更改。作为安全措施，其他设备上的登录会话已全部退出。</p>
     <p>如果这不是您本人的操作，请立即重置密码并联系支持。</p>`,
  );
  const text = `您好${user.name ? `，${user.name}` : ''}！

您的账户密码刚刚已更改，其他设备上的登录会话已全部退出。

如果这不是您本人的操作，请立即重置密码并联系支持。`;
  return sendEmail({ to: user.email, subject, html, text });
};

export default {
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendPasswordChangedEmail,
};
