/**
 * `useMyNotes()` — data + request state machine for the "my notes" page.
 *
 * The logic half of the notes-review surface: it owns the URL <-> query
 * sync (so `?q=` / `?pinnedOnly=` / `?page=` are shareable and survive
 * back/forward, exactly like the course catalog), the debounced search
 * input, the paginated fetch against `GET /api/lesson-notes/mine`, and the
 * row mutations (delete, toggle pin). The presentational half
 * (`MyNotesPage`) stays free of axios and URL plumbing.
 *
 * Server is the authority: `q` filtering, the `limit` cap, and the
 * pinned-first / lastEditedAt sort all happen server-side — this hook only
 * forwards params and renders what comes back. An out-of-order guard
 * (`requestId`) makes sure a slow earlier response never overwrites a
 * fresher one.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useDebounce } from './useDebounce.js';
import * as noteService from '../services/note.service.js';

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

const parseNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseParams = (params) => ({
  q: params.get('q') ?? '',
  pinnedOnly: params.get('pinnedOnly') === '1',
  courseId: params.get('courseId') ?? '',
  page: Math.max(1, parseNumber(params.get('page'), 1)),
});

/** Serialise query state back to URL params, dropping defaults. */
const toParams = ({ q, pinnedOnly, courseId, page }) => {
  const params = new URLSearchParams();
  if (q?.trim()) params.set('q', q.trim());
  if (pinnedOnly) params.set('pinnedOnly', '1');
  if (courseId) params.set('courseId', courseId);
  if (page > 1) params.set('page', String(page));
  return params;
};

export const useMyNotes = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => parseParams(searchParams), [searchParams]);

  // Local search input — instant typing, folded into the URL every 300ms.
  const [searchDraft, setSearchDraft] = useState(query.q);
  const debouncedSearch = useDebounce(searchDraft, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    // Keep the input in lockstep when the URL changes externally (back /
    // forward, clearing filters) without looping.
    setSearchDraft(query.q);
  }, [query.q]);

  const updateParams = useCallback(
    (patch) => {
      const merged = { ...query, ...patch };
      // Any change other than pure pagination resets to page 1.
      if (!('page' in patch)) merged.page = 1;
      setSearchParams(toParams(merged), { replace: true });
    },
    [query, setSearchParams],
  );

  // Fold debounced search back into the URL when it settles.
  useEffect(() => {
    if (debouncedSearch === query.q) return;
    updateParams({ q: debouncedSearch });
  }, [debouncedSearch, query.q, updateParams]);

  const [data, setData] = useState({
    status: 'loading',
    items: [],
    total: 0,
    totalPages: 1,
    error: null,
  });

  // Per-course rollup (count / pinnedCount) — fetched from the dedicated
  // server-side aggregation endpoint, independent of the current filter so
  // the group chips always reflect the full picture.
  const [summary, setSummary] = useState({ groups: [], totalNotes: 0 });

  const requestId = useRef(0);

  const apiQuery = useMemo(
    () => ({
      page: query.page,
      limit: PAGE_SIZE,
      ...(query.q.trim() ? { q: query.q.trim() } : {}),
      ...(query.pinnedOnly ? { pinnedOnly: true } : {}),
      ...(query.courseId ? { courseId: query.courseId } : {}),
    }),
    [query.page, query.q, query.pinnedOnly, query.courseId],
  );

  const fetchNotes = useCallback(async () => {
    requestId.current += 1;
    const myId = requestId.current;
    setData((prev) => ({ ...prev, status: 'loading', error: null }));

    try {
      const payload = await noteService.getMyNotes(apiQuery);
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
      setData({
        status: 'error',
        items: [],
        total: 0,
        totalPages: 1,
        error: error?.message ?? '无法加载笔记。',
      });
    }
  }, [apiQuery]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const fetchSummary = useCallback(async () => {
    try {
      const payload = await noteService.getMyNotesSummary();
      const groups = payload?.data?.groups ?? [];
      const totalNotes = payload?.data?.totalNotes ?? 0;
      setSummary({ groups, totalNotes });
    } catch {
      // The rollup is supplementary — on failure we just hide the chips
      // rather than blocking the list, which has its own error surface.
      setSummary({ groups: [], totalNotes: 0 });
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const goToPage = useCallback(
    (next) => {
      updateParams({ page: next });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [updateParams],
  );

  /**
   * Delete a note by lessonId (the note's owning key). On success we drop
   * it locally so the row disappears without a full refetch; the total is
   * decremented for the count line.
   */
  const removeNote = useCallback(
    async (lessonId) => {
      await noteService.deleteNote(lessonId);
      setData((prev) => ({
        ...prev,
        items: prev.items.filter(
          (note) => String(note.lessonId?._id ?? note.lessonId) !== String(lessonId),
        ),
        total: Math.max(0, prev.total - 1),
      }));
      // Counts changed — refresh the per-course rollup.
      fetchSummary();
    },
    [fetchSummary],
  );

  /**
   * Flip a note's pin state via the same upsert endpoint the panel uses
   * (round-1 semantics preserved). We re-fetch afterwards so the
   * server-side "pinned first" ordering is reflected without re-sorting on
   * the client.
   */
  const togglePin = useCallback(
    async (note) => {
      const lessonId = note.lessonId?._id ?? note.lessonId;
      await noteService.saveNote(lessonId, {
        bodyText: note.bodyText,
        isPinned: !note.isPinned,
      });
      await fetchNotes();
      // pinnedCount per course changed — keep the rollup in sync.
      fetchSummary();
    },
    [fetchNotes, fetchSummary],
  );

  return {
    query,
    searchDraft,
    setSearchDraft,
    setPinnedOnly: (value) => updateParams({ pinnedOnly: value }),
    setCourseId: (value) => updateParams({ courseId: value ?? '' }),
    summary,
    data,
    pageSize: PAGE_SIZE,
    goToPage,
    refetch: fetchNotes,
    removeNote,
    togglePin,
  };
};

export default useMyNotes;
