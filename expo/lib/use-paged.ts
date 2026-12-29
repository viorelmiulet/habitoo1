import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import type { OwnerProblem } from "./owner-listings";
import { appendPage, type Page, refreshPage, replaceRow } from "./platform-admin";

/**
 * A list read page by page. `key` names what is asked for (filter and search): when it changes the list starts over.
 * A first read that fails shows the problem with „Reîncearcă”; a failed refresh or next page keeps what is on screen.
 */
export function usePaged<T extends { id: string }>(key: string, fetchPage: (offset: number) => Promise<Page<T>>, problemOf: (error: unknown) => OwnerProblem) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [empty, setEmpty] = useState<Page<T>["empty"] | null>(null);
  const [problem, setProblem] = useState<OwnerProblem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");
  const turn = useRef(0);
  const loadedMore = useRef(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const problemRef = useRef(problemOf);
  problemRef.current = problemOf;

  const first = useCallback((mode: "first" | "refresh" | "quiet") => {
    const mine = ++turn.current;
    if (mode === "first") {
      setProblem(null);
      setRows(null);
      loadedMore.current = false;
    } else if (mode === "refresh") {
      setRefreshing(true);
      loadedMore.current = false;
    }
    setMore("idle");
    fetchRef
      .current(0)
      .then((page) => {
        if (mine !== turn.current) return;
        setRows((before) => (mode === "quiet" && before ? refreshPage(before, page.rows, loadedMore.current) : page.rows));
        if (mode !== "quiet" || !loadedMore.current) setNext(page.next);
        setEmpty(page.empty);
        setProblem(null);
      })
      .catch((error: unknown) => {
        if (mine !== turn.current) return;
        if (mode === "first") setProblem(problemRef.current(error));
      })
      .finally(() => {
        if (mine === turn.current) setRefreshing(false);
      });
  }, []);

  // A new filter or search starts the list over; coming back to the screen reads its first page again, quietly.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current === null) return;
    shown.current = key;
    first("first");
  }, [key, first]);
  useFocusEffect(
    useCallback(() => {
      first(shown.current === null ? "first" : "quiet");
      shown.current = key;
      // The key is read when the screen gains focus; a change of it is handled by the effect above.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [first]),
  );

  const loadMore = useCallback(() => {
    if (next === null || more === "busy" || rows === null) return;
    const mine = turn.current;
    setMore("busy");
    fetchRef
      .current(next)
      .then((page) => {
        if (mine !== turn.current) return;
        loadedMore.current = true;
        setRows((before) => appendPage(before ?? [], page.rows));
        setNext(page.next);
        setMore("idle");
      })
      .catch(() => {
        if (mine === turn.current) setMore("failed");
      });
  }, [next, more, rows]);

  const replace = useCallback((row: T) => setRows((before) => (before ? replaceRow(before, row) : before)), []);

  return { rows, empty, problem, refreshing, more, hasMore: next !== null, refresh: () => first("refresh"), retry: () => first("first"), loadMore, replace };
}
