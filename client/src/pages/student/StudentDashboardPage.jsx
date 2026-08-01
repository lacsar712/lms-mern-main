/**
 * Student dashboard — `/dashboard`
 *
 * The learner's home base. Composed of four content sections that map
 * 1:1 onto the learning journey:
 *
 *   1. Welcome strip      → orient the user + surface 3 quick stats.
 *   2. Continue learning  → the "what should I do next?" affordance, a
 *                           horizontally scrollable rail of in-progress
 *                           enrollments sorted by most-recent activity.
 *   3. Recommended        → trending courses (`sort=popular`) the
 *                           learner is NOT already enrolled in. Pure
 *                           discovery — no analytics-driven personalisation
 *                           in v1.
 *   4. Completed          → finished courses with the certificate
 *                           download CTA. Hidden when no completions
 *                           exist so the page stays compact for new users.
 *   5. All enrollments    → searchable / sortable table that doubles as
 *                           the long-tail navigation (manage / unenroll
 *                           via the row action menu).
 *
 * Data strategy
 * -------------
 * - One round-trip to `/api/enrollments/mine?status=all&limit=50` covers
 *   sections 2, 4 and 5. Server already populates `courseId` (with the
 *   instructor sub-doc), so each row is render-ready.
 * - A second, parallel call to `/api/courses?sort=popular&limit=8`
 *   feeds the "Recommended" rail. We filter out anything the user is
 *   already enrolled in client-side (the catalog endpoint has no
 *   "exclude these ids" filter, and shipping one would balloon the
 *   public API surface for a single page).
 * - The certificate download has two parts: hit the server to issue /
 *   re-issue the certificate metadata, then render the PDF client-side
 *   via `generateCertificatePdf`. `toast.promise` shows progress +
 *   success/error in a single line.
 *
 * Empty / loading
 * ---------------
 * - Hard empty (no enrollments at all): full-card EmptyState with a
 *   primary CTA back to `/courses` so the learner has an obvious
 *   next move on a brand-new account.
 * - Loading: skeleton rail + skeleton table so the layout never shifts
 *   when data arrives (CLS discipline).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { CourseCard, CourseCardSkeleton } from '../../components/course/index.js';
import { Seo } from '../../components/seo/index.js';
import {
  Avatar,
  Badge,
  Button,
  Dropdown,
  EmptyState,
  Icon,
  IconButton,
  Input,
  ProgressBar,
  Skeleton,
  Stat,
  toast,
} from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { listCourses } from '../../services/course.service.js';
import {
  getMyEnrollments,
  unenroll as unenrollCourse,
} from '../../services/enrollment.service.js';
import { requestCertificate } from '../../services/progress.service.js';
import { listMyLessonNotes } from '../../services/lessonNote.service.js';
import { ROUTES } from '../../utils/constants.js';
import { generateCertificatePdf } from '../../utils/certificate.js';
import { cn } from '../../utils/cn.js';

const ENROLLMENT_FETCH_LIMIT = 50;
const RECOMMENDED_FETCH_LIMIT = 8;
const RECOMMENDED_DISPLAY_LIMIT = 4;
const RECENT_NOTES_DISPLAY_LIMIT = 3;
const SEARCH_DEBOUNCE_MS = 250;

const noteDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const formatNoteDate = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return noteDateFormatter.format(date);
};

const noteHrefFor = (note) => {
  const slug = note?.courseId?.slug;
  const lessonId = note?.lessonId?._id ?? note?.lessonId;
  if (!slug || !lessonId) return ROUTES.dashboard;
  return ROUTES.lesson(slug, lessonId);
};

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const formatDate = (value) => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
};

const firstNameOf = (fullName) => {
  if (!fullName) return '同学';
  return String(fullName).trim().split(/\s+/)[0] || '同学';
};

/**
 * Resolve the "Resume" / "View course" target for an enrollment.
 *
 * Prefer the explicit `lastAccessedLesson` pointer — that is the canonical
 * "Continue from where you left off" anchor. Fall back to the slug-only
 * learn URL when the user just enrolled and has not opened a lesson yet.
 */
const resumeHrefFor = (enrollment) => {
  const slug = enrollment?.courseId?.slug;
  if (!slug) return ROUTES.dashboard;
  const lessonId = enrollment.lastAccessedLesson;
  return lessonId
    ? ROUTES.lesson(slug, lessonId)
    : ROUTES.courseLearn(slug);
};

