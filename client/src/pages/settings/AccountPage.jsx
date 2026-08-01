/**
 * Settings → Account.
 *
 * Three independent panels:
 *   1. Email (read-only) — surfacing it under Account avoids the
 *      classic "where do I change my email?" hunt; even though the
 *      field is locked, putting it here matches user expectation.
 *   2. 修改密码 — explicit submit, requires the current
 *      password (server-enforced; the client mirrors that contract
 *      so validation errors surface inline before the round-trip).
 *   3. 删除账号 — danger zone, gated by a `Modal` that
 *      requires the user to retype their password AND the literal
 *      string "DELETE" so they cannot fat-finger the action.
 *
 * On successful deletion we logout (which also clears the token and
 * redirects to `/login`).
 */

import { useState } from 'react';

import {
  Alert,
  Button,
  FormField,
  Icon,
  Input,
  Modal,
  toast,
} from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import * as authService from '../../services/auth.service.js';

const PASSWORD_MIN = 8;
const DELETE_CONFIRMATION = 'DELETE';

const validatePasswordChange = ({ currentPassword, newPassword, confirm }) => {
  const errors = {};
  if (!currentPassword) {
    errors.currentPassword = '请输入当前密码。';
  }
  if (!newPassword) {
    errors.newPassword = '请输入新密码。';
  } else if (newPassword.length < PASSWORD_MIN) {
    errors.newPassword = `至少使用 ${PASSWORD_MIN} 个字符。`;
  } else if (newPassword === currentPassword) {
    errors.newPassword = '新密码必须与当前密码不同。';
  }
  if (newPassword && confirm !== newPassword) {
    errors.confirm = '两次输入的密码不一致。';
  }
  return errors;
};

const EMPTY_PASSWORD_FORM = {
  currentPassword: '',
  newPassword: '',
  confirm: '',
};

