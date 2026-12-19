"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  MAX_MEMO_BYTES,
  MAX_RECEIPT_URI_BYTES,
  inowo,
  isStellarAddress,
  isValidReceiptHash,
  memoBytes,
  parseUsdc,
} from "../../lib/contract";
import { formatUsdc } from "../../lib/format";
import { isHighPrice } from "../../lib/pricing";
import type { BudgetLine, EventStatus, Payout, TicketTier } from "../../lib/types";
import HighPriceNotice from "./HighPriceNotice";
import { buttonClass, inputClass, panelClass } from "./styles";
import { TxOutcome, useTransaction } from "./useTransaction";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";
import { useWallet } from "./WalletProvider";

interface Props {
  eventId: number;
  status: EventStatus;
  organizer: string;
  /** Escrow balance in stroops. */
  balance: string;
  /** Stroops. */
  fundingGoal: string;
  name: string;
  description: string;
  venue: string;
  tiers: TicketTier[];
  payouts: Payout[];
  budgetLines: BudgetLine[];
}

type Pending = "end" | "cancel" | null;

const CONFIRMATIONS: Record<"end" | "cancel", { title: string; body: string; action: string }> = {
  end: {
    title: "End this event?",
    body: "Ticket sales and sponsorships stop, and you can start releasing escrowed funds to recipients. The event can no longer be cancelled.",
    action: "End event",
  },
  cancel: {
    title: "Cancel this event?",
    body: "Sales and sponsorships stop, and every sponsor and ticket holder can claim a full refund. No funds can ever be released. This cannot be undone.",
    action: "Cancel event",
  },
};

