"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { friendlyError, inowo, isStellarAddress } from "../../lib/contract";
import { formatUsdc } from "../../lib/format";
import type { EventStatus, EventTicket } from "../../lib/types";
import ConnectButton from "./ConnectButton";
import { buttonClass, inputClass, panelClass } from "./styles";
import { useWallet } from "./WalletProvider";

interface OwnedTicket {
  eventId: number;
  eventName: string;
  eventStatus: EventStatus;
  ticketId: number;
  tierName: string;
  ticket: EventTicket;
}

type ActionOutcome = { ok: boolean; message: string };

/**
 * Scan failures come from the read API, not from the connected wallet. Give
 * API outages and timeouts an actionable message instead of a raw fetch error.
 */
function scanErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? (err as { status?: unknown }).status
      : undefined;
  if (typeof status === "number" && status >= 500) {
    return "The Inowo API is down right now. Wait a moment and try again.";
  }
  if (
    /failed to fetch|networkerror|network error|load failed|fetch failed|econnrefused|enotfound|timed? ?out|\btimeout\b|abort/i.test(
      message
    )
  ) {
    return "Couldn't reach the Inowo API to scan for tickets. Check your connection and try again.";
  }
  return friendlyError(err);
}

/**
 * Lists every event, then asks the API for this wallet's tickets in each —
 * GET /api/events/:id/tickets?owner=, backed by the contract's owner-indexed
 * get_tickets_by_owner. A fast no-op for every event this wallet never
 * touched, rather than reading every ticket of every event to find out.
 */
