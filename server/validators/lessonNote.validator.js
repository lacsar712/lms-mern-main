/**
 * Validation chains for the lesson-notes route group (`/api/lesson-notes`).
 *
 * The validator only guards request SHAPE: the `:lessonId` param format,
 * the optional `isPinned` boolean, and the "my notes" pagination /
 * filtering query strings.
 *
 * The `bodyText` CONTENT rules (trim, 1..NOTE_BODY_MAX chars, plain-text
 * only) are deliberately NOT enforced here — the PRD contract for this
 * surface requires content violations to surface as a 400 with a
 * human-readable message, while this layer's `validate()` middleware
 * always responds 422. Those rules therefore live in the controller,
 * next to the enrollment gate, where the status code is explicit.
 *
 * Express 5 note: `req.query` is a read-only getter, so the query chains
 * below avoid `.toInt()` / mutation sanitizers (same convention as the
 * course catalog validator). The controller re-parses the validated
 * string values itself.
 */

import { body, query } from 'express-validator';

import { mongoIdParam } from './course.validator.js';

const PAGINATION_DEFAULT_LIMIT = 12;
const PAGINATION_MAX_LIMIT = 50;

const Q_MAX_LENGTH = 200;

export const lessonNoteParamValidator = [mongoIdParam('lessonId')];

export const upsertLessonNoteValidator = [
  mongoIdParam('lessonId'),
  body('isPinned')
    .optional()
    .isBoolean()
    .withMessage('isPinned must be a boolean.')
    .toBoolean(),
];

export const myLessonNotesValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: PAGINATION_MAX_LIMIT })
    .withMessage(`Limit must be between 1 and ${PAGINATION_MAX_LIMIT}.`),
  query('q')
    .optional()
    .isString()
    .isLength({ max: Q_MAX_LENGTH })
    .withMessage(`Search query must be at most ${Q_MAX_LENGTH} characters.`),
  query('pinnedOnly')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('pinnedOnly must be "true" or "false".'),
  query('courseId')
    .optional()
    .isMongoId()
    .withMessage('Invalid courseId format.'),
];

export const LESSON_NOTE_PAGINATION_DEFAULTS = Object.freeze({
  defaultLimit: PAGINATION_DEFAULT_LIMIT,
  maxLimit: PAGINATION_MAX_LIMIT,
});

export default {
  lessonNoteParamValidator,
  upsertLessonNoteValidator,
  myLessonNotesValidator,
  LESSON_NOTE_PAGINATION_DEFAULTS,
};
