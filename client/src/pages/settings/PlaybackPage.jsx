/**
 * Settings → Playback.
 *
 * Two preferences that the lesson player consumes on mount:
 *   - `autoplayNext` — boolean, controls the post-lesson auto-advance.
 *   - `defaultSpeed` — number, one of the curated playback speeds.
 *
 * Both auto-save via `PreferencesContext`.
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

const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2×' },
];

export default function SettingsPlaybackPage() {
  useDocumentTitle('播放设置');
  const { preferences, updatePreference } = usePreferences();
  const { status, markChanged } = useAutoSaveIndicator();

  const playback = preferences.playback ?? {};
  const currentSpeed = Number(playback.defaultSpeed ?? 1);

  const handleChange = (key, value) => {
    updatePreference(`playback.${key}`, value);
    markChanged();
  };

  return (
    <div className="space-y-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text">播放</h2>
          <p className="text-sm text-text-muted mt-0.5">
            应用于每节视频课时的默认设置。你仍可在播放器中按课时覆盖。
          </p>
        </div>
        <AutoSaveIndicator status={status} />
      </header>

      <SettingsRow
        label="自动播放下一课时"
        description="课时结束后自动排队播放下一节。"
      >
        <Toggle
          checked={Boolean(playback.autoplayNext)}
          onChange={(next) => handleChange('autoplayNext', next)}
          label={playback.autoplayNext ? '开' : '关'}
        />
      </SettingsRow>

      <SettingsRow
        label="默认播放速度"
        description="每次打开播放器时应用。"
      >
        <SegmentedControl
          name="defaultSpeed"
          value={currentSpeed}
          onChange={(value) => handleChange('defaultSpeed', Number(value))}
          options={SPEED_OPTIONS}
        />
      </SettingsRow>
    </div>
  );
}
