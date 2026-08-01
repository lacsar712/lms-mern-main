/**
 * Settings → Notifications.
 *
 * Two transactional email toggles. Auto-saves through
 * `PreferencesContext`; the server uses these flags when deciding
 * whether to dispatch enrollment / quiz-graded notifications.
 *
 * Marketing emails would live next to these once we ship them — the
 * row layout is designed to scale to N toggles without redesign.
 */

import { Toggle } from '../../components/ui/index.js';
import { usePreferences } from '../../context/usePreferences.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  AutoSaveIndicator,
  SettingsRow,
} from './_settingsShared.jsx';
import { useAutoSaveIndicator } from './useAutoSaveIndicator.js';

export default function SettingsNotificationsPage() {
  useDocumentTitle('通知设置');
  const { preferences, updatePreference } = usePreferences();
  const { status, markChanged } = useAutoSaveIndicator();

  const notifications = preferences.notifications ?? {};

  const handleChange = (key, value) => {
    updatePreference(`notifications.${key}`, value);
    markChanged();
  };

  return (
    <div className="space-y-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text">通知</h2>
          <p className="text-sm text-text-muted mt-0.5">
            选择哪些事务性邮件会发送到你的收件箱。未经明确同意，我们不会发送营销邮件。
          </p>
        </div>
        <AutoSaveIndicator status={status} />
      </header>

      <SettingsRow
        label="报名确认"
        description="每当我报名新课程时，向我发送确认邮件。"
      >
        <Toggle
          checked={notifications.emailOnEnroll !== false}
          onChange={(next) => handleChange('emailOnEnroll', next)}
          label={notifications.emailOnEnroll !== false ? '开' : '关'}
        />
      </SettingsRow>

      <SettingsRow
        label="测验结果"
        description="测验批改完成后（通过或未通过）向我发送邮件。"
      >
        <Toggle
          checked={notifications.emailOnQuizGraded !== false}
          onChange={(next) => handleChange('emailOnQuizGraded', next)}
          label={notifications.emailOnQuizGraded !== false ? '开' : '关'}
        />
      </SettingsRow>
    </div>
  );
}