export default function MyTickets() {
  const { address, sign } = useWallet();
  const [loading, setLoading] = useState(true);
  const [scanProgress, setScanProgress] = useState<{ checked: number; total: number } | null>(null);
  const [tickets, setTickets] = useState<OwnedTicket[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, ActionOutcome>>({});
  const [transferOpen, setTransferOpen] = useState<string | null>(null);
  const [transferring, setTransferring] = useState<string | null>(null);

  const scan = useCallback(async () => {
    if (!address) return;
    setLoading(true);
    setScanProgress(null);
    setScanError(null);
    try {
      const events = await api.events();
      const found: OwnedTicket[] = [];
      setScanProgress({ checked: 0, total: events.length });

      for (const [index, event] of events.entries()) {
        const [ownedTickets, tiers] = await Promise.all([
          api.ticketsByOwner(event.id, address),
          api.tiers(event.id),
        ]);
        // get_tickets_by_owner is a history, not a live "currently owned"
        // list — it also returns a ticket this wallet once held but has
        // since transferred away. Each ticket's own `owner` says whether
        // it's still current.
        for (const ticket of ownedTickets.filter((t) => t.owner === address)) {
          found.push({
            eventId: event.id,
            eventName: event.name,
            eventStatus: event.status,
            ticketId: ticket.id,
            tierName: tiers[ticket.tier_index]?.name ?? "—",
            ticket,
          });
        }
        setScanProgress({ checked: index + 1, total: events.length });
      }
      setTickets(found);
    } catch (err) {
      setScanError(scanErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    if (address) {
      void scan();
    } else {
      setTickets([]);
      setLoading(false);
    }
  }, [address, scan]);

  async function claimRefund(eventId: number, ticketId: number) {
    if (!address) return;
    const key = `${eventId}-${ticketId}`;
    setRefunding(key);
    try {
      await inowo.refundTicket(address, eventId, ticketId, sign);
      setOutcomes((o) => ({ ...o, [key]: { ok: true, message: "Refunded." } }));
      setTickets((all) =>
        all.map((t) =>
          t.eventId === eventId && t.ticketId === ticketId
            ? { ...t, ticket: { ...t.ticket, refunded: true } }
            : t
        )
      );
    } catch (err) {
      setOutcomes((o) => ({ ...o, [key]: { ok: false, message: friendlyError(err) } }));
    } finally {
      setRefunding(null);
    }
  }

  async function doTransfer(eventId: number, ticketId: number, to: string) {
    if (!address) return;
    const key = `${eventId}-${ticketId}`;
    setTransferring(key);
    try {
      await inowo.transferTicket(address, eventId, ticketId, to, sign);
      setOutcomes((o) => ({ ...o, [key]: { ok: true, message: "Transferred." } }));
      setTransferOpen(null);
      await scan();
    } catch (err) {
      setOutcomes((o) => ({ ...o, [key]: { ok: false, message: friendlyError(err) } }));
    } finally {
      setTransferring(null);
    }
  }

  if (!address) {
    return (
      <div className={panelClass}>
        <p className="text-sm text-slate-400 mb-4">Connect a wallet to see the tickets it holds.</p>
        <ConnectButton />
      </div>
    );
  }

  if (loading) {
    return (
      <p className="text-slate-400 text-sm" aria-live="polite">
        {scanProgress
          ? `Checked ${scanProgress.checked} of ${scanProgress.total} events…`
          : "Scanning events for your tickets…"}
      </p>
    );
  }

  if (scanError) {
    return (
      <div className={panelClass}>
        <p className="text-red-400 text-sm mb-4">{scanError}</p>
        <button onClick={() => void scan()} className={buttonClass}>
          Try again
        </button>
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <div className="border border-dashed border-white/10 rounded-xl p-12 text-center">
        <p className="text-slate-300 font-medium mb-2">No tickets yet</p>
        <p className="text-slate-500 text-sm">
          Buy a ticket from an{" "}
          <Link href="/events" className="text-violet-400 hover:text-violet-300">
            event page
          </Link>{" "}
          and it&apos;ll show up here.
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {tickets.map(({ eventId, eventName, eventStatus, ticketId, tierName, ticket }) => {
        const key = `${eventId}-${ticketId}`;
        const outcome = outcomes[key];
        const canRefund = eventStatus === "Cancelled" && !ticket.refunded;
        const canTransfer = eventStatus === "Active" && !ticket.redeemed;

        return (
          <li key={key} className={panelClass}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Link
                  href={`/events/${eventId}`}
                  className="font-semibold hover:text-violet-300 transition-colors wrap-anywhere"
                >
                  {eventName}
                </Link>
                <p className="text-sm text-slate-400 mt-1">
                  {tierName} · Ticket #{ticketId} · {formatUsdc(ticket.price_paid)}
                </p>
              </div>
              <StatusPill ticket={ticket} eventStatus={eventStatus} />
            </div>

            {canRefund && (
              <button
                onClick={() => claimRefund(eventId, ticketId)}
                disabled={refunding === key}
                className={`${buttonClass} mt-4`}
              >
                {refunding === key ? "Claiming…" : "Claim refund"}
              </button>
            )}

            {canTransfer &&
              (transferOpen === key ? (
                <TransferForm
                  busy={transferring === key}
                  currentAddress={address}
                  onCancel={() => setTransferOpen(null)}
                  onSubmit={(to) => doTransfer(eventId, ticketId, to)}
                />
              ) : (
                <button
                  onClick={() => setTransferOpen(key)}
                  className="mt-4 text-sm text-violet-400 hover:text-violet-300"
                >
                  Transfer to another wallet
                </button>
              ))}

            {outcome && (
              <p className={`text-sm mt-3 ${outcome.ok ? "text-emerald-400" : "text-red-400"}`}>
                {outcome.message}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TransferForm({
  busy,
  currentAddress,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  currentAddress: string;
  onCancel: () => void;
  onSubmit: (to: string) => void;
}) {
  const [to, setTo] = useState("");
  const [confirming, setConfirming] = useState(false);
  const trimmedTo = to.trim();
  const valid = isStellarAddress(trimmedTo);
  const isSelfTransfer = valid && trimmedTo === currentAddress;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !isSelfTransfer) setConfirming(true);
      }}
      className="mt-4 space-y-2"
    >
      <input
        placeholder="Recipient address (G…)"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        className={`${inputClass} font-mono`}
        spellCheck={false}
        autoFocus
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || !valid || isSelfTransfer}
          className={`${buttonClass} flex-1`}
        >
          {busy ? "Transferring…" : "Review transfer"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="border border-white/15 hover:border-white/30 text-sm font-medium px-4 rounded-lg transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
      {isSelfTransfer && (
        <p className="text-sm text-amber-400">
          Choose a different wallet address. You cannot transfer a ticket to yourself.
        </p>
      )}
      {confirming && !isSelfTransfer && (
        <div className="border border-amber-400/30 bg-amber-400/5 rounded-lg p-3 space-y-3">
          <p className="text-sm text-amber-200">
            Transfer this ticket to <span className="font-mono break-all">{trimmedTo}</span>? This
            cannot be undone by you.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSubmit(trimmedTo)}
              disabled={busy}
              className={`${buttonClass} flex-1`}
            >
              {busy ? "Transferring…" : "Confirm transfer"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="border border-white/15 hover:border-white/30 text-sm font-medium px-4 rounded-lg transition-colors disabled:opacity-50"
            >
              Back
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

export function StatusPill({
  ticket,
  eventStatus,
}: {
  ticket: EventTicket;
  eventStatus: EventStatus;
}) {
  if (ticket.refunded) return <Pill tone="amber">Refunded</Pill>;
  if (eventStatus === "Cancelled") return <Pill tone="amber">Refund available</Pill>;
  if (ticket.redeemed) return <Pill tone="slate">Checked in</Pill>;
  return <Pill tone="emerald">Valid</Pill>;
}

function Pill({
  tone,
  children,
}: {
  tone: "emerald" | "amber" | "slate";
  children: React.ReactNode;
}) {
  const styles = {
    emerald: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    amber: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    slate: "bg-slate-500/10 text-slate-400 border-slate-500/20",
  }[tone];
  return (
    <span className={`shrink-0 text-xs border px-2 py-0.5 rounded-full ${styles}`}>{children}</span>
  );
}
