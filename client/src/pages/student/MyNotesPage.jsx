/**
 * My notes — `/dashboard/notes`
 *
 * The learner's full notes surface across every enrolled course
 * (upgraded from the dashboard's 3-item "最近笔记" strip, which links
 * here via 查看全部).
 *
 * Composition mirrors the student dashboard's conventions:
 *   - One data hook (`useMyNotes`) owns fetching + mutations; this file
 *     only maps state onto UI primitives.
 *   - Search is debounced exactly like the enrollments table
 *     (`useDebounce`, 250 ms) and flows into the server-side `q` param.
 *   - A `Toggle` switch binds the server-side `pinnedOnly` filter.
 *   - Loading skeleton / error box + retry / EmptyState variants match
 *     the dashboard's table section one-for-one.
 *
 * Rows show course title, lesson title, an 80-char snippet, the pin
 * marker, and `lastEditedAt`. Row-level actions:
 *   - pin/unpin (same upsert endpoint the lesson panel uses),
 *   - delete (via `ConfirmModal` — the shared destructive-confirm
 *     pattern),
 *   - the body of the row deep-links into the lesson player with
 *     `?notes=1`, which scrolls to + focuses the notes panel.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import {
  Badge,
  Button,
  ConfirmModal,
  EmptyState,
  Icon,
  IconButton,
  Input,
  Pagination,
  Skeleton,
  Toggle,
} from '../../components/ui/index.js';
import {
  MY_NOTES_PAGE_SIZE,
  useMyNotes,
  useMyNoteSummary,
} from '../../components/lesson/useMyNotes.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { ROUTES } from '../../utils/constants.js';
import { formatDateTime } from '../../utils/formatDate.js';

const SEARCH_DEBOUNCE_MS = 250;
const SNIPPET_MAX_LENGTH = 80;

/** Collapse whitespace and cap the preview at ~80 chars. */
const snippetOf = (bodyText) => {
  const flat = String(bodyText ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > SNIPPET_MAX_LENGTH
    ? `${flat.slice(0, SNIPPET_MAX_LENGTH)}…`
    : flat;
};

const noteHref = (note) =>
  `${ROUTES.lesson(note.courseId.slug, note.lessonId._id)}?notes=1`;

/* -------------------------------------------------------------------------- */
/*  Row                                                                       */
/* -------------------------------------------------------------------------- */

function NoteRow({ note, actionPending, onTogglePin, onDelete }) {
  return (
    <article className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-4">
      <Link to={noteHref(note)} className="group min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-text group-hover:text-primary">
            {note.lessonId.title}
          </span>
          {note.isPinned && (
            <Badge variant="info" leftIcon={<Icon name="Pin" size={12} />}>
              置顶
            </Badge>
          )}
        </div>
        <p className="mt-1 truncate text-xs text-text-muted">
          {note.courseId.title} · 最后编辑 {formatDateTime(note.lastEditedAt)}
        </p>
        <p className="mt-2 line-clamp-2 text-sm text-text-muted">
          {snippetOf(note.bodyText)}
        </p>
      </Link>

      <div className="flex shrink-0 items-center gap-1 sm:pt-0.5">
        <IconButton
          aria-label={note.isPinned ? '取消置顶' : '设为置顶'}
          aria-pressed={note.isPinned}
          title={note.isPinned ? '取消置顶' : '设为置顶'}
          variant="ghost"
          className={note.isPinned ? 'text-primary' : undefined}
          disabled={actionPending}
          onClick={() => onTogglePin(note)}
        >
          <Icon name={note.isPinned ? 'PinOff' : 'Pin'} size={16} />
        </IconButton>
        <IconButton
          aria-label="删除笔记"
          title="删除笔记"
          variant="ghost"
          className="text-danger"
          disabled={actionPending}
          onClick={() => onDelete(note)}
        >
          <Icon name="Trash2" size={16} />
        </IconButton>
      </div>
    </article>
  );
}

function NotesListSkeleton() {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="space-y-2 p-4">
          <Skeleton variant="text" className="h-4 w-1/3" />
          <Skeleton variant="text" className="h-3 w-1/4" />
          <Skeleton variant="text" className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export default function MyNotesPage() {
  useDocumentTitle('我的笔记');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [page, setPage] = useState(1);

  const query = debouncedSearch.trim();

  // Filter changes restart pagination — staying on page 4 of a now-tiny
  // result set would render a confusing empty page.
  useEffect(() => {
    setPage(1);
  }, [query, pinnedOnly, selectedCourseId]);

  const {
    status,
    items,
    total,
    totalPages,
    error,
    reloadKey,
    reload,
    togglePin,
    remove,
  } = useMyNotes({ page, q: query, pinnedOnly, courseId: selectedCourseId });

  // Per-course counters (server-side aggregation) driving the filter
  // chips below; refreshes in lockstep with list mutations via reloadKey.
  const summary = useMyNoteSummary(reloadKey);

  // Deleting the last row of the last page would leave an empty view —
  // step back one page so the list reflows onto real content.
  useEffect(() => {
    if (status === 'ready' && items.length === 0 && total > 0 && page > 1) {
      setPage((value) => Math.max(1, value - 1));
    }
  }, [status, items.length, total, page]);

  const [pendingDelete, setPendingDelete] = useState(null);
  const [actionPendingId, setActionPendingId] = useState(null);

  const handleTogglePin = async (note) => {
    setActionPendingId(note._id);
    await togglePin(note);
    setActionPendingId(null);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setActionPendingId(pendingDelete._id);
    const ok = await remove(pendingDelete);
    setActionPendingId(null);
    if (ok) setPendingDelete(null);
  };

  const hasFilters = Boolean(query) || pinnedOnly || Boolean(selectedCourseId);
  const isEmpty = status === 'ready' && items.length === 0;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 lg:py-12 space-y-8">
      <Seo title="我的笔记" noIndex />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-text">
            我的笔记
          </h1>
          <p className="mt-2 max-w-xl text-text-muted">
            跨课程回顾你在课时里写下的想法
            {summary.status === 'ready'
              ? `，共 ${summary.totalNotes} 条（${summary.totalPinned} 条置顶）。`
              : '。'}
          </p>
        </div>
        <Link to={ROUTES.dashboard}>
          <Button variant="outline" leftIcon={<Icon name="ChevronLeft" size={16} />}>
            返回学习首页
          </Button>
        </Link>
      </header>

      {/* Course-group filter chips — counters come from the server-side
          summary endpoint; clicking a chip scopes the list below to that
          course (and clicking the active chip clears the scope). */}
      {summary.status === 'ready' && summary.items.length > 0 && (
        <section aria-label="按课程筛选笔记" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-text-subtle">
            按课程
          </span>
          {summary.items.map((group) => {
            const active = String(group.courseId) === String(selectedCourseId);
            return (
              <Button
                key={group.courseId}
                size="sm"
                variant={active ? 'primary' : 'outline'}
                aria-pressed={active}
                onClick={() =>
                  setSelectedCourseId(active ? null : String(group.courseId))
                }
              >
                {group.title} · {group.count} 条
                {group.pinnedCount > 0 ? `（${group.pinnedCount} 置顶）` : ''}
              </Button>
            );
          })}
        </section>
      )}

      <section
        aria-labelledby="my-notes-heading"
        className="rounded-2xl border border-border bg-bg shadow-xs"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div>
            <h2 id="my-notes-heading" className="text-base font-semibold text-text">
              全部笔记
            </h2>
            <p className="text-xs text-text-muted">
              置顶优先，按最近编辑排序
              {MY_NOTES_PAGE_SIZE < total ? ` · 每页 ${MY_NOTES_PAGE_SIZE} 条` : ''}
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-4 sm:w-auto">
            <Toggle
              size="sm"
              checked={pinnedOnly}
              onChange={setPinnedOnly}
              label="仅看置顶"
            />
            <div className="w-full sm:w-72">
              <Input
                size="sm"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索笔记内容…"
                leadingIcon={<Icon name="Search" size={14} />}
                aria-label="搜索笔记内容"
              />
            </div>
          </div>
        </header>

        {status === 'error' ? (
          <div className="m-4 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            <div className="flex items-start gap-3">
              <Icon name="AlertTriangle" size={18} className="mt-0.5" />
              <div className="flex-1">
                <p className="font-medium">无法加载你的笔记。</p>
                <p className="mt-1 text-text-muted">{error}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={reload}
                leftIcon={<Icon name="RefreshCcw" size={14} />}
              >
                重试
              </Button>
            </div>
          </div>
        ) : status === 'loading' ? (
          <NotesListSkeleton />
        ) : isEmpty ? (
          hasFilters ? (
            <EmptyState
              size="sm"
              icon="SearchX"
              title="无匹配笔记"
              description="换个关键词试试，或清除课程分组 /「仅看置顶」筛选。"
            />
          ) : (
            <EmptyState
              size="sm"
              icon="StickyNote"
              title="还没有笔记"
              description="打开任意已报名课程的课时，在页面底部的笔记面板里记下第一条。"
              action={
                <Link to={ROUTES.dashboard}>
                  <Button size="sm">回到学习首页</Button>
                </Link>
              }
            />
          )
        ) : (
          <>
            <div className="divide-y divide-border">
              {items.map((note) => (
                <NoteRow
                  key={note._id}
                  note={note}
                  actionPending={actionPendingId === note._id}
                  onTogglePin={handleTogglePin}
                  onDelete={setPendingDelete}
                />
              ))}
            </div>
            <div className="border-t border-border p-4">
              <Pagination
                page={page}
                pageCount={totalPages}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="删除这条笔记？"
        description="删除后不可恢复，课时页与列表中的这条笔记都会消失。"
        confirmLabel="删除"
        danger
        loading={actionPendingId !== null && Boolean(pendingDelete)}
      />
    </div>
  );
}
