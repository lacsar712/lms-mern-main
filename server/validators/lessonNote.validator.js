/**
 * Validation chains for the `/api/lesson-notes` route group.
 *
 * Per the feature PRD, validation failures on these endpoints MUST return
 * HTTP 400 (not the generic 422 the shared `validate` middleware emits).
 * We therefore use a local 400-flavoured runner here while reusing the
 * same express-validator chains the rest of the codebase relies on.
 *
 * The validator guards request shape only (ObjectId format, body type and
 * length, pagination bounds). Ownership / enrollment are enforced inside
 * the controller because they require database lookups.
 */

import { body, param, query, validationResult } from 'express-validator';

import { NOTE_BODY_MAX } from '../models/LessonNote.model.js';
import { ApiError } from '../utils/ApiError.js';
import { mongoIdParam } from './course.validator.js';

const PAGINATION_DEFAULT_LIMIT = 12;
const PAGINATION_MAX_LIMIT = 50;
const SEARCH_MAX_LENGTH = 100;

const lessonIdParamChain = () => mongoIdParam('lessonId');

const bodyTextChain = () =>
  body('bodyText')
    .isString()
    .withMessage('bodyText must be a string.')
    .bail()
    .trim()
    .isLength({ min: 1, max: NOTE_BODY_MAX })
    .withMessage(
      `bodyText must be between 1 and ${NOTE_BODY_MAX} characters after trimming.`,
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

const qChain = () =>
  query('q')
    .optional()
    .isString()
    .withMessage('q must be a string.')
    .bail()
    .trim()
    .isLength({ max: SEARCH_MAX_LENGTH })
    .withMessage(`q must be at most ${SEARCH_MAX_LENGTH} characters.`);

const pinnedOnlyChain = () =>
  query('pinnedOnly')
    .optional()
    .isBoolean()
    .withMessage('pinnedOnly must be a boolean.')
    .bail()
    .toBoolean();

const courseIdChain = () =>
  query('courseId')
    .optional()
    .isMongoId()
    .withMessage('courseId must be a valid id.');

const run400 = (rules = []) => [
  ...rules,
  (req, _res, next) => {
    const result = validationResult(req);
    if (result.isEmpty()) return next();

    const errors = result.array({ onlyFirstError: true }).map((e) => ({
      field: e.path || e.param,
      message: e.msg,
    }));

    return next(
      ApiError.badRequest('Validation failed.', { details: errors }),
    );
  },
];

export const lessonNoteIdParamValidator = run400([lessonIdParamChain()]);

export const upsertLessonNoteValidator = run400([
  lessonIdParamChain(),
  bodyTextChain(),
  isPinnedChain(),
]);

export const myLessonNotesValidator = run400([
  pageChain(),
  limitChain(),
  qChain(),
  pinnedOnlyChain(),
  courseIdChain(),
]);

export const myLessonNotesSummaryValidator = run400([courseIdChain()]);

export const LESSON_NOTE_PAGINATION_DEFAULTS = Object.freeze({
  defaultLimit: PAGINATION_DEFAULT_LIMIT,
  maxLimit: PAGINATION_MAX_LIMIT,
});

export default {
  lessonNoteIdParamValidator,
  upsertLessonNoteValidator,
  myLessonNotesValidator,
  myLessonNotesSummaryValidator,
  LESSON_NOTE_PAGINATION_DEFAULTS,
};
