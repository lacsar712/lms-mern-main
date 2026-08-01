/**
 * `LessonNotesPanel` — the learner's private note surface for the active
 * lesson, embedded in the lesson player's center column.
 *
 * This is the presentational half of the notes feature: it renders the
 * controlled textarea, the character counter, and the save / delete / pin
 * controls. ALL data + request logic lives in `useLessonNote` — this
 * component never touches axios or the note service directly.
 *
 * Round-2 additions (props, not inlined logic):
 *   - `autoFocus`: when true (deep-link `?notes=1` / `#notes`), the panel
 *     scrolls into view and focuses the textarea on mount.
 *   - `onDirtyChange(dirty)`: surfaces the unsaved-changes flag upward so
 *     the player can warn before a lesson switch discards edits.
 *   - `ref`: exposes `focusEditor()` + `isDirty` so the player can focus /
 *     inspect the panel imperatively (e.g. after a deferred navigation).
 *
 * Alignment notes:
 *   - The textarea is a real editable element, so the lesson player's
 *     `isEditableTarget` guard already excludes it from the Space / arrow
 *     shortcut handler — typing a note never triggers lesson navigation.
 *   - Feedback uses the shared `toast` system (Simplified Chinese copy),
 *     matching `handleToggleComplete` on the player page.
 *   - Delete goes through the shared `ConfirmModal` (destructive pattern).
 *   - Buttons disable while a write is in flight to prevent double-submit
 *     races.
 */

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import {
  Button,
  ConfirmModal,
  Icon,
  Textarea,
  toast,
} from '../ui/index.js';
import { useLessonNote } from '../../hooks/useLessonNote.js';
import { cn } from '../../utils/cn.js';

// How many characters from the ceiling we start warning the user. Uses the
// existing `warning` design token so the counter goes amber before red.
const NEAR_LIMIT_REMAINING = 100;

/**
 * Copy plain text to the clipboard using the async Clipboard API, falling
 * back to a hidden-textarea + `execCommand('copy')` for older browsers or
 * non-secure contexts. Both are built-in browser primitives — no new
 * dependency. Resolves true on success.
 */
const copyPlainText = async (text) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path (e.g. permission denied / insecure).
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

