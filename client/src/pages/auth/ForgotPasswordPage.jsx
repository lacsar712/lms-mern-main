/**
 * `ForgotPasswordPage` — `/forgot-password`.
 *
 * Local / Docker demo mode does not send email. The page explains how to
 * recover access (test accounts or Settings → Account after login).
 */

import { Link } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import { Alert, Button, Icon } from '../../components/ui/index.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { ROUTES } from '../../utils/constants.js';
import AuthShell from './_AuthShell.jsx';

export default function ForgotPasswordPage() {
  useDocumentTitle('忘记密码');

  return (
    <>
      <Seo title="忘记密码" noIndex />
      <AuthShell
        title="本地模式无需邮件重置"
        subtitle="本演示环境不依赖外部邮箱服务。"
        footerLink={
          <>
            想起来了？{' '}
            <Link
              to={ROUTES.login}
              className="font-medium text-primary hover:underline underline-offset-4"
            >
              返回登录
            </Link>
          </>
        }
      >
        <div className="space-y-5">
          <Alert variant="info" title="如何处理忘记密码">
            <ul className="mt-2 list-disc pl-4 space-y-1 text-sm">
              <li>使用登录页提供的测试账号直接登录</li>
              <li>或自行注册新账号（注册后立刻可用，无需验证邮箱）</li>
              <li>已登录时可在「设置 → 账号」中修改密码</li>
            </ul>
          </Alert>

          <div className="rounded-xl border border-border bg-bg-muted/40 p-4 text-sm space-y-2">
            <p className="font-medium text-text">推荐测试账号</p>
            <p className="text-text-muted">
              管理员：<code className="text-text">admin@test.com</code> /{' '}
              <code className="text-text">Admin1234</code>
            </p>
            <p className="text-text-muted">
              讲师：<code className="text-text">instructor@test.com</code> /{' '}
              <code className="text-text">Teach1234</code>
            </p>
            <p className="text-text-muted">
              学员：<code className="text-text">student@test.com</code> /{' '}
              <code className="text-text">Student123</code>
            </p>
          </div>

          <Button
            as={Link}
            to={ROUTES.login}
            size="lg"
            className="w-full"
            rightIcon={<Icon name="ArrowRight" size={16} />}
          >
            返回登录
          </Button>
        </div>
      </AuthShell>
    </>
  );
}
