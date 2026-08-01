/**
 * `CourseForm` — the single source of truth for course authoring.
 *
 * One component is reused for both the "Create" and "Edit" pages so the
 * field set, validation rules, and persistence logic never drift between
 * the two flows. The page wrappers stay thin — they hand us a `mode`,
 * an optional pre-fetched course, and lifecycle callbacks; we own the
 * form state machine.
 *
 * Layout
 * ------
 * - Two-column desktop grid: form sections left, sticky summary card right.
 * - Sections collapse to a single column on narrower viewports so the
 *   summary doesn't crowd the inputs on tablet.
 *
 * Validation
 * ----------
 * - Live blur validation per field (`touched` flag prevents premature
 *   error noise on a fresh form).
 * - Submit-time validation always runs the full pass; errors collapse
 *   into a top `Alert` and the relevant fields show inline messages.
 * - Constraints mirror the server validators in `course.validator.js` so
 *   the client never lets through a payload the API will reject.
 *
 * Auto-save (edit mode only)
 * --------------------------
 * - Debounced 30s after the last change once the title is valid AND the
 *   form is dirty AND no manual save is in flight.
 * - Hard-skipped when the course is `published` because the server
 *   whitelist tightens — the user must opt in via "Save changes" so
 *   they're aware of which fields actually persist.
 *
 * Mass-assignment safety
 * ----------------------
 * The submit payload is hand-built field by field — `instructor`,
 * `slug`, `status`, and every denormalized counter are NEVER included
 * in the request body. The server enforces the same whitelist, but
 * shipping a clean payload keeps the network traffic obvious.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  Alert,
  Badge,
  Button,
  Card,
  ChipInput,
  ConfirmModal,
  FormField,
  Icon,
  IconButton,
  Input,
  Select,
  StatusBadge,
  Textarea,
  Toggle,
  toast,
} from '../ui/index.js';
import { ImageDropzone } from './ImageDropzone.jsx';
import { useDebounce } from '../../hooks/useDebounce.js';
import {
  COURSE_CATEGORIES,
  COURSE_LANGUAGES,
  COURSE_LEVELS,
  COURSE_STATUS,
  ROUTES,
} from '../../utils/constants.js';
import {
  archiveCourse,
  createCourse,
  deleteCourse,
  submitForReview,
  updateCourse,
} from '../../services/course.service.js';
import { cn } from '../../utils/cn.js';

const TITLE_MIN = 5;
const TITLE_MAX = 120;
const SHORT_DESC_MAX = 200;
const FULL_DESC_MIN = 20;
const FULL_DESC_MAX = 5000;
const PRICE_MAX = 9999;
const TAGS_MAX = 10;
const TAG_MAX_LEN = 20;
const OUTCOMES_MAX = 10;
const OUTCOME_MAX_LEN = 200;
const REQUIREMENTS_MAX = 10;
const REQUIREMENT_MAX_LEN = 200;
const AUTO_SAVE_DELAY_MS = 30_000;

const CATEGORY_OPTIONS = COURSE_CATEGORIES.map((item) => ({
  value: item.value,
  label: item.label,
}));
const LEVEL_OPTIONS = COURSE_LEVELS.map((item) => ({
  value: item.value,
  label: item.label,
}));
const LANGUAGE_OPTIONS = COURSE_LANGUAGES.map((item) => ({
  value: item.value,
  label: item.label,
}));

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const emptyForm = Object.freeze({
  title: '',
  shortDescription: '',
  description: '',
  category: '',
  level: 'beginner',
  language: 'en',
  isPaid: false,
  price: 0,
  tags: [],
  learningOutcomes: [''],
  requirements: [''],
  thumbnail: { url: '', publicId: '' },
});

const courseToForm = (course) => {
  if (!course) return { ...emptyForm };
  const thumbnail =
    typeof course.thumbnail === 'string'
      ? { url: course.thumbnail, publicId: '' }
      : {
          url: course.thumbnail?.url ?? '',
          publicId: course.thumbnail?.publicId ?? '',
        };
  return {
    title: course.title ?? '',
    shortDescription: course.shortDescription ?? '',
    description: course.description ?? '',
    category: course.category ?? '',
    level: course.level ?? 'beginner',
    language: course.language ?? 'en',
    isPaid: (course.price ?? 0) > 0,
    price: course.price ?? 0,
    tags: Array.isArray(course.tags) ? course.tags : [],
    learningOutcomes:
      Array.isArray(course.learningOutcomes) && course.learningOutcomes.length > 0
        ? course.learningOutcomes
        : [''],
    requirements:
      Array.isArray(course.requirements) && course.requirements.length > 0
        ? course.requirements
        : [''],
    thumbnail,
  };
};

const trimList = (items) =>
  (items ?? [])
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter((entry) => entry.length > 0);

const formToPayload = (form) => {
  const tags = (form.tags ?? [])
    .map((tag) => (typeof tag === 'string' ? tag.trim().toLowerCase() : ''))
    .filter((tag) => tag.length > 0);
  return {
    title: form.title.trim(),
    shortDescription: form.shortDescription.trim(),
    description: form.description.trim(),
    category: form.category,
    level: form.level,
    language: form.language,
    price: form.isPaid ? Number(form.price) || 0 : 0,
    tags,
    learningOutcomes: trimList(form.learningOutcomes),
    requirements: trimList(form.requirements),
    thumbnail: {
      url: form.thumbnail?.url ?? '',
      publicId: form.thumbnail?.publicId ?? '',
    },
  };
};

/**
 * Pure validator. Returns an `errors` map (field → message). The server
 * enforces the same rules, but failing fast in the client gives the user
 * an instant correction loop without a network round-trip.
 */
