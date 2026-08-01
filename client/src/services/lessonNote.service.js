/**
 * Lesson notes service.
 *
 * Thin HTTP wrapper around `/api/lesson-notes`. All data/request logic
 * lives here (and in the `useLessonNote` hook) so the
 * `LessonNotesPanel` component stays presentational.
 *
 * Endpoints:
 *   GET    /lesson-notes/:lessonId      — my note on a lesson (note: null when absent)
 *   PUT    /lesson-notes/:lessonId      — upsert note
 *   DELETE /lesson-notes/:lessonId      — idempotent delete
 *   GET    /lesson-notes/mine           — paginated list across courses
 *   GET    /lesson-notes/mine/summary   — per-course note/pinned counts
 */

import api from '../api/axios.js';
import { PAGINATION_DEFAULTS } from '../utils/constants.js';

export const NOTE_BODY_MAX = 2000;

export const getLessonNote = async (lessonId) => {
  const { data } = await api.get(`/lesson-notes/${lessonId}`);
  return data;
};

export const saveLessonNote = async (lessonId, { bodyText, isPinned }) => {
  const { data } = await api.put(`/lesson-notes/${lessonId}`, {
    bodyText,
    isPinned,
  });
  return data;
};

export const deleteLessonNote = async (lessonId) => {
  const { data } = await api.delete(`/lesson-notes/${lessonId}`);
  return data;
};

/**
 * Toggle the pinned flag on an existing note. Reuses the upsert endpoint
 * (no extra API surface): we resend the stored `bodyText` alongside the
 * new `isPinned` so the server's single upsert path stays the source of
 * truth. The caller passes the note's current `bodyText` from the list.
 */
export const setLessonNotePinned = async (lessonId, { bodyText, isPinned }) => {
  const { data } = await api.put(`/lesson-notes/${lessonId}`, {
    bodyText,
    isPinned,
  });
  return data;
};

export const listMyLessonNotes = async ({
  page = PAGINATION_DEFAULTS.page,
  limit = PAGINATION_DEFAULTS.limit,
  q,
  pinnedOnly,
  courseId,
} = {}) => {
  const params = { page, limit };
  if (q) params.q = q;
  if (typeof pinnedOnly === 'boolean') params.pinnedOnly = pinnedOnly;
  if (courseId) params.courseId = courseId;
  const { data } = await api.get('/lesson-notes/mine', { params });
  return data;
};

export const getMyNotesSummary = async ({ courseId } = {}) => {
  const params = {};
  if (courseId) params.courseId = courseId;
  const { data } = await api.get('/lesson-notes/mine/summary', { params });
  return data;
};

export default {
  NOTE_BODY_MAX,
  getLessonNote,
  saveLessonNote,
  deleteLessonNote,
  setLessonNotePinned,
  listMyLessonNotes,
  getMyNotesSummary,
};
