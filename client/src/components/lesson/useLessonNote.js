/**
 * `useLessonNote` — data + state machine for the per-lesson notes panel.
 *
 * Owns everything the `LessonNotesPanel` needs so the component stays
 * purely presentational:
 *
 *   - Loading: refetches whenever `lessonId` changes. A sequence counter
 *     (`requestSeq`) discards stale responses when the user flips
 *     through lessons faster than the network answers.
 *   - Draft state: the textarea is a controlled `draft` string, seeded
 *     from the saved note. `isDirty` compares the trimmed draft against
 *     the saved document so "保存" only fires when something changed.
 *   - Saving: `save()` trims, enforces the shared body rules
 *     (1..NOTE_BODY_MAX chars, plain text only) BEFORE hitting the API,
 *     then upserts. Server-side validation remains the source of truth;
 *     the client check only saves a wasted round-trip.
 *   - Pinning: with a saved note, `togglePin()` persists ONLY the pin
 *     flip against the SAVED body — an in-progress draft is never
 *     silently committed by a pin click. Before the first save the pin
 *     is local state that rides along with that save.
 *   - Concurrency: `pendingAction` ('save' | 'pin' | 'delete') disables
 *     every action while one is in flight, so double-clicks can't race
 *     two upserts.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { toast } from '../ui/index.js';
import {
  NOTE_BODY_MAX,
  deleteNote,
  getNote,
  upsertNote,
} from '../../services/lessonNote.service.js';

// Mirrors the server-side plain-text rule (see lessonNote.controller.js).
// Conservative on purpose: "a < b" does not match, real tags do.
const HTML_TAG_REGEX = /<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>/i;

/**
 * Validate a draft body. Returns a human-readable error message, or
 * `null` when the draft is saveable. Exported so the panel can disable
 * its submit affordance with the same rule the save path enforces.
 */
export const validateNoteDraft = (draft) => {
  const trimmed = (draft ?? '').trim();
  if (trimmed.length === 0) return '笔记内容不能为空。';
  if (trimmed.length > NOTE_BODY_MAX) {
    return `笔记最多 ${NOTE_BODY_MAX} 字（当前 ${trimmed.length} 字）。`;
  }
  if (HTML_TAG_REGEX.test(trimmed)) {
    return '笔记仅支持纯文本，请勿包含 HTML 标签。';
  }
  return null;
};

export function useLessonNote(lessonId) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [note, setNote] = useState(null);
  const [draft, setDraft] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    if (!lessonId) return undefined;
    let cancelled = false;
    const seq = (requestSeq.current += 1);

    setStatus('loading');
    setNote(null);
    setDraft('');
    setIsPinned(false);
    setPendingAction(null);

    (async () => {
      try {
        const resp = await getNote(lessonId);
        if (cancelled || seq !== requestSeq.current) return;
        const existing = resp?.note ?? null;
        setNote(existing);
        setDraft(existing?.bodyText ?? '');
        setIsPinned(Boolean(existing?.isPinned));
        setStatus('ready');
      } catch (error) {
        if (cancelled || seq !== requestSeq.current) return;
        setStatus('error');
        toast.error(error?.message ?? '无法加载本课时笔记。');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const persist = useCallback(
    async (action, payload) => {
      if (!lessonId || pendingAction) return false;
      setPendingAction(action);
      try {
        const resp = await upsertNote(lessonId, payload);
        const saved = resp?.note ?? null;
        setNote(saved);
        // Only an explicit save may overwrite the draft; a pin toggle
        // must leave whatever the user is typing untouched.
        if (action === 'save') {
          setDraft(saved?.bodyText ?? payload.bodyText);
        }
        setIsPinned(Boolean(saved?.isPinned));
        return true;
      } catch (error) {
        toast.error(error?.message ?? '保存笔记失败，请重试。');
        return false;
      } finally {
        setPendingAction(null);
      }
    },
    [lessonId, pendingAction],
  );

  const save = useCallback(async () => {
    const errorMessage = validateNoteDraft(draft);
    if (errorMessage) {
      toast.error(errorMessage);
      return false;
    }
    const ok = await persist('save', {
      bodyText: draft.trim(),
      isPinned,
    });
    if (ok) toast.success('笔记已保存');
    return ok;
  }, [draft, isPinned, persist]);

  const togglePin = useCallback(async () => {
    // Nothing saved yet — the pin is local and applies on first save.
    if (!note) {
      setIsPinned((value) => !value);
      return true;
    }
    return persist('pin', { bodyText: note.bodyText, isPinned: !isPinned });
  }, [note, isPinned, persist]);

  const remove = useCallback(async () => {
    if (!lessonId || !note || pendingAction) return false;
    setPendingAction('delete');
    try {
      await deleteNote(lessonId);
      setNote(null);
      setDraft('');
      setIsPinned(false);
      toast.success('笔记已删除');
      return true;
    } catch (error) {
      toast.error(error?.message ?? '删除笔记失败，请重试。');
      return false;
    } finally {
      setPendingAction(null);
    }
  }, [lessonId, note, pendingAction]);

  const isDirty = note
    ? draft.trim() !== note.bodyText || isPinned !== Boolean(note.isPinned)
    : draft.trim().length > 0;

  return {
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
    maxLength: NOTE_BODY_MAX,
  };
}

export default useLessonNote;
