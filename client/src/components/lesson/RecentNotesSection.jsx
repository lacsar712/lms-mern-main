/**
 * `RecentNotesSection` — the dashboard's lightweight "最近笔记" strip.
 *
 * Deliberately minimal this iteration (no full notes center page):
 * fetches `GET /api/lesson-notes/mine?limit=3` (pinned first, then most
 * recently edited) and renders up to three cards, each deep-linking
 * into the exact lesson player (`/courses/:slug/learn/:lessonId`) the
 * note was written on.
 *
 * Compactness contract (matches the dashboard's other conditional
 * sections):
 *   - Renders NOTHING while loading, on error, or when the learner has
 *     no notes — the dashboard stays tight and never flashes a skeleton
 *     that collapses into emptiness.
 *   - Notes whose course or lesson was deleted after writing (populate
 *     came back `null`) are filtered out client-side rather than
 *     rendered as dead links.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from '../ui/index.js';
import { getMyNotes } from '../../services/lessonNote.service.js';
import { ROUTES } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatDate.js';

const RECENT_NOTES_LIMIT = 3;

export function RecentNotesSection() {
  // `null` = still loading (or failed) — either way the section hides.
  const [notes, setNotes] = useState(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const payload = await getMyNotes({ page: 1, limit: RECENT_NOTES_LIMIT });
        const items = (payload?.data?.items ?? []).filter(
          (note) => note?.courseId?.slug && note?.lessonId?._id,
        );
        if (!cancelled) setNotes(items);
      } catch {
        // Supplementary section — fail silently like the recommended rail.
        if (!cancelled) setNotes([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!notes || notes.length === 0) return null;

  return (
    <section aria-labelledby="recent-notes-heading" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="recent-notes-heading" className="text-xl font-semibold text-text">
            最近笔记
          </h2>
          <p className="text-sm text-text-muted">
            回到写下这些想法的课时。
          </p>
        </div>
        <Link
          to={ROUTES.dashboardNotes}
          className="hidden text-sm font-medium text-primary hover:underline sm:inline-flex"
        >
          查看全部 →
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {notes.map((note) => (
          <Link
            key={note._id}
            to={ROUTES.lesson(note.courseId.slug, note.lessonId._id)}
            className="group flex flex-col gap-2 rounded-2xl border border-border bg-bg p-4
              shadow-xs transition-all duration-200 ease-out
              hover:-translate-y-0.5 hover:shadow-md hover:border-border-strong"
          >
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <Icon
                name="StickyNote"
                size={14}
                className="shrink-0 text-primary"
              />
              <span className="truncate font-medium text-text">
                {note.lessonId.title}
              </span>
              {note.isPinned && (
                <Icon
                  name="Pin"
                  size={12}
                  className="ml-auto shrink-0 text-primary"
                  label="已置顶"
                />
              )}
            </div>
            <p className="line-clamp-3 whitespace-pre-wrap wrap-break-word text-sm text-text-muted">
              {note.bodyText}
            </p>
            <p className="mt-auto truncate text-xs text-text-subtle">
              {note.courseId.title} · {formatDate(note.lastEditedAt)}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default RecentNotesSection;
