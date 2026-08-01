/**
 * My notes — `/dashboard/notes`
 *
 * The full, verifiable "my notes" surface promised by the dashboard's
 * "最近笔记 · 查看全部" entry. Lists every private note the learner has
 * written across all lessons, with:
 *   - keyword search bound to `?q=` (server-side `bodyText` filter, debounced
 *     input — mirrors the course-catalog search ergonomics),
 *   - a "仅置顶" filter bound to `?pinnedOnly=`,
 *   - per-row actions: pin / unpin, delete (via `ConfirmModal`), and open the
 *     owning lesson with the notes panel auto-focused (`ROUTES.lessonNotes`).
 *
 * All data + URL plumbing lives in `useMyNotes`; this file is presentation
 * only. Loading skeletons, the empty state, and error toasts follow the
 * existing dashboard conventions.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import {
  Button,
  ConfirmModal,
  EmptyState,
  Icon,
  Input,
  Pagination,
  Skeleton,
  Toggle,
  toast,
} from '../../components/ui/index.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useMyNotes } from '../../hooks/useMyNotes.js';
import { ROUTES } from '../../utils/constants.js';
import { cn } from '../../utils/cn.js';

const EXCERPT_LENGTH = 80;

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const formatDate = (value) => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
};

const excerptOf = (text) => {
  const trimmed = (text ?? '').trim();
  if (trimmed.length <= EXCERPT_LENGTH) return trimmed;
  return `${trimmed.slice(0, EXCERPT_LENGTH)}…`;
};

const lessonHrefFor = (note) => {
  const slug = note?.courseId?.slug;
  const lessonId = note?.lessonId?._id ?? note?.lessonId;
  if (!slug || !lessonId) return null;
  return ROUTES.lessonNotes(slug, lessonId);
};

/* -------------------------------------------------------------------------- */
/*  Row                                                                       */
/* -------------------------------------------------------------------------- */

function NoteRow({ note, onTogglePin, onDelete, busy }) {
  const href = lessonHrefFor(note);
  const courseTitle = note?.courseId?.title ?? '未命名课程';
  const lessonTitle = note?.lessonId?.title ?? '课时';

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-bg p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-text-muted">
            {note.isPinned && (
              <span className="inline-flex items-center gap-1 text-primary">
                <Icon name="Pin" size={12} />
                置顶
              </span>
            )}
            <span className="truncate">{courseTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{lessonTitle}</span>
          </div>
        </div>
        <span className="shrink-0 text-xs text-text-subtle">
          {formatDate(note.lastEditedAt)}
        </span>
      </div>

      <p className="whitespace-pre-wrap wrap-break-word text-sm text-text">
        {excerptOf(note.bodyText)}
      </p>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {href ? (
          <Link to={href}>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Icon name="ArrowUpRight" size={14} />}
            >
              打开课时
            </Button>
          </Link>
        ) : (
          <span className="text-xs text-text-subtle">课时已不可用</span>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onTogglePin(note)}
            disabled={busy}
            leftIcon={<Icon name={note.isPinned ? 'PinOff' : 'Pin'} size={14} />}
          >
            {note.isPinned ? '取消置顶' : '置顶'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(note)}
            disabled={busy}
            leftIcon={<Icon name="Trash2" size={14} />}
            className="text-danger"
          >
            删除
          </Button>
        </div>
      </div>
    </article>
  );
}

function NotesListSkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-border bg-bg p-5 shadow-xs"
        >
          <Skeleton variant="text" className="mb-3 h-3 w-48" />
          <Skeleton variant="text" className="mb-2 w-full" />
          <Skeleton variant="text" className="w-2/3" />
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Per-course grouping chips                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Clickable per-course rollup. Each chip shows "《课程》· N 条笔记（其中 M
 * 条置顶）" from the server-side summary aggregate; selecting one drives the
 * `courseId` filter (toggle off by clicking the active chip or "全部").
 */
