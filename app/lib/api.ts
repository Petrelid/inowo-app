import type {
  BudgetLine,
  EventBalance,
  EventTicket,
  FeedPage,
  HealthResponse,
  InowoEvent,
  OrganizerStats,
  Payout,
  PlatformStats,
  Sponsorship,
  TicketTier,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function get<T>(path: string): Promise<T> {
  // Contract state changes with every transaction, so never serve it from cache.
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export const api = {
  events: () => get<InowoEvent[]>("/api/events"),
  event: (id: number) => get<InowoEvent>(`/api/events/${id}`),
  tiers: (id: number) => get<TicketTier[]>(`/api/events/${id}/tiers`),
  ticketCount: (id: number) =>
    get<{ event_id: number; ticket_count: number }>(`/api/events/${id}/ticket-count`).then(
      (r) => r.ticket_count
    ),
  sponsorships: (id: number) => get<Sponsorship[]>(`/api/events/${id}/sponsorships`),
  payouts: (id: number) => get<Payout[]>(`/api/events/${id}/payouts`),
  budgetLines: (id: number) => get<BudgetLine[]>(`/api/events/${id}/budget-lines`),
  balance: (id: number) => get<EventBalance>(`/api/events/${id}/balance`),
  /** Every ticket `owner` has ever held for this event — up to 50; see inowo-api's docs. */
  ticketsByOwner: (id: number, owner: string) =>
    get<EventTicket[]>(`/api/events/${id}/tickets?owner=${encodeURIComponent(owner)}`),
  /** An organizer's on-chain track record; all zeros if the address never organized anything. */
  organizerStats: (address: string) =>
    get<OrganizerStats>(`/api/addresses/${encodeURIComponent(address)}/organizer-stats`),
  /** Up to 50 event IDs this address has ever created, oldest first. */
  organizerEvents: (address: string, opts?: { limit?: number; offset?: number }) =>
    get<{ data: number[]; total: number }>(
      `/api/addresses/${encodeURIComponent(address)}/organizer-events?limit=${opts?.limit ?? 50}&offset=${opts?.offset ?? 0}`
    ),
  /** Platform-wide feed of what's happened across every event, newest first. */
  activity: (opts?: { limit?: number; offset?: number }) =>
    get<FeedPage>(`/api/activity?limit=${opts?.limit ?? 20}&offset=${opts?.offset ?? 0}`),
  /** Platform-wide totals: event count plus total sponsored/ticket sales/released/refunded. */
  stats: () => get<PlatformStats>("/api/stats"),
  /** Live health, uptime, and RPC cache stats reported by inowo-api. */
  health: () => get<HealthResponse>("/health"),
};
