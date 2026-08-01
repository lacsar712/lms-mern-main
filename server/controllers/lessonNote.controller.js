/**
 * LessonNote controller — student-owned plain-text notes bound to a lesson.
 *
 * Every handler enforces the same ownership gate:
 *   1. Resolve the lesson by id and derive its parent `courseId` from the
 *      lesson document (NEVER from the request body/query) so a client
 *      cannot attach a note to a course it never enrolled in.
 *   2. Load the requester's enrollment for that course; 403 when missing.
 *      Even instructors/admins must be enrolled to read/write notes
 *      through this surface — notes are private per-learner state.
 *   3. Scope every note query to `{ userId: req.user._id, lessonId }` so a
 *      user can never read or mutate another learner's document.
 *
 * Upsert semantics:
 *   The unique compound index `{ userId, lessonId }` guarantees at most
 *   one note per pair. `findOneAndUpdate(..., { upsert: true })` is the
 *   only race-safe way to implement "first save creates, later saves
 *   update the same row" — a client-side "fetch then decide" would still
 *   race under double-clicks.
 *
 * `lastEditedAt` is stamped explicitly on every successful write (never
 * synthesised from `updatedAt`, per the feature spec).
 */

import { Enrollment } from '../models/Enrollment.model.js';
import { Lesson } from '../models/Lesson.model.js';
import { LessonNote } from '../models/LessonNote.model.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex } from '../utils/escapeRegex.js';

import { LESSON_NOTE_PAGINATION_DEFAULTS } from '../validators/lessonNote.validator.js';

const COURSE_POPULATE = 'title slug';
const LESSON_POPULATE = 'title';

/**
 * Resolve the lesson + the requester's enrollment for the lesson's parent
 * course. Throws 404 when the lesson is missing and 403 when the user is
 * not enrolled — never reveal that a lesson exists to a non-enrolled
 * requester (would leak draft curriculum structure).
 */
const findEnrolledLessonContextOr403 = async (lessonId, user) => {
  const lesson = await Lesson.findById(lessonId).select('courseId');
  if (!lesson) throw ApiError.notFound('Lesson not found.');

  const enrollment = await Enrollment.findOne({
    userId: user._id,
    courseId: lesson.courseId,
  });

  if (!enrollment) {
    throw ApiError.forbidden('You must be enrolled in this course to manage lesson notes.');
  }

  return { lesson, enrollment };
};

/**
 * PUT /api/lesson-notes/:lessonId
 *
 * Upserts the requester's note for the lesson. `bodyText` is re-trimmed
 * defensively; `isPinned` defaults to false on create and is preserved
 * when omitted on update (only `bodyText` is required in the payload).
 */
export const upsertNote = asyncHandler(async (req, res) => {
  const { lesson } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  const bodyText = String(req.body.bodyText ?? '').trim();
  const isPinned =
    typeof req.body.isPinned === 'boolean' ? req.body.isPinned : undefined;

  const now = new Date();

  const note = await LessonNote.findOneAndUpdate(
    { userId: req.user._id, lessonId: lesson._id },
    {
      $set: {
        bodyText,
        courseId: lesson.courseId,
        lastEditedAt: now,
        ...(isPinned !== undefined && { isPinned }),
      },
      $setOnInsert: {
        userId: req.user._id,
        lessonId: lesson._id,
      },
    },
    {
      upsert: true,
      new: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  );

  res.json({ success: true, note });
});

/**
 * GET /api/lesson-notes/:lessonId
 *
 * Returns the requester's note for the lesson. "No note yet" is a normal
 * state — returns 200 with `{ note: null }`, reserving 404 for genuine
 * resource errors (e.g. missing lesson).
 */
export const getMyNoteForLesson = asyncHandler(async (req, res) => {
  const { lesson } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  const note = await LessonNote.findOne({
    userId: req.user._id,
    lessonId: lesson._id,
  }).lean();

  res.json({ success: true, note: note ?? null });
});

/**
 * DELETE /api/lesson-notes/:lessonId
 *
 * Idempotent: deleting a note that never existed still returns 204. We do
 * not 404 on a missing note because the end state ("no note for this
 * lesson") is identical regardless of prior existence.
 */
export const deleteMyNoteForLesson = asyncHandler(async (req, res) => {
  const { lesson } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  await LessonNote.deleteOne({
    userId: req.user._id,
    lessonId: lesson._id,
  });

  res.status(204).send();
});

/**
 * GET /api/lesson-notes/mine
 *
 * Paginated dashboard feed for the authenticated user. Populates the
 * trimmed course (title, slug) and lesson (title) projections so the UI
 * can render jump links without follow-up round-trips.
 *
 * Sort: `isPinned` descending, then `lastEditedAt` descending — pinned
 * notes always rank first, with most-recently-edited breaking ties.
 */
export const listMyNotes = asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    filter.bodyText = { $regex: escapeRegex(q), $options: 'i' };
  }

  if (req.query.pinnedOnly === 'true') {
    filter.isPinned = true;
  }

  // `courseId` is validated as a MongoId by the validator. It only ever
  // narrows the requester's OWN notes (filter is scoped to userId above),
  // so a forged id for a course they don't own simply returns an empty
  // list — no cross-tenant leak.
  if (typeof req.query.courseId === 'string' && req.query.courseId) {
    filter.courseId = req.query.courseId;
  }

  const page = Number.parseInt(req.query.page ?? '1', 10) || 1;
  const limit =
    Number.parseInt(req.query.limit ?? String(LESSON_NOTE_PAGINATION_DEFAULTS.defaultLimit), 10) ||
    LESSON_NOTE_PAGINATION_DEFAULTS.defaultLimit;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    LessonNote.find(filter)
      .sort({ isPinned: -1, lastEditedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('courseId', COURSE_POPULATE)
      .populate('lessonId', LESSON_POPULATE)
      .lean(),
    LessonNote.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      items,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * GET /api/lesson-notes/mine/summary
 *
 * Per-course breakdown of the requester's notes, aggregated server-side:
 *   [{ courseId, course: { title, slug }, count, pinnedCount }]
 *
 * Used by the "My notes" page to render a course filter rail. The
 * aggregation always scopes to `{ userId }`, so it can never surface
 * another learner's counts. We `$lookup` the Course collection for
 * title/slug in a single round-trip instead of N+1 querying.
 *
 * Sort: pinned courses first (a course with any pinned note ranks above
 * one with none), then by total note count descending.
 */
export const getMyNotesSummary = asyncHandler(async (req, res) => {
  const summary = await LessonNote.aggregate([
    { $match: { userId: req.user._id } },
    {
      $group: {
        _id: '$courseId',
        count: { $sum: 1 },
        pinnedCount: {
          $sum: { $cond: [{ $eq: ['$isPinned', true] }, 1, 0] },
        },
      },
    },
    {
      $lookup: {
        from: 'courses',
        localField: '_id',
        foreignField: '_id',
        as: 'course',
      },
    },
    { $unwind: { path: '$course', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        courseId: '$_id',
        count: 1,
        pinnedCount: 1,
        'course.title': 1,
        'course.slug': 1,
      },
    },
    { $sort: { pinnedCount: -1, count: -1 } },
  ]);

  res.json({ success: true, data: { items: summary } });
});

export default {
  upsertNote,
  getMyNoteForLesson,
  deleteMyNoteForLesson,
  listMyNotes,
  getMyNotesSummary,
};
