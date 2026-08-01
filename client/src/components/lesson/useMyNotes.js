/**
 * `useMyNotes` — data + mutations for the `/dashboard/notes` page.
 *
 * Owns everything the page needs so `MyNotesPage` stays presentational:
 *
 *   - Fetching: one round-trip to `GET /api/lesson-notes/mine` per param
 *     change (`page`, `q`, `pinnedOnly`, `courseId`). Filtering happens
 *     SERVER-side (`q` is a case-insensitive substring match on
 *     `bodyText`, `pinnedOnly` maps to `isPinned: true`, `courseId`
 *     scopes to one course) — the client never filters a full dump
 *     locally.
 *   - Cancellation: a `cancelled` flag per effect run discards stale
 *     responses when the user types faster than the network answers.
 *   - Mutations: `togglePin` re-uses the same upsert endpoint as the
 *     lesson panel (sending the existing `bodyText`, flipping only
 *     `isPinned`); `remove` hits the idempotent DELETE. Both trigger a
 *     silent `reload()` so ordering ("pinned first, then lastEditedAt
 *     desc") and the active filters always reflect server truth rather
 *     than a hand-maintained local reorder.
 *   - `reloadKey` is exposed so the page can pass it to
 *     `useMyNoteSummary` — list mutations then refresh the per-course
 *     counters in the same render cycle.
 *   - Dead-link hygiene: notes whose course or lesson was deleted after
 *     writing come back with a `null` populate and are hidden.
 *
 * Toasts use the shared `toast` primitive, matching the dashboard.
 */

import { useCallback, useEffect, useState } from 'react';

import { toast } from '../ui/index.js';
import {
  deleteNote,
  getMyNotes,
  getMyNotesSummary,
  upsertNote,
} from '../../services/lessonNote.service.js';

export const MY_NOTES_PAGE_SIZE = 12;

const isRenderable = (note) =>
  Boolean(note?.courseId?.slug && note?.lessonId?._id);

export function useMyNotes({ page = 1, q = '', pinnedOnly = false, courseId = null } = {}) {
  const [state, setState] = useState({
    status: 'loading', // 'loading' | 'ready' | 'error'
    items: [],
    total: 0,
    totalPages: 1,
    error: null,
  });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    (async () => {
      try {
        const params = { page, limit: MY_NOTES_PAGE_SIZE };
        if (q) params.q = q;
        if (pinnedOnly) params.pinnedOnly = 'true';
        if (courseId) params.courseId = courseId;
        const payload = await getMyNotes(params);
        if (cancelled) return;
        const data = payload?.data ?? {};
        setState({
          status: 'ready',
          items: (data.items ?? []).filter(isRenderable),
          total: data.total ?? 0,
          totalPages: data.totalPages ?? 1,
          error: null,
        });
      } catch (error) {
        if (cancelled) return;
        const message = error?.message ?? '无法加载你的笔记。';
        setState((prev) => ({ ...prev, status: 'error', error: message }));
        toast.error(message);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, q, pinnedOnly, courseId, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const togglePin = useCallback(
    async (note) => {
      const lessonId = note?.lessonId?._id;
      if (!lessonId) return false;
      try {
        await upsertNote(lessonId, {
          bodyText: note.bodyText,
          isPinned: !note.isPinned,
        });
        toast.success(note.isPinned ? '已取消置顶。' : '已置顶。');
        reload();
        return true;
      } catch (error) {
        toast.error(error?.message ?? '操作失败，请重试。');
        return false;
      }
    },
    [reload],
  );

  const remove = useCallback(
    async (note) => {
      const lessonId = note?.lessonId?._id;
      if (!lessonId) return false;
      try {
        await deleteNote(lessonId);
        toast.success('笔记已删除。');
        reload();
        return true;
      } catch (error) {
        toast.error(error?.message ?? '删除失败，请重试。');
        return false;
      }
    },
    [reload],
  );

  return { ...state, reloadKey, reload, togglePin, remove };
}

/**
 * `useMyNoteSummary` — per-course counters from
 * `GET /api/lesson-notes/mine/summary` (aggregation happens server-side).
 *
 * Pass the `reloadKey` exposed by `useMyNotes` so pin/delete mutations
 * on the list refresh these counters in lockstep. Summary failures are
 * silent (the strip simply hides) — it's an overview, not a blocker.
 */
export function useMyNoteSummary(reloadKey = 0) {
  const [state, setState] = useState({
    status: 'loading', // 'loading' | 'ready' | 'error'
    items: [],
    totalNotes: 0,
    totalPinned: 0,
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const payload = await getMyNotesSummary();
        if (cancelled) return;
        const data = payload?.data ?? {};
        setState({
          status: 'ready',
          items: data.items ?? [],
          totalNotes: data.totalNotes ?? 0,
          totalPinned: data.totalPinned ?? 0,
        });
      } catch {
        if (!cancelled) setState((prev) => ({ ...prev, status: 'error' }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return state;
}

export default useMyNotes;