export const LessonNotesPanel = forwardRef(function LessonNotesPanel(
  { lessonId, autoFocus = false, onDirtyChange },
  ref,
) {
  const {
    bodyText,
    setBodyText,
    isPinned,
    status,
    error,
    saving,
    deleting,
    trimmedLength,
    isEmpty,
    isTooLong,
    isDirty,
    canSave,
    hasNote,
    save,
    remove,
    togglePin,
    maxLength,
  } = useLessonNote(lessonId);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const sectionRef = useRef(null);
  const textareaRef = useRef(null);

  // Imperatively focus the editor: scroll the panel into view, then focus
  // and drop the caret at the end of any existing text.
  const focusEditor = () => {
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const node = textareaRef.current;
    if (node) {
      node.focus();
      const end = node.value.length;
      try {
        node.setSelectionRange(end, end);
      } catch {
        // Some inputs don't support selection ranges — focus is enough.
      }
    }
  };

  useImperativeHandle(ref, () => ({ focusEditor, isDirty }), [isDirty]);

  // Deep-link focus: once the note has loaded (so the textarea holds the
  // real value), honour the `autoFocus` request exactly once.
  const autoFocusedRef = useRef(false);
  useEffect(() => {
    if (!autoFocus || autoFocusedRef.current) return;
    if (status !== 'ready') return;
    autoFocusedRef.current = true;
    // Defer to the next frame so layout has settled before we scroll.
    const raf = requestAnimationFrame(focusEditor);
    return () => cancelAnimationFrame(raf);
  }, [autoFocus, status]);

  // Bubble the dirty flag up so the player can guard lesson switches.
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // On unmount, clear any lingering dirty signal in the parent.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const handleSave = async () => {
    if (!canSave) return;
    try {
      await save();
      toast.success('笔记已保存');
    } catch (err) {
      toast.error(err?.message ?? '无法保存笔记。');
    }
  };

  const handleDelete = async () => {
    try {
      await remove();
      setConfirmOpen(false);
      toast.success('笔记已删除');
    } catch (err) {
      toast.error(err?.message ?? '无法删除笔记。');
    }
  };

  const handleTogglePin = async () => {
    try {
      await togglePin();
      toast.success(isPinned ? '已取消置顶' : '已置顶到「我的笔记」');
    } catch (err) {
      toast.error(err?.message ?? '无法更新置顶状态。');
    }
  };

  const handleCopy = async () => {
    const text = bodyText.trim();
    if (!text) return;
    const ok = await copyPlainText(text);
    if (ok) toast.success('已复制笔记正文');
    else toast.error('复制失败，请手动选择文本。');
  };

  const counterInvalid = isTooLong || (trimmedLength === 0 && bodyText.length > 0);
  // Amber warning as the body approaches the ceiling (but is still valid).
  const remaining = maxLength - trimmedLength;
  const nearLimit =
    !counterInvalid && remaining <= NEAR_LIMIT_REMAINING && trimmedLength > 0;

  return (
    <section
      ref={sectionRef}
      aria-labelledby="lesson-notes-heading"
      className="flex flex-col gap-4 border-t border-border pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="lesson-notes-heading"
            className="flex items-center gap-2 text-lg font-semibold text-text"
          >
            <Icon name="NotebookPen" size={18} className="text-primary" />
            我的笔记
          </h2>
          <p className="text-sm text-text-muted">
            只有你能看到这条笔记，随本课时保存。
          </p>
        </div>

        {hasNote && (
          <Button
            variant={isPinned ? 'secondary' : 'ghost'}
            size="sm"
            onClick={handleTogglePin}
            loading={saving}
            leftIcon={<Icon name={isPinned ? 'PinOff' : 'Pin'} size={14} />}
            className={cn(isPinned && 'text-primary')}
          >
            {isPinned ? '取消置顶' : '置顶'}
          </Button>
        )}
      </div>

      {status === 'loading' ? (
        <div className="flex items-center gap-2 text-sm text-text-muted">
          <Icon name="Loader" size={14} className="animate-spin" />
          正在加载笔记…
        </div>
      ) : status === 'error' ? (
        <div className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">
          {error ?? '无法加载笔记。'}
        </div>
      ) : (
        <>
          <Textarea
            ref={textareaRef}
            value={bodyText}
            onChange={(event) => setBodyText(event.target.value)}
            rows={5}
            maxLength={maxLength}
            placeholder="记下关键概念、时间戳想法或待复习点…"
            aria-label="课时笔记"
            aria-invalid={counterInvalid || undefined}
            disabled={saving || deleting}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={cn(
                'text-xs tabular-nums',
                counterInvalid
                  ? 'text-danger font-medium'
                  : nearLimit
                    ? 'text-warning font-medium'
                    : 'text-text-subtle',
              )}
              aria-live="polite"
            >
              {trimmedLength} / {maxLength}
              {nearLimit && `（仅剩 ${remaining} 字）`}
            </span>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopy}
                disabled={saving || deleting || trimmedLength === 0}
                leftIcon={<Icon name="Copy" size={14} />}
              >
                复制正文
              </Button>
              {hasNote && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmOpen(true)}
                  disabled={saving || deleting}
                  leftIcon={<Icon name="Trash2" size={14} />}
                  className="text-danger"
                >
                  删除
                </Button>
              )}
              <Button
                size="sm"
                onClick={handleSave}
                loading={saving}
                disabled={!canSave}
                leftIcon={<Icon name="Save" size={14} />}
              >
                {hasNote && !isDirty ? '已保存' : '保存'}
              </Button>
            </div>
          </div>

          {isEmpty && bodyText.length > 0 && (
            <p className="text-xs text-danger">笔记不能为空白内容。</p>
          )}
          {isTooLong && (
            <p className="text-xs text-danger">
              笔记不能超过 {maxLength} 个字符。
            </p>
          )}
        </>
      )}

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
        title="删除笔记？"
        description="删除后无法恢复，本课时的笔记将被清除。"
        confirmLabel="删除"
        danger
        loading={deleting}
      />
    </section>
  );
});

export default LessonNotesPanel;
