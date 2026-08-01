/**
 * Validation chains for the `/api/lesson-notes` route group
 * (`PUT /:lessonId`, `GET /:lessonId`, `DELETE /:lessonId`, `GET /mine`).
 *
 * The validator only guards request SHAPE and normalises the body to plain
 * text. Business rules — "lesson must exist", "user must be enrolled in the
 * lesson's course" — are enforced inside the controller because they need a
 * database round-trip (and leaking "lesson exists" to a non-enrolled caller
 * would expose draft curriculum structure).
 *
 * Plain-text policy (hard requirement):
 *  - Notes are plain text. We STRIP any HTML tags (`<script>`, `<img>`, …)
 *    server-side via a custom sanitizer BEFORE length validation, so a
 *    client that fumbles markup or attempts stored XSS ends up with the
 *    harmless textual residue rather than a rejected request or stored
 *    markup. The subsequent length check then runs against the stripped,
 *    trimmed value — an input that was ONLY tags collapses to empty and is
 *    rejected with a clear "cannot be empty" message.
 *
 * `mongoIdParam` is reused from the course validator so the rejection
 * message stays consistent across the API surface.
 */

import { body, query } from 'express-validator';

import { NOTE_BODY_MAX } from '../models/LessonNote.model.js';
import { mongoIdParam } from './course.validator.js';

const PAGINATION_DEFAULT_LIMIT = 12;
const PAGINATION_MAX_LIMIT = 50;

// Search query cap — keeps the `?q=` substring filter bounded so a huge
// string can't be pushed straight into a RegExp.
const SEARCH_MAX_LENGTH = 100;

/**
 * Collapse any HTML/XML tags to nothing so the stored value is guaranteed
 * plain text. Applied as a sanitizer (not a rejection) per the feature
 * spec's "reject OR strip" choice — we strip.
 */
const stripHtmlTags = (value) =>
  typeof value === 'string' ? value.replace(/<[^>]*>/g, '') : value;

const bodyTextChain = () =>
  body('bodyText')
    .exists({ checkNull: true })
    .withMessage('Note body (bodyText) is required.')
    .bail()
    .isString()
    .withMessage('Note body (bodyText) must be a string.')
    .bail()
    // Strip tags first, THEN trim, so "<p> </p>" collapses to empty and is
    // caught by the length rule below instead of sneaking through as markup.
    .customSanitizer(stripHtmlTags)
    .trim()
    .isLength({ min: 1, max: NOTE_BODY_MAX })
    .withMessage(
      `Note body must be between 1 and ${NOTE_BODY_MAX} characters (plain text only).`,
    );

const isPinnedChain = () =>
  body('isPinned')
    .optional()
    .isBoolean()
    .withMessage('isPinned must be a boolean.')
    .bail()
    .toBoolean();

const pageChain = () =>
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.')
    .bail()
    .toInt();

const limitChain = () =>
  query('limit')
    .optional()
    .isInt({ min: 1, max: PAGINATION_MAX_LIMIT })
    .withMessage(`Limit must be between 1 and ${PAGINATION_MAX_LIMIT}.`)
    .bail()
    .toInt();

const searchChain = () =>
  query('q')
    .optional()
    .isString()
    .withMessage('Search query must be a string.')
    .bail()
    .trim()
    .isLength({ max: SEARCH_MAX_LENGTH })
    .withMessage(`Search query must be at most ${SEARCH_MAX_LENGTH} characters.`);

const pinnedOnlyChain = () =>
  query('pinnedOnly')
    .optional()
    .isBoolean()
    .withMessage('pinnedOnly must be a boolean.')
    .bail()
    .toBoolean();

// Optional filter: restrict the feed to a single course. The field name is
// `courseId` per the round-1 PRD naming contract. Only the shape is checked
// here; ownership is implicit because the controller always scopes by the
// authenticated user's id.
const courseIdChain = () =>
  query('courseId')
    .optional()
    .isMongoId()
    .withMessage('courseId must be a valid id.');

export const upsertNoteValidator = [
  mongoIdParam('lessonId'),
  bodyTextChain(),
  isPinnedChain(),
];

export const lessonNoteParamValidator = [mongoIdParam('lessonId')];

export const myNotesValidator = [
  pageChain(),
  limitChain(),
  searchChain(),
  pinnedOnlyChain(),
  courseIdChain(),
];

export const LESSON_NOTE_PAGINATION_DEFAULTS = Object.freeze({
  defaultLimit: PAGINATION_DEFAULT_LIMIT,
  maxLimit: PAGINATION_MAX_LIMIT,
});

export default {
  upsertNoteValidator,
  lessonNoteParamValidator,
  myNotesValidator,
  LESSON_NOTE_PAGINATION_DEFAULTS,
};