const validateForm = (form) => {
  const errors = {};

  const title = form.title.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
    errors.title = `标题长度须为 ${TITLE_MIN}–${TITLE_MAX} 个字符。`;
  }

  if (form.shortDescription.length > SHORT_DESC_MAX) {
    errors.shortDescription = `简短描述最多 ${SHORT_DESC_MAX} 个字符。`;
  }

  const description = form.description.trim();
  if (description.length < FULL_DESC_MIN || description.length > FULL_DESC_MAX) {
    errors.description = `完整描述长度须为 ${FULL_DESC_MIN}–${FULL_DESC_MAX} 个字符。`;
  }

  if (!form.category) {
    errors.category = '请选择分类，方便学员找到你的课程。';
  }

  if (!form.level) {
    errors.level = '请选择难度级别。';
  }

  if (form.isPaid) {
    const price = Number(form.price);
    if (!Number.isFinite(price) || price < 0 || price > PRICE_MAX) {
      errors.price = `价格须在 0 到 ${PRICE_MAX} 之间。`;
    }
  }

  if (form.tags.length > TAGS_MAX) {
    errors.tags = `最多 ${TAGS_MAX} 个标签。`;
  } else if (form.tags.some((tag) => tag.length > TAG_MAX_LEN)) {
    errors.tags = `每个标签最多 ${TAG_MAX_LEN} 个字符。`;
  }

  const outcomes = trimList(form.learningOutcomes);
  if (outcomes.some((entry) => entry.length > OUTCOME_MAX_LEN)) {
    errors.learningOutcomes = `每条学习成果最多 ${OUTCOME_MAX_LEN} 个字符。`;
  } else if (outcomes.length > OUTCOMES_MAX) {
    errors.learningOutcomes = `最多 ${OUTCOMES_MAX} 条学习成果。`;
  }

  const requirements = trimList(form.requirements);
  if (requirements.some((entry) => entry.length > REQUIREMENT_MAX_LEN)) {
    errors.requirements = `每条前置要求最多 ${REQUIREMENT_MAX_LEN} 个字符。`;
  } else if (requirements.length > REQUIREMENTS_MAX) {
    errors.requirements = `最多 ${REQUIREMENTS_MAX} 条前置要求。`;
  }

  return errors;
};