const isCompleted = (enrollment) => Boolean(enrollment?.completedAt);

/** Course-status copy for the table — kept distinct from STATUS_BADGE. */
const PROGRESS_BADGE = (enrollment) => {
  if (isCompleted(enrollment)) {
    return { variant: 'success', icon: 'CheckCircle2', label: '已完成' };
  }
  if ((enrollment?.progressPercent ?? 0) > 0) {
    return { variant: 'info', icon: 'PlayCircle', label: '学习中' };
  }
  return { variant: 'neutral', icon: 'Circle', label: '未开始' };
};

/* -------------------------------------------------------------------------- */
/*  Sub-components                                                            */
/* -------------------------------------------------------------------------- */

function ContinueLearningCard({ enrollment }) {
  const course = enrollment.courseId ?? {};
  const instructorName = course.instructor?.name ?? 'Lumen 讲师';
  const thumbnailUrl =
    typeof course.thumbnail === 'string' ? course.thumbnail : course.thumbnail?.url;
  const percent = Math.round(enrollment.progressPercent ?? 0);
  const completedCount = enrollment.completedLessons?.length ?? 0;
  const totalLessons = course.totalLessons ?? 0;

  return (
    <article
      className="group flex h-full w-72 shrink-0 snap-start flex-col overflow-hidden rounded-2xl
        border border-border bg-bg shadow-xs transition-all duration-200 ease-out
        hover:-translate-y-0.5 hover:shadow-md hover:border-border-strong sm:w-80"
    >
      <div className="relative aspect-video overflow-hidden bg-bg-muted">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 ease-out
              group-hover:scale-[1.04]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-linear-to-br
              from-primary/30 via-info/15 to-bg-muted text-primary/70"
          >
            <Icon name="GraduationCap" size={36} />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 p-2">
          <ProgressBar value={percent} size="sm" />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold leading-snug text-text line-clamp-2">
            {course.title ?? '未命名课程'}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-text-muted">
            <Avatar
              size="xs"
              src={course.instructor?.avatar}
              name={instructorName}
              alt={instructorName}
            />
            <span className="truncate">{instructorName}</span>
          </div>
        </div>

        <p className="text-xs text-text-muted tabular-nums">
          {completedCount} / {totalLessons} 课时 · 已完成 {percent}%
        </p>

        <Link to={resumeHrefFor(enrollment)} className="mt-auto block">
          <Button
            size="md"
            className="w-full"
            rightIcon={<Icon name="ArrowRight" size={16} />}
          >
            继续学习
          </Button>
        </Link>
      </div>
    </article>
  );
}

function CompletedCourseCard({ enrollment, onDownload, downloading }) {
  const course = enrollment.courseId ?? {};
  const thumbnailUrl =
    typeof course.thumbnail === 'string' ? course.thumbnail : course.thumbnail?.url;

  return (
    <article
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-border
        bg-bg shadow-xs"
    >
      <div className="relative aspect-video overflow-hidden bg-bg-muted">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-linear-to-br
              from-success/25 via-primary/15 to-bg-muted text-success/80"
          >
            <Icon name="GraduationCap" size={36} />
          </div>
        )}
        <Badge
          variant="success"
          className="absolute left-3 top-3 backdrop-blur-sm"
          leftIcon={<Icon name="CheckCircle2" size={12} />}
        >
          已完成
        </Badge>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="text-sm font-semibold leading-snug text-text line-clamp-2">
          {course.title ?? '未命名课程'}
        </h3>
        <p className="text-xs text-text-muted">
          完成于 {formatDate(enrollment.completedAt)}
        </p>
        <div className="mt-auto flex flex-col gap-2">
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            loading={downloading}
            leftIcon={<Icon name="Download" size={14} />}
            onClick={() => onDownload(enrollment)}
          >
            下载证书
          </Button>
          <Link to={ROUTES.courseDetail(course.slug)} className="block">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              rightIcon={<Icon name="ArrowRight" size={14} />}
            >
              查看课程
            </Button>
          </Link>
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recent notes                                                              */
/* -------------------------------------------------------------------------- */

