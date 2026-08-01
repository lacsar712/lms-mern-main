/**
 * My notes — `/dashboard/notes`
 *
 * Student-facing, paginated list of the learner's own lesson notes across
 * every enrolled course. The page mirrors the course catalog's data
 * strategy:
 *
 *  - `useSearchParams` is the single source of truth for the keyword `q`,
 *    the `pinnedOnly` toggle, and the current page. This makes the filter
 *    state shareable via URL and keeps the browser back/forward buttons
 *    working.
 *  - The search input is debounced 350ms locally before folding back into
 *    the URL, mirroring the catalog's 400ms debounce.
 *  - A request counter discards out-of-order responses so a slow earlier
 *    query never overwrites a newer one.
 *
 * Inline actions:
 *  - Pin / unpin (reuses the upsert endpoint, resending the stored body).
 *  - Delete (ConfirmModal, then optimistically remove from the list).
 *  - Row click navigates to the lesson with `?notes=1` so the player
 *    scrolls to and focuses the notes panel.
 *
 * Notes are private to their author and scoped server-side by the JWT, so
 * there is no per-row ownership check on the client.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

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
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  deleteLessonNote,
  getMyNotesSummary,
  listMyLessonNotes,
  setLessonNotePinned,
} from '../../services/lessonNote.service.js';
import { ROUTES } from '../../utils/constants.js';
import { cn } from '../../utils/cn.js';

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;
const PREVIEW_MAX_LENGTH = 80;

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const formatDate = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatter.format(date);
};

const lessonHrefForNote = (note) => {
  const slug = note?.courseId?.slug;
  const lessonId = note?.lessonId?._id ?? note?.lessonId;
  if (!slug || !lessonId) return ROUTES.dashboard;
  return `${ROUTES.lesson(slug, lessonId)}?notes=1`;
};

const buildPreview = (text) => {
  const collapsed = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= PREVIEW_MAX_LENGTH) return collapsed;
  return `${collapsed.slice(0, PREVIEW_MAX_LENGTH)}…`;
};

const parseParams = (params) => ({
  q: params.get('q') ?? '',
  pinnedOnly: params.get('pinnedOnly') === '1',
  courseId: params.get('courseId') ?? '',
  page: Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1),
});

export default function MyNotesPage() {
  useDocumentTitle('我的笔记');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseParams(searchParams), [searchParams]);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [pinnedDraft, setPinnedDraft] = useState(filters.pinnedOnly);

  const [data, setData] = useState({
    status: 'loading',
    items: [],
    total: 0,
    totalPages: 1,
    error: null,
  });

  // Per-course note counts power the course grouping chips. The summary
  // is fetched independently of the (paginated, filtered) list so the
  // counts stay visible as a navigation aid even while filtering.
  const [summary, setSummary] = useState({
    status: 'loading',
    groups: [],
    total: 0,
  });

  // Per-row busy flags so pin/delete buttons disable independently without
  // locking the whole list.
  const [pendingPinId, setPendingPinId] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const requestIdRef = useRef(0);

  // Keep local draft controls in sync when the URL changes externally
  // (browser back/forward, chip removal).
  useEffect(() => {
    setSearchDraft(filters.q);
    setPinnedDraft(filters.pinnedOnly);
  }, [filters.q, filters.pinnedOnly]);

  const updateParams = useCallback(
    (patch) => {
      const merged = { ...filters, ...patch };
      const params = new URLSearchParams();
      if (merged.q?.trim()) params.set('q', merged.q.trim());
      if (merged.pinnedOnly) params.set('pinnedOnly', '1');
      if (merged.courseId) params.set('courseId', merged.courseId);
      if (merged.page > 1) params.set('page', String(merged.page));
      setSearchParams(params, { replace: true });
    },
    [filters, setSearchParams],
  );

  const selectCourse = useCallback(
    (courseId) => {
      // Clicking the active course again clears the filter.
      const next = courseId === filters.courseId ? '' : courseId;
      updateParams({ courseId: next, page: 1 });
    },
    [filters.courseId, updateParams],
  );

  // Debounce the keyword input — only the settled value is written to the
  // URL (and thus triggers a fetch).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchDraft !== filters.q) {
        updateParams({ q: searchDraft, page: 1 });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchDraft, filters.q, updateParams]);

  const togglePinnedOnly = useCallback(() => {
    const next = !pinnedDraft;
    setPinnedDraft(next);
    updateParams({ pinnedOnly: next, page: 1 });
  }, [pinnedDraft, updateParams]);

  const goToPage = useCallback(
    (next) => {
      updateParams({ page: next });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [updateParams],
  );

  const fetchNotes = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setData((prev) => ({ ...prev, status: 'loading', error: null }));

    try {
      const payload = await listMyLessonNotes({
        page: filters.page,
        limit: PAGE_SIZE,
        q: filters.q.trim() || undefined,
        pinnedOnly: filters.pinnedOnly || undefined,
        courseId: filters.courseId || undefined,
      });
      if (requestId !== requestIdRef.current) return;
      const items = payload?.data?.items ?? payload?.items ?? [];
      const total = payload?.data?.total ?? payload?.total ?? items.length;
      const totalPages =
        payload?.data?.totalPages ??
        payload?.totalPages ??
        Math.max(1, Math.ceil(total / PAGE_SIZE));
      setData({ status: 'ready', items, total, totalPages, error: null });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setData({
        status: 'error',
        items: [],
        total: 0,
        totalPages: 1,
        error: error?.message ?? '无法加载笔记。',
      });
    }
  }, [filters.page, filters.q, filters.pinnedOnly, filters.courseId]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // Summary counts are independent of the list's pagination/keyword, but
  // respect the active course filter so pinning/deleting keeps the chip
  // counts honest. Non-fatal — a failure just hides the grouping bar.
  useEffect(() => {
    let active = true;
    getMyNotesSummary({ courseId: filters.courseId || undefined })
      .then((payload) => {
        if (!active) return;
        const groups = payload?.data?.items ?? payload?.items ?? [];
        const total = payload?.data?.total ?? payload?.total ?? 0;
        setSummary({ status: 'ready', groups, total });
      })
      .catch(() => {
        if (!active) return;
        setSummary({ status: 'error', groups: [], total: 0 });
      });
    return () => {
      active = false;
    };
  }, [filters.courseId, data.items]);

  const handleTogglePin = useCallback(
    async (note) => {
      const noteId = note._id ?? note.id;
      const lessonId = note.lessonId?._id ?? note.lessonId;
      if (!lessonId) return;
      const nextPinned = !note.isPinned;
      setPendingPinId(noteId);
      try {
        await setLessonNotePinned(lessonId, {
          bodyText: note.bodyText,
          isPinned: nextPinned,
        });
        setData((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            (item._id ?? item.id) === noteId
              ? { ...item, isPinned: nextPinned }
              : item,
          ),
        }));
        toast.success(nextPinned ? '已置顶' : '已取消置顶');
      } catch (error) {
        toast.error(error?.message ?? '操作失败，请重试。');
      } finally {
        setPendingPinId(null);
      }
    },
    [],
  );

  const performDelete = useCallback(async () => {
    if (!confirmDelete) return;
    const note = confirmDelete;
    const noteId = note._id ?? note.id;
    const lessonId = note.lessonId?._id ?? note.lessonId;
    if (!lessonId) return;
    setPendingDeleteId(noteId);
    try {
      await deleteLessonNote(lessonId);
      setData((prev) => ({
        ...prev,
        items: prev.items.filter((item) => (item._id ?? item.id) !== noteId),
        total: Math.max(0, prev.total - 1),
      }));
      toast.success('笔记已删除');
      setConfirmDelete(null);
    } catch (error) {
      toast.error(error?.message ?? '删除失败，请重试。');
    } finally {
      setPendingDeleteId(null);
    }
  }, [confirmDelete]);

  const openNote = useCallback(
    (note) => {
      navigate(lessonHrefForNote(note));
    },
    [navigate],
  );

  const hasFilters =
    Boolean(filters.q.trim()) || filters.pinnedOnly || Boolean(filters.courseId);
  const showingFrom = data.total === 0 ? 0 : (filters.page - 1) * PAGE_SIZE + 1;
  const showingTo = Math.min(filters.page * PAGE_SIZE, data.total);

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8 lg:py-12">
      <Seo title="我的笔记" noIndex />

      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            to={ROUTES.dashboard}
            className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
          >
            <Icon name="ChevronLeft" size={14} />
            返回学习中心
          </Link>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-tight text-text">
            我的笔记
          </h1>
          <p className="mt-2 text-text-muted">
            回顾你在各课时记录的关键概念、时间戳想法与待复习点。
          </p>
        </div>
      </header>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <label htmlFor="notes-search" className="sr-only">
            搜索笔记
          </label>
          <Input
            id="notes-search"
            type="search"
            size="md"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="搜索笔记正文…"
            leadingIcon={<Icon name="Search" size={16} />}
            aria-label="搜索笔记正文"
          />
        </div>
        <Button
          variant={pinnedDraft ? 'primary' : 'outline'}
          onClick={togglePinnedOnly}
          leftIcon={
            <Icon name={pinnedDraft ? 'Pin' : 'Pin'} size={16} />
          }
          aria-pressed={pinnedDraft}
        >
          仅置顶
        </Button>
      </div>

      {summary.status === 'ready' && summary.groups.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="按课程筛选">
          <button
            type="button"
            onClick={() => selectCourse('')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              !filters.courseId
                ? 'border-primary bg-primary text-primary-fg'
                : 'border-border bg-bg text-text-muted hover:border-border-strong hover:text-text',
            )}
            aria-pressed={!filters.courseId}
          >
            全部课程
            <span className={cn(
              'rounded-full px-1.5 text-xs tabular-nums',
              !filters.courseId ? 'bg-primary-fg/15' : 'bg-bg-muted',
            )}>
              {summary.total}
            </span>
          </button>
          {summary.groups.map((group) => {
            const id = String(group.courseId?._id ?? group.courseId);
            const active = filters.courseId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectCourse(id)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  active
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border bg-bg text-text-muted hover:border-border-strong hover:text-text',
                )}
                aria-pressed={active}
              >
                <span className="max-w-[18rem] truncate">
                  {group.course?.title ?? '未命名课程'}
                </span>
                <span className={cn(
                  'rounded-full px-1.5 text-xs tabular-nums',
                  active ? 'bg-primary-fg/15' : 'bg-bg-muted',
                )}>
                  {group.count}
                  {group.pinnedCount > 0 ? ` · ${group.pinnedCount} 置顶` : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {data.status === 'loading' && <NotesListSkeleton />}

      {data.status === 'error' && (
        <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
          <div className="flex items-start gap-3">
            <Icon name="AlertTriangle" size={18} className="mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">无法加载你的笔记。</p>
              <p className="mt-1 text-text-muted">{data.error}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchNotes}
              leftIcon={<Icon name="RefreshCcw" size={14} />}
            >
              重试
            </Button>
          </div>
        </div>
      )}

      {data.status === 'ready' && data.items.length === 0 && (
        <div className="rounded-3xl border border-dashed border-border bg-bg-subtle">
          <EmptyState
            size="lg"
            icon={hasFilters ? 'SearchX' : 'StickyNote'}
            title={hasFilters ? '没有匹配的笔记' : '你还没有任何笔记'}
            description={
              hasFilters
                ? '试试调整关键词、课程筛选或清除“仅置顶”。'
                : '在已报名课程的课时页写下第一条笔记，它会出现在这里。'
            }
            action={
              hasFilters ? (
                <Button
                  onClick={() => {
                    setSearchDraft('');
                    setPinnedDraft(false);
                    updateParams({
                      q: '',
                      pinnedOnly: false,
                      courseId: '',
                      page: 1,
                    });
                  }}
                >
                  清除筛选
                </Button>
              ) : (
                <Link to={ROUTES.dashboard}>
                  <Button leftIcon={<Icon name="LayoutDashboard" size={16} />}>
                    前往学习中心
                  </Button>
                </Link>
              )
            }
          />
        </div>
      )}

      {data.status === 'ready' && data.items.length > 0 && (
        <>
          <p className="mb-4 text-sm text-text-muted">
            显示第 <strong className="text-text">{showingFrom}</strong>–
            <strong className="text-text">{showingTo}</strong> 条，共{' '}
            <strong className="text-text">{data.total}</strong> 条笔记
          </p>

          <ul className="space-y-3">
            {data.items.map((note) => {
              const course = note.courseId ?? {};
              const lesson = note.lessonId ?? {};
              const noteId = note._id ?? note.id;
              const isPinBusy = pendingPinId === noteId;
              const isDeleteBusy = pendingDeleteId === noteId;

              return (
                <li key={noteId}>
                  <article
                    className={cn(
                      'group rounded-2xl border border-border bg-bg p-4 shadow-xs transition-all',
                      'hover:border-border-strong hover:shadow-md',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => openNote(note)}
                        className="min-w-0 flex-1 cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                          {note.isPinned && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                              <Icon name="Pin" size={11} />
                              置顶
                            </span>
                          )}
                          <span className="font-medium text-text line-clamp-1">
                            {lesson.title ?? '课时'}
                          </span>
                          <span aria-hidden>·</span>
                          <span className="line-clamp-1">{course.title ?? '课程'}</span>
                        </div>
                        <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-text">
                          {buildPreview(note.bodyText)}
                        </p>
                        <p className="mt-2 text-xs text-text-subtle">
                          最后编辑于 {formatDate(note.lastEditedAt ?? note.updatedAt)}
                        </p>
                      </button>

                      <div className="flex shrink-0 flex-col gap-1.5">
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label={note.isPinned ? '取消置顶' : '置顶'}
                          disabled={isPinBusy || isDeleteBusy}
                          onClick={() => handleTogglePin(note)}
                          className={cn('h-9 w-9', note.isPinned && 'text-primary')}
                        >
                          <Icon
                            name={note.isPinned ? 'PinOff' : 'Pin'}
                            size={16}
                          />
                        </IconButton>
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label="删除笔记"
                          disabled={isPinBusy || isDeleteBusy}
                          onClick={() => setConfirmDelete(note)}
                          className="h-9 w-9 text-text-muted hover:text-danger"
                        >
                          <Icon name="Trash2" size={16} />
                        </IconButton>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>

          {data.totalPages > 1 && (
            <div className="mt-8">
              <Pagination
                page={filters.page}
                pageCount={data.totalPages}
                onPageChange={goToPage}
              />
            </div>
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={performDelete}
        title="删除这条笔记？"
        description="删除后无法恢复，课时页与本列表中的对应条目都会消失。"
        confirmLabel="删除"
        danger
        loading={pendingDeleteId != null}
      />
    </div>
  );
}

function NotesListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-border bg-bg p-4"
        >
          <Skeleton variant="text" className="mb-3 h-3 w-1/3" />
          <Skeleton variant="text" className="mb-2 h-4 w-full" />
          <Skeleton variant="text" className="mb-2 h-4 w-11/12" />
          <Skeleton variant="text" className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