const formatRelativeTime = (date) => {
  if (!date) return null;
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return null;
  const diffMs = Date.now() - value.getTime();
  const diffSec = Math.round(diffMs / 1000);
  if (diffSec < 5) return '刚刚';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay} 天前`;
};

const useNow = (intervalMs = 30_000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
};

/* -------------------------------------------------------------------------- */
/*  Sub-components                                                            */
/* -------------------------------------------------------------------------- */

function FormSection({ title, description, icon, children }) {
  return (
    <section className="rounded-2xl border border-border bg-bg shadow-xs">
      <header className="flex items-start gap-3 px-5 sm:px-6 pt-5 pb-3 border-b border-border">
        {icon && (
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <Icon name={icon} size={18} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text">{title}</h2>
          {description && (
            <p className="text-sm text-text-muted mt-0.5">{description}</p>
          )}
        </div>
      </header>
      <div className="px-5 sm:px-6 py-5 space-y-5">{children}</div>
    </section>
  );
}

function CharCounter({ value, max }) {
  const length = value?.length ?? 0;
  const isNear = length > max * 0.9;
  const isOver = length > max;
  return (
    <span
      className={cn(
        'text-xs tabular-nums',
        isOver
          ? 'text-danger'
          : isNear
            ? 'text-warning'
            : 'text-text-subtle',
      )}
      aria-live="polite"
    >
      {length} / {max}
    </span>
  );
}

function DynamicList({
  label,
  description,
  value,
  onChange,
  placeholder,
  max,
  maxLength,
  error,
  addLabel,
}) {
  const handleItemChange = (index, next) => {
    const updated = [...value];
    updated[index] = next;
    onChange(updated);
  };

  const handleRemove = (index) => {
    if (value.length <= 1) {
      onChange(['']);
      return;
    }
    onChange(value.filter((_, idx) => idx !== index));
  };

  const handleAdd = () => {
    if (value.length >= max) return;
    onChange([...value, '']);
  };

  return (
    <FormField label={label} helper={description} error={error}>
      {() => (
        <div className="space-y-2">
          {value.map((item, index) => (
            <div key={index} className="flex items-start gap-2">
              <Input
                value={item}
                onChange={(event) => handleItemChange(index, event.target.value)}
                placeholder={placeholder}
                maxLength={maxLength}
                aria-label={`${label} ${index + 1}`}
              />
              <IconButton
                aria-label={`移除${label} ${index + 1}`}
                variant="ghost"
                onClick={() => handleRemove(index)}
              >
                <Icon name="X" size={16} />
              </IconButton>
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAdd}
              disabled={value.length >= max}
              leftIcon={<Icon name="Plus" size={14} />}
            >
              {addLabel}
            </Button>
            <span className="text-xs text-text-subtle tabular-nums">
              {value.filter((entry) => entry.trim().length > 0).length} / {max}
            </span>
          </div>
        </div>
      )}
    </FormField>
  );
}

function SummaryCard({
  mode,
  status,
  lastSavedAt,
  isDirty,
  hasErrors,
  isSubmitting,
  isAutoSaving,
  isLocked,
  onSave,
  onSubmitForReview,
  onArchive,
  onDelete,
}) {
  useNow(30_000);
  const savedRelative = formatRelativeTime(lastSavedAt);

  const lifecycleAvailable = mode === 'edit';
  const canSubmit =
    lifecycleAvailable &&
    (status === COURSE_STATUS.draft || status === COURSE_STATUS.rejected);
  const canArchive =
    lifecycleAvailable &&
    (status === COURSE_STATUS.draft ||
      status === COURSE_STATUS.published ||
      status === COURSE_STATUS.rejected);
  const canDelete = lifecycleAvailable;

  return (
    <Card padding="md" className="space-y-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-text-subtle">
            状态
          </span>
          {lifecycleAvailable ? (
            <StatusBadge status={status ?? COURSE_STATUS.draft} />
          ) : (
            <Badge variant="neutral" size="sm">
              新课程
            </Badge>
          )}
        </div>

        <div className="text-sm text-text-muted">
          {lifecycleAvailable ? (
            <>
              {savedRelative ? (
                <>
                  已保存 <span className="text-text">{savedRelative}</span>
                </>
              ) : (
                '尚未保存更改。'
              )}
              {isAutoSaving && (
                <span className="ml-2 inline-flex items-center gap-1 text-xs text-info">
                  <Icon name="Loader2" size={12} className="animate-spin" />
                  自动保存中…
                </span>
              )}
            </>
          ) : (
            '先保存草稿占用目录位置，之后仍可继续编辑。'
          )}
        </div>

        {isLocked && (
          <Alert variant="info" title="已发布课程">
            仅营销文案、分类标签与封面图可在此编辑。标题、价格与难度已锁定，以保护已报名学员。
          </Alert>
        )}
      </div>

      <div className="space-y-2">
        <Button
          onClick={onSave}
          loading={isSubmitting}
          disabled={hasErrors || (!isDirty && mode === 'edit')}
          className="w-full"
          leftIcon={<Icon name="Save" size={16} />}
        >
          {mode === 'create' ? '保存为草稿' : '保存更改'}
        </Button>

        {canSubmit && (
          <Button
            variant="secondary"
            onClick={onSubmitForReview}
            disabled={isDirty || hasErrors}
            className="w-full"
            leftIcon={<Icon name="Send" size={16} />}
          >
            提交审核
          </Button>
        )}

        {canArchive && (
          <Button
            variant="outline"
            onClick={onArchive}
            disabled={status !== COURSE_STATUS.published}
            className="w-full"
            leftIcon={<Icon name="Archive" size={16} />}
          >
            归档课程
          </Button>
        )}

        {canDelete && (
          <Button
            variant="ghost"
            onClick={onDelete}
            className="w-full text-danger hover:bg-danger/10"
            leftIcon={<Icon name="Trash2" size={16} />}
          >
            删除课程
          </Button>
        )}
      </div>

      {(isDirty || hasErrors) && mode === 'edit' && (
        <p className="text-xs text-text-subtle">
          {hasErrors
            ? '提交审核前请先修正标出的字段。'
            : '提交审核前请先保存更改。'}
        </p>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main form                                                                 */
/* -------------------------------------------------------------------------- */

export function CourseForm({
  mode = 'create',
  course = null,
  onCreated,
  onUpdated,
  onDeleted,
}) {
  const navigate = useNavigate();

  const initial = useMemo(() => courseToForm(course), [course]);
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState({});
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(
    mode === 'edit' && course ? new Date(course.updatedAt ?? course.createdAt ?? Date.now()) : null,
  );
  const [confirmKind, setConfirmKind] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const lastSavedSnapshotRef = useRef(JSON.stringify(initial));
  const skipNextAutoSaveRef = useRef(true);

  // Reset internal state when the parent swaps the underlying course
  // (e.g. the edit page finished loading after a route change).
  useEffect(() => {
    setForm(initial);
    setTouched({});
    setShowAllErrors(false);
    lastSavedSnapshotRef.current = JSON.stringify(initial);
    skipNextAutoSaveRef.current = true;
    if (mode === 'edit' && course) {
      setLastSavedAt(
        new Date(course.updatedAt ?? course.createdAt ?? Date.now()),
      );
    }
  }, [initial, mode, course]);

  const errors = useMemo(() => validateForm(form), [form]);
  const hasErrors = Object.keys(errors).length > 0;

  const visibleErrors = useMemo(() => {
    if (showAllErrors) return errors;
    const filtered = {};
    for (const key of Object.keys(errors)) {
      if (touched[key]) filtered[key] = errors[key];
    }
    return filtered;
  }, [errors, showAllErrors, touched]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== lastSavedSnapshotRef.current,
    [form],
  );

  const status = course?.status ?? COURSE_STATUS.draft;
  const isPublished = mode === 'edit' && status === COURSE_STATUS.published;

  /* ----------------------------- field helpers ---------------------------- */

  const setField = useCallback((name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
  }, []);

  const markTouched = useCallback((name) => {
    setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);

  /* ---------------------------- save / submit ----------------------------- */

  const persist = useCallback(
    async ({ silent = false } = {}) => {
      const validation = validateForm(form);
      if (Object.keys(validation).length > 0) {
        if (!silent) {
          setShowAllErrors(true);
          toast.error('请先修正标出的字段再保存。');
        }
        return null;
      }

      const payload = formToPayload(form);

      try {
        if (mode === 'create') {
          const result = await createCourse(payload);
          const created = result?.course ?? result?.data ?? null;
          lastSavedSnapshotRef.current = JSON.stringify(form);
          setLastSavedAt(new Date());
          if (!silent) toast.success('课程已创建 — 接下来添加课时吧。');
          onCreated?.(created);
          return created;
        }

        const courseId = course?._id ?? course?.id;
        if (!courseId) throw new Error('Course id missing.');
        const result = await updateCourse(courseId, payload);
        const updated = result?.course ?? result?.data ?? null;
        lastSavedSnapshotRef.current = JSON.stringify(form);
        setLastSavedAt(new Date());
        if (!silent) toast.success('课程已保存。');
        else toast.success('草稿已保存', { duration: 1500 });
        onUpdated?.(updated);
        return updated;
      } catch (err) {
        const message =
          err?.response?.data?.message ??
          err?.message ??
          '无法保存课程，请重试。';
        toast.error(message);
        return null;
      }
    },
    [course?._id, course?.id, form, mode, onCreated, onUpdated],
  );

  const handleManualSave = useCallback(async () => {
    setShowAllErrors(true);
    setIsSubmitting(true);
    try {
      await persist();
    } finally {
      setIsSubmitting(false);
    }
  }, [persist]);

  /* -------------------------------- auto-save ---------------------------- */

  // Snapshot of the user-visible form, sampled on every change. The
  // debounced copy is what triggers the auto-save effect — so a continuous
  // typing burst only writes once after the user pauses.
  const debouncedSnapshot = useDebounce(form, AUTO_SAVE_DELAY_MS);

  useEffect(() => {
    if (mode !== 'edit') return;
    if (isPublished) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const snapshot = JSON.stringify(debouncedSnapshot);
    if (snapshot === lastSavedSnapshotRef.current) return;
    if (Object.keys(validateForm(debouncedSnapshot)).length > 0) return;

    let cancelled = false;
    setIsAutoSaving(true);
    persist({ silent: true }).finally(() => {
      if (!cancelled) setIsAutoSaving(false);
    });
    return () => {
      cancelled = true;
    };
    // `persist` is stable per dependencies above; we only want to react
    // to a settled snapshot of the form value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSnapshot, mode, isPublished]);

  /* ---------------------------- lifecycle actions ------------------------- */

  const handleSubmitForReview = useCallback(async () => {
    const courseId = course?._id ?? course?.id;
    if (!courseId) return;
    if (isDirty) {
      toast.error('提交审核前请先保存更改。');
      return;
    }
    try {
      const result = await submitForReview(courseId);
      const updated = result?.course ?? result?.data ?? null;
      onUpdated?.(updated);
      toast.success('已提交审核。');
    } catch (err) {
      toast.error(
        err?.response?.data?.message ??
          '无法提交课程审核。',
      );
    }
  }, [course?._id, course?.id, isDirty, onUpdated]);

  const handleConfirm = useCallback(async () => {
    const courseId = course?._id ?? course?.id;
    if (!courseId || !confirmKind) return;
    setConfirmLoading(true);
    try {
      if (confirmKind === 'archive') {
        const result = await archiveCourse(courseId);
        const updated = result?.course ?? result?.data ?? null;
        onUpdated?.(updated);
        toast.success('课程已归档。');
      } else if (confirmKind === 'delete') {
        await deleteCourse(courseId);
        toast.success('课程已删除。');
        onDeleted?.();
        navigate(ROUTES.instructor);
      }
      setConfirmKind(null);
    } catch (err) {
      toast.error(
        err?.response?.data?.message ??
          `无法${confirmKind === 'archive' ? '归档' : '删除'}课程，请重试。`,
      );
    } finally {
      setConfirmLoading(false);
    }
  }, [confirmKind, course?._id, course?.id, navigate, onDeleted, onUpdated]);

  /* --------------------------------- render ------------------------------- */

  const errorList = Object.entries(visibleErrors);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      {/* Form column ------------------------------------------------------- */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          handleManualSave();
        }}
        className="space-y-6 min-w-0"
      >
        {showAllErrors && errorList.length > 0 && (
          <Alert variant="danger" title="部分字段需要修正">
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {errorList.map(([field, message]) => (
                <li key={field}>{message}</li>
              ))}
            </ul>
          </Alert>
        )}

        {/* Basics --------------------------------------------------------- */}
        <FormSection
          title="基本信息"
          description="学员首先看到的标题信息。"
          icon="Sparkles"
        >
          <FormField
            label="课程标题"
            required
            error={visibleErrors.title}
            helper={
              <span className="flex items-center justify-between">
                <span>5 到 120 个字符，尽量好记。</span>
                <CharCounter value={form.title} max={TITLE_MAX} />
              </span>
            }
          >
            {(props) => (
              <Input
                {...props}
                value={form.title}
                onChange={(event) => setField('title', event.target.value)}
                onBlur={() => markTouched('title')}
                placeholder="例如：从零开始学现代 React"
                maxLength={TITLE_MAX}
                disabled={isPublished}
              />
            )}
          </FormField>

          <FormField
            label="简短描述"
            helper={
              <span className="flex items-center justify-between">
                <span>用于目录卡片与预览。</span>
                <CharCounter value={form.shortDescription} max={SHORT_DESC_MAX} />
              </span>
            }
            error={visibleErrors.shortDescription}
          >
            {(props) => (
              <Input
                {...props}
                value={form.shortDescription}
                onChange={(event) =>
                  setField('shortDescription', event.target.value)
                }
                onBlur={() => markTouched('shortDescription')}
                placeholder="用一句话吸引学员。"
                maxLength={SHORT_DESC_MAX}
              />
            )}
          </FormField>

          <FormField
            label="完整描述"
            required
            error={visibleErrors.description}
            helper={
              <span className="flex items-center justify-between">
                <span>20 到 5000 个字符，支持 Markdown。</span>
                <CharCounter value={form.description} max={FULL_DESC_MAX} />
              </span>
            }
          >
            {(props) => (
              <Textarea
                {...props}
                autosize
                rows={5}
                maxRows={16}
                value={form.description}
                onChange={(event) => setField('description', event.target.value)}
                onBlur={() => markTouched('description')}
                placeholder="介绍课程内容、适合谁学，以及学员能获得的成果。"
                maxLength={FULL_DESC_MAX}
              />
            )}
          </FormField>
        </FormSection>

        {/* Classification ------------------------------------------------- */}
        <FormSection
          title="分类"
          description="帮助学员发现你的课程。"
          icon="Tags"
        >
          <div className="grid gap-5 sm:grid-cols-3">
            <FormField label="分类" required error={visibleErrors.category}>
              {(props) => (
                <Select
                  {...props}
                  value={form.category}
                  onChange={(event) => setField('category', event.target.value)}
                  onBlur={() => markTouched('category')}
                  options={CATEGORY_OPTIONS}
                  placeholder="选择分类"
                  disabled={isPublished}
                />
              )}
            </FormField>

            <FormField label="难度" required error={visibleErrors.level}>
              {(props) => (
                <Select
                  {...props}
                  value={form.level}
                  onChange={(event) => setField('level', event.target.value)}
                  options={LEVEL_OPTIONS}
                  disabled={isPublished}
                />
              )}
            </FormField>

            <FormField label="语言">
              {(props) => (
                <Select
                  {...props}
                  value={form.language}
                  onChange={(event) => setField('language', event.target.value)}
                  options={LANGUAGE_OPTIONS}
                  disabled={isPublished}
                />
              )}
            </FormField>
          </div>
        </FormSection>

        {/* Pricing -------------------------------------------------------- */}
        <FormSection
          title="定价"
          description="免费或付费 — 发布前可随时切换。"
          icon="DollarSign"
        >
          <Toggle
            checked={form.isPaid}
            onChange={(next) => {
              setField('isPaid', next);
              if (!next) setField('price', 0);
            }}
            label={form.isPaid ? '付费课程' : '免费课程'}
            description={
              form.isPaid
                ? '学员报名时按下方价格付费。'
                : '任何人都可以免费报名。'
            }
            disabled={isPublished}
          />

          {form.isPaid && (
            <FormField
              label="价格（美元）"
              required
              error={visibleErrors.price}
              helper="价格范围：$0 – $9,999。"
            >
              {(props) => (
                <Input
                  {...props}
                  type="number"
                  min={0}
                  max={PRICE_MAX}
                  step="0.01"
                  value={form.price}
                  onChange={(event) =>
                    setField('price', event.target.value)
                  }
                  onBlur={() => markTouched('price')}
                  leadingIcon={<Icon name="DollarSign" size={14} />}
                  disabled={isPublished}
                  className="max-w-48"
                />
              )}
            </FormField>
          )}
        </FormSection>

        {/* Tags ----------------------------------------------------------- */}
        <FormSection
          title="标签"
          description="可搜索关键词，最多 10 个。"
          icon="Hash"
        >
          <FormField
            label="标签"
            hideLabel
            error={visibleErrors.tags}
            helper={`${form.tags.length} / ${TAGS_MAX} 个标签 · 每个最多 ${TAG_MAX_LEN} 个字符。`}
          >
            {(props) => (
              <ChipInput
                {...props}
                value={form.tags}
                onChange={(next) => setField('tags', next)}
                placeholder="输入标签后按 Enter…"
                maxItems={TAGS_MAX}
              />
            )}
          </FormField>
        </FormSection>

        {/* What you'll teach --------------------------------------------- */}
        <FormSection
          title="学员将学到"
          description="课程页顶部展示的要点列表。"
          icon="Target"
        >
          <DynamicList
            label="学习成果"
            description="每行以动词开头（构建、设计、部署…）"
            value={form.learningOutcomes}
            onChange={(next) => setField('learningOutcomes', next)}
            placeholder="例如：用 Express 构建可上线的 REST API"
            max={OUTCOMES_MAX}
            maxLength={OUTCOME_MAX_LEN}
            error={visibleErrors.learningOutcomes}
            addLabel="添加成果"
          />
        </FormSection>

        {/* Requirements --------------------------------------------------- */}
        <FormSection
          title="前置要求"
          description="学员开课前需要具备什么。"
          icon="ClipboardList"
        >
          <DynamicList
            label="前置要求"
            description="技能、工具或你默认学员已掌握的知识。"
            value={form.requirements}
            onChange={(next) => setField('requirements', next)}
            placeholder="例如：熟悉 JavaScript 基础"
            max={REQUIREMENTS_MAX}
            maxLength={REQUIREMENT_MAX_LEN}
            error={visibleErrors.requirements}
            addLabel="添加要求"
          />
        </FormSection>

        {/* Cover image --------------------------------------------------- */}
        <FormSection
          title="封面图"
          description="学员在目录中首先看到的图片。"
          icon="Image"
        >
          <ImageDropzone
            value={form.thumbnail}
            onChange={(next) => setField('thumbnail', next)}
          />
        </FormSection>

        <div className="flex items-center justify-end gap-3 lg:hidden">
          <Button
            type="submit"
            loading={isSubmitting}
            disabled={hasErrors}
            leftIcon={<Icon name="Save" size={16} />}
          >
            {mode === 'create' ? '保存为草稿' : '保存更改'}
          </Button>
        </div>
      </form>

      {/* Sticky summary --------------------------------------------------- */}
      <aside className="lg:sticky lg:top-24 self-start">
        <SummaryCard
          mode={mode}
          status={status}
          lastSavedAt={lastSavedAt}
          isDirty={isDirty}
          hasErrors={hasErrors}
          isSubmitting={isSubmitting}
          isAutoSaving={isAutoSaving}
          isLocked={isPublished}
          onSave={handleManualSave}
          onSubmitForReview={handleSubmitForReview}
          onArchive={() => setConfirmKind('archive')}
          onDelete={() => setConfirmKind('delete')}
        />
      </aside>

      <ConfirmModal
        open={confirmKind !== null}
        loading={confirmLoading}
        onClose={() => (confirmLoading ? null : setConfirmKind(null))}
        onConfirm={handleConfirm}
        title={
          confirmKind === 'archive'
            ? `归档「${course?.title ?? '此课程'}」？`
            : `删除「${course?.title ?? '此课程'}」？`
        }
        description={
          confirmKind === 'archive'
            ? '归档后课程将从公开目录隐藏，且无法接受新报名。已报名学员仍可继续访问。'
            : '将永久删除课程及其所有章节、课时与测验。已有学员报名将被解除关联。此操作不可撤销。'
        }
        confirmLabel={
          confirmKind === 'archive' ? '归档课程' : '删除课程'
        }
        danger={confirmKind === 'delete'}
      />
    </div>
  );
}

export default CourseForm;
