/**
 * Validation chains for the `/api/auth` route group.
 *
 * Validation lives separate from controllers so the rules can be reused
 * (e.g. an admin "create user" endpoint sharing the same password policy)
 * and so the controller bodies stay focused on business logic.
 *
 * Notes:
 *  - Email is normalized (`normalizeEmail`) so `Foo@Example.com ` matches the
 *    stored lowercase value.
 *  - Password policy: min 8 chars + at least one letter and one digit. The
 *    upper limit (128) blocks bcrypt's truncation footgun (>72 bytes) plus a
 *    safety margin against denial-of-service via huge inputs.
 *  - We never validate `role` — it is server-controlled (see the controller).
 */

import { body, param } from 'express-validator';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[\s\S]{8,128}$/;

const passwordChain = (field = 'password', label = '密码') =>
  body(field)
    .isString()
    .withMessage(`${label}必须是字符串。`)
    .bail()
    .matches(PASSWORD_RULE)
    .withMessage(
      `${label}需为 8–128 个字符，且至少包含一个字母和一个数字。`,
    );

export const registerValidator = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('姓名长度需在 2–60 个字符之间。'),
  body('email')
    .trim()
    .isEmail()
    .withMessage('请输入有效的邮箱地址。')
    .bail()
    .normalizeEmail(),
  passwordChain('password', '密码'),
];

export const loginValidator = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('请输入有效的邮箱地址。')
    .bail()
    .normalizeEmail(),
  body('password').isString().notEmpty().withMessage('请输入密码。'),
];

export const updateProfileValidator = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters.'),
  body('avatar')
    .optional()
    .trim()
    .isURL({ protocols: ['https'], require_protocol: true })
    .withMessage('Avatar must be a valid HTTPS URL.'),
  body('bio')
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage('Bio must be at most 500 characters.'),
  body('headline')
    .optional()
    .isString()
    .isLength({ max: 120 })
    .withMessage('Headline must be at most 120 characters.'),
];

export const changePasswordValidator = [
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('Current password is required.'),
  passwordChain('newPassword', 'New password'),
];

export const deleteAccountValidator = [
  body('password').isString().notEmpty().withMessage('Password is required.'),
];

// --- Verification, reset, resend validators ------------------------------

// Tokens are 32-byte hex (64 chars) — see `utils/tokens.js`. Validating the
// shape here lets the Mongo query short-circuit on obvious garbage.
const TOKEN_RULE = /^[a-f0-9]{64}$/i;

export const verifyEmailValidator = [
  param('token')
    .isString()
    .matches(TOKEN_RULE)
    .withMessage('Verification token is malformed.'),
];

export const resendVerificationValidator = [
  body('email')
    .optional({ nullable: true })
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .bail()
    .normalizeEmail(),
];

export const forgotPasswordValidator = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .bail()
    .normalizeEmail(),
];

export const resetPasswordValidator = [
  param('token')
    .isString()
    .matches(TOKEN_RULE)
    .withMessage('Reset token is malformed.'),
  passwordChain('password'),
];

export default {
  registerValidator,
  loginValidator,
  updateProfileValidator,
  changePasswordValidator,
  deleteAccountValidator,
  verifyEmailValidator,
  resendVerificationValidator,
  forgotPasswordValidator,
  resetPasswordValidator,
};
