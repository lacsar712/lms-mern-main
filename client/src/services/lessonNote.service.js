/**
 * Lesson notes service.
 *
 * All note operations are scoped to the authenticated user and a single
 * lesson. The server enforces enrollment ownership; this module only
 * shapes the HTTP calls.
 *
 * Endpoints:
 *   GET    /lesson-notes/:lessonId  — read note ({ note: null } if absent)
 *   PUT    /lesson-notes/:lessonId  — upsert note
 *   DELETE /lesson-notes/:lessonId  — delete note (idempotent)
 *   GET    /lesson-notes/mine       — paginated dashboard feed
 *   GET    /lesson-notes/mine/summary — per-course count aggregation
 */

import api from '../api/axios.js';

export const NOTE_BODY_MAX = 2000;

export const getNote = async (lessonId) => {
  const { data } = await api.get(`/lesson-notes/${lessonId}`);
  return data;
};

export const upsertNote = async (lessonId, { bodyText, isPinned } = {}) => {
  const payload = { bodyText };
  if (typeof isPinned === 'boolean') payload.isPinned = isPinned;
  const { data } = await api.put(`/lesson-notes/${lessonId}`, payload);
  return data;
};

export const deleteNote = async (lessonId) => {
  const { data } = await api.delete(`/lesson-notes/${lessonId}`);
  return data;
};

export const listMyNotes = async ({
  page = 1,
  limit = 12,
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

export const getMyNotesSummary = async () => {
  const { data } = await api.get('/lesson-notes/mine/summary');
  return data;
};

export default {
  NOTE_BODY_MAX,
  getNote,
  upsertNote,
  deleteNote,
  listMyNotes,
  getMyNotesSummary,
};
