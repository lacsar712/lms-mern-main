/**
 * Admin course directory — `/admin/courses`
 *
 * Layout:
 *   1. Toolbar     → search by title (debounced) + sort + status chip filters
 *                    (All / Pending / Published / Rejected / Draft / Archived
 *                    with counts).
 *   2. Table       → thumbnail + title · instructor · status · students ·
 *                    updated · row actions (View · Approve · Reject · Force
 *                    archive · Force delete).
 *   3. Pagination  → footer with windowed page numbers.
 *
 * Row actions:
 *   - **Approve**          → single click + toast (only on `pending`).
 *   - **Reject**           → opens a modal with a `Textarea` (10–500 chars,
 *                             char counter) so the instructor gets actionable
 *                             feedback (only on `pending`).
 *   - **Force archive**    → admin override of the instructor archive flow;
 *                             non-destructive, still keeps enrollments alive.
 *   - **Force delete**     → cascade-warning modal with checklist + an
 *                             explicit "I understand" toggle so a misclick
 *                             can't wipe a course's lessons, quizzes,
 *                             attempts, and enrollments.
 *
 * Counts strategy:
 *   - The pending/draft/etc counts in the chip row need to reflect the
 *     entire catalog, not just the current page. We fetch them once via a
 *     parallel `getStats()` call so the chips show the same numbers as the
 *     dashboard tiles.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  Avatar,
  Button,
  Dropdown,
  EmptyState,
  Icon,
  IconButton,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
  Toggle,
  toast,
} from '../../components/ui/index.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  approveCourse,
  archiveCourseAdmin,
  forceDeleteCourse,
  getStats,
  listCoursesAdmin,
  rejectCourse,
} from '../../services/admin.service.js';
import { COURSE_STATUS, ROUTES } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatDate.js';
import { cn } from '../../utils/cn.js';

const PAGE_LIMIT = 20;
const REJECTION_MIN = 10;
const REJECTION_MAX = 500;

const STATUS_FILTERS = Object.freeze([
  { id: 'all', label: '全部' },
  { id: COURSE_STATUS.pending, label: '待审核' },
  { id: COURSE_STATUS.published, label: '已发布' },
  { id: COURSE_STATUS.rejected, label: '已拒绝' },
  { id: COURSE_STATUS.draft, label: '草稿' },
  { id: COURSE_STATUS.archived, label: '已归档' },
]);

const SORT_OPTIONS = Object.freeze([
  { value: 'newest', label: '最新优先' },
  { value: 'oldest', label: '最早优先' },
  { value: 'title', label: '标题（A → Z）' },
  { value: 'enrollments', label: '报名最多' },
  { value: 'price', label: '价格（低 → 高）' },
]);

const compact = new Intl.NumberFormat('zh-CN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/* -------------------------------------------------------------------------- */
/*  Sub-components                                                            */
/* -------------------------------------------------------------------------- */

function CourseThumbnail({ course }) {
  const url =
    typeof course?.thumbnail === 'string'
      ? course.thumbnail
      : course?.thumbnail?.url;
  return (
    <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md bg-bg-muted ring-1 ring-border">
      {url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-primary/70">
          <Icon name="BookOpen" size={18} />
        </div>
      )}
    </div>
  );
}

