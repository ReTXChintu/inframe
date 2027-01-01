import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { isoDay, today } from "./format";
import type { AddedByList, EventDetail, EventSummary, Found, Memory, MyInvite, NewsSettings, Recap } from "./types";

/* What more than one page asks the server for. "today" goes along because only this browser knows what day it is here. */

const day = () => isoDay(today());

export const useEvents = () =>
  useQuery({ queryKey: ["events"], queryFn: () => api<{ events: EventSummary[] }>(`/api/events?today=${day()}`).then((r) => r.events) });

export const useEvent = (id: string | undefined) =>
  useQuery({
    queryKey: ["event", id],
    enabled: Boolean(id),
    queryFn: () => api<{ event: EventDetail }>(`/api/events/${id}?today=${day()}`).then((r) => r.event),
  });

export const useInvites = () =>
  useQuery({ queryKey: ["invites"], queryFn: () => api<{ invites: MyInvite[] }>("/api/invites").then((r) => r.invites) });

export const useMemories = () =>
  useQuery({
    queryKey: ["memories", day()],
    staleTime: 30 * 60_000,
    queryFn: () => api<{ memories: Memory[] }>(`/api/me/memories?today=${day()}`).then((r) => r.memories),
  });

/** One of your people, event by event. `since` is fixed by whoever asks, so "new" doesn't change under them. */
export const useFound = (personId: string | undefined, opts: { each?: number; since?: string } = {}) =>
  useQuery({
    queryKey: ["photos", "found", personId, opts.each ?? 5, opts.since ?? null],
    enabled: Boolean(personId),
    queryFn: () => api<Found>(`/api/me/found?personId=${personId}&each=${opts.each ?? 5}${opts.since ? `&since=${encodeURIComponent(opts.since)}` : ""}`),
  });

export const useAddedBy = (id: string, enabled = true) =>
  useQuery({ queryKey: ["photos", id, "added-by"], enabled, queryFn: () => api<AddedByList>(`/api/events/${id}/added-by`) });

export const useRecap = (id: string) =>
  useQuery({ queryKey: ["photos", id, "recap"], staleTime: 5 * 60_000, queryFn: () => api<Recap>(`/api/events/${id}/recap?today=${day()}`) });

export const useNews = () => useQuery({ queryKey: ["notifications"], queryFn: () => api<NewsSettings>("/api/me/notifications") });
