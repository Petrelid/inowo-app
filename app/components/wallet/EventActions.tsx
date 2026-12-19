"use client";

import { useEffect, useState } from "react";
import { inowo, parseUsdc } from "../../lib/contract";
import { formatUsdc } from "../../lib/format";
import type { EventStatus, TicketTier } from "../../lib/types";
import ConnectButton from "./ConnectButton";
import { buttonClass, inputClass, panelClass } from "./styles";
import { TxOutcome, useTransaction } from "./useTransaction";
import { useUsdcBalance } from "./useUsdcBalance";
import { useWallet } from "./WalletProvider";

interface Props {
  eventId: number;
  status: EventStatus;
  tiers: TicketTier[];
  /** Unix seconds; null for an event created before this field existed. */
  fundingDeadline: number | null;
  /** Stroops. */
  fundingGoal: string;
  /** Stroops. */
  balance: string;
}

export default function EventActions({
  eventId,
  status,
  tiers,
  fundingDeadline,
  fundingGoal,
  balance,
}: Props) {
  const { address, sign } = useWallet();
  const { busy, outcome, run } = useTransaction();
  const walletBalance = useUsdcBalance(address, outcome);

  // Date.now() is impure; a lazy useState initializer is the sanctioned
  // place to read it once rather than on every render.
  const [now] = useState(() => Date.now());
  const expired =
    status === "Active" &&
    fundingDeadline !== null &&
    now >= fundingDeadline * 1000 &&
    BigInt(balance) < BigInt(fundingGoal);

  const daysLeft =
    status === "Active" && fundingDeadline !== null && !expired
      ? Math.max(0, Math.ceil((fundingDeadline * 1000 - now) / (24 * 60 * 60 * 1000)))
      : null;

  if (status === "Ended") return null;

  return (
    <div className={panelClass}>
      <h2 className="font-semibold">{status === "Active" ? "Get involved" : "Refunds"}</h2>

      {daysLeft !== null && (
        <p className="text-sm text-slate-400">
          {daysLeft === 0
            ? "Less than a day left to reach the funding goal"
            : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left to reach the funding goal`}
        </p>
      )}

      {expired && (
        <ExpireEventPanel
          address={address}
          busy={busy}
          onExpire={() =>
            address &&
            run(
              () => inowo.expireEvent(address, eventId, sign),
              "This event missed its funding goal and has been cancelled. Refunds are now open."
            )
          }
        />
      )}

      {!address ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-400">
            {status === "Active"
              ? "Connect a Stellar testnet wallet to sponsor this event or buy a ticket."
              : "Connect the wallet you sponsored with to claim your refund."}
          </p>
          <ConnectButton />
        </div>
      ) : status === "Active" && !expired ? (
        <>
          <SponsorForm
            busy={busy}
            walletBalance={walletBalance}
            remaining={BigInt(fundingGoal) - BigInt(balance)}
            onSubmit={(amount) =>
              run(
                () => inowo.sponsorEvent(address, eventId, amount, sign),
                `Sponsored ${formatUsdc(amount)}.`
              )
            }
          />
          <BuyTicketForm
            busy={busy}
            walletBalance={walletBalance}
            tiers={tiers}
            remaining={BigInt(fundingGoal) - BigInt(balance)}
            onSubmit={(tierIndex) =>
              run(
                () => inowo.buyTicket(address, eventId, tierIndex, sign),
                `Ticket purchased: ${tiers[tierIndex].name}.`
              )
            }
          />
        </>
      ) : status === "Cancelled" ? (
        <RefundPanel
          eventId={eventId}
          address={address}
          busy={busy}
          refreshKey={outcome}
          onClaim={() =>
            run(
              () => inowo.refundSponsorship(address, eventId, sign),
              "Your sponsorship was refunded."
            )
          }
        />
      ) : null}

      <TxOutcome outcome={outcome} />
    </div>
  );
}

function ExpireEventPanel({
  address,
  busy,
  onExpire,
}: {
  address: string | null;
  busy: boolean;
  onExpire: () => void;
}) {
  return (
    <div className="mb-4 p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg space-y-2">
      <p className="text-sm text-amber-200">
        This event missed its funding deadline without reaching its goal. Anyone can cancel it now —
        not just the organizer — to open refunds for every sponsor and ticket holder.
      </p>
      {address && (
        <button onClick={onExpire} disabled={busy} className={buttonClass}>
          {busy ? "Waiting for confirmation…" : "Cancel and open refunds"}
        </button>
      )}
    </div>
  );
}

function SponsorForm({
  busy,
  walletBalance,
  remaining,
  onSubmit,
}: {
  busy: boolean;
  /** Stroops of USDC in the connected wallet; null when unknown. */
  walletBalance: bigint | null;
  /** Stroops still unfunded against the event's funding goal. */
  remaining: bigint;
  /** Resolves true once the transaction confirms. */
  onSubmit: (amount: bigint) => Promise<boolean>;
}) {
  const [input, setInput] = useState("");
  const amount = parseUsdc(input);
  const positive = amount !== null && amount > BigInt(0);
  const error = !positive
    ? null
    : amount > remaining
      ? `Only ${formatUsdc(remaining)} is left of the funding goal.`
      : walletBalance !== null && amount > walletBalance
        ? `Your wallet holds ${formatUsdc(walletBalance)}, which is less than this amount.`
        : null;
  const valid = positive && error === null;

  if (remaining <= BigInt(0)) {
    return (
      <p className="text-sm text-slate-400">
        This event has reached its funding goal and can&apos;t take more.
      </p>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        if (await onSubmit(amount)) setInput("");
      }}
      className="space-y-2"
    >
      <label htmlFor="sponsor-amount" className="text-sm text-slate-400">
        Sponsor amount (USDC)
      </label>
      <input
        id="sponsor-amount"
        inputMode="decimal"
        placeholder="e.g. 5"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        className={inputClass}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <button type="submit" disabled={busy || !valid} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Sponsor"}
      </button>
    </form>
  );
}

function BuyTicketForm({
  busy,
  walletBalance,
  tiers,
  remaining,
  onSubmit,
}: {
  busy: boolean;
  /** Stroops of USDC in the connected wallet; null when unknown. */
  walletBalance: bigint | null;
  tiers: TicketTier[];
  /** Stroops still unfunded against the event's funding goal. */
  remaining: bigint;
  onSubmit: (tierIndex: number) => void;
}) {
  const takeable = (t: TicketTier) => t.tickets_sold < t.supply_cap && BigInt(t.price) <= remaining;
  const firstAvailable = tiers.findIndex(takeable);
  const [selectedIndex, setTierIndex] = useState(Math.max(firstAvailable, 0));
  // After router.refresh() the chosen tier may have sold out or gone over the
  // funding goal through someone else's purchase; fall back to the first tier
  // that can still be bought instead of leaving the form stuck on it.
  const selected = tiers[selectedIndex];
  const tierIndex =
    (!selected || !takeable(selected)) && firstAvailable >= 0 ? firstAvailable : selectedIndex;
  const tier = tiers[tierIndex];
  const soldOut = !tier || tier.tickets_sold >= tier.supply_cap;
  const overGoal = !!tier && !soldOut && BigInt(tier.price) > remaining;
  const unaffordable =
    !!tier && !soldOut && !overGoal && walletBalance !== null && BigInt(tier.price) > walletBalance;
  const blocked = soldOut || overGoal || unaffordable;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) onSubmit(tierIndex);
      }}
      className="space-y-2"
    >
      <label htmlFor="ticket-tier" className="text-sm text-slate-400">
        Ticket
      </label>
      <select
        id="ticket-tier"
        value={tierIndex}
        onChange={(e) => setTierIndex(Number(e.target.value))}
        className={inputClass}
      >
        {tiers.map((t, i) => (
          <option key={t.name} value={i} disabled={!takeable(t)}>
            {t.name} — {formatUsdc(t.price)}
            {t.tickets_sold >= t.supply_cap
              ? " (sold out)"
              : BigInt(t.price) > remaining
                ? " (over the funding goal)"
                : ""}
          </option>
        ))}
      </select>
      {overGoal && (
        <p className="text-xs text-red-400">
          Only {formatUsdc(remaining)} is left of the funding goal.
        </p>
      )}
      {unaffordable && (
        <p className="text-xs text-red-400">
          This ticket costs {formatUsdc(tier.price)}, but your wallet holds{" "}
          {formatUsdc(walletBalance)}.
        </p>
      )}
      <button type="submit" disabled={busy || blocked} className={buttonClass}>
        {busy
          ? "Waiting for confirmation…"
          : soldOut
            ? "Sold out"
            : overGoal
              ? "Over the funding goal"
              : unaffordable
                ? "Insufficient USDC balance"
                : "Buy ticket"}
      </button>
    </form>
  );
}

function RefundPanel({
  eventId,
  address,
  busy,
  refreshKey,
  onClaim,
}: {
  eventId: number;
  address: string;
  busy: boolean;
  refreshKey: unknown;
  onClaim: () => void;
}) {
  const [owed, setOwed] = useState<bigint | null>(null);

  useEffect(() => {
    let cancelled = false;
    inowo
      .sponsorTotal(eventId, address)
      .then((total) => !cancelled && setOwed(total))
      .catch(() => !cancelled && setOwed(BigInt(0)));
    return () => {
      cancelled = true;
    };
  }, [eventId, address, refreshKey]);

  if (owed === null) {
    return <p className="text-sm text-slate-400">Checking your sponsorship…</p>;
  }
  if (owed === BigInt(0)) {
    return (
      <p className="text-sm text-slate-400">
        This wallet has no sponsorship left to refund for this event.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-300">
        You are owed <span className="font-mono">{formatUsdc(owed)}</span>.
      </p>
      <button onClick={onClaim} disabled={busy} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Claim refund"}
      </button>
    </div>
  );
}
