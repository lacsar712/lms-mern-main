/**
 * `/api/lesson-notes` router — a learner's private per-lesson notes.
 *
 * Endpoints:
 *   PUT    /:lessonId    — upsert MY note for this lesson (one per lesson)
 *   GET    /:lessonId    — read MY note (`{ note: null }` when absent)
 *   DELETE /:lessonId    — remove MY note (idempotent, 204 either way)
 *   GET    /mine         — paginated list of ALL my notes (dashboard)
 *   GET    /mine/summary — per-course note counters (server-side $group)
 *
 * Auth: every route requires a valid JWT (`protect`); enrollment in the
 * lesson's parent course is enforced inside the controller (403 when
 * missing — the same gate protocol as the progress routes).
 *
 * Route-order note: the static `/mine` + `/mine/summary` segments are
 * declared BEFORE the `/:lessonId` routes so they are never swallowed by
 * the dynamic param matcher (same convention as the student quiz router).
 */

import { Router } from 'express';

import {
  deleteLessonNote,
  getLessonNote,
  getMyLessonNotes,
  getMyLessonNoteSummary,
  upsertLessonNote,
} from '../controllers/lessonNote.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  lessonNoteParamValidator,
  myLessonNotesValidator,
  upsertLessonNoteValidator,
} from '../validators/lessonNote.validator.js';

const router = Router();

router.use(protect);

router.get('/mine/summary', getMyLessonNoteSummary);

router.get('/mine', validate(myLessonNotesValidator), getMyLessonNotes);

router
  .route('/:lessonId')
  .put(validate(upsertLessonNoteValidator), upsertLessonNote)
  .get(validate(lessonNoteParamValidator), getLessonNote)
  .delete(validate(lessonNoteParamValidator), deleteLessonNote);

export default router;
