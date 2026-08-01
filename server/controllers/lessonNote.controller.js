/**
 * Lesson-note controller — a learner's private notes, one per lesson.
 *
 * Every lesson-scoped handler:
 *   1. Resolves the lesson by id and derives the parent `courseId` from
 *      the lesson document (NOT from the request body) so a malicious
 *      client cannot attach a note to a course it never enrolled in.
 *   2. Loads the requester's enrollment for that course and 403s when
 *      it is missing — mirroring the progress controller's gate so the
 *      "not enrolled" failure mode stays identical across the API
 *      (instructors and admins get the same 403; there is no staff read
 *      path on private notes in this iteration).
 *   3. Treats the note as strictly per-learner: every query is keyed by
 *      `req.user._id`, so one learner can never read or overwrite
 *      another's note by guessing ids.
 *
 * Body rules (PRD hard constraints, enforced HERE so violations surface
 * as 400 — the validator layer in this codebase always responds 422):
 *   - `bodyText` must be a string, trimmed before every check and write.
 *   - Trimmed length must satisfy 1 ≤ length ≤ NOTE_BODY_MAX (2000).
 *   - Plain text only: anything that looks like an HTML tag (`<b>`,
 *     `<script>`, …) is REJECTED outright rather than silently stripped,
 *     so the client never mistakes mangled content for a successful save.
 *
 * Upsert semantics: PUT runs `findOneAndUpdate({ upsert: true })` keyed
 * on `(userId, lessonId)`; the compound unique index on the model is the
 * race-safe backstop. A concurrent first-save pair can still collide on
 * that index (both threads "insert" simultaneously) — we retry exactly
 * once on E11000, after which one of the two writes is a plain update.
 */

import { Course } from '../models/Course.model.js';
import { Enrollment } from '../models/Enrollment.model.js';
import { Lesson } from '../models/Lesson.model.js';
import { LessonNote, NOTE_BODY_MAX } from '../models/LessonNote.model.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { LESSON_NOTE_PAGINATION_DEFAULTS } from '../validators/lessonNote.validator.js';

/**
 * Matches anything shaped like an HTML tag — opening, closing, or
 * self-closing (`<b>`, `</div>`, `<br/>`, `<script src=…>`). Deliberately
 * conservative: a literal "a < b" comparison does NOT match, so math
 * notes survive.
 */
const HTML_TAG_REGEX = /<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>/i;

/**
 * Resolve the lesson + the requester's enrollment for the lesson's
 * parent course. Throws 404 when the lesson is missing and 403 when the
 * user is not enrolled — identical failure modes to the progress
 * controller, so the client sees one coherent gating protocol.
 */
const findEnrolledLessonContextOr403 = async (lessonId, user) => {
  const lesson = await Lesson.findById(lessonId).select('courseId').lean();
  if (!lesson) throw ApiError.notFound('Lesson not found.');

  const enrollment = await Enrollment.findOne({
    userId: user._id,
    courseId: lesson.courseId,
  })
    .select('_id')
    .lean();

  if (!enrollment) {
    throw ApiError.forbidden('You must be enrolled in this course to manage notes.');
  }

  return { lesson };
};

/**
 * Normalize + validate the request body for the upsert endpoint.
 * Returns `{ bodyText, isPinned }` or throws a 400 ApiError with a
 * message the client can surface verbatim.
 */
const parseNotePayload = (body) => {
  const raw = body?.bodyText;
  if (typeof raw !== 'string') {
    throw ApiError.badRequest('Note body (bodyText) must be a string.');
  }

  const bodyText = raw.trim();
  if (bodyText.length === 0) {
    throw ApiError.badRequest('Note body cannot be empty.');
  }
  if (bodyText.length > NOTE_BODY_MAX) {
    throw ApiError.badRequest(
      `Note body must be at most ${NOTE_BODY_MAX} characters.`,
    );
  }
  if (HTML_TAG_REGEX.test(bodyText)) {
    throw ApiError.badRequest(
      'Notes are plain text only — HTML tags are not allowed.',
    );
  }

  return { bodyText, isPinned: body?.isPinned === true };
};

/**
 * PUT /api/lesson-notes/:lessonId
 *
 * Upserts the requester's note for the lesson: the first save creates
 * the document, later saves update the SAME document (the unique index
 * guarantees there is only ever one). `lastEditedAt` is stamped with
 * the server clock on every successful write — it is an explicit field
 * rather than an alias for `updatedAt`.
 */
