/**
 * `LoginPage` — `/login`.
 *
 * Local auth (no SMTP): seeded test accounts can be one-click filled.
 * Register → login works immediately with email verified by default.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  Alert,
  Button,
  Checkbox,
  FormField,
  Icon,
  IconButton,
  Input,
  toast,
  Tooltip,
} from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { ROUTES } from '../../utils/constants.js';
import AuthShell from './_AuthShell.jsx';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Mirrors `server/seeders/seedAdmin.js` TEST_ACCOUNTS — keep in sync. */
const TEST_ACCOUNTS = [
  {
    role: 'admin',
    label: '管理员',
    email: 'admin@test.com',
    password: 'Admin1234',
    hint: '审核课程 / 管理用户',
  },
  {
    role: 'instructor',
    label: '讲师',
    email: 'instructor@test.com',
    password: 'Teach1234',
    hint: '创建与发布课程',
  },
  {
    role: 'student',
    label: '学员',
    email: 'student@test.com',
    password: 'Student123',
    hint: '报名学习 / 测验',
  },
];

const validate = ({ email, password }) => {
  const errors = {};
  if (!email) errors.email = '请输入邮箱。';
  else if (!EMAIL_REGEX.test(email)) errors.email = '请输入有效的邮箱地址。';
  if (!password) errors.password = '请输入密码。';
  return errors;
};

export default function LoginPage() {
  useDocumentTitle('登录');

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef(null);

  const [values, setValues] = useState({ email: '', password: '' });
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  const handleChange = (field) => (event) => {
    const next = { ...values, [field]: event.target.value };
    setValues(next);
    if (touched[field]) {
      setErrors(validate(next));
    }
  };

  const handleBlur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors(validate(values));
  };

  const handlePasswordKey = (event) => {
    setCapsOn(event.getModifierState?.('CapsLock') === true);
  };

  const fillTestAccount = (account) => {
    setValues({ email: account.email, password: account.password });
    setErrors({});
    setFormError(null);
    setTouched({ email: true, password: true });
    toast.success(`已填入${account.label}测试账号，点击登录即可。`);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    setTouched({ email: true, password: true });
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await login(values.email.trim(), values.password);
      toast.success('欢迎回来！');
      const next = new URLSearchParams(location.search).get('next');
      navigate(next || ROUTES.dashboard, { replace: true });
    } catch (err) {
      const message = err?.message || '无法登录，请重试。';
      setFormError(message);
      if (err?.details && typeof err.details === 'object') {
        setErrors((prev) => ({ ...prev, ...err.details }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="欢迎回来"
      subtitle="本地账号登录，无需邮箱验证。"
      footerLink={
        <>
          还没有 Lumen LMS 账号？{' '}
          <Link
            to={ROUTES.register}
            className="font-medium text-primary hover:underline underline-offset-4"
          >
            创建账号
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {formError && (
          <Alert variant="danger" title="登录失败">
            {formError}
          </Alert>
        )}

        <div className="rounded-xl border border-border bg-bg-muted/40 p-3 space-y-2">
          <p className="text-xs font-medium text-text-muted">快速填入测试账号</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {TEST_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => fillTestAccount(account)}
                className="rounded-lg border border-border bg-bg px-2.5 py-2 text-left hover:border-primary/50 hover:bg-bg-muted transition-colors"
              >
                <span className="block text-sm font-semibold text-text">
                  {account.label}
                </span>
                <span className="block text-[11px] text-text-subtle truncate">
                  {account.email}
                </span>
                <span className="block text-[11px] text-text-subtle mt-0.5">
                  {account.hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <FormField
          label="邮箱"
          required
          error={touched.email ? errors.email : undefined}
        >
          {(props) => (
            <Input
              {...props}
              ref={emailRef}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="student@test.com"
              value={values.email}
              onChange={handleChange('email')}
              onBlur={handleBlur('email')}
              leadingIcon={<Icon name="Mail" size={18} />}
            />
          )}
        </FormField>

        <FormField
          label="密码"
          required
          error={touched.password ? errors.password : undefined}
        >
          {(props) => (
            <Input
              {...props}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={values.password}
              onChange={handleChange('password')}
              onBlur={(event) => {
                handleBlur('password')(event);
                setCapsOn(false);
              }}
              onKeyDown={handlePasswordKey}
              onKeyUp={handlePasswordKey}
              leadingIcon={<Icon name="Lock" size={18} />}
              trailingIcon={
                <span className="flex items-center gap-1">
                  {capsOn && (
                    <Tooltip content="大写锁定已开启" side="top">
                      <span
                        className="inline-flex items-center justify-center
                          h-6 w-6 rounded-md text-warning"
                        aria-label="大写锁定已开启"
                      >
                        <Icon name="ArrowBigUp" size={16} />
                      </span>
                    </Tooltip>
                  )}
                  <IconButton
                    type="button"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowPassword((value) => !value)}
                    className="h-8 w-8"
                  >
                    <Icon name={showPassword ? 'EyeOff' : 'Eye'} size={16} />
                  </IconButton>
                </span>
              }
            />
          )}
        </FormField>

        <div className="flex items-center justify-between">
          <Checkbox
            id="auth-remember"
            label="记住我"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <Link
            to={ROUTES.forgotPassword}
            className="text-sm font-medium text-primary hover:underline underline-offset-4"
          >
            忘记密码？
          </Link>
        </div>

        <Button
          type="submit"
          size="lg"
          loading={submitting}
          className="w-full"
          rightIcon={!submitting && <Icon name="ArrowRight" size={18} />}
        >
          登录
        </Button>
      </form>
    </AuthShell>
  );
}
