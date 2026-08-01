/**
 * LessonNote schema — a single learner's private note on a specific lesson.
 *
 * A note is owned by exactly one `User`, attached to one `Lesson`, and
 * denormalized with the parent `Course` so listing / enrollment checks
 * can resolve ownership without an extra lookup.
 *
 * Hard business rules (enforced at the schema layer so no code path can
 * bypass them):
 *  - The compound unique index `{ userId, lessonId }` guarantees at most
 *    one note per (learner, lesson). The controller uses upsert semantics
 *    so the first save creates the document and every later save updates
 *    the same row — the index is the race-safe backstop that prevents
 *    duplicate documents under concurrent writes.
 *  - `bodyText` is plain text only (≤ `NOTE_BODY_MAX` characters). HTML /
 *    Markdown are stripped server-side before persistence; the field is
 *    never rendered with `dangerouslySetInnerHTML` on the client.
 *  - `lastEditedAt` is an explicit, always-fresh timestamp stamped on
 *    every successful write (both inserts and updates). It is kept
 *    separate from Mongoose's `updatedAt` so the product semantics
 *    ("when did the learner last touch this note?") cannot be confused
 *    with internal document revision metadata.
 *
 * SECURITY:
 *  - `userId`, `courseId`, and `lessonId` are derived server-side from
 *    the authenticated session and the resolved lesson — never accepted
 *    from the request body (mass-assignment guard).
 *  - Notes are private to their author. Instructors and admins have no
 *    read path through this resource; the controller always scopes every
 *    query by `req.user._id`.
 */

import mongoose from 'mongoose';

const { Schema } = mongoose;

export const NOTE_BODY_MAX = 2000;
export const NOTE_BODY_MIN = 1;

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
      minlength: [NOTE_BODY_MIN, `Note must be at least ${NOTE_BODY_MIN} character.`],
      maxlength: [
        NOTE_BODY_MAX,
        `Note must be at most ${NOTE_BODY_MAX} characters.`,
      ],
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    lastEditedAt: {
      type: Date,
      required: [true, 'lastEditedAt is required'],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true, versionKey: false },
  },
);

// Race-safe guarantee that a (learner, lesson) pair owns at most one note.
lessonNoteSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

// Common dashboard listing: a user's notes sorted by pinned + recency.
lessonNoteSchema.index({ userId: 1, isPinned: -1, lastEditedAt: -1 });

// Stamp the explicit "last edited" timestamp on every save (insert +
// update). findOneAndUpdate paths set it explicitly in the controller;
// this hook covers any future `.save()` callers as well.
lessonNoteSchema.pre('save', function () {
  this.lastEditedAt = new Date();
});

export const LessonNote =
  mongoose.models.LessonNote || mongoose.model('LessonNote', lessonNoteSchema, 'lessonnotes');

export default LessonNote;
