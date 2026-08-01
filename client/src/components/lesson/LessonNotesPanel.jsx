/**
 * `LessonNotesPanel` — the learner's private note editor embedded in the
 * lesson player (below the action row).
 *
 * Purely presentational: all fetching, validation, and mutation logic
 * lives in `useLessonNote`; this component only maps hook state onto UI
 * primitives. Behaviour summary:
 *
 *   - Auto-loads the saved note into the controlled textarea on lesson
 *     entry; the panel-owned counter shows `len / 2000` and switches to
 *     a danger style when fewer than `CHAR_WARN_REMAINING` chars are
 *     left (the shared `Textarea` primitive is NOT modified for this).
 *   - "复制" copies the current plain-text body via the Clipboard API,
 *     with success/failure surfaced through the shared toast.
 *   - "保存" is disabled while pristine, empty, over-limit, or while any
 *     action is in flight (double-click can't race two upserts).
 *   - "置顶/取消置顶" flips the pin — persisted immediately when a saved
 *     note exists, otherwise applied to the first save.
 *   - "删除" goes through the shared `ConfirmModal` (the codebase's
 *     destructive-confirm pattern) and clears the panel.
 *   - Typing never hijacks the player's keyboard shortcuts: the page's
 *     `isEditableTarget` guard already ignores events from textareas.
 *
 * Deep-link focus:
 *   URLs shaped `…/learn/:lessonId?notes=1` (or `#notes`) scroll the
 *   panel into view and focus the textarea once the note has loaded —
 *   this is how the "我的笔记" page jumps straight back into writing.
 *
 * Unsaved-changes guard:
 *   When `guardRef` is provided the panel registers a `requestLeave`
 *   callback on it. `LessonPlayerPage` routes every user-initiated
 *   lesson switch through that callback; while the draft is dirty the
 *   panel opens a `ConfirmModal` instead of letting the navigation
 *   silently discard the edits. The modal + dirty state stay HERE — the
 *   page only holds the ref and a one-line wrapper.
 *
 * Rendered inside `LearnLayout`'s forced-dark chrome, so it uses the
 * same design tokens (`bg-bg-subtle`, `border-border`, …) as the rest
 * of the player surface.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

import {
  Button,
  ConfirmModal,
  Icon,
  IconButton,
  Spinner,
  Textarea,
  toast,
} from '../ui/index.js';
import { cn } from '../../utils/cn.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { useLessonNote } from './useLessonNote.js';

// Remaining characters at which the counter switches to the warning
// style so the limit never surprises the learner mid-sentence.
const CHAR_WARN_REMAINING = 100;

export function LessonNotesPanel({ lessonId, guardRef }) {
  const {
    status,
    note,
    draft,
    setDraft,
    isPinned,
    isDirty,
    pendingAction,
    save,
    togglePin,
    remove,
    maxLength,
  } = useLessonNote(lessonId);

  const busy = pendingAction !== null;
  const trimmedLength = draft.trim().length;
  const saveBlocked =
    busy || status !== 'ready' || !isDirty || trimmedLength === 0;

  // Character counter with near-limit warning (panel-owned, so the shared
  // Textarea primitive stays untouched).
  const charCount = draft.length;
  const charsRemaining = maxLength - charCount;
  const nearLimit = charsRemaining <= CHAR_WARN_REMAINING;

  // Copy the current body to the clipboard (plain text, as stored).
  // Primary path is the async Clipboard API (secure contexts); the
  // legacy `execCommand('copy')` fallback keeps the button working on
  // plain-HTTP deployments where `navigator.clipboard` is unavailable.
  const handleCopy = useCallback(async () => {
    const copyViaFallback = () => {
      const helper = document.createElement('textarea');
      helper.value = draft;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      try {
        return document.execCommand('copy');
      } catch {
        return false;
      } finally {
        helper.remove();
      }
    };

    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(draft);
        copied = true;
      } catch {
        copied = copyViaFallback();
      }
    } else {
      copied = copyViaFallback();
    }

    if (copied) toast.success('笔记正文已复制到剪贴板。');
    else toast.error('复制失败 — 请手动选择文本复制。');
  }, [draft]);

  // -----------------------------------------------------------------------
  // Deep-link focus: `?notes=1` (or `#notes`) → scroll + focus on ready.
  // -----------------------------------------------------------------------

  const [searchParams] = useSearchParams();
  const location = useLocation();
  const wantsNotesFocus =
    searchParams.get('notes') === '1' || location.hash === '#notes';
  const sectionRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!wantsNotesFocus || status !== 'ready') return;
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    textareaRef.current?.focus({ preventScroll: true });
  }, [wantsNotesFocus, status]);

  // -----------------------------------------------------------------------
  // Unsaved-changes leave guard (see file header).
  // -----------------------------------------------------------------------

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const pendingLeaveRef = useRef(null);
  const [discardOpen, setDiscardOpen] = useState(false);

  const requestLeave = useCallback((proceed) => {
    if (!isDirtyRef.current) {
      proceed();
      return;
    }
    pendingLeaveRef.current = proceed;
    setDiscardOpen(true);
  }, []);

  useEffect(() => {
    if (!guardRef) return undefined;
    guardRef.current = { requestLeave };
    return () => {
      guardRef.current = null;
    };
  }, [guardRef, requestLeave]);

  const closeDiscard = useCallback(() => {
    pendingLeaveRef.current = null;
    setDiscardOpen(false);
  }, []);

  const confirmDiscard = useCallback(() => {
    const proceed = pendingLeaveRef.current;
    closeDiscard();
    proceed?.();
  }, [closeDiscard]);

  // -----------------------------------------------------------------------
  // Delete (shared ConfirmModal pattern).
  // -----------------------------------------------------------------------

  const [deleteOpen, setDeleteOpen] = useState(false);

  const confirmDelete = useCallback(async () => {
    const ok = await remove();
    if (ok) setDeleteOpen(false);
  }, [remove]);

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------

  return (
    <section
      ref={sectionRef}
      id="notes"
      aria-labelledby="lesson-notes-heading"
      className="scroll-mt-4 rounded-xl border border-border bg-bg-subtle p-4 sm:p-6"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2
          id="lesson-notes-heading"
          className="flex items-center gap-2 text-sm font-semibold text-text"
        >
          <Icon name="StickyNote" size={16} className="text-primary" />
          课时笔记
          <span className="text-xs font-normal text-text-subtle">仅自己可见</span>
        </h2>
        <IconButton
          aria-label={isPinned ? '取消置顶' : '置顶笔记'}
          aria-pressed={isPinned}
          title={isPinned ? '取消置顶' : '置顶笔记'}
          onClick={togglePin}
          disabled={busy || status !== 'ready'}
          variant="ghost"
          className={cn('h-8 w-8', isPinned && 'text-primary')}
        >
          <Icon name={isPinned ? 'PinOff' : 'Pin'} size={16} />
        </IconButton>
      </div>

      {status === 'loading' ? (
        <div className="flex items-center justify-center py-8">
          <Spinner label="正在加载笔记…" />
        </div>
      ) : (
        <>
          <Textarea
            ref={textareaRef}
            autosize
            rows={3}
            maxRows={10}
            maxLength={maxLength}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="记录本课时的要点、疑问或待复习内容…"
            aria-label="课时笔记内容"
            aria-describedby="lesson-notes-counter"
            disabled={busy || status === 'error'}
          />

          <div className="mt-1 text-right">
            <span
              id="lesson-notes-counter"
              aria-live="polite"
              className={cn(
                'text-xs tabular-nums',
                nearLimit
                  ? 'font-semibold text-danger'
                  : 'text-text-subtle',
              )}
            >
              {charCount} / {maxLength}
              {nearLimit && charsRemaining >= 0
                ? `（剩余 ${charsRemaining} 字）`
                : ''}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-xs text-text-subtle">
              {note?.lastEditedAt
                ? `上次保存于 ${formatDateTime(note.lastEditedAt)}`
                : '笔记保存在当前课时下，可在「我的笔记」中回顾。'}
            </p>
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopy}
                disabled={busy || trimmedLength === 0}
                leftIcon={<Icon name="Copy" size={14} />}
              >
                复制
              </Button>
              {note && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                  disabled={busy}
                  leftIcon={<Icon name="Trash2" size={14} />}
                >
                  删除
                </Button>
              )}
              <Button
                size="sm"
                onClick={save}
                loading={pendingAction === 'save'}
                disabled={saveBlocked}
                leftIcon={<Icon name="Save" size={14} />}
              >
                保存
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
        title="删除这条笔记？"
        description="删除后不可恢复，课时页与「我的笔记」列表中的这条笔记都会消失。"
        confirmLabel="删除"
        danger
        loading={pendingAction === 'delete'}
      />

      <ConfirmModal
        open={discardOpen}
        onClose={closeDiscard}
        onConfirm={confirmDiscard}
        title="放弃未保存的修改？"
        description="当前课时的笔记有未保存的修改，离开后这些修改将丢失。"
        confirmLabel="放弃修改"
        cancelLabel="继续编辑"
        danger
      />
    </section>
  );
}

export default LessonNotesPanel;
