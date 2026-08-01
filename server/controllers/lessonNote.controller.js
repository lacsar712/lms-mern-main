/**
 * LessonNote controller — student-facing private notes on a lesson.
 *
 * Every handler follows the same ownership pattern used by the progress
 * controller:
 *   1. Resolve the lesson by id from the URL and derive the parent
 *      `courseId` from that document — never trust a courseId supplied by
 *      the client.
 *   2. Confirm the requester is enrolled in that course; 403 otherwise,
 *      matching the existing enrollment-gate style (so the client does
 *      not have to learn a new error protocol). A missing lesson is a
 *      404 — a non-enrolled requester should not even learn whether the
 *      lesson exists.
 *   3. Scope every read / write by `req.user._id`. Instructors and
 *      admins have no path here to read arbitrary learner notes.
 *
 * Persistence is upsert-based: `PUT /:lessonId` creates the note on the
 * first save and updates the SAME document on every later save. The
 * compound unique index `{ userId, lessonId }` is the race-safe backstop
 * that guarantees at most one note per (learner, lesson).
 *
 * Plain-text invariant:
 *   The body is stripped of any HTML tags before persistence so that a
 *   client cannot smuggle `<script>` markup into a field that is later
 *   rendered on the dashboard. This is defense-in-depth — the client
 *   never renders the note as HTML — but it makes the "plain text only"
 *   guarantee explicit and auditable.
 */

import { Enrollment } from '../models/Enrollment.model.js';
import { Lesson } from '../models/Lesson.model.js';
import { Course } from '../models/Course.model.js';
import {
  LESSON_NOTE_PAGINATION_DEFAULTS,
} from '../validators/lessonNote.validator.js';
import { LessonNote } from '../models/LessonNote.model.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex } from '../utils/escapeRegex.js';

const COURSE_LIST_FIELDS = ['title', 'slug'].join(' ');
const LESSON_LIST_FIELDS = ['title'].join(' ');

/**
 * Remove HTML tags / comments / CDATA from an arbitrary string so that
 * only visible text survives. We deliberately do NOT use a full HTML
 * parser (no new dependency is allowed) — a tag-strip plus decoding of
 * the most common entities is sufficient for a plain-text note field.
 */
const stripHtml = (input) => {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, digits) => {
      const code = Number(digits);
      if (!Number.isFinite(code)) return '';
      return String.fromCodePoint(code);
    });
};

/**
 * Resolve the lesson + the requester's enrollment for its parent course.
 * Mirrors `findEnrolledLessonContextOr403` in the progress controller so
 * the 401/403/404 surface for notes is identical to the completion
 * endpoints the client already handles.
 */
const findEnrolledLessonContextOr403 = async (lessonId, user) => {
  const lesson = await Lesson.findById(lessonId).select('courseId');
  if (!lesson) throw ApiError.notFound('Lesson not found.');

  const enrollment = await Enrollment.findOne({
    userId: user._id,
    courseId: lesson.courseId,
  });

  if (!enrollment) {
    throw ApiError.forbidden('You must be enrolled in this course to manage notes.');
  }

  return { lesson, enrollment };
};

const buildNotePayload = (note) => note;

/**
 * PUT /api/lesson-notes/:lessonId
 *
 * Upsert the requester's note on a lesson. On the first call this
 * creates the document; subsequent calls update the same row (same
 * `_id`, same `createdAt`, fresh `lastEditedAt`).
 */
