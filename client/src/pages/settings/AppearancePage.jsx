/**
 * Settings → Appearance.
 *
 * All four controls auto-save through `PreferencesContext.updatePreference`,
 * which already debounces the network sync. The page just renders the
 * controls and shows a "Saved" indicator after each change.
 *
 * Theme is exposed as a 3-way segmented selector (light / dark / system).
 * Font size and density use the same segmented widget so the visual
 * impact previews instantly when the user clicks — applying the class
 * to `<html>` / `<body>` happens in the context.
 */

import { Toggle } from '../../components/ui/index.js';
import { usePreferences } from '../../context/usePreferences.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  AutoSaveIndicator,
  SegmentedControl,
  SettingsRow,
} from './_settingsShared.jsx';
import { useAutoSaveIndicator } from './useAutoSaveIndicator.js';

const THEME_OPTIONS = [
  { value: 'light', label: '浅色', icon: 'Sun' },
  { value: 'dark', label: '深色', icon: 'Moon' },
  { value: 'system', label: '跟随系统', icon: 'Monitor' },
];

const FONT_SIZE_OPTIONS = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
];

const DENSITY_OPTIONS = [
  { value: 'compact', label: '紧凑' },
  { value: 'comfortable', label: '舒适' },
  { value: 'spacious', label: '宽松' },
];

export default function SettingsAppearancePage() {
  useDocumentTitle('外观设置');
  const { preferences, updatePreference } = usePreferences();
  const { status, markChanged } = useAutoSaveIndicator();

  const handleChange = (key, value) => {
    if (preferences[key] === value) return;
    updatePreference(key, value);
    markChanged();
  };

  return (
    <div className="space-y-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text">外观</h2>
          <p className="text-sm text-text-muted mt-0.5">
            自定义 Lumen 的外观与体验。更改会立即生效。
          </p>
        </div>
        <AutoSaveIndicator status={status} />
      </header>

      <SettingsRow
        label="主题"
        description="跟随操作系统，或选择固定外观。"
      >
        <SegmentedControl
          name="theme"
          value={preferences.theme}
          onChange={(value) => handleChange('theme', value)}
          options={THEME_OPTIONS}
        />
      </SettingsRow>

      <SettingsRow
        label="字号"
        description="缩放应用内正文大小。"
      >
        <SegmentedControl
          name="fontSize"
          value={preferences.fontSize}
          onChange={(value) => handleChange('fontSize', value)}
          options={FONT_SIZE_OPTIONS}
        />
      </SettingsRow>

      <SettingsRow
        label="内容密度"
        description="调整列表与卡片的间距。"
      >
        <SegmentedControl
          name="contentDensity"
          value={preferences.contentDensity}
          onChange={(value) => handleChange('contentDensity', value)}
          options={DENSITY_OPTIONS}
        />
      </SettingsRow>

      <SettingsRow
        label="动画"
        description="关闭后将在全平台遵循减少动态效果偏好。"
      >
        <Toggle
          checked={preferences.animations}
          onChange={(next) => handleChange('animations', next)}
          label={preferences.animations ? '已开启' : '已关闭'}
        />
      </SettingsRow>
    </div>
  );
}