function RecentNoteCard({ note }) {
  const course = note.courseId ?? {};
  const lesson = note.lessonId ?? {};
  const href = noteHrefFor(note);
  const preview = (note.bodyText ?? '').replace(/\s+/g, ' ').trim();

  return (
    <Link
      to={href}
      className="group flex flex-col gap-3 rounded-2xl border border-border bg-bg p-4
        shadow-xs transition-all duration-200 ease-out
        hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-primary">
          {note.isPinned && <Icon name="Pin" size={12} className="shrink-0" />}
          <span className="truncate">{lesson.title ?? '课时'}</span>
        </span>
        <span className="shrink-0 text-xs text-text-subtle">
          {formatNoteDate(note.lastEditedAt ?? note.updatedAt)}
        </span>
      </div>
      <p className="line-clamp-3 text-sm leading-relaxed text-text">
        {preview}
      </p>
      <span className="mt-auto inline-flex items-center gap-1 text-xs text-text-muted group-hover:text-text">
        <Icon name="BookOpen" size={12} />
        <span className="truncate">{course.title ?? '课程'}</span>
        <Icon
          name="ArrowRight"
          size={12}
          className="ml-auto shrink-0 transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/*  Enrollments table                                                         */
/* -------------------------------------------------------------------------- */

const TABLE_COLUMNS = Object.freeze([
  { id: 'title', label: '课程', sortable: true },
  { id: 'instructor', label: '讲师', sortable: true },
  { id: 'enrolledAt', label: '报名时间', sortable: true },
  { id: 'progress', label: '进度', sortable: true },
  { id: 'status', label: '状态', sortable: false },
  { id: 'actions', label: '', sortable: false },
]);

const compareValues = (a, b) => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
};

const sortKeyOf = (enrollment, columnId) => {
  const course = enrollment.courseId ?? {};
  switch (columnId) {
    case 'title':
      return course.title ?? '';
    case 'instructor':
      return course.instructor?.name ?? '';
    case 'enrolledAt':
      return enrollment.enrolledAt ? new Date(enrollment.enrolledAt).getTime() : 0;
    case 'progress':
      return enrollment.progressPercent ?? 0;
    default:
      return 0;
  }
};

function SortHeaderButton({ column, sort, onChange }) {
  if (!column.sortable) {
    return (
      <span className="text-xs font-semibold uppercase tracking-wider text-text-subtle">
        {column.label}
      </span>
    );
  }

  const active = sort.column === column.id;
  const direction = active ? sort.direction : null;

  return (
    <button
      type="button"
      onClick={() => onChange(column.id)}
      className={cn(
        'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider',
        'transition-colors hover:text-text focus-visible:outline-2',
        'focus-visible:outline-offset-2 focus-visible:outline-primary',
        active ? 'text-text' : 'text-text-subtle',
      )}
    >
      <span>{column.label}</span>
      <Icon
        name={
          direction === 'asc'
            ? 'ArrowUp'
            : direction === 'desc'
              ? 'ArrowDown'
              : 'ArrowUpDown'
        }
        size={12}
        className={active ? 'text-text' : 'text-text-subtle'}
      />
    </button>
  );
}

function EnrollmentsTable({
  enrollments,
  searchValue,
  searchFilter,
  onSearchChange,
  sort,
  onSortChange,
  onUnenroll,
  onDownloadCertificate,
  downloadingId,
}) {
  const filtered = useMemo(() => {
    const trimmed = searchFilter.trim().toLowerCase();
    if (!trimmed) return enrollments;
    return enrollments.filter((enrollment) => {
      const course = enrollment.courseId ?? {};
      const haystack = [course.title, course.instructor?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [enrollments, searchFilter]);

  const sorted = useMemo(() => {
    const next = [...filtered];
    next.sort((a, b) => {
      const cmp = compareValues(
        sortKeyOf(a, sort.column),
        sortKeyOf(b, sort.column),
      );
      return sort.direction === 'asc' ? cmp : -cmp;
    });
    return next;
  }, [filtered, sort]);

  return (
    <section
      aria-labelledby="enrollments-table-heading"
      className="rounded-2xl border border-border bg-bg shadow-xs"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div>
          <h2
            id="enrollments-table-heading"
            className="text-base font-semibold text-text"
          >
            全部报名
          </h2>
          <p className="text-xs text-text-muted">
            学习库中共 {enrollments.length} 门课程
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Input
            size="sm"
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜索报名课程…"
            leadingIcon={<Icon name="Search" size={14} />}
            aria-label="搜索报名课程"
          />
        </div>
      </header>

      {sorted.length === 0 ? (
        <EmptyState
          size="sm"
          icon="SearchX"
          title="无匹配结果"
          description="换个关键词试试，在学习库中查找课程。"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-bg-subtle">
              <tr>
                {TABLE_COLUMNS.map((column) => (
                  <th
                    key={column.id}
                    scope="col"
                    className="px-4 py-3 text-left first:pl-5 last:pr-5"
                  >
                    <SortHeaderButton
                      column={column}
                      sort={sort}
                      onChange={onSortChange}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.map((enrollment) => {
                const course = enrollment.courseId ?? {};
                const badge = PROGRESS_BADGE(enrollment);
                const percent = Math.round(enrollment.progressPercent ?? 0);
                const completed = isCompleted(enrollment);
                const instructorName = course.instructor?.name ?? '—';

                return (
                  <tr
                    key={enrollment._id ?? enrollment.id}
                    className="transition-colors hover:bg-bg-subtle"
                  >
                    <td className="px-4 py-3 pl-5">
                      <Link
                        to={ROUTES.courseDetail(course.slug)}
                        className="block font-medium text-text hover:text-primary line-clamp-2 max-w-[28ch]"
                      >
                        {course.title ?? '未命名课程'}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 text-text-muted">
                        <Avatar
                          size="xs"
                          src={course.instructor?.avatar}
                          name={instructorName}
                          alt={instructorName}
                        />
                        <span className="truncate max-w-[18ch]">
                          {instructorName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text-muted whitespace-nowrap">
                      {formatDate(enrollment.enrolledAt)}
                    </td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <ProgressBar value={percent} size="sm" />
                        </div>
                        <span className="text-xs tabular-nums text-text-muted">
                          {percent}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={badge.variant}
                        leftIcon={<Icon name={badge.icon} size={12} />}
                      >
                        {badge.label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 pr-5">
                      <div className="flex items-center justify-end">
                        <Dropdown
                          align="end"
                          trigger={
                            <IconButton
                              variant="ghost"
                              aria-label={`${course.title ?? '课程'}的操作`}
                            >
                              <Icon name="MoreHorizontal" size={16} />
                            </IconButton>
                          }
                          items={[
                            {
                              id: 'continue',
                              label: completed ? '复习课程' : '继续学习',
                              icon: completed ? 'RefreshCcw' : 'Play',
                              onSelect: () => {
                                window.location.assign(resumeHrefFor(enrollment));
                              },
                            },
                            {
                              id: 'view',
                              label: '查看课程页',
                              icon: 'ExternalLink',
                              onSelect: () => {
                                window.location.assign(
                                  ROUTES.courseDetail(course.slug),
                                );
                              },
                            },
                            ...(completed
                              ? [
                                  {
                                    id: 'certificate',
                                    label: '下载证书',
                                    icon: 'Download',
                                    disabled:
                                      downloadingId ===
                                      (enrollment._id ?? enrollment.id),
                                    onSelect: () =>
                                      onDownloadCertificate(enrollment),
                                  },
                                ]
                              : []),
                            { id: 'sep', separator: true },
                            {
                              id: 'unenroll',
                              label: '取消报名',
                              icon: 'Trash2',
                              danger: true,
                              onSelect: () => onUnenroll(enrollment),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EnrollmentsTableSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-bg p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between">
        <Skeleton variant="text" className="h-5 w-40" />
        <Skeleton className="h-8 w-60 rounded-lg" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="grid grid-cols-12 items-center gap-3 py-3">
            <Skeleton variant="text" className="col-span-4" />
            <Skeleton variant="text" className="col-span-2" />
            <Skeleton variant="text" className="col-span-2" />
            <Skeleton className="col-span-3 h-2 rounded-full" />
            <Skeleton variant="text" className="col-span-1" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page shell                                                                */
/* -------------------------------------------------------------------------- */

export default function StudentDashboardPage() {
  useDocumentTitle('我的学习');

  const { user } = useAuth();
  const firstName = firstNameOf(user?.name);

  const [enrollments, setEnrollments] = useState([]);
  const [enrollmentsStatus, setEnrollmentsStatus] = useState('loading');
  const [enrollmentsError, setEnrollmentsError] = useState(null);

  const [recommended, setRecommended] = useState([]);
  const [recommendedStatus, setRecommendedStatus] = useState('loading');

  const [recentNotes, setRecentNotes] = useState([]);
  const [recentNotesStatus, setRecentNotesStatus] = useState('loading');

  const [tableSearch, setTableSearch] = useState('');
  const debouncedSearch = useDebounce(tableSearch, SEARCH_DEBOUNCE_MS);
  const [tableSort, setTableSort] = useState({
    column: 'enrolledAt',
    direction: 'desc',
  });

  const [downloadingCertId, setDownloadingCertId] = useState(null);

  const fetchEnrollments = useCallback(async () => {
    setEnrollmentsStatus('loading');
    setEnrollmentsError(null);
    try {
      const payload = await getMyEnrollments({
        status: 'all',
        page: 1,
        limit: ENROLLMENT_FETCH_LIMIT,
      });
      const items = payload?.data?.items ?? payload?.items ?? [];
      setEnrollments(items);
      setEnrollmentsStatus('ready');
    } catch (error) {
      setEnrollmentsStatus('error');
      setEnrollmentsError(
        error?.response?.data?.message ??
          error?.message ??
          '无法加载你的报名课程。',
      );
    }
  }, []);

  const fetchRecommended = useCallback(async () => {
    setRecommendedStatus('loading');
    try {
      const payload = await listCourses({
        sort: 'popular',
        page: 1,
        limit: RECOMMENDED_FETCH_LIMIT,
      });
      const items = payload?.data?.items ?? payload?.items ?? [];
      setRecommended(items);
      setRecommendedStatus('ready');
    } catch {
      // Recommended is supplementary content — failing silently is OK; the
      // section just hides itself rather than breaking the whole dashboard.
      setRecommended([]);
      setRecommendedStatus('error');
    }
  }, []);

  const fetchRecentNotes = useCallback(async () => {
    setRecentNotesStatus('loading');
    try {
      const payload = await listMyLessonNotes({
        page: 1,
        limit: RECENT_NOTES_DISPLAY_LIMIT,
      });
      const items = payload?.data?.items ?? payload?.items ?? [];
      setRecentNotes(items);
      setRecentNotesStatus('ready');
    } catch {
      // Notes are a supplementary dashboard surface — fail closed by
      // hiding the section rather than breaking the whole dashboard.
      setRecentNotes([]);
      setRecentNotesStatus('error');
    }
  }, []);

  useEffect(() => {
    fetchEnrollments();
    fetchRecommended();
    fetchRecentNotes();
  }, [fetchEnrollments, fetchRecommended, fetchRecentNotes]);

  /* ----------------------------- derived sets ----------------------------- */

  const inProgress = useMemo(
    () =>
      enrollments
        .filter((entry) => !isCompleted(entry))
        .sort((a, b) => {
          const aTime = new Date(a.updatedAt ?? a.enrolledAt ?? 0).getTime();
          const bTime = new Date(b.updatedAt ?? b.enrolledAt ?? 0).getTime();
          return bTime - aTime;
        }),
    [enrollments],
  );

  const completed = useMemo(
    () => enrollments.filter(isCompleted),
    [enrollments],
  );

  const enrolledCourseIds = useMemo(
    () => new Set(enrollments.map((entry) => String(entry.courseId?._id ?? ''))),
    [enrollments],
  );

  const recommendedFiltered = useMemo(
    () =>
      recommended
        .filter((course) => !enrolledCourseIds.has(String(course._id)))
        .slice(0, RECOMMENDED_DISPLAY_LIMIT),
    [recommended, enrolledCourseIds],
  );

  const stats = useMemo(() => {
    const total = enrollments.length;
    const completedCount = completed.length;
    const inProgressCount = inProgress.length;
    // We surface the AVERAGE per-enrollment progress, not the share of
    // fully-finished courses. The latter felt wrong in testing — a
    // learner who had finished 1/5 lessons of their only course saw
    // "0% completion" because no course was 100% done yet, even though
    // their actual progress was 20%. Averaging `progressPercent` (which
    // the backend already maintains as 0–100 per enrollment) makes the
    // metric move on every lesson tick and matches the inline progress
    // bars rendered next to each course on the same page.
    const completionRate = total === 0
      ? 0
      : Math.round(
          enrollments.reduce(
            (sum, entry) => sum + (Number(entry?.progressPercent) || 0),
            0,
          ) / total,
        );
    return { total, completedCount, inProgressCount, completionRate };
  }, [enrollments, completed.length, inProgress.length]);

  /* --------------------------------- actions ------------------------------ */

  const handleDownloadCertificate = useCallback(
    async (enrollment) => {
      const id = enrollment._id ?? enrollment.id;
      if (!id) return;

      const studentName = user?.name ?? '学员';

      setDownloadingCertId(id);
      try {
        const result = await toast.promise(
          requestCertificate(enrollment.courseId._id ?? enrollment.courseId.id),
          {
            loading: '正在准备证书…',
            success: '证书已就绪 — 开始下载。',
            error: '无法生成证书。',
          },
        );
        const data = result?.data ?? result;
        await generateCertificatePdf({
          studentName: data.studentName ?? studentName,
          courseTitle: data.courseTitle ?? enrollment.courseId.title,
          instructorName:
            data.instructorName ?? enrollment.courseId.instructor?.name,
          completedAt: data.completedAt ?? enrollment.completedAt,
          certificateIssuedAt: data.certificateIssuedAt,
          certificateId: data.certificateId ?? id,
        });
      } catch {
        // toast.promise already surfaced the error message.
      } finally {
        setDownloadingCertId(null);
      }
    },
    [user?.name],
  );

  const handleUnenroll = useCallback(
    async (enrollment) => {
      const courseId = enrollment.courseId?._id ?? enrollment.courseId?.id;
      const courseTitle = enrollment.courseId?.title ?? '本课程';
      if (!courseId) return;

      const confirmed = window.confirm(
        `确定取消报名「${courseTitle}」？该课程的学习进度与测验记录将被清除。`,
      );
      if (!confirmed) return;

      try {
        await unenrollCourse(courseId);
        toast.success(`已取消报名 ${courseTitle}。`);
        setEnrollments((prev) =>
          prev.filter(
            (entry) => (entry._id ?? entry.id) !== (enrollment._id ?? enrollment.id),
          ),
        );
      } catch (error) {
        toast.error(
          error?.response?.data?.message ?? '取消报名失败，请重试。',
        );
      }
    },
    [],
  );

  const handleSortChange = useCallback((columnId) => {
    setTableSort((prev) => {
      if (prev.column === columnId) {
        return {
          column: columnId,
          direction: prev.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return {
        column: columnId,
        direction: columnId === 'enrolledAt' || columnId === 'progress' ? 'desc' : 'asc',
      };
    });
  }, []);

  /* --------------------------------- render ------------------------------- */

  const isInitialLoading = enrollmentsStatus === 'loading';
  const hasNoEnrollments = enrollmentsStatus === 'ready' && enrollments.length === 0;
  const hasError = enrollmentsStatus === 'error';

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 lg:py-12 space-y-12">
      <Seo title="我的学习" noIndex />

      {/* Welcome strip ------------------------------------------------------- */}
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-text">
              欢迎回来，{firstName}
            </h1>
            <p className="mt-2 max-w-xl text-text-muted">
              从上次停下的地方继续，探索新主题，保持你的学习节奏。
            </p>
          </div>
          <Link to={ROUTES.catalog}>
            <Button
              variant="outline"
              leftIcon={<Icon name="Compass" size={16} />}
            >
              浏览目录
            </Button>
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            label="已报名课程"
            value={stats.total}
            icon={<Icon name="BookOpen" size={16} />}
            hint={
              stats.inProgressCount > 0
                ? `${stats.inProgressCount} 门学习中`
                : '暂无进行中的课程'
            }
          />
          <Stat
            label="已完成"
            value={stats.completedCount}
            icon={<Icon name="CheckCircle2" size={16} />}
            hint={
              stats.completedCount > 0
                ? `占学习库的 ${stats.completionRate}%`
                : '完成你的第一门课程'
            }
          />
          <Stat
            label="完成率"
            value={`${stats.completionRate}%`}
            icon={<Icon name="TrendingUp" size={16} />}
            hint={
              stats.total === 0
                ? '报名后开始追踪'
                : '基于全部报名课程'
            }
          />
        </div>
      </header>

      {hasError && (
        <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
          <div className="flex items-start gap-3">
            <Icon name="AlertTriangle" size={18} className="mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">无法加载你的学习库。</p>
              <p className="mt-1 text-text-muted">{enrollmentsError}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchEnrollments}
              leftIcon={<Icon name="RefreshCcw" size={14} />}
            >
              重试
            </Button>
          </div>
        </div>
      )}

      {/* Empty state — only when the user has zero enrollments. ------------- */}
      {hasNoEnrollments && (
        <section className="rounded-3xl border border-dashed border-border bg-bg-subtle">
          <EmptyState
            size="lg"
            icon="GraduationCap"
            title="你还没有报名任何课程"
            description="浏览课程目录，找到第一门课，今天就开始学习。"
            action={
              <Link to={ROUTES.catalog}>
                <Button leftIcon={<Icon name="Compass" size={16} />}>
                  探索课程
                </Button>
              </Link>
            }
          />
        </section>
      )}

      {/* Continue learning -------------------------------------------------- */}
      {/* Only render once we know the user actually has enrollments. The
          previous version rendered three skeleton cards during the
          initial fetch, which then collapsed into the "you haven't
          enrolled" empty state once the empty list arrived — a jarring
          flash that promised content the user never had. Gating on
          `enrollmentsStatus === 'ready' && !hasNoEnrollments` shows the
          section only when there is genuine progress to resume. */}
      {enrollmentsStatus === 'ready' && !hasNoEnrollments && (
        <section aria-labelledby="continue-learning-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2
                id="continue-learning-heading"
                className="text-xl font-semibold text-text"
              >
                继续学习
              </h2>
              <p className="text-sm text-text-muted">
                回到你正在学习的课程。
              </p>
            </div>
          </div>

          {inProgress.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-bg-subtle">
              <EmptyState
                size="sm"
                icon="Sparkles"
                title="全部完成"
                description="你目前没有进行中的课程。去目录看看，或复习已完成的课程。"
                action={
                  <Link to={ROUTES.catalog}>
                    <Button size="sm">浏览目录</Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <div
              className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2
                scroll-smooth sm:-mx-6 sm:px-6"
            >
              {inProgress.map((enrollment) => (
                <ContinueLearningCard
                  key={enrollment._id ?? enrollment.id}
                  enrollment={enrollment}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Recent notes ------------------------------------------------------- */}
      {recentNotesStatus === 'ready' && recentNotes.length > 0 && (
        <section aria-labelledby="recent-notes-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2
                id="recent-notes-heading"
                className="text-xl font-semibold text-text"
              >
                最近笔记
              </h2>
              <p className="text-sm text-text-muted">
                回到你记录过的关键想法与待复习点。
              </p>
            </div>
            <Link
              to={ROUTES.myNotes}
              className="hidden text-sm font-medium text-primary hover:underline sm:inline-flex"
            >
              查看全部 →
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentNotes.map((note) => (
              <RecentNoteCard
                key={note._id ?? note.id}
                note={note}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recommended -------------------------------------------------------- */}
      {!hasError && recommendedFiltered.length > 0 && (
        <section aria-labelledby="recommended-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2
                id="recommended-heading"
                className="text-xl font-semibold text-text"
              >
                为你推荐
              </h2>
              <p className="text-sm text-text-muted">
                精选自 Lumen 课程目录中的热门课程。
              </p>
            </div>
            <Link
              to={ROUTES.catalog}
              className="hidden text-sm font-medium text-primary hover:underline sm:inline-flex"
            >
              查看全部 →
            </Link>
          </div>

          {recommendedStatus === 'loading' ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <CourseCardSkeleton key={index} />
              ))}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {recommendedFiltered.map((course) => (
                <CourseCard key={course._id ?? course.id} course={course} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Completed ---------------------------------------------------------- */}
      {!hasNoEnrollments && enrollmentsStatus === 'ready' && completed.length > 0 && (
        <section aria-labelledby="completed-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2
                id="completed-heading"
                className="text-xl font-semibold text-text"
              >
                已完成课程
              </h2>
              <p className="text-sm text-text-muted">
                下载证书，庆祝你的成果。
              </p>
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {completed.map((enrollment) => (
              <CompletedCourseCard
                key={enrollment._id ?? enrollment.id}
                enrollment={enrollment}
                onDownload={handleDownloadCertificate}
                downloading={
                  downloadingCertId === (enrollment._id ?? enrollment.id)
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* All enrollments table --------------------------------------------- */}
      {!hasNoEnrollments && (
        <section className="space-y-4">
          {isInitialLoading ? (
            <EnrollmentsTableSkeleton />
          ) : (
            <EnrollmentsTable
              enrollments={enrollments}
              searchValue={tableSearch}
              searchFilter={debouncedSearch}
              onSearchChange={setTableSearch}
              sort={tableSort}
              onSortChange={handleSortChange}
              onUnenroll={handleUnenroll}
              onDownloadCertificate={handleDownloadCertificate}
              downloadingId={downloadingCertId}
            />
          )}
        </section>
      )}
    </div>
  );
}
