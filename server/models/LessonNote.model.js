/**
 * LessonNote schema — a learner's private, plain-text note attached to a
 * single lesson.
 *
 * Each note is owned by exactly one `(userId, lessonId)` pair and, for fast
 * dashboard listing, denormalizes the parent `courseId` (mirrors the way
 * `Lesson` carries its own `courseId` alongside `sectionId`). Notes are:
 *  - private to their author — instructors/admins do NOT read them through
 *    this feature (no cross-user access surface exists),
 *  - single per lesson — the compound unique index `{ userId, lessonId }`
 *    is the source of truth that guarantees "at most one note per lesson".
 *    Application-level "find then create" checks are racy under concurrent
 *    saves; the DB index is the only mechanism that survives load, so the
 *    controller relies on an `upsert` + this index rather than a pre-check.
 *
 * FIELD CONTRACT (names are part of the public API — do not rename):
 *  - `bodyText`     the note body. Plain text only (1–NOTE_BODY_MAX chars
 *                   after trim). Never rendered as Markdown/HTML.
 *  - `isPinned`     list-ordering weight only: pinned notes sort before
 *                   unpinned ones on the "my notes" feed.
 *  - `lastEditedAt` explicit server-stamped write time. We keep this as a
 *                   first-class field (rather than leaning on `updatedAt`)
 *                   so the sort key can never be perturbed by an unrelated
 *                   schema migration touching `updatedAt`.
 *
 * SECURITY:
 *  - `userId`, `courseId`, `lessonId` are ALWAYS derived server-side from
 *    the authenticated session + the lesson document — never spread from
 *    `req.body` (mass-assignment guard).
 *  - `bodyText` is sanitized to plain text in the validator/controller
 *    layer before it reaches the database — no stored HTML/script.
 *
 * MONGOOSE 9: Pre-hooks no longer receive a `next` callback — early
 * `return` (or `throw`) exits the hook.
 */

import mongoose from 'mongoose';

const { Schema } = mongoose;

// Named constant so the model, validator, and (mirrored) client all agree
// on the maximum body length. Bump it here and the validator copy in
// `validators/lessonNote.validator.js` in lock-step.
export const NOTE_BODY_MAX = 2000;

const lessonNoteSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    courseId: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: [true, 'Course reference is required'],
      index: true,
    },
    lessonId: {
      type: Schema.Types.ObjectId,
      ref: 'Lesson',
      required: [true, 'Lesson reference is required'],
      index: true,
    },
    bodyText: {
      type: String,
      required: [true, 'Note body is required'],
      trim: true,
      minlength: [1, 'Note body cannot be empty'],
      maxlength: [NOTE_BODY_MAX, `Note body must be at most ${NOTE_BODY_MAX} characters`],
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    lastEditedAt: {
      type: Date,
      required: [true, 'lastEditedAt is required'],
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true, versionKey: false },
  },
);

// Race-safe guarantee that a (user, lesson) pair owns at most one note.
// The upsert in the controller depends on this index to collapse concurrent
// "first save" requests into a single document instead of duplicating.
lessonNoteSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

// The "my notes" dashboard feed sorts pinned-first, then most-recently
// edited. A compound index on the author + these sort keys keeps that
// listing index-backed rather than doing an in-memory sort of the full set.
lessonNoteSchema.index({ userId: 1, isPinned: -1, lastEditedAt: -1 });

export const LessonNote =
  mongoose.models.LessonNote || mongoose.model('LessonNote', lessonNoteSchema);

export default LessonNote;
