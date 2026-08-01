/**
 * `useLessonNote` — state machine for a single lesson's note on the
 * learner player page.
 *
 * Responsibilities (kept OUT of the presentational component):
 *  - Fetch the existing note on mount / lesson change.
 *  - Hold local editable state (`bodyText`, `isPinned`) and expose a
 *    `dirty` flag so the UI can enable/disable save.
 *  - Run upsert / delete mutations with in-flight guards so double-clicks
 *    cannot race (the server unique index is the authoritative backstop,
 *    but disabling buttons is the first line of defence).
 *  - Re-sync local state to the server response after every successful
 *    write so `lastEditedAt` and dirty state stay accurate.
 *
 * Returns a stable object the panel can destructure directly. Toast
 * messaging is intentionally left to the caller so this hook stays
 * presentation-agnostic.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import * as lessonNoteService from '../services/lessonNote.service.js';

const takeNote = (payload) => payload?.note ?? null;

export const useLessonNote = (lessonId) => {
  const [status, setStatus] = useState('idle'); // idle | loading | ready | error
  const [error, setError] = useState(null);

  const [note, setNote] = useState(null);
  const [bodyText, setBodyText] = useState('');
  const [isPinned, setIsPinned] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const attemptRef = useRef(0);

  const resetLocal = useCallback((serverNote) => {
    setNote(serverNote);
    setBodyText(serverNote?.bodyText ?? '');
    setIsPinned(serverNote?.isPinned ?? false);
  }, []);

  const load = useCallback(async () => {
    if (!lessonId) return;
    const myAttempt = ++attemptRef.current;
    setStatus('loading');
    setError(null);
    try {
      const payload = await lessonNoteService.getNote(lessonId);
      if (myAttempt !== attemptRef.current) return;
      resetLocal(takeNote(payload));
      setStatus('ready');
    } catch (err) {
      if (myAttempt !== attemptRef.current) return;
      setError(err);
      setStatus('error');
    }
  }, [lessonId, resetLocal]);

  useEffect(() => {
    load();
    return () => {
      attemptRef.current += 1;
    };
  }, [load]);

  const dirty =
    (note?.bodyText ?? '') !== bodyText ||
    Boolean(note?.isPinned) !== Boolean(isPinned);

  const trimmedLength = bodyText.trim().length;
  const overLimit = trimmedLength > lessonNoteService.NOTE_BODY_MAX;
  const canSave =
    !saving &&
    !deleting &&
    status === 'ready' &&
    trimmedLength >= 1 &&
    !overLimit &&
    (dirty || !note);

  const save = useCallback(async () => {
    if (!lessonId || !canSave) return null;
    const myAttempt = ++attemptRef.current;
    setSaving(true);
    setError(null);
    try {
      const payload = await lessonNoteService.upsertNote(lessonId, {
        bodyText: bodyText.trim(),
        isPinned,
      });
      if (myAttempt !== attemptRef.current) return null;
      const saved = takeNote(payload);
      resetLocal(saved);
      setStatus('ready');
      return saved;
    } catch (err) {
      if (myAttempt !== attemptRef.current) return null;
      setError(err);
      throw err;
    } finally {
      if (myAttempt === attemptRef.current) setSaving(false);
    }
  }, [lessonId, canSave, bodyText, isPinned, resetLocal]);

  const remove = useCallback(async () => {
    if (!lessonId || saving || deleting) return;
    const myAttempt = ++attemptRef.current;
    setDeleting(true);
    setError(null);
    try {
      await lessonNoteService.deleteNote(lessonId);
      if (myAttempt !== attemptRef.current) return;
      resetLocal(null);
      setStatus('ready');
    } catch (err) {
      if (myAttempt !== attemptRef.current) return;
      setError(err);
      throw err;
    } finally {
      if (myAttempt === attemptRef.current) setDeleting(false);
    }
  }, [lessonId, saving, deleting, resetLocal]);

  const togglePinned = useCallback(() => {
    setIsPinned((value) => !value);
  }, []);

  return {
    status,
    error,
    note,
    bodyText,
    setBodyText,
    isPinned,
    togglePinned,
    saving,
    deleting,
    dirty,
    canSave,
    trimmedLength,
    maxLength: lessonNoteService.NOTE_BODY_MAX,
    save,
    remove,
    reload: load,
  };
};

export default useLessonNote;