function StatusFilterChips({ value, counts, onChange }) {
  return (
    <div role="tablist" aria-label="按状态筛选" className="flex flex-wrap gap-2">
      {STATUS_FILTERS.map((filter) => {
        const active = value === filter.id;
        const count = counts[filter.id];
        return (
          <button
            key={filter.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(filter.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium',
              'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              active
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-bg text-text-muted hover:border-border-strong hover:text-text',
            )}
          >
            <span>{filter.label}</span>
            {typeof count === 'number' && (
              <span
                className={cn(
                  'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums',
                  active ? 'bg-primary/15 text-primary' : 'bg-bg-muted text-text-subtle',
                )}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function CoursesTableSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-bg shadow-xs p-4 space-y-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 py-2">
          <Skeleton className="h-12 w-20 rounded-md" />
          <Skeleton variant="text" className="flex-1" />
          <Skeleton variant="text" className="w-24" />
          <Skeleton variant="text" className="w-20" />
          <Skeleton variant="text" className="w-12" />
          <Skeleton variant="text" className="w-16" />
          <Skeleton className="h-8 w-8 rounded-md" />
        </div>
      ))}
    </div>
  );
}

function CoursesTable({
  courses,
  pendingId,
  onApprove,
  onReject,
  onArchive,
  onDelete,
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-bg shadow-xs">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead className="bg-bg-subtle">
          <tr>
            <th className="px-4 py-3 pl-5 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle">
              课程
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle">
              讲师
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle">
              状态
            </th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-text-subtle">
              学员
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle whitespace-nowrap">
              更新时间
            </th>
            <th className="px-4 py-3 pr-5 text-right">
              <span className="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {courses.map((course) => {
            const id = course._id;
            const isPending = course.status === COURSE_STATUS.pending;
            const isApproving = pendingId === id;

            const items = [
              {
                id: 'view',
                label: '查看详情',
                icon: 'ExternalLink',
                onSelect: () => {
                  if (course.slug) {
                    window.location.assign(ROUTES.courseDetail(course.slug));
                  }
                },
              },
              {
                id: 'approve',
                label: '通过',
                icon: 'CheckCircle2',
                disabled: !isPending,
                onSelect: () => onApprove(course),
              },
              {
                id: 'reject',
                label: '拒绝…',
                icon: 'XCircle',
                disabled: !isPending,
                onSelect: () => onReject(course),
              },
              {
                id: 'archive',
                label: '强制归档',
                icon: 'Archive',
                disabled: course.status === COURSE_STATUS.archived,
                onSelect: () => onArchive(course),
              },
              { id: 'sep', separator: true },
              {
                id: 'delete',
                label: '强制删除…',
                icon: 'Trash2',
                danger: true,
                onSelect: () => onDelete(course),
              },
            ];

            return (
              <tr
                key={id}
                className={cn(
                  'transition-colors hover:bg-bg-subtle',
                  isApproving && 'opacity-60',
                )}
              >
                <td className="px-4 py-3 pl-5">
                  <div className="flex items-center gap-3 min-w-0">
                    <CourseThumbnail course={course} />
                    <div className="min-w-0">
                      {course.slug ? (
                        <Link
                          to={ROUTES.courseDetail(course.slug)}
                          className="block truncate font-medium text-text hover:text-primary max-w-[32ch]"
                        >
                          {course.title ?? '未命名课程'}
                        </Link>
                      ) : (
                        <span className="block truncate font-medium text-text max-w-[32ch]">
                          {course.title ?? '未命名课程'}
                        </span>
                      )}
                      <p className="text-xs text-text-muted truncate max-w-[32ch]">
                        {course.category ?? '—'}
                        {course.level ? ` · ${course.level}` : ''}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {course.instructor ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar
                        size="sm"
                        src={course.instructor.avatar}
                        name={course.instructor.name}
                      />
                      <span className="truncate text-text-muted max-w-[18ch]">
                        {course.instructor.name ?? '—'}
                      </span>
                    </div>
                  ) : (
                    <span className="text-text-subtle">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={course.status} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-text-muted">
                  {compact.format(course.enrollmentCount ?? 0)}
                </td>
                <td className="px-4 py-3 text-text-muted whitespace-nowrap">
                  {formatDate(course.updatedAt ?? course.createdAt)}
                </td>
                <td className="px-4 py-3 pr-5">
                  <div className="flex items-center justify-end">
                    <Dropdown
                      align="end"
                      trigger={
                        <IconButton
                          variant="ghost"
                          aria-label={`${course.title ?? '课程'} 的操作`}
                        >
                          <Icon name="MoreHorizontal" size={16} />
                        </IconButton>
                      }
                      items={items}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Modals                                                                    */
/* -------------------------------------------------------------------------- */

function RejectModal({ open, course, onClose, onConfirm, loading }) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  const trimmed = reason.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < REJECTION_MIN;
  const valid = trimmed.length >= REJECTION_MIN && trimmed.length <= REJECTION_MAX;

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={course ? `拒绝「${course.title}」？` : '拒绝提交？'}
      description="说明需要修改的内容，以便讲师在重新提交前针对性修改。"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => onConfirm(trimmed)}
            loading={loading}
            disabled={!valid}
          >
            拒绝提交
          </Button>
        </>
      }
    >
      <Textarea
        autosize
        rows={4}
        maxRows={10}
        maxLength={REJECTION_MAX}
        showCounter
        placeholder={`至少 ${REJECTION_MIN} 个字符的可操作反馈…`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-invalid={tooShort}
      />
      {tooShort && (
        <p className="mt-2 text-xs text-danger">
          拒绝理由至少需要 {REJECTION_MIN} 个字符。
        </p>
      )}
    </Modal>
  );
}

function ForceDeleteModal({ open, course, onClose, onConfirm, loading }) {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (open) setConfirmed(false);
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={course ? `强制删除「${course.title}」？` : '强制删除课程？'}
      description="此级联删除不可撤销。请确认你已了解将被清除的内容。"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={onConfirm}
            loading={loading}
            disabled={!confirmed}
          >
            强制删除
          </Button>
        </>
      }
    >
      <ul className="space-y-2 text-sm text-text">
        {[
          '所有章节与课时',
          '本课程下的全部测验',
          '学员提交的全部测验作答',
          '全部报名记录（含付费）',
          '课程文档本身',
        ].map((item) => (
          <li key={item} className="flex items-start gap-2">
            <Icon name="Trash2" size={14} className="mt-1 text-danger" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-warning">
        可考虑改用<strong>强制归档</strong> — 学员保留访问权限，课程仅从目录下架。
      </div>
      <div className="mt-4">
        <Toggle
          checked={confirmed}
          onChange={setConfirmed}
          label="我理解此操作不可撤销"
        />
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page shell                                                                */
/* -------------------------------------------------------------------------- */

export default function CoursesPage() {
  useDocumentTitle('课程 · 管理');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [courses, setCourses] = useState([]);
  const [pageInfo, setPageInfo] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [pendingId, setPendingId] = useState(null);

  // Catalog-wide counts for the chip row (independent of the current page).
  const [counts, setCounts] = useState({});

  const [rejectState, setRejectState] = useState({
    open: false,
    course: null,
    loading: false,
  });
  const [deleteState, setDeleteState] = useState({
    open: false,
    course: null,
    loading: false,
  });
  const [archiveState, setArchiveState] = useState({
    open: false,
    course: null,
    loading: false,
  });

  const fetchCourses = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const result = await listCoursesAdmin({
        search: debouncedSearch.trim() || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
        sort,
        page,
        limit: PAGE_LIMIT,
      });
      const payload = result?.data ?? {};
      setCourses(payload.items ?? []);
      setPageInfo({
        page: payload.page ?? 1,
        limit: payload.limit ?? PAGE_LIMIT,
        total: payload.total ?? 0,
        totalPages: payload.totalPages ?? 1,
      });
      setStatus('ready');
    } catch (err) {
      setStatus('error');
      setError(
        err?.response?.data?.message ??
          err?.message ??
          '无法加载课程。',
      );
    }
  }, [debouncedSearch, statusFilter, sort, page]);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, sort]);

  // Catalog-wide chip counts (refreshed on mount + after any approval /
  // reject / archive / delete since those flip status buckets).
  const refreshCounts = useCallback(async () => {
    try {
      const result = await getStats();
      const breakdown = result?.data?.courses ?? {};
      setCounts({
        all: breakdown.total ?? 0,
        [COURSE_STATUS.pending]: breakdown.pending ?? 0,
        [COURSE_STATUS.published]: breakdown.published ?? 0,
        [COURSE_STATUS.rejected]: breakdown.rejected ?? 0,
        [COURSE_STATUS.draft]: breakdown.draft ?? 0,
        [COURSE_STATUS.archived]: breakdown.archived ?? 0,
      });
    } catch {
      // Counts are decorative — silently ignore failures so a flaky stats
      // call doesn't block the directory.
    }
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  /* --------------------------- patch helpers ------------------------------ */

  const patchCourse = useCallback((id, patch) => {
    setCourses((prev) =>
      prev.map((c) => (c._id === id ? { ...c, ...patch } : c)),
    );
  }, []);

  const removeCourse = useCallback((id) => {
    setCourses((prev) => prev.filter((c) => c._id !== id));
    setPageInfo((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
  }, []);

  /* ------------------------------ actions --------------------------------- */

  const handleApprove = useCallback(
    async (course) => {
      if (!course?._id || pendingId) return;
      setPendingId(course._id);
      try {
        await approveCourse(course._id);
        patchCourse(course._id, { status: COURSE_STATUS.published });
        toast.success(`已通过「${course.title}」。`);
        refreshCounts();
      } catch (err) {
        toast.error(
          err?.response?.data?.message ?? '无法通过课程。',
        );
      } finally {
        setPendingId(null);
      }
    },
    [patchCourse, pendingId, refreshCounts],
  );

  const handleReject = useCallback(
    async (reason) => {
      const course = rejectState.course;
      if (!course) return;
      setRejectState((prev) => ({ ...prev, loading: true }));
      try {
        await rejectCourse(course._id, reason);
        patchCourse(course._id, {
          status: COURSE_STATUS.rejected,
          rejectionReason: reason,
        });
        toast.success(`已拒绝「${course.title}」。`);
        refreshCounts();
        setRejectState({ open: false, course: null, loading: false });
      } catch (err) {
        toast.error(
          err?.response?.data?.message ?? '无法拒绝课程。',
        );
        setRejectState((prev) => ({ ...prev, loading: false }));
      }
    },
    [patchCourse, refreshCounts, rejectState.course],
  );

  const handleArchive = useCallback(async () => {
    const course = archiveState.course;
    if (!course) return;
    setArchiveState((prev) => ({ ...prev, loading: true }));
    try {
      await archiveCourseAdmin(course._id);
      patchCourse(course._id, { status: COURSE_STATUS.archived });
      toast.success(`已归档「${course.title}」。`);
      refreshCounts();
      setArchiveState({ open: false, course: null, loading: false });
    } catch (err) {
      toast.error(
        err?.response?.data?.message ?? '无法归档课程。',
      );
      setArchiveState((prev) => ({ ...prev, loading: false }));
    }
  }, [archiveState.course, patchCourse, refreshCounts]);

  const handleDelete = useCallback(async () => {
    const course = deleteState.course;
    if (!course) return;
    setDeleteState((prev) => ({ ...prev, loading: true }));
    try {
      await forceDeleteCourse(course._id);
      removeCourse(course._id);
      toast.success(`已删除「${course.title}」。`);
      refreshCounts();
      setDeleteState({ open: false, course: null, loading: false });
    } catch (err) {
      toast.error(
        err?.response?.data?.message ?? '无法删除课程。',
      );
      setDeleteState((prev) => ({ ...prev, loading: false }));
    }
  }, [deleteState.course, refreshCounts, removeCourse]);

  /* --------------------------------- render -------------------------------- */

  const isInitialLoading = status === 'loading' && courses.length === 0;
  const totalLabel = useMemo(() => {
    if (status === 'loading') return '正在加载目录…';
    return `共 ${pageInfo.total} 门课程`;
  }, [pageInfo.total, status]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text">
            课程
          </h1>
          <p className="mt-1 text-sm text-text-muted">{totalLabel}</p>
        </div>
        <Link to={ROUTES.adminPending}>
          <Button
            variant="outline"
            leftIcon={<Icon name="ClipboardCheck" size={16} />}
          >
            打开审核队列
          </Button>
        </Link>
      </header>

      {/* Toolbar ------------------------------------------------------------ */}
      <div className="rounded-2xl border border-border bg-bg-subtle p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <Input
              placeholder="按标题搜索…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leadingIcon={<Icon name="Search" size={16} />}
              trailingIcon={
                search ? (
                  <button
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => setSearch('')}
                    className="text-text-subtle hover:text-text"
                  >
                    <Icon name="X" size={14} />
                  </button>
                ) : null
              }
            />
          </div>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="排序课程"
            className="w-48"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
        <StatusFilterChips
          value={statusFilter}
          counts={counts}
          onChange={setStatusFilter}
        />
      </div>

      {/* Table -------------------------------------------------------------- */}
      {status === 'error' ? (
        <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
          <div className="flex items-start gap-3">
            <Icon name="AlertTriangle" size={18} className="mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">无法加载课程目录。</p>
              <p className="mt-1 text-text-muted">{error}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchCourses}
              leftIcon={<Icon name="RefreshCcw" size={14} />}
            >
              重试
            </Button>
          </div>
        </div>
      ) : isInitialLoading ? (
        <CoursesTableSkeleton />
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-border bg-bg shadow-xs">
          <EmptyState
            icon="SearchX"
            title="没有符合条件的课程"
            description="尝试清除搜索或切换状态筛选。"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                重置筛选
              </Button>
            }
          />
        </div>
      ) : (
        <CoursesTable
          courses={courses}
          pendingId={pendingId}
          onApprove={handleApprove}
          onReject={(course) =>
            setRejectState({ open: true, course, loading: false })
          }
          onArchive={(course) =>
            setArchiveState({ open: true, course, loading: false })
          }
          onDelete={(course) =>
            setDeleteState({ open: true, course, loading: false })
          }
        />
      )}

      {pageInfo.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-muted">
            第 {pageInfo.page} / {pageInfo.totalPages} 页
          </p>
          <Pagination
            page={pageInfo.page}
            pageCount={pageInfo.totalPages}
            onPageChange={setPage}
          />
        </div>
      )}

      <RejectModal
        open={rejectState.open}
        course={rejectState.course}
        loading={rejectState.loading}
        onClose={() =>
          rejectState.loading
            ? null
            : setRejectState({ open: false, course: null, loading: false })
        }
        onConfirm={handleReject}
      />

      <ForceDeleteModal
        open={deleteState.open}
        course={deleteState.course}
        loading={deleteState.loading}
        onClose={() =>
          deleteState.loading
            ? null
            : setDeleteState({ open: false, course: null, loading: false })
        }
        onConfirm={handleDelete}
      />

      <Modal
        open={archiveState.open}
        onClose={
          archiveState.loading
            ? () => {}
            : () =>
                setArchiveState({ open: false, course: null, loading: false })
        }
        title={
          archiveState.course
            ? `归档「${archiveState.course.title}」？`
            : '归档课程？'
        }
        description="归档后课程将离开公开目录。已报名学员仍可访问其课时。"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() =>
                setArchiveState({ open: false, course: null, loading: false })
              }
              disabled={archiveState.loading}
            >
              取消
            </Button>
            <Button onClick={handleArchive} loading={archiveState.loading}>
              归档课程
            </Button>
          </>
        }
      />
    </div>
  );
}
