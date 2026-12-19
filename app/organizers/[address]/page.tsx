import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Nav from "../../components/Nav";
import Breadcrumbs from "../../components/Breadcrumbs";
import BackButton from "../../components/BackButton";
import CopyAddressButton from "../../components/CopyAddressButton";
import EventCard from "../../components/EventCard";
import { api } from "../../lib/api";
import { isStellarAddress } from "../../lib/contract";
import { formatUsdc, shortAddress } from "../../lib/format";
import type { InowoEvent } from "../../lib/types";

interface Props {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ offset?: string }>;
}

const STATUS_ORDER = { Active: 0, Ended: 1, Cancelled: 2 } as const;
const PAGE_SIZE = 50;

function byRelevance(a: InowoEvent, b: InowoEvent) {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.date_unix - a.date_unix;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const address = (await params).address;
  return { title: `${shortAddress(address)} | Inowo` };
}

export default async function OrganizerPage({ params, searchParams }: Props) {
  await connection();
  const address = (await params).address;
  if (!isStellarAddress(address)) notFound();

  const rawOffset = (await searchParams).offset;
  const offset = rawOffset && /^\d+$/.test(rawOffset) ? Number(rawOffset) : 0;

  const [stats, organizerEvents] = await Promise.all([
    api.organizerStats(address),
    api.organizerEvents(address, { limit: PAGE_SIZE, offset }),
  ]);

  const events = (await Promise.all(organizerEvents.data.map((id) => api.event(id)))).sort(
    byRelevance
  );

  const hasOlder = offset + organizerEvents.data.length < organizerEvents.total;
  const hasNewer = offset > 0;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <Nav />

      <div className="max-w-5xl mx-auto px-6 py-16">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Events", href: "/events" },
            { label: `Organizer ${shortAddress(address)}` },
          ]}
        />
        <BackButton label="Back" />

        <header className="mb-10">
          <p className="text-sm text-slate-500 mb-1">Organizer</p>
          <h1 className="text-2xl sm:text-3xl font-bold font-mono break-all">{address}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <CopyAddressButton address={address} />
            {/* Same target as the homepage's "View Contract" link: the contract
                repository's default branch, so it always shows the latest source. */}
            <a
              href="https://github.com/inowo-labs/inowo-Contract"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View on GitHub: inowo-Contract smart contract source (opens in new tab)"
              className="text-sm text-slate-400 hover:text-white transition-colors"
            >
              View on GitHub ↗
            </a>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-12">
          <Stat label="Events created" value={String(stats.events_created)} />
          <Stat label="Events ended" value={String(stats.events_ended)} />
          <Stat label="Events cancelled" value={String(stats.events_cancelled)} />
          <Stat label="Total raised" value={formatUsdc(stats.total_raised)} />
          <Stat label="Total released" value={formatUsdc(stats.total_released)} />
          <Stat label="Total refunded" value={formatUsdc(stats.total_refunded)} />
        </div>

        <h2 className="text-xl font-semibold mb-4">Events organized</h2>
        {/* Deliberate: a valid Stellar address that has never organized an event
            still gets this page with an empty state, not a 404. The address is
            real; it just has no events yet. Do not change this to notFound(). */}
        {events.length === 0 ? (
          <div className="border border-dashed border-white/10 rounded-xl p-12 text-center">
            <p className="text-slate-300 font-medium mb-2">Nothing organized yet</p>
            <p className="text-slate-500 text-sm">This address has never created an event.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
            {(hasNewer || hasOlder) && (
              <div className="flex justify-between mt-8 text-sm">
                {hasNewer ? (
                  <Link
                    href={`/organizers/${address}?offset=${Math.max(0, offset - PAGE_SIZE)}`}
                    className="text-violet-400 hover:text-violet-300"
                  >
                    ← Newer
                  </Link>
                ) : (
                  <span />
                )}
                {hasOlder && (
                  <Link
                    href={`/organizers/${address}?offset=${offset + PAGE_SIZE}`}
                    className="text-violet-400 hover:text-violet-300"
                  >
                    Older →
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    // A compact label/value row on mobile; a stacked card from sm up.
    <div className="bg-slate-900 border border-white/10 rounded-xl px-4 py-3 sm:p-4 flex items-baseline justify-between gap-4 sm:block">
      <p className="text-xs text-slate-500 sm:mb-1">{label}</p>
      <p className="min-w-0 text-right sm:text-left text-lg font-semibold font-mono wrap-anywhere">
        {value}
      </p>
    </div>
  );
}
