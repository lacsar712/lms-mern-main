/**
 * LessonNote schema — a learner's PRIVATE note attached to exactly one
 * lesson of a course they are enrolled in.
 *
 * Each note owns:
 *  - the immutable pair `(userId, lessonId)` enforced unique at the DB
 *    layer so the PUT upsert endpoint can never produce two notes for
 *    the same learner + lesson, even under concurrent first-saves,
 *  - `courseId` denormalized from the lesson (server-derived, never
 *    accepted from the request body) so the "my notes" dashboard list
 *    can filter / join without a second lookup,
 *  - `bodyText` — plain text only (no Markdown, no HTML), hard-capped
 *    at `NOTE_BODY_MAX` characters after trimming,
 *  - `isPinned` — pure list-ordering weight for the "my notes" surface
 *    (pinned first, then `lastEditedAt` desc); it has no semantics
 *    beyond sorting,
 *  - `lastEditedAt` — an EXPLICIT "last successful write" stamp set by
 *    the controller on every upsert. We deliberately do not lean on
 *    `updatedAt` for this: `updatedAt` also moves for non-content
 *    mutations, while `lastEditedAt` is the learner-facing
 *    "you last touched this note at …" contract.
 *
 * SECURITY:
 *  - The compound unique index `{ userId, lessonId }` is the source of
 *    truth for the one-note-per-lesson rule. Application-level
 *    "find then decide" checks are racy on their own; the DB index is
 *    the only mechanism that survives concurrent saves.
 *  - `userId`, `courseId`, and `lessonId` MUST be set server-side from
 *    the authenticated session and the route param — never spread from
 *    `req.body` (mass-assignment guard).
 *  - Notes are private: there is intentionally no instructor/admin
 *    read path on this model in this iteration.
 */

import mongoose from 'mongoose';

const { Schema } = mongoose;

const NOTE_BODY_MAX_VALUE = 2_000;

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
        NOTE_BODY_MAX_VALUE,
        `Note body must be at most ${NOTE_BODY_MAX_VALUE} characters`,
      ],
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    lastEditedAt: {
      type: Date,
      required: [true, 'Last edited timestamp is required'],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true, versionKey: false },
  },
);

// Race-safe guarantee that a (user, lesson) pair can only ever hold ONE
// note. The PUT endpoint relies on this index + upsert semantics instead
// of a client-side "check then create" dance.
lessonNoteSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

// "My notes" dashboard query: a user's notes, pinned first, then most
// recently edited — exactly the sort the controller applies.
lessonNoteSchema.index({ userId: 1, isPinned: -1, lastEditedAt: -1 });

export const NOTE_BODY_MAX = NOTE_BODY_MAX_VALUE;

export const LessonNote =
  mongoose.models.LessonNote || mongoose.model('LessonNote', lessonNoteSchema);

export default LessonNote;
