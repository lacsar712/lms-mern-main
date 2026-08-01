/**
 * `/api/lesson-notes` route group — student-facing private lesson notes.
 *
 * Endpoints:
 *   GET    /mine           — paginated list of the requester's notes
 *   GET    /mine/summary   — per-course note count / pinned count aggregate
 *   PUT    /:lessonId      — upsert (create or update) the note on a lesson
 *   GET    /:lessonId      — read the note (200 + `{ note: null }` when absent)
 *   DELETE /:lessonId      — idempotent delete
 *
 * Route ordering: `/mine` and `/mine/summary` MUST be declared before
 * `/:lessonId` so Express does not capture the literal segments as lesson
 * ids. All routes require a valid JWT; the controller then verifies the
 * requester is enrolled in the parent course.
 */

import { Router } from 'express';

import {
  deleteLessonNote,
  getLessonNote,
  getMyLessonNotes,
  getMyLessonNotesSummary,
  upsertLessonNote,
} from '../controllers/lessonNote.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import {
  lessonNoteIdParamValidator,
  myLessonNotesSummaryValidator,
  myLessonNotesValidator,
  upsertLessonNoteValidator,
} from '../validators/lessonNote.validator.js';

const router = Router();

router.use(protect);

router.get('/mine/summary', myLessonNotesSummaryValidator, getMyLessonNotesSummary);
router.get('/mine', myLessonNotesValidator, getMyLessonNotes);

router
  .route('/:lessonId')
  .put(upsertLessonNoteValidator, upsertLessonNote)
  .get(lessonNoteIdParamValidator, getLessonNote)
  .delete(lessonNoteIdParamValidator, deleteLessonNote);

export default router;
