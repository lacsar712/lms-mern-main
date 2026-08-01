/**
 * `/api/lesson-notes` route group — student-owned lesson notes.
 *
 * Endpoints:
 *   GET    /mine          — paginated list of the requester's notes
 *   GET    /mine/summary  — per-course count / pinnedCount aggregation
 *   PUT    /:lessonId     — upsert the note for a lesson
 *   GET    /:lessonId     — read the note for a lesson ({ note: null } if absent)
 *   DELETE /:lessonId     — delete the note for a lesson (idempotent)
 *
 * Route ordering: `/mine` and `/mine/summary` are declared BEFORE
 * `/:lessonId` so Express matches the static segments instead of
 * capturing "mine"/"summary" as a lesson id.
 *
 * Auth: every route requires a valid JWT (`protect`); enrollment ownership
 * is enforced inside the controller (403 when the requester is not
 * enrolled in the lesson's parent course).
 */

import { Router } from 'express';

import {
  deleteMyNoteForLesson,
  getMyNoteForLesson,
  getMyNotesSummary,
  listMyNotes,
  upsertNote,
} from '../controllers/lessonNote.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  lessonNoteIdParamValidator,
  listMyNotesValidator,
  upsertNoteValidator,
} from '../validators/lessonNote.validator.js';

const router = Router();

router.use(protect);

/**
 * @openapi
 * /lesson-notes/mine:
 *   get:
 *     tags: [Lesson Notes]
 *     summary: List the authenticated user's lesson notes
 *     description: Returns a paginated, pinned-first feed of the requester's own notes. Supports substring search on `bodyText` and a `pinnedOnly` filter.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: page
 *         in: query
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - name: limit
 *         in: query
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 12 }
 *       - name: q
 *         in: query
 *         description: Case-insensitive substring filter against `bodyText`.
 *         schema: { type: string, maxLength: 100 }
 *       - name: pinnedOnly
 *         in: query
 *         schema: { type: string, enum: [true, false] }
 *       - name: courseId
 *         in: query
 *         description: Filter to notes within a single course (MongoId).
 *         schema: { type: string, pattern: '^[a-f0-9]{24}$' }
 *     responses:
 *       200:
 *         description: Paginated note list.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiSuccess'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         items:
 *                           type: array
 *                           items: { $ref: '#/components/schemas/LessonNote' }
 *                         page: { type: integer, example: 1 }
 *                         limit: { type: integer, example: 12 }
 *                         total: { type: integer, example: 3 }
 *                         totalPages: { type: integer, example: 1 }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
router.get('/mine', validate(listMyNotesValidator), listMyNotes);

/**
 * @openapi
 * /lesson-notes/mine/summary:
 *   get:
 *     tags: [Lesson Notes]
 *     summary: Per-course note count summary for the authenticated user
 *     description: Returns an aggregated list of courses the user has taken notes in, each with a total `count` and `pinnedCount`. Aggregation runs server-side.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Per-course summary.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiSuccess'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         items:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               courseId:
 *                                 type: string
 *                                 example: 6650b18a3a91c3a25c1f4c2a
 *                               count: { type: integer, example: 12 }
 *                               pinnedCount: { type: integer, example: 3 }
 *                               course:
 *                                 type: object
 *                                 properties:
 *                                   title: { type: string, example: Modern React Patterns }
 *                                   slug: { type: string, example: modern-react-patterns }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
router.get('/mine/summary', getMyNotesSummary);

/**
 * @openapi
 * /lesson-notes/{lessonId}:
 *   put:
 *     tags: [Lesson Notes]
 *     summary: Create or update the user's note for a lesson
 *     description: Upserts the single note owned by the requester for the given lesson. Enrollment in the lesson's course is required.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: lessonId
 *         in: path
 *         required: true
 *         schema: { type: string, pattern: '^[a-f0-9]{24}$' }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [bodyText]
 *             properties:
 *               bodyText:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 2000
 *                 description: Plain-text note body (trimmed server-side; HTML tags are rejected).
 *               isPinned:
 *                 type: boolean
 *                 default: false
 *     responses:
 *       200:
 *         description: Note saved.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiSuccess'
 *                 - type: object
 *                   properties:
 *                     note: { $ref: '#/components/schemas/LessonNote' }
 *       400: { $ref: '#/components/responses/BadRequest' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       422: { $ref: '#/components/responses/ValidationError' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
router.put(
  '/:lessonId',
  validate(lessonNoteIdParamValidator),
  validate(upsertNoteValidator),
  upsertNote,
);

/**
 * @openapi
 * /lesson-notes/{lessonId}:
 *   get:
 *     tags: [Lesson Notes]
 *     summary: Read the user's note for a lesson
 *     description: Returns `{ note: null }` (HTTP 200) when no note exists yet. 404 is reserved for a missing lesson resource.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: lessonId
 *         in: path
 *         required: true
 *         schema: { type: string, pattern: '^[a-f0-9]{24}$' }
 *     responses:
 *       200:
 *         description: The note, or `null` if none exists.
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/ApiSuccess'
 *                 - type: object
 *                   properties:
 *                     note:
 *                       oneOf:
 *                         - { $ref: '#/components/schemas/LessonNote' }
 *                         - { type: 'null' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
router.get('/:lessonId', validate(lessonNoteIdParamValidator), getMyNoteForLesson);

/**
 * @openapi
 * /lesson-notes/{lessonId}:
 *   delete:
 *     tags: [Lesson Notes]
 *     summary: Delete the user's note for a lesson
 *     description: Idempotent — deleting a note that does not exist still returns 204.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: lessonId
 *         in: path
 *         required: true
 *         schema: { type: string, pattern: '^[a-f0-9]{24}$' }
 *     responses:
 *       204: { description: Note removed (or never existed). }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/NotFound' }
 *       429: { $ref: '#/components/responses/RateLimited' }
 */
router.delete(
  '/:lessonId',
  validate(lessonNoteIdParamValidator),
  deleteMyNoteForLesson,
);

export default router;
