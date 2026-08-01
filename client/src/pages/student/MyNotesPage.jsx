/**
 * My notes — `/dashboard/notes`
 *
 * The learner's full, searchable / filterable notes library. Round 1 only
 * surfaced the three most-recent notes on the dashboard; this page is the
 * complete surface.
 *
 * URL is the source of truth (same pattern as `CourseCatalogPage`):
 *   - `q`        — substring search against `bodyText` (debounced 400ms)
 *   - `pinnedOnly` — when "true", only pinned notes are returned
 *   - `page`     — 1-based page number
 * Every filter change resets to page 1 so the user never lands on an
 * out-of-range page. The debounced search input is kept in local state and
 * folded back into the URL when typing pauses.
 *
 * Inline actions:
 *   - Pin / unpin  → upsert with `isPinned` flipped, then refresh.
 *   - Delete       → ConfirmModal, then refresh (and step back a page if
 *                    the last item on a page was removed).
 *   - Click card   → navigate to the lesson with `?notes=1` so the player
 *                    scrolls to and focuses the notes panel.
 *
 * Loading / empty / error states mirror the dashboard: skeleton list on
 * first load, an EmptyState for both "no notes at all" and "no matches",
 * and a retryable error alert. Mutations refresh silently (no skeleton
 * flash) so pin/delete feel immediate.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import {
  Button,
  ConfirmModal,
  EmptyState,
  Icon,
  IconButton,
  Input,
  Pagination,
  Skeleton,
  toast,
} from '../../components/ui/index.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  deleteNote,
  getMyNotesSummary,
  listMyNotes,
  upsertNote,
} from '../../services/lessonNote.service.js';
import { ROUTES } from '../../utils/constants.js';
import { cn } from '../../utils/cn.js';
import { formatRelativeTime } from '../../utils/formatDate.js';

const PAGE_SIZE = 9;
const SEARCH_DEBOUNCE_MS = 400;
const EXCERPT_MAX = 80;

const buildExcerpt = (body) => {
  const text = typeof body === 'string' ? body.trim() : '';
  if (text.length <= EXCERPT_MAX) return text;
  return `${text.slice(0, EXCERPT_MAX).trimEnd()}…`;
};

const parseNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
};

const MONGO_ID_PATTERN = /^[a-f0-9]{24}$/;

const parseFiltersFromParams = (params) => {
  const courseIdRaw = params.get('courseId') ?? '';
  return {
    q: params.get('q') ?? '',
    pinnedOnly: params.get('pinnedOnly') === 'true',
    courseId: MONGO_ID_PATTERN.test(courseIdRaw) ? courseIdRaw : '',
    page: parseNumber(params.get('page'), 1),
  };
};

const filtersToParams = (filters) => {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.pinnedOnly) params.set('pinnedOnly', 'true');
  if (filters.courseId) params.set('courseId', filters.courseId);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
};

const lessonHref = (note) => {
  const slug = note?.courseId?.slug;
  const lessonId = note?.lessonId?._id ?? note?.lessonId;
  if (!slug || !lessonId) return ROUTES.myNotes;
  return `${ROUTES.lesson(slug, lessonId)}?notes=1`;
};

function NoteCard({ note, onTogglePin, onDelete, toggling, deleting }) {
  const course = note.courseId ?? {};
  const lesson = note.lessonId ?? {};
  const isToggling = toggling === note._id;
  const isDeleting = deleting === note._id;

  return (
    <article className="group relative flex h-full flex-col rounded-2xl border border-border bg-bg p-5 shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md">
      <div className="mb-2 flex items-center gap-2 text-xs text-text-muted">
        <Icon name="BookOpen" size={13} className="shrink-0" />
        <span className="truncate font-medium text-text-subtle">
          {course.title ?? '未命名课程'}
        </span>
        {note.isPinned && (
          <Icon
            name="Pin"
            size={13}
            className="ml-auto shrink-0 text-primary"
            label="已置顶"
          />
        )}
      </div>

      <h3 className="line-clamp-1 text-sm font-semibold text-text group-hover:text-primary">
        {lesson.title ?? '未命名课时'}
      </h3>

      <p className="mt-1.5 line-clamp-3 flex-1 whitespace-pre-wrap text-sm leading-relaxed text-text-muted">
        {buildExcerpt(note.bodyText)}
      </p>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-xs text-text-subtle">
          {formatRelativeTime(note.lastEditedAt)}
        </span>
        <div className="relative z-20 flex items-center gap-1">
          <IconButton
            aria-label={note.isPinned ? '取消置顶' : '置顶笔记'}
            title={note.isPinned ? '取消置顶' : '置顶笔记'}
            variant={note.isPinned ? 'secondary' : 'ghost'}
            className={cn('h-8 w-8', note.isPinned && 'text-primary')}
            onClick={() => onTogglePin(note)}
            disabled={isToggling || isDeleting}
          >
            <Icon name={note.isPinned ? 'PinOff' : 'Pin'} size={15} />
          </IconButton>
          <IconButton
            aria-label="删除笔记"
            title="删除笔记"
            variant="ghost"
            className="h-8 w-8 text-text-muted hover:text-danger"
            onClick={() => onDelete(note)}
            disabled={isToggling || isDeleting}
          >
            <Icon name="Trash2" size={15} />
          </IconButton>
        </div>
      </div>

      <Link
        to={lessonHref(note)}
        aria-label={`打开课时：${lesson.title ?? '未命名课时'}`}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="sr-only">打开课时：{lesson.title ?? '未命名课时'}</span>
      </Link>
    </article>
  );
}

function NotesGridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-border bg-bg p-5"
        >
          <Skeleton variant="text" className="mb-3 w-1/3" />
          <Skeleton variant="text" className="mb-2 w-2/3" />
          <Skeleton variant="text" className="mb-1 w-full" />
          <Skeleton variant="text" className="mb-1 w-11/12" />
          <Skeleton variant="text" className="mb-4 w-2/3" />
          <div className="flex items-center justify-between border-t border-border pt-3">
            <Skeleton variant="text" className="w-20" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

function CourseFilterSidebar({ summary, activeCourseId, onSelect, loading }) {
  const totalCount = summary.reduce((sum, item) => sum + item.count, 0);
  const isAllActive = !activeCourseId;

  return (
    <nav aria-label="按课程筛选笔记" className="space-y-1">
      <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-text-subtle">
        课程
      </p>
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} variant="text" className="h-9 w-full" />
          ))}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onSelect('')}
            aria-current={isAllActive ? 'page' : undefined}
            className={cn(
              'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              isAllActive
                ? 'bg-primary/10 font-medium text-primary'
                : 'text-text-muted hover:bg-bg-muted hover:text-text',
            )}
          >
            <span className="truncate">全部课程</span>
            <span
              className={cn(
                'ml-2 shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums',
                isAllActive
                  ? 'bg-primary/15 text-primary'
                  : 'bg-bg-muted text-text-subtle',
              )}
            >
              {totalCount}
            </span>
          </button>

          {summary.map((item) => {
            const course = item.course ?? {};
            const active = activeCourseId === String(item.courseId);
            return (
              <button
                key={String(item.courseId)}
                type="button"
                onClick={() => onSelect(active ? '' : String(item.courseId))}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  active
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-text-muted hover:bg-bg-muted hover:text-text',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">
                    {course.title ?? '未命名课程'}
                  </span>
                  <span className="text-xs text-text-subtle">
                    {item.count} 条
                    {item.pinnedCount > 0 ? ` · ${item.pinnedCount} 条置顶` : ''}
                  </span>
                </span>
                <Icon
                  name="Pin"
                  size={12}
                  className={cn(
                    'shrink-0',
                    item.pinnedCount > 0 ? 'text-primary' : 'text-transparent',
                  )}
                />
              </button>
            );
          })}
        </>
      )}
    </nav>
  );
}

export default function MyNotesPage() {
  useDocumentTitle('我的笔记');

  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(
    () => parseFiltersFromParams(searchParams),
    [searchParams],
  );

  const [searchDraft, setSearchDraft] = useState(filters.q);
  const debouncedSearch = useDebounce(searchDraft, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  const updateParams = useCallback(
    (patch) => {
      const merged = { ...filters, ...patch };
      if (!('page' in patch)) merged.page = 1;
      setSearchParams(filtersToParams(merged), { replace: true });
    },
    [filters, setSearchParams],
  );

  useEffect(() => {
    if (debouncedSearch === filters.q) return;
    updateParams({ q: debouncedSearch });
  }, [debouncedSearch, filters.q, updateParams]);

  const [data, setData] = useState({
    status: 'loading',
    items: [],
    total: 0,
    totalPages: 1,
    error: null,
  });
  const [summary, setSummary] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [noteToDelete, setNoteToDelete] = useState(null);

  const requestId = useRef(0);

  const hasFilters =
    Boolean(filters.q.trim()) || filters.pinnedOnly || Boolean(filters.courseId);

  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const payload = await getMyNotesSummary();
      const items = payload?.data?.items ?? payload?.items ?? [];
      setSummary(items);
    } catch {
      // Summary is supplementary navigation — hide the rail on failure
      // rather than breaking the whole page.
      setSummary([]);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const handleSelectCourse = useCallback(
    (courseId) => {
      updateParams({ courseId });
    },
    [updateParams],
  );

  const fetchNotes = useCallback(
    async ({ silent = false } = {}) => {
      requestId.current += 1;
      const myId = requestId.current;
      if (!silent) setData((prev) => ({ ...prev, status: 'loading', error: null }));

      try {
        const payload = await listMyNotes({
          page: filters.page,
          limit: PAGE_SIZE,
          q: filters.q.trim() || undefined,
          pinnedOnly: filters.pinnedOnly || undefined,
          courseId: filters.courseId || undefined,
        });
        if (myId !== requestId.current) return;
        const items = payload?.data?.items ?? payload?.items ?? [];
        const total = payload?.data?.total ?? payload?.total ?? items.length;
        const totalPages =
          payload?.data?.totalPages ??
          payload?.totalPages ??
          Math.max(1, Math.ceil(total / PAGE_SIZE));
        setData({ status: 'ready', items, total, totalPages, error: null });
      } catch (error) {
        if (myId !== requestId.current) return;
        setData((prev) => ({
          status: 'error',
          items: silent ? prev.items : [],
          total: silent ? prev.total : 0,
          totalPages: silent ? prev.totalPages : 1,
          error: error?.message ?? '无法加载笔记。',
        }));
      }
    },
    [filters.page, filters.q, filters.pinnedOnly, filters.courseId],
  );

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // If the user is on a page that no longer exists after a delete, step
  // back one page instead of showing an empty grid.
  useEffect(() => {
    if (data.status === 'ready' && filters.page > data.totalPages) {
      updateParams({ page: Math.max(1, data.totalPages) });
    }
  }, [data.status, data.totalPages, filters.page, updateParams]);

  const handleTogglePin = useCallback(
    async (note) => {
      setTogglingId(note._id);
      try {
        await upsertNote(note.lessonId?._id ?? note.lessonId, {
          bodyText: note.bodyText,
          isPinned: !note.isPinned,
        });
        toast.success(note.isPinned ? '已取消置顶' : '已置顶');
        await Promise.all([
          fetchNotes({ silent: true }),
          fetchSummary(),
        ]);
      } catch (error) {
        toast.error(error?.message ?? '操作失败，请重试。');
      } finally {
        setTogglingId(null);
      }
    },
    [fetchNotes, fetchSummary],
  );

  const handleDelete = useCallback((note) => {
    setNoteToDelete(note);
  }, []);

  const confirmDelete = useCallback(async () => {
    const note = noteToDelete;
    if (!note) return;
    setDeletingId(note._id);
    try {
      await deleteNote(note.lessonId?._id ?? note.lessonId);
      toast.success('笔记已删除');
      setNoteToDelete(null);
      await Promise.all([
        fetchNotes({ silent: true }),
        fetchSummary(),
      ]);
    } catch (error) {
      toast.error(error?.message ?? '删除失败，请重试。');
    } finally {
      setDeletingId(null);
    }
  }, [noteToDelete, fetchNotes, fetchSummary]);

  const goToPage = useCallback(
    (next) => {
      updateParams({ page: next });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [updateParams],
  );

  const resetFilters = useCallback(() => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const showingFrom = data.total === 0 ? 0 : (filters.page - 1) * PAGE_SIZE + 1;
  const showingTo = Math.min(filters.page * PAGE_SIZE, data.total);

  const activeCourse = useMemo(
    () =>
      summary.find((item) => String(item.courseId) === String(filters.courseId))
        ?.course ?? null,
    [summary, filters.courseId],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 lg:py-12">
      <Seo title="我的笔记" noIndex />

      <header className="mb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-text">
              我的笔记
            </h1>
            <p className="mt-2 max-w-2xl text-text-muted">
              回顾你在各课时记下的要点。可按课程、关键词筛选或只看置顶，点击卡片即可回到对应课时继续学习。
            </p>
          </div>
          <Link to={ROUTES.dashboard}>
            <Button variant="outline" size="sm" leftIcon={<Icon name="ChevronLeft" size={14} />}>
              返回学习中心
            </Button>
          </Link>
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        {summary.length > 0 || summaryLoading ? (
          <aside className="mb-6 lg:mb-0">
            <div className="sticky top-20 rounded-2xl border border-border bg-bg-subtle p-3">
              <CourseFilterSidebar
                summary={summary}
                activeCourseId={filters.courseId}
                onSelect={handleSelectCourse}
                loading={summaryLoading}
              />
            </div>
          </aside>
        ) : null}

        <div className="min-w-0">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <label htmlFor="notes-search" className="sr-only">
                搜索笔记
              </label>
              <Input
                id="notes-search"
                size="md"
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="搜索笔记内容…"
                leadingIcon={<Icon name="Search" size={16} />}
              />
            </div>
            <Button
              variant={filters.pinnedOnly ? 'primary' : 'outline'}
              onClick={() => updateParams({ pinnedOnly: !filters.pinnedOnly })}
              leftIcon={<Icon name="Pin" size={15} />}
              aria-pressed={filters.pinnedOnly}
            >
              仅置顶
            </Button>
          </div>

          {activeCourse && (
            <div className="mb-4 flex items-center gap-2 text-sm text-text-muted">
              <span>当前课程：</span>
              <button
                type="button"
                onClick={() => updateParams({ courseId: '' })}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-3 py-1 text-text transition-colors hover:border-danger/40 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="BookOpen" size={13} />
                <span className="max-w-[40ch] truncate">
                  {activeCourse.title ?? '未命名课程'}
                </span>
                <Icon name="X" size={13} />
              </button>
            </div>
          )}

          {data.status !== 'loading' && data.status !== 'error' && (
            <div className="mb-4 flex items-center justify-between">
              <p className="text-sm text-text-muted">
                {data.total > 0 ? (
                  <>
                    显示第 <strong className="text-text">{showingFrom}</strong>–
                    <strong className="text-text">{showingTo}</strong> 条，共{' '}
                    <strong className="text-text">{data.total}</strong> 条笔记
                  </>
                ) : (
                  <span>—</span>
                )}
              </p>
            </div>
          )}

          {data.status === 'loading' && <NotesGridSkeleton />}

          {data.status === 'error' && (
            <div className="rounded-2xl border border-danger/30 bg-danger/5 p-6 text-sm text-danger">
              <div className="flex items-start gap-3">
                <Icon name="AlertTriangle" size={20} className="mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="font-medium">无法加载你的笔记。</p>
                  <p className="mt-1 text-text-muted">{data.error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => fetchNotes()}
                    leftIcon={<Icon name="RefreshCcw" size={14} />}
                  >
                    重试
                  </Button>
                </div>
              </div>
            </div>
          )}

          {data.status === 'ready' && data.items.length === 0 && (
            <section className="rounded-3xl border border-dashed border-border bg-bg-subtle">
              {hasFilters ? (
                <EmptyState
                  size="lg"
                  icon="SearchX"
                  title="没有匹配的笔记"
                  description="试试更换关键词、切换课程或关闭「仅置顶」筛选。"
                  action={
                    <Button variant="outline" onClick={resetFilters}>
                      清除筛选
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  size="lg"
                  icon="NotebookPen"
                  title="你还没有任何笔记"
                  description="在已报名课程的任意课时页打开笔记面板，记下关键概念与待复习点，它们会出现在这里。"
                  action={
                    <Link to={ROUTES.dashboard}>
                      <Button leftIcon={<Icon name="LayoutDashboard" size={16} />}>
                        前往学习中心
                      </Button>
                    </Link>
                  }
                />
              )}
            </section>
          )}

          {data.status === 'ready' && data.items.length > 0 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((note) => (
                  <NoteCard
                    key={note._id}
                    note={note}
                    onTogglePin={handleTogglePin}
                    onDelete={handleDelete}
                    toggling={togglingId}
                    deleting={deletingId}
                  />
                ))}
              </div>

              {data.totalPages > 1 && (
                <div className="mt-10">
                  <Pagination
                    page={filters.page}
                    pageCount={data.totalPages}
                    onPageChange={goToPage}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(noteToDelete)}
        onClose={() => setNoteToDelete(null)}
        onConfirm={confirmDelete}
        title="删除笔记？"
        description="此操作不可撤销，该课时的笔记将被永久删除。"
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        loading={deletingId !== null}
      />
    </div>
  );
}
