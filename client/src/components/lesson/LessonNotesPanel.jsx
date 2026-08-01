/**
 * LessonNotesPanel — private note editor embedded on the lesson player.
 *
 * Presentation only: data fetching, draft state, and save/delete mutations
 * live in `useLessonNote`. The native <textarea> keeps the player's global
 * keyboard shortcuts (Space / arrows / C) working because the page-level
 * handler already bails out whenever `event.target` is an editable element
 * (see `isEditableTarget` in LessonPlayerPage). We do NOT stopPropagation
 * or attach our own key handlers, so typing never fights the player.
 *
 * Invariants:
 *  - Save is disabled while empty or over the character cap (the server
 *    enforces the same bound independently).
 *  - Buttons are disabled during in-flight requests to prevent races.
 *  - Only after a successful save/delete do we surface a toast.
 *
 * Imperative API (forwardRef):
 *   `panelRef.current.focusNotes()` — scrolls the panel into view and
 *   focuses the textarea. Used by LessonPlayerPage to honour the
 *   `?notes=1` deep link from the dashboard "my notes" list.
 *
 * `onDirtyChange(isDirty)` is invoked whenever the draft diverges from
 * the persisted note so the lesson player can guard against navigating
 * away (switching lessons) and silently losing edits.
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import {
  Button,
  ConfirmModal,
  EmptyState,
  Icon,
  Spinner,
  Textarea,
  toast,
} from '../ui/index.js';
import { useLessonNote } from '../../hooks/useLessonNote.js';
import { NOTE_BODY_MAX } from '../../services/lessonNote.service.js';
import { cn } from '../../utils/cn.js';

const COPY_WARN_REMAINING = 100;

const copyTextToClipboard = async (text) => {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for non-secure contexts / older browsers — no new dependency.
  const node = document.createElement('textarea');
  node.value = text;
  node.setAttribute('readonly', '');
  node.style.position = 'absolute';
  node.style.left = '-9999px';
  document.body.appendChild(node);
  node.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(node);
  }
};

export const LessonNotesPanel = forwardRef(function LessonNotesPanel(
  { lessonId, onDirtyChange, autoFocusOnMount = false },
  ref,
) {
  const note = useLessonNote(lessonId);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const sectionRef = useRef(null);
  const textareaRef = useRef(null);

  const focusNotes = useCallback(() => {
    const section = sectionRef.current;
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // Defer focus until after the scroll starts; the textarea may still
    // be settling after the initial GET resolves.
    window.setTimeout(() => {
      textareaRef.current?.focus?.();
    }, 150);
  }, []);

  useImperativeHandle(ref, () => ({ focusNotes }), [focusNotes]);

  useEffect(() => {
    onDirtyChange?.(note.isDirty);
  }, [note.isDirty, onDirtyChange]);

  useEffect(() => {
    if (autoFocusOnMount && note.status === 'ready') {
      focusNotes();
    }
    // We intentionally only want this to run once per mount when the
    // initial load becomes ready (e.g. arriving via ?notes=1).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.status]);

  const handleSave = async () => {
    try {
      const saved = await note.save();
      if (saved) toast.success('笔记已保存');
    } catch (err) {
      toast.error(err?.message ?? '保存失败，请重试。');
    }
  };

  const handleDelete = async () => {
    try {
      await note.remove();
      setConfirmDeleteOpen(false);
      toast.success('笔记已删除');
    } catch (err) {
      toast.error(err?.message ?? '删除失败，请重试。');
    }
  };

  const handleCopy = async () => {
    const text = note.bodyText ?? '';
    if (!text.trim()) {
      toast.error('没有可复制的内容。');
      return;
    }
    try {
      await copyTextToClipboard(text);
      toast.success('正文已复制到剪贴板');
    } catch {
      toast.error('复制失败，请手动选择文本复制。');
    }
  };

  if (note.status === 'loading') {
    return (
      <section
        id="notes"
        ref={sectionRef}
        aria-label="课时笔记"
        className="rounded-xl border border-border bg-bg-subtle p-4"
      >
        <div className="flex items-center gap-2 text-sm text-text-muted">
          <Spinner size="xs" />
          正在加载笔记…
        </div>
      </section>
    );
  }

  if (note.status === 'error') {
    return (
      <section
        id="notes"
        ref={sectionRef}
        aria-label="课时笔记"
        className="rounded-xl border border-danger/30 bg-danger/5 p-4"
      >
        <EmptyState
          size="sm"
          icon="AlertTriangle"
          title="无法加载笔记"
          description={note.error}
          action={
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Icon name="RefreshCcw" size={14} />}
              onClick={note.reload}
            >
              重试
            </Button>
          }
        />
      </section>
    );
  }

  const overLimit = note.isOverLimit;
  const remaining = NOTE_BODY_MAX - note.length;
  const nearLimit = remaining >= 0 && remaining <= COPY_WARN_REMAINING;
  const counterClass = cn(
    'text-xs tabular-nums',
    overLimit
      ? 'text-danger font-medium'
      : nearLimit
        ? 'text-warning font-medium'
        : 'text-text-subtle',
  );

  return (
    <section
      id="notes"
      ref={sectionRef}
      aria-label="课时笔记"
      className="rounded-xl border border-border bg-bg-subtle scroll-mt-20"
    >
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Icon name="StickyNote" size={16} className="text-primary" />
          <h2 className="text-sm font-semibold text-text">我的笔记</h2>
          {note.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              <Icon name="Pin" size={11} />
              已置顶
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={note.saving || note.deleting}
          onClick={note.togglePinned}
          leftIcon={
            <Icon name={note.isPinned ? 'PinOff' : 'Pin'} size={14} />
          }
          aria-pressed={note.isPinned}
        >
          {note.isPinned ? '取消置顶' : '置顶'}
        </Button>
      </header>

      <div className="p-4">
        <Textarea
          ref={textareaRef}
          value={note.bodyText}
          onChange={(event) => note.setBodyText(event.target.value)}
          placeholder="记录关键概念、时间戳想法或待复习点…（纯文本，最多 2000 字）"
          rows={6}
          maxLength={NOTE_BODY_MAX}
          autosize
          disabled={note.saving || note.deleting}
          aria-label="笔记正文"
        />

        <div className="mt-2 flex items-center justify-between gap-3">
          <span className={counterClass} aria-live="polite">
            {overLimit
              ? `已超出 ${-remaining} 字`
              : nearLimit
                ? `还可输入 ${remaining} 字（${note.length} / ${NOTE_BODY_MAX}）`
                : `${note.length} / ${NOTE_BODY_MAX}`}
          </span>
          {note.isDirty && !note.saving && (
            <span className="text-xs text-text-subtle">有未保存的修改</span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={note.deleting || note.saving || !note.hasNote}
              loading={note.deleting}
              leftIcon={<Icon name="Trash2" size={14} />}
              onClick={() => setConfirmDeleteOpen(true)}
            >
              删除
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={note.saving || note.deleting || !note.bodyText.trim()}
              leftIcon={<Icon name="Copy" size={14} />}
              onClick={handleCopy}
            >
              复制正文
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            loading={note.saving}
            disabled={!note.canSave}
            leftIcon={<Icon name="Save" size={14} />}
          >
            保存笔记
          </Button>
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
        title="删除这条笔记？"
        description="删除后无法恢复，仪表盘的对应条目也会消失。"
        confirmLabel="删除"
        danger
        loading={note.deleting}
      />
    </section>
  );
});

export default LessonNotesPanel;
