/**
 * Lesson-notes service — `/api/lesson-notes`.
 *
 * A learner's PRIVATE notes, one per lesson of an enrolled course:
 *
 *   PUT    /api/lesson-notes/:lessonId  — upsert my note (create-or-update
 *                                         the single per-lesson document)
 *   GET    /api/lesson-notes/:lessonId  — read my note (`{ note: null }`
 *                                         when I haven't written one yet)
 *   DELETE /api/lesson-notes/:lessonId  — remove my note (idempotent, 204)
 *   GET    /api/lesson-notes/mine       — paginated list across courses
 *                                         (pinned first, then lastEditedAt
 *                                         desc; course/lesson populated)
 *   GET    /api/lesson-notes/mine/summary — per-course counters aggregated
 *                                         server-side (count/pinnedCount)
 *
 * `NOTE_BODY_MAX` mirrors the server-side cap (`server/models/
 * LessonNote.model.js`) so the panel can enforce the same 1..2000
 * trimmed-length rule before a request ever leaves the browser. The
 * server check remains the source of truth.
 */

import api from '../api/axios.js';

export const NOTE_BODY_MAX = 2_000;

export const upsertNote = async (lessonId, { bodyText, isPinned }) => {
  const { data } = await api.put(`/lesson-notes/${lessonId}`, {
    bodyText,
    isPinned,
  });
  return data;
};

export const getNote = async (lessonId) => {
  const { data } = await api.get(`/lesson-notes/${lessonId}`);
  return data;
};

export const deleteNote = async (lessonId) => {
  await api.delete(`/lesson-notes/${lessonId}`);
};

export const getMyNotes = async (params = {}) => {
  const { data } = await api.get('/lesson-notes/mine', { params });
  return data;
};

export const getMyNotesSummary = async () => {
  const { data } = await api.get('/lesson-notes/mine/summary');
  return data;
};

export default {
  NOTE_BODY_MAX,
  upsertNote,
  getNote,
  deleteNote,
  getMyNotes,
  getMyNotesSummary,
};
