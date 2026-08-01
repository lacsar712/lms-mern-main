/**
 * Lesson-note service.
 *
 * A learner's private, per-lesson plain-text notes. All routes require a
 * valid session and enrollment in the lesson's parent course (enforced
 * server-side):
 *   GET    /api/lesson-notes/mine          — my notes feed (page/limit/q/pinnedOnly/courseId)
 *   GET    /api/lesson-notes/mine/summary  — per-course rollup (count/pinnedCount)
 *   PUT    /api/lesson-notes/:lessonId      — upsert my note for a lesson
 *   GET    /api/lesson-notes/:lessonId      — my note for a lesson ({ note: null } if none)
 *   DELETE /api/lesson-notes/:lessonId      — delete my note for a lesson (idempotent)
 *
 * Each function returns the unwrapped `data` payload (never the axios
 * response), matching the rest of `services/*`.
 */

import api from '../api/axios.js';

export const getNote = async (lessonId) => {
  const { data } = await api.get(`/lesson-notes/${lessonId}`);
  return data;
};

export const saveNote = async (lessonId, payload) => {
  const { data } = await api.put(`/lesson-notes/${lessonId}`, payload);
  return data;
};

export const deleteNote = async (lessonId) => {
  const { data } = await api.delete(`/lesson-notes/${lessonId}`);
  return data;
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
  getNote,
  saveNote,
  deleteNote,
  getMyNotes,
  getMyNotesSummary,
};
