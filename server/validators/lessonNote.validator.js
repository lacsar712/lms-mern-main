/**
 * Validation chains for the `/api/lesson-notes` route group.
 *
 * The validator only guards request shape: param format, body type / length
 * bounds, and pagination query ranges. Business rules — "user must be
 * enrolled in the lesson's course", "one note per (user, lesson)" — are
 * enforced in the controller because they require database lookups and
 * upsert semantics.
 *
 * Plain-text rule: HTML tags are rejected here (not stripped) with an
 * explicit, user-understandable message. The regex matches actual
 * markup tags (`<tag ...>`, `</tag>`) so legitimate mathematical
 * inequalities such as "a < b" still pass.
 *
 * EXPRESS 5: `req.query` is a read-only getter, so query chains MUST NOT
 * use mutating sanitizers (`.toInt()`, `.toBoolean()`). The controller
 * re-parses the validated string values itself, mirroring the public
 * catalog validator convention.
 */

import { body, param, query } from 'express-validator';

import { NOTE_BODY_MAX } from '../models/LessonNote.model.js';
import { mongoIdParam } from './course.validator.js';

const NOTES_PAGINATION_DEFAULT_LIMIT = 12;
const NOTES_PAGINATION_MAX_LIMIT = 50;
const SEARCH_MAX_LENGTH = 100;

// Matches an opening/closing HTML tag: `<script>`, `</div>`, `<img .../>`.
const HTML_TAG_PATTERN = /<\/?[a-zA-Z][^>]*>/;

const containsHtmlTag = (value) =>
  typeof value === 'string' && HTML_TAG_PATTERN.test(value);

const bodyTextChain = () =>
  body('bodyText')
    .isString()
    .withMessage('Note body must be a string.')
    .bail()
    .trim()
    .isLength({ min: 1, max: NOTE_BODY_MAX })
    .withMessage(`Note body must be between 1 and ${NOTE_BODY_MAX} characters.`)
    .bail()
    .custom((value) => {
      if (containsHtmlTag(value)) {
        throw new Error(
          'Note body must be plain text; HTML tags are not allowed.',
        );
      }
      return true;
    });

const isPinnedChain = () =>
  body('isPinned')
    .optional()
    .isBoolean()
    .withMessage('isPinned must be a boolean.');

export const lessonNoteIdParamValidator = [mongoIdParam('lessonId')];

export const upsertNoteValidator = [bodyTextChain(), isPinnedChain()];

export const listMyNotesValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer.'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: NOTES_PAGINATION_MAX_LIMIT })
    .withMessage(
      `Limit must be between 1 and ${NOTES_PAGINATION_MAX_LIMIT}.`,
    ),
  query('q')
    .optional()
    .isString()
    .withMessage('Search query must be a string.')
    .bail()
    .trim()
    .isLength({ max: SEARCH_MAX_LENGTH })
    .withMessage(`Search query must be at most ${SEARCH_MAX_LENGTH} characters.`),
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
  defaultLimit: NOTES_PAGINATION_DEFAULT_LIMIT,
  maxLimit: NOTES_PAGINATION_MAX_LIMIT,
});

export { NOTE_BODY_MAX };

export default {
  lessonNoteIdParamValidator,
  upsertNoteValidator,
  listMyNotesValidator,
  LESSON_NOTE_PAGINATION_DEFAULTS,
  NOTE_BODY_MAX,
};
