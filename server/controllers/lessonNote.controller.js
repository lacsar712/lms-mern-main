/**
 * Lesson-note controller — a learner's private, plain-text notes bound to a
 * single lesson (`/api/lesson-notes`).
 *
 * Every mutating / reading handler for a specific lesson:
 *   1. Resolves the lesson by id and derives the parent `courseId` from the
 *      lesson document (NOT from the request body/query) so a client cannot
 *      attach a note to a lesson in a course it never enrolled in.
 *   2. Loads the requester's enrollment for that course and 403s when it is
 *      missing — mirrors `progress.controller.js` exactly, so the auth
 *      posture (401 unauthenticated → 403 unenrolled → 404 missing lesson)
 *      is identical to the rest of the student surface. Notes are private
 *      per-learner state; instructors/admins do not read them here.
 *
 * Single-note-per-lesson is guaranteed by the compound unique index
 * `{ userId, lessonId }` on the model. `saveNote` performs a race-safe
 * `findOneAndUpdate(..., { upsert: true })`: the first save inserts, every
 * later save updates the same document. We never "find then decide" on the
 * client OR here — the DB index is the tie-breaker under concurrency.
 */

import { Enrollment } from '../models/Enrollment.model.js';
import { Lesson } from '../models/Lesson.model.js';
import { LessonNote } from '../models/LessonNote.model.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex } from '../utils/escapeRegex.js';

import { LESSON_NOTE_PAGINATION_DEFAULTS } from '../validators/lessonNote.validator.js';

/**
 * Resolve the lesson + the requester's enrollment for the lesson's parent
 * course. Throws 404 when the lesson is missing and 403 when the user is
 * not enrolled — never reveal that a lesson exists to a non-enrolled caller
 * (would leak draft curriculum structure). Returns the parent `courseId`
 * so callers can stamp it onto the note document.
 */
const findEnrolledLessonContextOr403 = async (lessonId, user) => {
  const lesson = await Lesson.findById(lessonId).select('courseId');
  if (!lesson) throw ApiError.notFound('Lesson not found.');

  const enrollment = await Enrollment.exists({
    userId: user._id,
    courseId: lesson.courseId,
  });

  if (!enrollment) {
    throw ApiError.forbidden('You must be enrolled in this course to manage notes.');
  }

  return { courseId: lesson.courseId };
};

/**
 * PUT /api/lesson-notes/:lessonId
 *
 * Upsert the requester's note for this lesson. First save creates, later
 * saves update the same document. `bodyText` has already been stripped of
 * HTML + trimmed + length-checked by the validator; `lastEditedAt` is
 * stamped server-side on every successful write. Returns the full note.
 */
export const saveNote = asyncHandler(async (req, res) => {
  const { courseId } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  const update = {
    bodyText: req.body.bodyText,
    lastEditedAt: new Date(),
    // Set the immutable ownership triple on insert only — never let a later
    // update rewrite who/what a note belongs to.
    $setOnInsert: {
      userId: req.user._id,
      courseId,
      lessonId: req.params.lessonId,
    },
  };

  // `isPinned` is optional on save: only apply it when the client actually
  // sent it, so a plain "save body" call doesn't silently un-pin a note.
  if (Object.prototype.hasOwnProperty.call(req.body, 'isPinned')) {
    update.isPinned = req.body.isPinned;
  }

  try {
    const note = await LessonNote.findOneAndUpdate(
      { userId: req.user._id, lessonId: req.params.lessonId },
      update,
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    ).lean();

    res.json({ success: true, note });
  } catch (err) {
    // Race-safe guard: two concurrent first-saves can both attempt an
    // insert; the unique index lets exactly one win. Surface the loser as a
    // 409 rather than leaking the raw E11000.
    if (err?.code === 11000) {
      throw ApiError.conflict('A note for this lesson already exists.');
    }
    throw err;
  }
});

/**
 * GET /api/lesson-notes/:lessonId
 *
 * Returns the requester's note for this lesson. When none exists we return
 * `200 + { note: null }` — "not written yet" is a normal state, NOT a 404
 * (404 is reserved for a missing lesson resource).
 */
export const getNote = asyncHandler(async (req, res) => {
  await findEnrolledLessonContextOr403(req.params.lessonId, req.user);

  const note = await LessonNote.findOne({
    userId: req.user._id,
    lessonId: req.params.lessonId,
  }).lean();

  res.json({ success: true, note: note ?? null });
});

/**
 * DELETE /api/lesson-notes/:lessonId
 *
 * Removes the requester's note for this lesson. Idempotent — deleting a
 * note that was never written is a no-op that still returns success.
 */
export const deleteNote = asyncHandler(async (req, res) => {
  await findEnrolledLessonContextOr403(req.params.lessonId, req.user);

  await LessonNote.deleteOne({
    userId: req.user._id,
    lessonId: req.params.lessonId,
  });

  res.json({ success: true, message: 'Note deleted.' });
});

/**
 * GET /api/lesson-notes/mine
 *
 * Paginated feed of the requester's notes for the dashboard / notes review.
 * Supports `?q=` (case-insensitive substring over `bodyText`) and
 * `?pinnedOnly=true`. Populates enough of the course (title, slug) and
 * lesson (title) for the client to render each row and deep-link back to
 * the lesson player. Sorted pinned-first, then most-recently edited.
 */
export const getMyNotes = asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };

  if (req.query.q) {
    filter.bodyText = { $regex: escapeRegex(req.query.q), $options: 'i' };
  }

  if (req.query.pinnedOnly === true) {
    filter.isPinned = true;
  }

  // Optional single-course filter (field name `courseId` per round-1 PRD).
  // Scoping stays safe because `userId` is always pinned to the session.
  if (req.query.courseId) {
    filter.courseId = req.query.courseId;
  }

  const page = req.query.page ?? 1;
  const limit = req.query.limit ?? LESSON_NOTE_PAGINATION_DEFAULTS.defaultLimit;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    LessonNote.find(filter)
      .sort({ isPinned: -1, lastEditedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: 'courseId', select: 'title slug' })
      .populate({ path: 'lessonId', select: 'title' })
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
 * Per-course rollup of the requester's notes: for each course they have
 * notes in, the total `count` and how many are pinned (`pinnedCount`). The
 * aggregation runs entirely server-side (never ship the full note set to
 * the client to count it) and is scoped to `req.user._id` so it can only
 * ever reflect the caller's own notes.
 *
 * `$lookup` pulls the course title/slug so the dashboard can render
 * "《课程》· N 条笔记（其中 M 条置顶）" without a second round-trip. Groups
 * are ordered by note count desc so the busiest courses surface first.
 */
export const getMyNotesSummary = asyncHandler(async (req, res) => {
  const groups = await LessonNote.aggregate([
    { $match: { userId: req.user._id } },
    {
      $group: {
        _id: '$courseId',
        count: { $sum: 1 },
        pinnedCount: { $sum: { $cond: ['$isPinned', 1, 0] } },
        lastEditedAt: { $max: '$lastEditedAt' },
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
        lastEditedAt: 1,
        title: '$course.title',
        slug: '$course.slug',
      },
    },
    { $sort: { count: -1, lastEditedAt: -1 } },
  ]);

  const totalNotes = groups.reduce((sum, group) => sum + group.count, 0);

  res.json({
    success: true,
    data: {
      groups,
      totalNotes,
      totalCourses: groups.length,
    },
  });
});

export default {
  saveNote,
  getNote,
  deleteNote,
  getMyNotes,
  getMyNotesSummary,
};
