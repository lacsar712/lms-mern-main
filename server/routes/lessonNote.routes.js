/**
 * `/api/lesson-notes` route group — a learner's private, per-lesson notes.
 *
 * Endpoints:
 *   GET    /mine/summary — per-course rollup (count / pinnedCount)
 *   GET    /mine        — paginated feed of the requester's notes
 *                         (?page, ?limit, ?q, ?pinnedOnly, ?courseId)
 *   PUT    /:lessonId   — upsert the note for a lesson
 *   GET    /:lessonId   — read the note for a lesson (200 + { note: null }
 *                         when none exists)
 *   DELETE /:lessonId   — delete the note for a lesson (idempotent)
 *
 * Route ORDER matters: the static `/mine/summary` and `/mine` segments are
 * declared BEFORE the parametric `/:lessonId` so a request to those paths is
 * never captured as a lessonId (which would then 422 on the ObjectId
 * validator).
 *
 * Auth: every route requires a valid JWT (`protect`); enrollment ownership
 * is enforced inside the controller (403 if the requester is not enrolled
 * in the lesson's parent course). Instructors/admins get no special read
 * access to other users' notes — the controller always scopes by
 * `req.user._id`.
 */

import { Router } from 'express';

import {
  deleteNote,
  getMyNotes,
  getMyNotesSummary,
  getNote,
  saveNote,
} from '../controllers/lessonNote.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  lessonNoteParamValidator,
  myNotesValidator,
  upsertNoteValidator,
} from '../validators/lessonNote.validator.js';

const router = Router();

router.use(protect);

router.get('/mine/summary', getMyNotesSummary);
router.get('/mine', validate(myNotesValidator), getMyNotes);

router
  .route('/:lessonId')
  .put(validate(upsertNoteValidator), saveNote)
  .get(validate(lessonNoteParamValidator), getNote)
  .delete(validate(lessonNoteParamValidator), deleteNote);

export default router;