export const upsertLessonNote = asyncHandler(async (req, res) => {
  const { lesson } = await findEnrolledLessonContextOr403(
    req.params.lessonId,
    req.user,
  );
  const { bodyText, isPinned } = parseNotePayload(req.body);

  const filter = { userId: req.user._id, lessonId: lesson._id };
  const update = {
    $set: {
      bodyText,
      isPinned,
      courseId: lesson.courseId,
      lastEditedAt: new Date(),
    },
  };
  const options = {
    returnDocument: 'after',
    upsert: true,
    runValidators: true,
    setDefaultsOnInsert: true,
  };

  let note;
  try {
    note = await LessonNote.findOneAndUpdate(filter, update, options);
  } catch (error) {
    // Two parallel first-saves can both attempt the insert; the unique
    // index rejects one of them with E11000. A single retry turns that
    // loser into an ordinary update of the winner's document.
    if (error?.code !== 11000) throw error;
    note = await LessonNote.findOneAndUpdate(filter, update, options);
  }

  res.json({ success: true, note });
});

/**
 * GET /api/lesson-notes/:lessonId
 *
 * Returns the requester's note for the lesson, or `{ note: null }` when
 * none exists yet. "Never wrote one" is NOT a 404 — 404 is reserved for
 * a missing lesson (raised by the enrollment gate above).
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
 * Idempotent: deleting a note that never existed (or was already
 * removed) is still a 204 — the client's goal "no note here" is met
 * either way.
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

  res.status(204).end();
});

/**
 * GET /api/lesson-notes/mine
 *
 * Paginated list of the requester's own notes across all enrolled
 * courses, pinned first then most-recently edited. `courseId` is
 * populated with the card fields the dashboard needs (`title`, `slug`)
 * and `lessonId` with `title`, so each row can deep-link straight into
 * the lesson player without extra round-trips.
 *
 * Query: `page`, `limit` (project pagination conventions), optional
 * `q` (case-insensitive substring against `bodyText`, regex-escaped so
 * user input can never become a ReDoS pattern), optional `pinnedOnly`,
 * optional `courseId` (scopes the list to one course — the query stays
 * keyed on the requester either way, so an arbitrary course id can
 * never leak another learner's notes).
 */
export const getMyLessonNotes = asyncHandler(async (req, res) => {
  const { defaultLimit, maxLimit } = LESSON_NOTE_PAGINATION_DEFAULTS;

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(
    maxLimit,
    Math.max(1, Number.parseInt(req.query.limit, 10) || defaultLimit),
  );

  const filter = { userId: req.user._id };

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    filter.bodyText = { $regex: escapeRegex(q), $options: 'i' };
  }
  if (req.query.pinnedOnly === 'true') {
    filter.isPinned = true;
  }
  if (req.query.courseId) {
    filter.courseId = req.query.courseId;
  }

  const [items, total] = await Promise.all([
    LessonNote.find(filter)
      .sort({ isPinned: -1, lastEditedAt: -1 })
      .skip((page - 1) * limit)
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
 * Per-course note counters for the requester, aggregated SERVER-side
 * (one `$group` pipeline — the client never downloads the full note
 * set just to count it). Each row carries the course's `title`/`slug`
 * so the "我的笔记" page can render clickable group filters without a
 * second round-trip. Notes whose course was deleted are dropped by the
 * populate step rather than rendered as dead groups.
 *
 * Response: `{ items: [{ courseId, title, slug, count, pinnedCount }],
 * totalNotes, totalPinned }`, sorted by count desc then title.
 */
export const getMyLessonNoteSummary = asyncHandler(async (req, res) => {
  const rows = await LessonNote.aggregate([
    { $match: { userId: req.user._id } },
    {
      $group: {
        _id: '$courseId',
        count: { $sum: 1 },
        pinnedCount: { $sum: { $cond: ['$isPinned', 1, 0] } },
      },
    },
  ]);

  // `Course.populate` replaces each group's `_id` with the course doc.
  await Course.populate(rows, { path: '_id', select: 'title slug' });

  const items = rows
    .filter((row) => row._id?.slug)
    .map((row) => ({
      courseId: row._id._id,
      title: row._id.title,
      slug: row._id.slug,
      count: row.count,
      pinnedCount: row.pinnedCount,
    }))
    .sort(
      (a, b) =>
        b.count - a.count || a.title.localeCompare(b.title, 'zh-Hans-CN'),
    );

  res.json({
    success: true,
    data: {
      items,
      totalNotes: items.reduce((sum, row) => sum + row.count, 0),
      totalPinned: items.reduce((sum, row) => sum + row.pinnedCount, 0),
    },
  });
});

export default {
  upsertLessonNote,
  getLessonNote,
  deleteLessonNote,
  getMyLessonNotes,
  getMyLessonNoteSummary,
};
