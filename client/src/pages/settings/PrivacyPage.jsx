/**
 * Settings → Privacy.
 *
 * Two binary preferences that control the public profile surface:
 *   - `showEmail`            — exposes the email field on `/u/:id`.
 *   - `showEnrolledCourses`  — exposes the learner stats counter.
 *
 * Both auto-save through `PreferencesContext`. The server enforces
 * the same flags when serving `GET /api/users/:id`, so flipping a
 * toggle here immediately changes what other users see.
 */

import { Toggle } from '../../components/ui/index.js';
import { usePreferences } from '../../context/usePreferences.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  AutoSaveIndicator,
  SettingsRow,
} from './_settingsShared.jsx';
import { useAutoSaveIndicator } from './useAutoSaveIndicator.js';

export default function SettingsPrivacyPage() {
  useDocumentTitle('隐私设置');
  const { preferences, updatePreference } = usePreferences();
  const { status, markChanged } = useAutoSaveIndicator();

  const handleChange = (key, value) => {
    updatePreference(`privacy.${key}`, value);
    markChanged();
  };

  const privacy = preferences.privacy ?? {};

  return (
    <div className="space-y-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text">隐私</h2>
          <p className="text-sm text-text-muted mt-0.5">
            选择其他学员在你的公开主页上可以看到什么。
          </p>
        </div>
        <AutoSaveIndicator status={status} />
      </header>

      <SettingsRow
        label="在公开主页显示邮箱"
        description="关闭后，即使对方已登录，你的邮箱也不会在 `/u/your-id` 显示。"
      >
        <Toggle
          checked={Boolean(privacy.showEmail)}
          onChange={(next) => handleChange('showEmail', next)}
          label={privacy.showEmail ? '可见' : '隐藏'}
        />
      </SettingsRow>

      <SettingsRow
        label="显示已报名课程数量"
        description="显示你正在学习的课程数量。不会分享具体课程名称。"
      >
        <Toggle
          checked={privacy.showEnrolledCourses !== false}
          onChange={(next) => handleChange('showEnrolledCourses', next)}
          label={
            privacy.showEnrolledCourses !== false ? '可见' : '隐藏'
          }
        />
      </SettingsRow>
    </div>
  );
}
