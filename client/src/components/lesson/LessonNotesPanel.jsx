/**
 * `LessonNotesPanel` — private plain-text notes surface embedded in the
 * lesson player.
 *
 * All data / request logic lives in `useLessonNote`; this component is
 * presentational only (layout, controls, toasts, delete confirmation).
 *
 * Keyboard:
 *   The panel renders a real `<textarea>`, so the player page's global
 *   shortcut handler (`isEditableTarget`) automatically excludes it —
 *   Space / arrow keys / `c` never hijack typing here.
 *
 * Concurrency:
 *   Save / delete buttons disable while a request is in flight. The hook
 *   also drops stale responses when the lesson changes mid-flight.
 */

import { forwardRef, useImperativeHandle, useRef, useState } from 'react';

import {
  Button,
  ConfirmModal,
  Icon,
  IconButton,
  Spinner,
  Textarea,
  toast,
} from '../ui/index.js';
import { useLessonNote } from '../../hooks/useLessonNote.js';
import { formatRelativeTime } from '../../utils/formatDate.js';
import { cn } from '../../utils/cn.js';

const NEAR_LIMIT_THRESHOLD = 100;

export const LessonNotesPanel = forwardRef(function LessonNotesPanel(
  { lessonId },
  ref,
) {
  const note = useLessonNote(lessonId);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const containerRef = useRef(null);
  const textareaRef = useRef(null);

  const {
    status,
    note: savedNote,
    bodyText,
    setBodyText,
    isPinned,
    togglePinned,
    saving,
    deleting,
    dirty,
    canSave,
    trimmedLength,
    maxLength,
    save,
    remove,
    reload,
  } = note;

  // Imperative surface for the parent player page:
  //  - focusNotes(): scroll the panel into view and focus the textarea
  //    (used when arriving via a "?notes=1" / "#notes" link from the
  //    "My notes" dashboard).
  //  - isDirty(): synchronous check for unsaved edits, called before the
  //    page switches lessons so it can prompt for confirmation.
  useImperativeHandle(
    ref,
    () => ({
      focusNotes: () => {
        const container = containerRef.current;
        const textarea = textareaRef.current;
        if (container) {
          container.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (textarea) {
          // Defer focus until after the smooth scroll starts so the
          // browser doesn't jump the caret immediately.
          window.setTimeout(() => {
            textarea.focus();
            const len = textarea.value.length;
            try {
              textarea.setSelectionRange(len, len);
            } catch {
              /* some input types don't support setSelectionRange */
            }
          }, 250);
        }
      },
      isDirty: () => Boolean(dirty),
    }),
    [dirty],
  );

  const handleSave = async () => {
    try {
      const saved = await save();
      if (saved) toast.success('笔记已保存');
    } catch (error) {
      toast.error(error?.message ?? '保存失败，请重试。');
    }
  };

  const handleDelete = async () => {
    try {
      await remove();
      setConfirmDeleteOpen(false);
      toast.success('笔记已删除');
    } catch (error) {
      toast.error(error?.message ?? '删除失败，请重试。');
    }
  };

  const handleCopy = async () => {
    const text = bodyText.trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        // Legacy fallback for non-secure contexts / older browsers.
        const node = document.createElement('textarea');
        node.value = text;
        node.setAttribute('readonly', '');
        node.style.position = 'absolute';
        node.style.left = '-9999px';
        document.body.appendChild(node);
        node.select();
        document.execCommand('copy');
        document.body.removeChild(node);
      }
      toast.success('已复制到剪贴板');
    } catch {
      toast.error('复制失败，请手动选择文本复制。');
    }
  };

  const overLimit = trimmedLength > maxLength;
  const empty = trimmedLength === 0;
  const remaining = maxLength - trimmedLength;
  const nearLimit =
    !empty && !overLimit && remaining <= NEAR_LIMIT_THRESHOLD;
  const counterClass = cn(
    'text-xs tabular-nums',
    overLimit
      ? 'text-danger font-medium'
      : nearLimit
        ? 'text-warning font-medium'
        : 'text-text-subtle',
  );

  if (status === 'loading' || status === 'idle') {
    return (
      <section
        ref={containerRef}
        aria-label="课时笔记"
        className="rounded-2xl border border-border bg-bg-subtle p-5"
      >
        <div className="flex items-center gap-3">
          <Spinner size="sm" />
          <span className="text-sm text-text-muted">正在加载笔记…</span>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={containerRef}
      aria-label="课时笔记"
      className="rounded-2xl border border-border bg-bg-subtle"
    >
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Icon name="NotebookPen" size={18} className="text-primary" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-text">课时笔记</h2>
          {savedNote?.lastEditedAt && (
            <p className="truncate text-xs text-text-muted">
              上次编辑 · {formatRelativeTime(savedNote.lastEditedAt)}
            </p>
          )}
        </div>
        <IconButton
          aria-label="复制笔记正文"
          onClick={handleCopy}
          variant="ghost"
          disabled={saving || deleting || empty}
          title="复制正文"
        >
          <Icon name="Copy" size={16} />
        </IconButton>
        <IconButton
          aria-label={isPinned ? '取消置顶' : '置顶笔记'}
          onClick={togglePinned}
          variant={isPinned ? 'secondary' : 'ghost'}
          className={cn(isPinned && 'text-primary')}
          disabled={saving || deleting}
          title={isPinned ? '取消置顶' : '置顶笔记'}
        >
          <Icon name={isPinned ? 'PinOff' : 'Pin'} size={16} />
        </IconButton>
      </header>

      <div className="space-y-3 p-5">
        {status === 'error' && (
          <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
            <div className="flex items-start gap-2">
              <Icon name="AlertTriangle" size={16} className="mt-0.5 shrink-0" />
              <div className="flex-1">
                <p>无法加载笔记。</p>
                <button
                  type="button"
                  onClick={reload}
                  className="mt-1 text-xs font-medium underline underline-offset-2 hover:opacity-80"
                >
                  重试
                </button>
              </div>
            </div>
          </div>
        )}

        <Textarea
          ref={textareaRef}
          value={bodyText}
          onChange={(event) => setBodyText(event.target.value)}
          placeholder="记下关键概念、疑问或待复习点…（纯文本，最多 2000 字）"
          rows={6}
          autosize
          maxRows={16}
          maxLength={maxLength}
          showCounter={false}
          disabled={saving || deleting}
          aria-label="笔记正文"
        />

        <div className="flex flex-wrap items-center gap-3">
          <span className={counterClass}>
            {trimmedLength} / {maxLength}
          </span>

          {overLimit && (
            <span className="text-xs text-danger">内容超出字数上限</span>
          )}
          {!overLimit && nearLimit && (
            <span className="inline-flex items-center gap-1 text-xs text-warning">
              <Icon name="AlertTriangle" size={12} />
              还可输入 {remaining} 字
            </span>
          )}
          {empty && <span className="text-xs text-text-subtle">内容不能为空</span>}

          <div className="ml-auto flex items-center gap-2">
            {savedNote && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={saving || deleting}
                leftIcon={<Icon name="Trash2" size={14} />}
              >
                删除
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleSave}
              loading={saving}
              disabled={!canSave}
              leftIcon={!saving ? <Icon name="Save" size={14} /> : null}
            >
              保存
            </Button>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
        title="删除笔记？"
        description="此操作不可撤销，该课时的笔记将被永久删除。"
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        loading={deleting}
      />
    </section>
  );
});

export default LessonNotesPanel;
