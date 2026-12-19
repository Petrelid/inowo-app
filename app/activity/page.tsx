import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import Nav from "../components/Nav";
import AddressLink from "../components/AddressLink";
import { api } from "../lib/api";
import { txUrl } from "../lib/contract";
import { formatDateTime, formatRelativeTime, formatUsdc, shortHash } from "../lib/format";
import type { FeedEventType, FeedItem } from "../lib/types";
import { groupFeedByDay } from "./groupFeedByDay";

export const metadata: Metadata = {
  title: "Activity | Inowo",
};

interface Props {
  searchParams: Promise<{ offset?: string }>;
}

const PAGE_SIZE = 30;

const LABELS: Record<FeedEventType, string> = {
  event_created: "created",
  sponsored: "sponsored",
  ticket_purchased: "bought a ticket in",
  funds_released: "was paid from",
  ticket_refunded: "was refunded a ticket for",
  sponsorship_refunded: "was refunded a sponsorship from",
};

const ICONS: Record<FeedEventType, string> = {
  event_created: "🎉",
  sponsored: "🤝",
  ticket_purchased: "🎟️",
  funds_released: "💸",
  ticket_refunded: "↩️",
  sponsorship_refunded: "🔄",
};

export default async function ActivityPage({ searchParams }: Props) {
  await connection();
  const raw = (await searchParams).offset;
  const offset = raw && /^\d+$/.test(raw) ? Number(raw) : 0;

  const feed = await api.activity({ limit: PAGE_SIZE, offset });

  const eventIds = [...new Set(feed.data.map((item) => item.event_id))];
  const events = await Promise.all(eventIds.map((id) => api.event(id).catch(() => null)));
  const eventNames = new Map(eventIds.map((id, i) => [id, events[i]?.name ?? `Event #${id}`]));

  const hasOlder = offset + feed.data.length < feed.total;
  const hasNewer = offset > 0;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <Nav />

      <div className="max-w-4xl mx-auto px-6 py-16">
        <h1 className="text-3xl sm:text-4xl font-bold mb-3">Activity</h1>
        <p className="text-slate-400 mb-10">
          Every sponsorship, ticket sale, payout, and refund across every event, newest first.
        </p>

        {feed.data.length === 0 ? (
          <div className="border border-dashed border-white/10 rounded-xl p-12 text-center">
            <p className="text-slate-300 font-medium mb-2">Nothing yet</p>
            <p className="text-slate-500 text-sm">Activity across all events will appear here.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {groupFeedByDay(feed.data, new Date()).map((group) => (
              <section key={group.label}>
                <h2 className="text-xs font-medium text-slate-400 mb-3">{group.label}</h2>
                <ul className="bg-slate-900 border border-white/10 rounded-xl divide-y divide-white/10">
                  {group.items.map((item) => (
                    <FeedRow
                      key={`${item.tx_hash}-${item.ledger}-${item.event_id}`}
                      item={item}
                      eventName={eventNames.get(item.event_id) ?? `Event #${item.event_id}`}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <div className="flex justify-between mt-8 text-sm">
          {hasNewer ? (
            <Link
              href={`/activity?offset=${Math.max(0, offset - PAGE_SIZE)}`}
              className="text-violet-400 hover:text-violet-300"
            >
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          {hasOlder && (
            <Link
              href={`/activity?offset=${offset + PAGE_SIZE}`}
              className="text-violet-400 hover:text-violet-300"
            >
              Older →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function FeedRow({ item, eventName }: { item: FeedItem; eventName: string }) {
  return (
    <li className="p-4 text-sm flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className="text-base leading-5 w-5 text-center shrink-0">
          {ICONS[item.type]}
        </span>
        <div className="min-w-0">
          <p className="wrap-break-word">
            <AddressLink address={item.address} /> {LABELS[item.type]}{" "}
            <Link
              href={`/events/${item.event_id}`}
              className="text-violet-400 hover:text-violet-300 wrap-anywhere"
            >
              {eventName}
            </Link>
            {item.ticket_id !== undefined && (
              <span className="text-slate-500"> (ticket #{item.ticket_id})</span>
            )}
          </p>
          <p className="text-slate-500 text-xs mt-1">
            {formatDateTime(item.timestamp)} · {formatRelativeTime(item.timestamp)} ·{" "}
            <a
              href={txUrl(item.tx_hash)}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-300"
            >
              {shortHash(item.tx_hash)}
            </a>
          </p>
        </div>
      </div>
      {item.amount !== undefined && (
        // Below the text on mobile, indented past the icon (w-5 + gap-3); beside it from sm up.
        <span className="font-mono shrink-0 pl-8 sm:pl-0">{formatUsdc(item.amount)}</span>
      )}
    </li>
  );
}