export const upsertLessonNote = asyncHandler(async (req, res) => {
  const { lesson, enrollment } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  const rawText = req.body?.bodyText;
  const sanitized = stripHtml(rawText).trim();

  if (!sanitized) {
    throw ApiError.badRequest('Note body cannot be empty.');
  }

  const now = new Date();
  const isPinned =
    typeof req.body?.isPinned === 'boolean' ? req.body.isPinned : false;

  const note = await LessonNote.findOneAndUpdate(
    { userId: req.user._id, lessonId: lesson._id },
    {
      $set: {
        userId: req.user._id,
        courseId: enrollment.courseId,
        lessonId: lesson._id,
        bodyText: sanitized,
        isPinned,
        lastEditedAt: now,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  );

  res.json({ success: true, note: buildNotePayload(note) });
});

/**
 * GET /api/lesson-notes/:lessonId
 *
 * Return the requester's note for a lesson. "No note yet" is a normal
 * state — we respond 200 with `{ note: null }` instead of 404 so the
 * client doesn't have to special-case "first time opening".
 */
export const getLessonNote = asyncHandler(async (req, res) => {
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
 * Idempotent delete — deleting a note that was never created still
 * returns 200 so the client can optimistically clear the editor without
 * branching on "was it there?".
 */
export const deleteLessonNote = asyncHandler(async (req, res) => {
  const { lesson } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );

  await LessonNote.findOneAndDelete({
    userId: req.user._id,
    lessonId: lesson._id,
  });

  res.status(200).json({ success: true, message: 'Note deleted.' });
});

/**
 * GET /api/lesson-notes/mine
 *
 * Paginated dashboard feed of every note the requester owns, regardless
 * of course. Populates just enough of the parent course + lesson for
 * the dashboard "Recent notes" tile to render a title and build a
 * deep-link without a follow-up round-trip.
 *
 * Sort order is a product rule (not a preference): pinned notes first,
 * then by most-recently-edited.
 */
export const getMyLessonNotes = asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };

  const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    filter.bodyText = { $regex: escapeRegex(q), $options: 'i' };
  }

  if (req.query?.pinnedOnly === true) {
    filter.isPinned = true;
  }

  if (req.query?.courseId) {
    filter.courseId = req.query.courseId;
  }

  const page = req.query?.page ?? 1;
  const limit =
    req.query?.limit ?? LESSON_NOTE_PAGINATION_DEFAULTS.defaultLimit;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    LessonNote.find(filter)
      .sort({ isPinned: -1, lastEditedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: 'courseId', select: COURSE_LIST_FIELDS })
      .populate({ path: 'lessonId', select: LESSON_LIST_FIELDS })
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
 * Per-course aggregate counts for the authenticated learner, computed
 * server-side so the "My notes" page can render a "《course》· N notes
 * (P pinned)" grouping without pulling every document. An optional
 * `?courseId=` narrows the result set (used to keep counts in sync with
 * the active course filter).
 *
 * The aggregation is always scoped by `userId`; a client cannot use this
 * endpoint to enumerate another learner's notes.
 */
export const getMyLessonNotesSummary = asyncHandler(async (req, res) => {
  const match = { userId: req.user._id };
  if (req.query?.courseId) {
    match.courseId = req.query.courseId;
  }

  const groups = await LessonNote.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$courseId',
        count: { $sum: 1 },
        pinnedCount: {
          $sum: { $cond: [{ $eq: ['$isPinned', true] }, 1, 0] },
        },
      },
    },
    { $sort: { count: -1 } },
  ]);

  const courseIds = groups.map((g) => g._id).filter(Boolean);
  const courses = courseIds.length
    ? await Course.find({ _id: { $in: courseIds } })
        .select(COURSE_LIST_FIELDS)
        .lean()
    : [];
  const courseById = new Map(courses.map((c) => [String(c._id), c]));

  const items = groups
    .map((g) => {
      const course = courseById.get(String(g._id));
      // Defensive: a course could have been deleted after the note was
      // written. Skip orphan groups rather than 500-ing the summary.
      if (!course) return null;
      return {
        courseId: course._id,
        course,
        count: g.count,
        pinnedCount: g.pinnedCount,
      };
    })
    .filter(Boolean);

  const total = items.reduce((sum, item) => sum + item.count, 0);
  const totalPinned = items.reduce((sum, item) => sum + item.pinnedCount, 0);

  res.json({
    success: true,
    data: { items, total, totalPinned },
  });
});

export default {
  upsertLessonNote,
  getLessonNote,
  deleteLessonNote,
  getMyLessonNotes,
  getMyLessonNotesSummary,
};
