/**
 * `VerifyEmailPage` — `/verify-email/:token`.
 *
 * Auto-submits the token from the URL the moment the page mounts so the
 * user only sees the result (success / expired / already verified) and
 * never has to click through an extra "Confirm" button.
 *
 * State machine:
 *   - "loading"     → calling the API
 *   - "success"     → email verified; CTA to dashboard or login
 *   - "error"       → invalid / expired link; CTA to resend
 *
 * SECURITY: the raw token is passed straight to the API and never logged
 * or stored locally beyond the URL itself.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import { Button, Icon, Spinner } from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import * as authService from '../../services/auth.service.js';
import { ROUTES } from '../../utils/constants.js';
import AuthShell from './_AuthShell.jsx';

export default function VerifyEmailPage() {
  useDocumentTitle('验证邮箱');
  const { token } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, refreshUser } = useAuth();

  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');
  // StrictMode mounts effects twice in dev; this guard stops a double API hit.
  const submittedRef = useRef(false);

  useEffect(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;

    let cancelled = false;
    const verify = async () => {
      try {
        await authService.verifyEmail(token);
        if (cancelled) return;
        setStatus('success');
        setMessage('邮箱已验证。现在可以开始学习课程了。');
        if (isAuthenticated) refreshUser();
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setMessage(err?.message || '验证链接无效或已过期。');
      }
    };
    verify();

    return () => {
      cancelled = true;
    };
  }, [token, isAuthenticated, refreshUser]);

  const renderBody = () => {
    if (status === 'loading') {
      return (
        <div className="flex flex-col items-center text-center py-8 gap-4">
          <Spinner size="md" />
          <p className="text-sm text-text-muted">正在验证邮箱…</p>
        </div>
      );
    }
    if (status === 'success') {
      return (
        <div className="flex flex-col items-center text-center gap-5 py-4">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
            <Icon name="CheckCircle2" size={28} />
          </span>
          <p className="text-sm text-text-muted max-w-sm">{message}</p>
          <Button
            onClick={() =>
              navigate(isAuthenticated ? ROUTES.dashboard : ROUTES.login, {
                replace: true,
              })
            }
            rightIcon={<Icon name="ArrowRight" size={16} />}
            className="w-full"
            size="lg"
          >
            {isAuthenticated ? '前往工作台' : '登录以继续'}
          </Button>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center text-center gap-5 py-4">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-danger/10 text-danger">
          <Icon name="AlertOctagon" size={28} />
        </span>
        <p className="text-sm text-text-muted max-w-sm">{message}</p>
        <div className="flex flex-col sm:flex-row gap-3 w-full">
          <Button
            as={Link}
            to={ROUTES.verifyEmailPending}
            variant="secondary"
            className="flex-1"
            leftIcon={<Icon name="MailPlus" size={16} />}
          >
            重新发送验证邮件
          </Button>
          <Button
            as={Link}
            to={ROUTES.login}
            className="flex-1"
            rightIcon={<Icon name="ArrowRight" size={16} />}
          >
            返回登录
          </Button>
        </div>
      </div>
    );
  };

  return (
    <>
      <Seo title="验证邮箱" noIndex />
      <AuthShell
        title="邮箱验证"
        subtitle="确认你的账号，以便我们保障账户安全。"
      >
        {renderBody()}
      </AuthShell>
    </>
  );
}