function CourseGroupChips({ groups, activeCourseId, onSelect }) {
  if (!groups.length) return null;

  return (
    <div className="flex flex-wrap gap-2" aria-label="按课程筛选">
      <button
        type="button"
        onClick={() => onSelect('')}
        className={cn(
          'rounded-full border px-3 py-1.5 text-sm transition-colors',
          !activeCourseId
            ? 'border-primary bg-primary/10 text-primary'
            : 'border-border text-text-muted hover:border-border-strong hover:text-text',
        )}
      >
        全部
      </button>
      {groups.map((group) => {
        const id = String(group.courseId);
        const active = activeCourseId === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(active ? '' : id)}
            aria-pressed={active}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors',
              active
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-text-muted hover:border-border-strong hover:text-text',
            )}
          >
            <span className="max-w-[16ch] truncate font-medium">
              {group.title ?? '未命名课程'}
            </span>
            <span className="tabular-nums">· {group.count} 条</span>
            {group.pinnedCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-primary">
                <Icon name="Pin" size={11} />
                {group.pinnedCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export default function MyNotesPage() {
  useDocumentTitle('我的笔记');

  const {
    query,
    searchDraft,
    setSearchDraft,
    setPinnedOnly,
    setCourseId,
    summary,
    data,
    goToPage,
    refetch,
    removeNote,
    togglePin,
  } = useMyNotes();

  const [pendingId, setPendingId] = useState(null);
  const [confirmNote, setConfirmNote] = useState(null);

  const idOf = (note) => note?._id ?? note?.id;

  const handleTogglePin = async (note) => {
    setPendingId(idOf(note));
    try {
      await togglePin(note);
      toast.success(note.isPinned ? '已取消置顶' : '已置顶');
    } catch (error) {
      toast.error(error?.message ?? '无法更新置顶状态。');
    } finally {
      setPendingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmNote) return;
    const lessonId = confirmNote.lessonId?._id ?? confirmNote.lessonId;
    setPendingId(idOf(confirmNote));
    try {
      await removeNote(lessonId);
      toast.success('笔记已删除');
      setConfirmNote(null);
    } catch (error) {
      toast.error(error?.message ?? '无法删除笔记。');
    } finally {
      setPendingId(null);
    }
  };

  const hasFilters =
    Boolean(query.q.trim()) || query.pinnedOnly || Boolean(query.courseId);
  const isLoading = data.status === 'loading';
  const isError = data.status === 'error';
  const isEmpty = data.status === 'ready' && data.items.length === 0;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8 lg:py-12 space-y-8">
      <Seo title="我的笔记" noIndex />

      {/* Header ------------------------------------------------------------- */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              to={ROUTES.dashboard}
              className="mb-2 inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
            >
              <Icon name="ChevronLeft" size={14} />
              返回我的学习
            </Link>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-text">
              我的笔记
            </h1>
            <p className="mt-2 max-w-xl text-text-muted">
              回顾你在各课时记下的想法，搜索关键词或只看置顶。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-80">
            <Input
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="搜索笔记内容…"
              leadingIcon={<Icon name="Search" size={16} />}
              aria-label="搜索笔记"
            />
          </div>
          <Toggle
            checked={query.pinnedOnly}
            onChange={(next) => setPinnedOnly(next)}
            label="仅置顶"
          />
        </div>

        <CourseGroupChips
          groups={summary.groups}
          activeCourseId={query.courseId}
          onSelect={setCourseId}
        />
      </header>

      {/* Body --------------------------------------------------------------- */}
      {isLoading ? (
        <NotesListSkeleton />
      ) : isError ? (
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
              onClick={refetch}
              leftIcon={<Icon name="RefreshCcw" size={14} />}
            >
              重试
            </Button>
          </div>
        </div>
      ) : isEmpty ? (
        <section className="rounded-3xl border border-dashed border-border bg-bg-subtle">
          <EmptyState
            size="lg"
            icon="NotebookPen"
            title={hasFilters ? '没有匹配的笔记' : '你还没有写过笔记'}
            description={
              hasFilters
                ? '换个关键词，或关闭「仅置顶」再试试。'
                : '打开任意已报名课时，在笔记面板记下你的想法。'
            }
            action={
              hasFilters ? null : (
                <Link to={ROUTES.dashboard}>
                  <Button leftIcon={<Icon name="ArrowLeft" size={16} />}>
                    去我的学习
                  </Button>
                </Link>
              )
            }
          />
        </section>
      ) : (
        <>
          <p className="text-sm text-text-muted">
            共 <strong className="text-text">{data.total}</strong> 条笔记
          </p>
          <div className="space-y-4">
            {data.items.map((note) => (
              <NoteRow
                key={idOf(note)}
                note={note}
                onTogglePin={handleTogglePin}
                onDelete={setConfirmNote}
                busy={pendingId === idOf(note)}
              />
            ))}
          </div>

          {data.totalPages > 1 && (
            <div className="mt-8">
              <Pagination
                page={query.page}
                pageCount={data.totalPages}
                onPageChange={goToPage}
              />
            </div>
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmNote)}
        onClose={() => setConfirmNote(null)}
        onConfirm={handleConfirmDelete}
        title="删除笔记？"
        description="删除后无法恢复，该课时的笔记将被清除。"
        confirmLabel="删除"
        danger
        loading={Boolean(confirmNote) && pendingId === idOf(confirmNote)}
      />
    </div>
  );
}
