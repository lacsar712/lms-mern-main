/**
 * LessonNote schema — a single learner-owned plain-text note attached to
 * one lesson.
 *
 * Domain rules (hard constraints — see feature spec):
 *  - A (userId, lessonId) pair owns AT MOST one note. The compound unique
 *    index is the race-safe source of truth (two concurrent PUTs can never
 *    produce duplicate rows); the controller uses upsert semantics so the
 *    first save creates and every later save updates the same document.
 *  - `bodyText` is plain text only — no Markdown, no HTML. Length is
 *    bounded by `NOTE_BODY_MAX` (2000) AFTER trimming.
 *  - `isPinned` is a sort weight only: pinned notes rank above unpinned
 *    ones, and within each bucket `lastEditedAt` desc breaks ties.
 *  - `lastEditedAt` is an explicit field stamped by the controller on
 *    every successful write. We do NOT rely on `updatedAt` because the
 *    spec requires a dedicated, semantics-bearing timestamp.
 *
 * SECURITY:
 *  - `userId`, `courseId`, `lessonId` are ALWAYS derived server-side from
 *    the authenticated session and the resolved lesson — never accepted
 *    from the request body (mass-assignment guard).
 *  - The collection is private per-learner. Instructors and admins have
 *    no read path through this feature; the controller enforces
 *    enrollment ownership on every endpoint.
 */

import mongoose from 'mongoose';

const { Schema } = mongoose;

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
      maxlength: [
        NOTE_BODY_MAX,
        `Note body must be at most ${NOTE_BODY_MAX} characters`,
      ],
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

// Race-safe guarantee: one note per (user, lesson). The controller relies
// on this for upsert — application-level "find then create" would still
// allow duplicates under concurrent PUTs.
lessonNoteSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

// Dashboard "my notes" feed: list a user's notes, pinned first then by
// most-recently edited.
lessonNoteSchema.index({ userId: 1, isPinned: -1, lastEditedAt: -1 });

export const LessonNote =
  mongoose.models.LessonNote ||
  mongoose.model('LessonNote', lessonNoteSchema, 'lessonnotes');

export default LessonNote;
