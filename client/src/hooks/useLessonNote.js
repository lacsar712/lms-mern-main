/**
 * `useLessonNote(lessonId)` — data + request state machine for a single
 * lesson's private note.
 *
 * This hook is the "logic half" of the notes feature on the lesson player:
 * it owns the network calls (via `note.service`), the load/save/delete
 * lifecycle, the draft `bodyText` + `isPinned` local state, and the derived
 * flags the panel needs (dirty, saving, canSave). The presentational half
 * (`LessonNotesPanel`) stays free of any axios / state-machine code.
 *
 * Behaviour:
 *   - On `lessonId` change: GET the existing note and hydrate the draft.
 *     A missing note (`{ note: null }`) is a normal empty state, not an error.
 *   - `save()` upserts; `remove()` deletes; both are guarded against
 *     concurrent double-submits via the `saving` flag so a rapid double
 *     click cannot fire two writes.
 *   - `togglePin()` persists the flip immediately (only meaningful once a
 *     note exists) so the "my notes" ordering reflects it without a manual
 *     save.
 *   - Race-safety: an `attemptId` ref discards responses from a stale
 *     lesson when the user navigates between lessons mid-request.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as noteService from '../services/note.service.js';
import { NOTE_BODY_MAX } from '../utils/constants.js';

const unwrapNote = (payload) => payload?.note ?? null;

export const useLessonNote = (lessonId) => {
  const [note, setNote] = useState(null);
  const [bodyText, setBodyText] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | loading | ready | error
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Guards against out-of-order responses when the lesson changes while a
  // GET is still in flight.
  const attemptRef = useRef(0);

  const hydrate = useCallback((nextNote) => {
    setNote(nextNote);
    setBodyText(nextNote?.bodyText ?? '');
    setIsPinned(Boolean(nextNote?.isPinned));
  }, []);

  useEffect(() => {
    if (!lessonId) return undefined;

    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;

    setStatus('loading');
    setError(null);

    noteService
      .getNote(lessonId)
      .then((payload) => {
        if (attemptRef.current !== attempt) return;
        hydrate(unwrapNote(payload));
        setStatus('ready');
      })
      .catch((err) => {
        if (attemptRef.current !== attempt) return;
        setStatus('error');
        setError(err?.message ?? '无法加载笔记。');
      });

    return () => {
      // Invalidate this attempt so a late resolve for the previous lesson
      // can't clobber the newly-selected lesson's draft.
      attemptRef.current += 1;
    };
  }, [lessonId, hydrate]);

  const trimmedLength = bodyText.trim().length;
  const isEmpty = trimmedLength === 0;
  const isTooLong = trimmedLength > NOTE_BODY_MAX;

  const isDirty = useMemo(() => {
    const original = note?.bodyText ?? '';
    return bodyText !== original;
  }, [bodyText, note]);

  const canSave = !saving && !deleting && !isEmpty && !isTooLong;

  const save = useCallback(async () => {
    if (!lessonId || saving || deleting) return null;
    const trimmed = bodyText.trim();
    if (trimmed.length === 0 || trimmed.length > NOTE_BODY_MAX) return null;

    setSaving(true);
    try {
      const payload = await noteService.saveNote(lessonId, {
        bodyText: trimmed,
        isPinned,
      });
      const saved = unwrapNote(payload);
      hydrate(saved);
      setStatus('ready');
      return saved;
    } finally {
      setSaving(false);
    }
  }, [lessonId, bodyText, isPinned, saving, deleting, hydrate]);

  const remove = useCallback(async () => {
    if (!lessonId || saving || deleting) return false;
    setDeleting(true);
    try {
      await noteService.deleteNote(lessonId);
      hydrate(null);
      setStatus('ready');
      return true;
    } finally {
      setDeleting(false);
    }
  }, [lessonId, saving, deleting, hydrate]);

  /**
   * Flip the pin state. When a saved note exists we persist immediately so
   * the dashboard ordering updates; otherwise we just track the intended
   * value locally for the first save.
   */
  const togglePin = useCallback(async () => {
    const next = !isPinned;
    setIsPinned(next);

    if (!note?._id || saving || deleting) return null;

    setSaving(true);
    try {
      const payload = await noteService.saveNote(lessonId, {
        bodyText: (note.bodyText ?? bodyText).trim(),
        isPinned: next,
      });
      const saved = unwrapNote(payload);
      hydrate(saved);
      return saved;
    } catch (err) {
      // Roll back the optimistic flip on failure.
      setIsPinned(!next);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [isPinned, note, lessonId, bodyText, saving, deleting, hydrate]);

  return {
    note,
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
    hasNote: Boolean(note?._id),
    save,
    remove,
    togglePin,
    maxLength: NOTE_BODY_MAX,
  };
};

export default useLessonNote;
