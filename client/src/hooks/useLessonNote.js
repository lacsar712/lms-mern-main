/**
 * useLessonNote — data/state machine for the per-lesson notes editor.
 *
 * Owns:
 *   - loading the existing note on lesson mount (`GET /:lessonId`),
 *   - local draft state (`bodyText`, `isPinned`),
 *   - save / delete mutations against the upsert endpoint,
 *   - a tiny "dirty / saving" status flag the panel uses to disable
 *     buttons and avoid double-submits.
 *
 * UI concerns (textarea rendering, toasts, layout) live in
 * `LessonNotesPanel`; this hook is intentionally framework-agnostic
 * about how the draft is rendered, which keeps LessonPlayerPage thin.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import * as lessonNoteService from '../services/lessonNote.service.js';
import { NOTE_BODY_MAX } from '../services/lessonNote.service.js';

const STATUS = Object.freeze({
  LOADING: 'loading',
  READY: 'ready',
  ERROR: 'error',
});

export const useLessonNote = (lessonId) => {
  const [status, setStatus] = useState(STATUS.LOADING);
  const [error, setError] = useState(null);
  const [bodyText, setBodyText] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [savedNote, setSavedNote] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!lessonId) return;
    const requestId = ++requestIdRef.current;
    setStatus(STATUS.LOADING);
    setError(null);
    try {
      const resp = await lessonNoteService.getLessonNote(lessonId);
      if (requestId !== requestIdRef.current) return;
      const note = resp?.note ?? null;
      setSavedNote(note);
      setBodyText(note?.bodyText ?? '');
      setIsPinned(note?.isPinned ?? false);
      setStatus(STATUS.READY);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err?.message ?? '无法加载笔记。');
      setStatus(STATUS.ERROR);
    }
  }, [lessonId]);

  useEffect(() => {
    load();
  }, [load]);

  const trimmed = bodyText.trim();
  const length = bodyText.length;
  const isEmpty = trimmed.length === 0;
  const isOverLimit = length > NOTE_BODY_MAX;
  const canSave =
    !saving && !deleting && status === STATUS.READY && !isEmpty && !isOverLimit;

  const isDirty =
    status === STATUS.READY &&
    (trimmed !== (savedNote?.bodyText ?? '') ||
      Boolean(isPinned) !== Boolean(savedNote?.isPinned));

  const save = useCallback(async () => {
    if (!lessonId || !canSave) return null;
    setSaving(true);
    try {
      const resp = await lessonNoteService.saveLessonNote(lessonId, {
        bodyText: trimmed,
        isPinned,
      });
      const note = resp?.note ?? null;
      setSavedNote(note);
      setBodyText(note?.bodyText ?? '');
      setIsPinned(note?.isPinned ?? false);
      return note;
    } finally {
      setSaving(false);
    }
  }, [canSave, isPinned, lessonId, trimmed]);

  const remove = useCallback(async () => {
    if (!lessonId || saving || deleting) return;
    setDeleting(true);
    try {
      await lessonNoteService.deleteLessonNote(lessonId);
      setSavedNote(null);
      setBodyText('');
      setIsPinned(false);
    } finally {
      setDeleting(false);
    }
  }, [deleting, lessonId, saving]);

  const togglePinned = useCallback(() => {
    if (saving || deleting || status !== STATUS.READY) return;
    setIsPinned((value) => !value);
  }, [deleting, saving, status]);

  return {
    status,
    error,
    bodyText,
    setBodyText,
    isPinned,
    togglePinned,
    length,
    isEmpty,
    isOverLimit,
    isDirty,
    canSave,
    saving,
    deleting,
    hasNote: Boolean(savedNote),
    save,
    remove,
    reload: load,
  };
};

export default useLessonNote;