export default function OrganizerPanel({
  eventId,
  status,
  organizer,
  balance,
  fundingGoal,
  name,
  description,
  venue,
  tiers,
  payouts,
  budgetLines,
}: Props) {
  const { address, sign } = useWallet();
  const { busy, outcome, run } = useTransaction();
  const [pending, setPending] = useState<Pending>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [editingTier, setEditingTier] = useState<number | null>(null);

  useEffect(() => {
    if (!pending || busy) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPending(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [pending, busy]);

  // A removed line is zeroed, not deleted, so its id is never reused — filter
  // it out of every display; it never has anything left to release either.
  const publishedLines = budgetLines.filter((l) => l.amount !== "0");

  if (address !== organizer || status === "Cancelled") return null;

  async function confirm(action: "end" | "cancel") {
    const ok = await run(
      () =>
        action === "end"
          ? inowo.endEvent(organizer, eventId, sign)
          : inowo.cancelEvent(organizer, eventId, sign),
      action === "end"
        ? "Event ended. You can now release funds."
        : "Event cancelled. Refunds are open."
    );
    if (ok) setPending(null);
  }

  return (
    <div className={`${panelClass} border-violet-500/30`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div>
          <h2 className="font-semibold">Organizer</h2>
          <p className="text-xs text-slate-500 mt-1">Only you can see these controls.</p>
        </div>
        <Link
          href={`/events/${eventId}/check-in`}
          className="shrink-0 inline-flex items-center min-h-11 sm:min-h-0 text-sm text-violet-400 hover:text-violet-300"
        >
          Check in tickets →
        </Link>
      </div>

      <CopySponsorsButton eventId={eventId} />

      {status === "Active" && balance === "0" && (
        <>
          {editingDetails ? (
            <EditEventDetailsForm
              initialName={name}
              initialDescription={description}
              initialVenue={venue}
              busy={busy}
              onCancel={() => setEditingDetails(false)}
              onSubmit={async (n, d, v) => {
                const ok = await run(
                  () => inowo.updateEventDetails(organizer, eventId, n, d, v, sign),
                  "Event details updated."
                );
                if (ok) setEditingDetails(false);
                return ok;
              }}
            />
          ) : (
            <button
              onClick={() => setEditingDetails(true)}
              className="w-full min-h-11 sm:min-h-0 text-sm text-violet-400 hover:text-violet-300 pb-3 border-b border-white/10 text-left"
            >
              Edit event details
            </button>
          )}
        </>
      )}

      {status === "Active" && tiers.length > 0 && (
        <TierList
          tiers={tiers}
          editingIndex={editingTier}
          busy={busy}
          onEdit={(i) => setEditingTier(i)}
          onCancelEdit={() => setEditingTier(null)}
          onSubmit={async (i, n, price, cap) => {
            const ok = await run(
              () => inowo.updateTier(organizer, eventId, i, n, price, cap, sign),
              "Ticket tier updated."
            );
            if (ok) setEditingTier(null);
            return ok;
          }}
        />
      )}

      {status === "Active" && balance === "0" && (
        <AddTierForm
          busy={busy}
          onSubmit={(n, price, cap) =>
            run(
              () => inowo.addTier(organizer, eventId, n, price, cap, sign),
              `Added ticket tier: ${n}.`
            )
          }
        />
      )}

      {status === "Active" && balance === "0" && (
        <AddBudgetLineForm
          remaining={
            BigInt(fundingGoal) -
            publishedLines.reduce((sum, l) => sum + BigInt(l.amount), BigInt(0))
          }
          busy={busy}
          onSubmit={(recipient, amount, purpose) =>
            run(
              () => inowo.addBudgetLine(organizer, eventId, recipient, amount, purpose, sign),
              `Added budget line: ${purpose}.`
            )
          }
        />
      )}

      {publishedLines.length > 0 && (
        <BudgetLinesList
          lines={publishedLines}
          removable={status === "Active" && balance === "0"}
          busy={busy}
          onRemove={(lineId) =>
            run(
              () => inowo.removeBudgetLine(organizer, eventId, lineId, sign),
              "Budget line removed."
            )
          }
        />
      )}

      {status === "Active" &&
        (pending ? (
          <div className="space-y-3" role="alertdialog" aria-labelledby="organizer-confirm-title">
            <p id="organizer-confirm-title" className="font-medium">
              {CONFIRMATIONS[pending].title}
            </p>
            <p className="text-sm text-slate-400">{CONFIRMATIONS[pending].body}</p>
            <div className="flex gap-3">
              <button
                onClick={() => setPending(null)}
                disabled={busy}
                className="flex-1 border border-white/15 hover:border-white/30 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
              >
                Back
              </button>
              <button
                onClick={() => confirm(pending)}
                disabled={busy}
                className={`flex-1 ${
                  pending === "cancel"
                    ? "bg-red-600 hover:bg-red-500"
                    : "bg-violet-600 hover:bg-violet-500"
                } disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors`}
              >
                {busy ? "Waiting…" : CONFIRMATIONS[pending].action}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <button onClick={() => setPending("end")} className={buttonClass}>
              End event
            </button>
            <button
              onClick={() => setPending("cancel")}
              className="w-full border border-red-500/40 hover:border-red-500/70 text-red-300 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
            >
              Cancel event
            </button>
          </div>
        ))}

      {status === "Ended" && (
        <>
          <ReleaseForm
            balance={BigInt(balance)}
            budgetLines={budgetLines}
            busy={busy}
            onSubmit={(lineId, amount, purpose) =>
              run(
                () => inowo.releaseFunds(organizer, eventId, lineId, amount, sign),
                `Released ${formatUsdc(amount)} — ${purpose}.`
              )
            }
          />
          {payouts.length > 0 && (
            <AttachReceiptForm
              payouts={payouts}
              busy={busy}
              onSubmit={(payoutId, hash, uri) =>
                run(
                  () => inowo.attachReceipt(organizer, eventId, payoutId, hash, uri, sign),
                  "Receipt attached."
                )
              }
            />
          )}
        </>
      )}

      <TxOutcome outcome={outcome} />
    </div>
  );
}

/** Copies each distinct sponsor address, one per line, for thanking or following up. */
function CopySponsorsButton({ eventId }: { eventId: number }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function copy() {
    setBusy(true);
    setNote(null);
    try {
      const sponsors = await inowo.sponsorAddresses(eventId);
      if (sponsors.length === 0) {
        setNote({ ok: false, text: "This event has no sponsors yet." });
        return;
      }
      await navigator.clipboard.writeText(sponsors.join("\n"));
      const noun = sponsors.length === 1 ? "address" : "addresses";
      setNote({ ok: true, text: `Copied ${sponsors.length} sponsor ${noun}.` });
    } catch {
      setNote({ ok: false, text: "Couldn't copy the sponsor addresses. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <button
        onClick={copy}
        disabled={busy}
        className="min-h-11 sm:min-h-0 text-sm text-violet-400 hover:text-violet-300 disabled:opacity-50"
      >
        {busy ? "Copying…" : "Copy sponsor addresses"}
      </button>
      {note && (
        <p role="status" className={`text-xs ${note.ok ? "text-emerald-400" : "text-slate-400"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

function ReleaseForm({
  balance,
  budgetLines,
  busy,
  onSubmit,
}: {
  balance: bigint;
  budgetLines: BudgetLine[];
  busy: boolean;
  onSubmit: (lineId: number, amount: bigint, purpose: string) => Promise<boolean>;
}) {
  const releasable = budgetLines.filter((l) => BigInt(l.released) < BigInt(l.amount));
  const [lineId, setLineId] = useState(releasable[0]?.id ?? 0);
  const [amountInput, setAmountInput] = useState("");

  const line = releasable.find((l) => l.id === lineId);
  const remaining = line ? BigInt(line.amount) - BigInt(line.released) : BigInt(0);
  const cap = remaining < balance ? remaining : balance;

  const amount = parseUsdc(amountInput);
  const errors = {
    amount:
      amountInput && (amount === null || amount <= BigInt(0))
        ? "Enter a positive USDC amount."
        : amount !== null && amount > cap
          ? `Only ${formatUsdc(cap)} is left for this line.`
          : null,
  };
  const valid = !!line && amount !== null && amount > BigInt(0) && amount <= cap;

  if (balance === BigInt(0)) {
    return <p className="text-sm text-slate-400">All escrowed funds have been released.</p>;
  }
  if (releasable.length === 0) {
    return (
      <p className="text-sm text-slate-400">
        No budget line has anything left to release — publish a new one before the event starts next
        time to release more.
      </p>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || amount === null || !line) return;
        if (await onSubmit(line.id, amount, line.purpose)) {
          setAmountInput("");
        }
      }}
      className="space-y-3"
    >
      <p className="text-sm text-slate-400">
        Release funds against a budget line. Each payout is public, next to every contribution.{" "}
        {formatUsdc(balance)} in escrow.
      </p>

      <Field id="release-line" label="Budget line" error={null}>
        <select
          id="release-line"
          value={lineId}
          onChange={(e) => setLineId(Number(e.target.value))}
          className={inputClass}
        >
          {releasable.map((l) => (
            <option key={l.id} value={l.id}>
              {l.purpose} — {formatUsdc(BigInt(l.amount) - BigInt(l.released))} left
            </option>
          ))}
        </select>
      </Field>

      <Field id="release-amount" label="Amount (USDC)" error={errors.amount}>
        <input
          id="release-amount"
          inputMode="decimal"
          placeholder="e.g. 2.5"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          className={inputClass}
        />
      </Field>

      <button type="submit" disabled={busy || !valid} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Release funds"}
      </button>
    </form>
  );
}

export function EditEventDetailsForm({
  initialName,
  initialDescription,
  initialVenue,
  busy,
  onCancel,
  onSubmit,
}: {
  initialName: string;
  initialDescription: string;
  initialVenue: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (name: string, description: string, venue: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [venue, setVenue] = useState(initialVenue);
  const valid = name.trim().length > 0 && description.trim().length > 0 && venue.trim().length > 0;
  useUnsavedChangesGuard(
    name !== initialName || description !== initialDescription || venue !== initialVenue
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit(name.trim(), description.trim(), venue.trim());
      }}
      className="space-y-3 pb-3 border-b border-white/10"
    >
      <p className="text-sm text-slate-400">
        Correct a typo before anyone funds this event — this locks the moment the first contribution
        lands, same as the budget.
      </p>

      <Field id="edit-name" label="Event name" error={null}>
        <input
          id="edit-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field id="edit-venue" label="Venue" error={null}>
        <input
          id="edit-venue"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field
        id="edit-description"
        label="Description"
        error={null}
        // Soft guidance only: no byte limit on descriptions is enforced by this app.
        hint={`${Array.from(description).length} characters · ${memoBytes(description)} bytes`}
      >
        <textarea
          id="edit-description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
      </Field>

      <div className="flex gap-3">
        <button type="submit" disabled={busy || !valid} className={`${buttonClass} flex-1`}>
          {busy ? "Waiting for confirmation…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-11 border border-white/15 hover:border-white/30 text-sm font-medium px-4 rounded-lg transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function TierList({
  tiers,
  editingIndex,
  busy,
  onEdit,
  onCancelEdit,
  onSubmit,
}: {
  tiers: TicketTier[];
  editingIndex: number | null;
  busy: boolean;
  onEdit: (index: number) => void;
  onCancelEdit: () => void;
  onSubmit: (index: number, name: string, price: bigint, supplyCap: number) => Promise<boolean>;
}) {
  return (
    <div className="pb-3 border-b border-white/10">
      <p className="text-xs text-slate-500 mb-2">Ticket tiers</p>
      <ul className="space-y-2">
        {tiers.map((tier, i) => (
          <li key={i}>
            {editingIndex === i ? (
              <EditTierForm
                initialName={tier.name}
                initialPrice={BigInt(tier.price)}
                initialSupplyCap={tier.supply_cap}
                busy={busy}
                onCancel={onCancelEdit}
                onSubmit={(n, p, c) => onSubmit(i, n, p, c)}
              />
            ) : (
              <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 text-sm">
                <span className="min-w-0 text-slate-300 wrap-anywhere">{tier.name}</span>
                <span className="flex items-center gap-2 ml-auto">
                  <span className="font-mono text-slate-400">
                    {formatUsdc(tier.price)} · {tier.tickets_sold}/{tier.supply_cap} sold
                  </span>
                  {tier.tickets_sold === 0 && (
                    <button
                      type="button"
                      onClick={() => onEdit(i)}
                      disabled={busy || editingIndex !== null}
                      className="min-h-11 sm:min-h-0 px-2 -mr-2 text-xs text-violet-400 hover:text-violet-300 disabled:opacity-50"
                    >
                      Edit
                    </button>
                  )}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Inverse of parseUsdc, for pre-filling an edit form with an existing stroops amount. */
function stroopsToDecimalString(stroops: bigint): string {
  const STROOPS_PER_USDC = BigInt(10_000_000);
  const whole = stroops / STROOPS_PER_USDC;
  const fraction = stroops % STROOPS_PER_USDC;
  if (fraction === BigInt(0)) return whole.toString();
  const fractionStr = fraction.toString().padStart(7, "0").replace(/0+$/, "");
  return `${whole}.${fractionStr}`;
}

function EditTierForm({
  initialName,
  initialPrice,
  initialSupplyCap,
  busy,
  onCancel,
  onSubmit,
}: {
  initialName: string;
  initialPrice: bigint;
  initialSupplyCap: number;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (name: string, price: bigint, supplyCap: number) => Promise<boolean>;
}) {
  const [name, setName] = useState(initialName);
  const [priceInput, setPriceInput] = useState(() => stroopsToDecimalString(initialPrice));
  const [supplyCapInput, setSupplyCapInput] = useState(String(initialSupplyCap));
  const [confirmHigh, setConfirmHigh] = useState(false);

  const price = parseUsdc(priceInput);
  const supplyCap = /^\d+$/.test(supplyCapInput) ? Number(supplyCapInput) : null;
  const valid =
    name.trim().length > 0 &&
    price !== null &&
    price > BigInt(0) &&
    supplyCap !== null &&
    supplyCap > 0;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        if (!confirmHigh && isHighPrice(price)) {
          setConfirmHigh(true);
          return;
        }
        onSubmit(name.trim(), price, supplyCap);
      }}
      className="space-y-2 bg-slate-950 border border-white/10 rounded-lg p-3"
    >
      <Field id="tier-name" label="Tier name" error={null}>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </Field>
      <Field id="tier-price" label="Price (USDC)" error={null}>
        <input
          inputMode="decimal"
          value={priceInput}
          onChange={(e) => {
            setPriceInput(e.target.value);
            setConfirmHigh(false);
          }}
          className={inputClass}
        />
      </Field>
      {confirmHigh && price !== null && (
        <HighPriceNotice
          onConfirm={() => {
            if (valid) onSubmit(name.trim(), price, supplyCap);
          }}
          onEdit={() => setConfirmHigh(false)}
        />
      )}
      <Field id="tier-cap" label="Supply cap" error={null}>
        <input
          inputMode="numeric"
          value={supplyCapInput}
          onChange={(e) => setSupplyCapInput(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !valid} className={`${buttonClass} flex-1`}>
          {busy ? "Waiting for confirmation…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-11 border border-white/15 hover:border-white/30 text-sm font-medium px-4 rounded-lg transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AddTierForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (name: string, price: bigint, supplyCap: number) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [supplyCapInput, setSupplyCapInput] = useState("");
  const [confirmHigh, setConfirmHigh] = useState(false);
  useUnsavedChangesGuard(name !== "" || priceInput !== "" || supplyCapInput !== "");

  const price = parseUsdc(priceInput);
  const supplyCap = /^\d+$/.test(supplyCapInput) ? Number(supplyCapInput) : null;
  const valid =
    name.trim().length > 0 &&
    price !== null &&
    price > BigInt(0) &&
    supplyCap !== null &&
    supplyCap > 0;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        if (!confirmHigh && isHighPrice(price)) {
          setConfirmHigh(true);
          return;
        }
        if (await onSubmit(name.trim(), price, supplyCap)) {
          setName("");
          setPriceInput("");
          setSupplyCapInput("");
          setConfirmHigh(false);
        }
      }}
      className="space-y-3 pb-3 border-b border-white/10"
    >
      <p className="text-sm text-slate-400">
        Add another ticket tier before anyone funds this event — this locks the moment the first
        contribution lands, same as the budget.
      </p>

      <Field id="new-tier-name" label="Tier name" error={null}>
        <input
          id="new-tier-name"
          placeholder="e.g. Student"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field id="new-tier-price" label="Price (USDC)" error={null}>
        <input
          id="new-tier-price"
          inputMode="decimal"
          placeholder="e.g. 5"
          value={priceInput}
          onChange={(e) => {
            setPriceInput(e.target.value);
            setConfirmHigh(false);
          }}
          className={inputClass}
        />
      </Field>

      {confirmHigh && price !== null && (
        <HighPriceNotice
          onConfirm={async () => {
            if (!valid) return;
            if (await onSubmit(name.trim(), price, supplyCap)) {
              setName("");
              setPriceInput("");
              setSupplyCapInput("");
              setConfirmHigh(false);
            }
          }}
          onEdit={() => setConfirmHigh(false)}
        />
      )}

      <Field id="new-tier-cap" label="Supply cap" error={null}>
        <input
          id="new-tier-cap"
          inputMode="numeric"
          placeholder="e.g. 50"
          value={supplyCapInput}
          onChange={(e) => setSupplyCapInput(e.target.value)}
          className={inputClass}
        />
      </Field>

      <button type="submit" disabled={busy || !valid} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Add tier"}
      </button>
    </form>
  );
}

function AddBudgetLineForm({
  remaining,
  busy,
  onSubmit,
}: {
  /** Stroops still unbudgeted against the event's funding goal. */
  remaining: bigint;
  busy: boolean;
  onSubmit: (recipient: string, amount: bigint, purpose: string) => Promise<boolean>;
}) {
  const [recipient, setRecipient] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [purpose, setPurpose] = useState("");

  const amount = parseUsdc(amountInput);
  const bytes = memoBytes(purpose.trim());
  const errors = {
    recipient:
      recipient && !isStellarAddress(recipient) ? "Enter a valid Stellar address (G…)." : null,
    amount:
      amountInput && (amount === null || amount <= BigInt(0))
        ? "Enter a positive USDC amount."
        : amount !== null && amount > remaining
          ? `Only ${formatUsdc(remaining)} is left of the funding goal to budget.`
          : null,
    purpose:
      bytes > MAX_MEMO_BYTES ? `Purpose is ${bytes} bytes; the limit is ${MAX_MEMO_BYTES}.` : null,
  };
  const valid =
    isStellarAddress(recipient) &&
    amount !== null &&
    amount > BigInt(0) &&
    amount <= remaining &&
    bytes > 0 &&
    bytes <= MAX_MEMO_BYTES;

  if (remaining <= BigInt(0)) {
    return (
      <p className="text-sm text-slate-400 pb-3 border-b border-white/10">
        The full funding goal is already budgeted.
      </p>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || amount === null) return;
        if (await onSubmit(recipient.trim(), amount, purpose.trim())) {
          setRecipient("");
          setAmountInput("");
          setPurpose("");
        }
      }}
      className="space-y-3 pb-3 border-b border-white/10"
    >
      <p className="text-sm text-slate-400">
        Publish a budget line before anyone funds this event — sponsors see it before paying, and it
        locks the moment the first contribution lands. {formatUsdc(remaining)} left to budget of the
        funding goal.
      </p>

      <Field id="line-recipient" label="Recipient address" error={errors.recipient}>
        <input
          id="line-recipient"
          placeholder="G…"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          className={`${inputClass} font-mono`}
          spellCheck={false}
        />
      </Field>

      <Field id="line-amount" label="Amount (USDC)" error={errors.amount}>
        <input
          id="line-amount"
          inputMode="decimal"
          placeholder="e.g. 250"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          className={inputClass}
        />
      </Field>
      {amount !== null && amount > BigInt(0) && amount === remaining && (
        <p className="text-xs text-sky-300">This uses all remaining funding-goal headroom.</p>
      )}

      <Field
        id="line-purpose"
        label="What is this for?"
        error={errors.purpose}
        hint={`${bytes} / ${MAX_MEMO_BYTES} bytes`}
      >
        <input
          id="line-purpose"
          placeholder="e.g. Sound crew"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          className={inputClass}
        />
      </Field>

      <button type="submit" disabled={busy || !valid} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Add budget line"}
      </button>
    </form>
  );
}

function BudgetLinesList({
  lines,
  removable,
  busy,
  onRemove,
}: {
  lines: BudgetLine[];
  removable: boolean;
  busy: boolean;
  onRemove: (lineId: number) => Promise<boolean>;
}) {
  return (
    <div className="pb-3 border-b border-white/10">
      <p className="text-xs text-slate-500 mb-2">Published budget</p>
      <ul className="space-y-1">
        {lines.map((l) => (
          <li
            key={l.id}
            className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 text-sm"
          >
            <span className="min-w-0 text-slate-300 wrap-anywhere">{l.purpose}</span>
            <span className="flex items-center gap-2 ml-auto">
              <span className="font-mono text-slate-400">
                {formatUsdc(l.released)} / {formatUsdc(l.amount)}
              </span>
              {BigInt(l.released) === BigInt(l.amount) && (
                <span
                  aria-label="Fully released"
                  title="Fully released"
                  className="text-emerald-400 font-semibold"
                >
                  ✓
                </span>
              )}
              {removable && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRemove(l.id)}
                  className="min-h-11 sm:min-h-0 px-2 -mr-2 text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AttachReceiptForm({
  payouts,
  busy,
  onSubmit,
}: {
  payouts: Payout[];
  busy: boolean;
  onSubmit: (payoutId: number, hash: string, uri: string | null) => Promise<boolean>;
}) {
  const pending = payouts.filter((p) => !p.receipt_hash);
  const [payoutId, setPayoutId] = useState(pending[0]?.id ?? 0);
  const [hash, setHash] = useState("");
  const [uri, setUri] = useState("");

  const uriBytes = memoBytes(uri.trim());
  const errors = {
    hash: hash && !isValidReceiptHash(hash) ? "Enter a 64-character hex SHA-256 hash." : null,
    uri:
      uriBytes > MAX_RECEIPT_URI_BYTES
        ? `URI is ${uriBytes} bytes; the limit is ${MAX_RECEIPT_URI_BYTES}.`
        : null,
  };
  const valid = isValidReceiptHash(hash) && uriBytes <= MAX_RECEIPT_URI_BYTES;

  if (pending.length === 0) {
    return (
      <p className="text-sm text-slate-400 pt-3 border-t border-white/10">
        Every payout already has a receipt attached.
      </p>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        if (await onSubmit(payoutId, hash.trim(), uri.trim() ? uri.trim() : null)) {
          setHash("");
          setUri("");
        }
      }}
      className="space-y-3 pt-3 border-t border-white/10"
    >
      <p className="text-sm text-slate-400">
        Attach proof of spend to a payout — a SHA-256 hash of the receipt document (
        <code className="font-mono">sha256sum receipt.pdf</code>), settable once. Keeps the document
        itself off-chain.
      </p>

      <Field id="receipt-payout" label="Payout" error={null}>
        <select
          id="receipt-payout"
          value={payoutId}
          onChange={(e) => setPayoutId(Number(e.target.value))}
          className={inputClass}
        >
          {pending.map((p) => (
            <option key={p.id} value={p.id}>
              {p.memo} — {formatUsdc(p.amount)}
            </option>
          ))}
        </select>
      </Field>

      <Field id="receipt-hash" label="Receipt SHA-256 (hex)" error={errors.hash}>
        <input
          id="receipt-hash"
          placeholder="64 hex characters"
          value={hash}
          onChange={(e) => setHash(e.target.value)}
          className={`${inputClass} font-mono`}
          spellCheck={false}
        />
      </Field>

      <Field
        id="receipt-uri"
        label="Receipt URI (optional)"
        error={errors.uri}
        hint={`${uriBytes} / ${MAX_RECEIPT_URI_BYTES} bytes`}
      >
        <input
          id="receipt-uri"
          placeholder="e.g. ipfs://…"
          value={uri}
          onChange={(e) => setUri(e.target.value)}
          className={inputClass}
          spellCheck={false}
        />
      </Field>

      <button type="submit" disabled={busy || !valid} className={buttonClass}>
        {busy ? "Waiting for confirmation…" : "Attach receipt"}
      </button>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error: string | null;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-between gap-x-3 text-sm">
        <label htmlFor={id} className="text-slate-400">
          {label}
        </label>
        {hint && <span className="text-xs text-slate-500">{hint}</span>}
      </div>
      {children}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