export default function SettingsAccountPage() {
  const { user, logout, logoutAll } = useAuth();
  useDocumentTitle('账号设置');

  const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD_FORM);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [logoutAllSubmitting, setLogoutAllSubmitting] = useState(false);

  const handleLogoutAll = async () => {
    setLogoutAllSubmitting(true);
    try {
      await logoutAll();
      toast.success('已从所有其他设备退出登录。');
      setLogoutAllOpen(false);
    } catch (err) {
      toast.error(err?.message || '无法退出其他设备。');
    } finally {
      setLogoutAllSubmitting(false);
    }
  };

  const setPasswordField = (key) => (event) => {
    const value = event.target.value;
    setPasswordForm((prev) => ({ ...prev, [key]: value }));
    if (passwordErrors[key]) {
      setPasswordErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    const errors = validatePasswordChange(passwordForm);
    if (Object.keys(errors).length > 0) {
      setPasswordErrors(errors);
      return;
    }

    setPasswordSubmitting(true);
    try {
      await authService.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm(EMPTY_PASSWORD_FORM);
      toast.success('密码已更新。');
    } catch (error) {
      const message =
        error?.response?.data?.message ?? '无法更新密码。';
      // Surface the "current password is incorrect" path inline instead of
      // a transient toast — it's the most common authentication failure
      // and the user shouldn't have to re-read the toast.
      if (error?.response?.status === 401) {
        setPasswordErrors({ currentPassword: message });
      } else {
        toast.error(message);
      }
    } finally {
      setPasswordSubmitting(false);
    }
  };

  return (
    <div className="space-y-12">
      <section aria-labelledby="email-heading" className="space-y-3">
        <header>
          <h2 id="email-heading" className="text-lg font-semibold text-text">
            电子邮箱
          </h2>
          <p className="text-sm text-text-muted mt-0.5">
            这是你的登录身份。暂不支持更改邮箱 — 如有需要请联系客服。
          </p>
        </header>

        <FormField label="邮箱" hideLabel>
          {(props) => (
            <Input
              {...props}
              type="email"
              value={user?.email ?? ''}
              readOnly
              leadingIcon={<Icon name="Mail" size={16} />}
            />
          )}
        </FormField>
      </section>

      <section aria-labelledby="password-heading" className="space-y-4">
        <header>
          <h2 id="password-heading" className="text-lg font-semibold text-text">
            修改密码
          </h2>
          <p className="text-sm text-text-muted mt-0.5">
            至少使用 {PASSWORD_MIN} 个字符。混合字母、数字与符号可大幅提高安全性。
          </p>
        </header>

        <form onSubmit={handlePasswordSubmit} noValidate className="space-y-4">
          <FormField
            label="当前密码"
            required
            error={passwordErrors.currentPassword}
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={setPasswordField('currentPassword')}
              />
            )}
          </FormField>

          <FormField
            label="新密码"
            required
            error={passwordErrors.newPassword}
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={passwordForm.newPassword}
                onChange={setPasswordField('newPassword')}
              />
            )}
          </FormField>

          <FormField
            label="确认新密码"
            required
            error={passwordErrors.confirm}
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={passwordForm.confirm}
                onChange={setPasswordField('confirm')}
              />
            )}
          </FormField>

          <div className="flex justify-end">
            <Button type="submit" loading={passwordSubmitting}>
              更新密码
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="sessions-heading" className="space-y-4">
        <header>
          <h2
            id="sessions-heading"
            className="text-lg font-semibold text-text"
          >
            活跃会话
          </h2>
          <p className="text-sm text-text-muted mt-0.5">
            退出所有设备将结束你当前登录的其他浏览器、标签页与设备。若怀疑他人可访问你的账号，请使用此功能。
          </p>
        </header>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setLogoutAllOpen(true)}
            leftIcon={<Icon name="LogOut" size={16} />}
          >
            退出所有其他设备
          </Button>
        </div>
      </section>

      <section
        aria-labelledby="danger-heading"
        className="rounded-xl border border-danger/30 bg-danger/5 p-5 space-y-4"
      >
        <header className="flex items-start gap-3">
          <span className="mt-0.5 text-danger">
            <Icon name="AlertTriangle" size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <h2 id="danger-heading" className="text-lg font-semibold text-text">
              删除账号
            </h2>
            <p className="text-sm text-text-muted mt-0.5">
              这将永久删除你的个人资料、报名记录、学习进度与测验历史。此操作无法撤销。
            </p>
          </div>
        </header>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="danger"
            onClick={() => setDeleteOpen(true)}
            leftIcon={<Icon name="Trash2" size={16} />}
          >
            删除我的账号
          </Button>
        </div>
      </section>

      <DeleteAccountModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onDeleted={logout}
      />

      <Modal
        open={logoutAllOpen}
        onClose={() => (logoutAllSubmitting ? null : setLogoutAllOpen(false))}
        title="退出所有设备？"
        description="所有其他会话 — 浏览器、手机及任何已登录位置 — 都将被撤销。你将保持在此设备登录，直到手动退出。"
        size="sm"
        showCloseButton={!logoutAllSubmitting}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setLogoutAllOpen(false)}
              disabled={logoutAllSubmitting}
            >
              取消
            </Button>
            <Button
              variant="primary"
              onClick={handleLogoutAll}
              loading={logoutAllSubmitting}
            >
              退出全部设备
            </Button>
          </>
        }
      />
    </div>
  );
}

function DeleteAccountModal({ open, onClose, onDeleted }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const reset = () => {
    setPassword('');
    setConfirmation('');
    setError('');
  };

  const handleClose = () => {
    if (deleting) return;
    onClose();
    reset();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (confirmation !== DELETE_CONFIRMATION) {
      setError(`请输入 ${DELETE_CONFIRMATION} 以确认。`);
      return;
    }
    if (!password) {
      setError('请输入密码。');
      return;
    }

    setDeleting(true);
    setError('');
    try {
      await authService.deleteAccount({ password });
      toast.success('你的账号已删除。');
      onDeleted();
    } catch (err) {
      setError(err?.response?.data?.message ?? '无法删除账号。');
      setDeleting(false);
    }
  };

  const canDelete =
    password.length > 0 &&
    confirmation === DELETE_CONFIRMATION &&
    !deleting;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="删除账号？"
      description="此操作不可恢复。删除后我们无法找回你的数据。"
      size="sm"
      showCloseButton={!deleting}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={deleting}>
            保留账号
          </Button>
          <Button
            variant="danger"
            onClick={handleSubmit}
            loading={deleting}
            disabled={!canDelete}
          >
            删除账号
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField label="你的密码" required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={deleting}
            />
          )}
        </FormField>
        <FormField
          label={`输入 ${DELETE_CONFIRMATION} 以确认`}
          required
          helper="此举用于防止误删。"
        >
          {(props) => (
            <Input
              {...props}
              type="text"
              autoComplete="off"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              disabled={deleting}
            />
          )}
        </FormField>
        {error && (
          <Alert variant="danger" title="无法删除账号">
            {error}
          </Alert>
        )}
      </form>
    </Modal>
  );
}
