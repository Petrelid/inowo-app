// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TicketTier } from "../../lib/types";
import EventActions from "./EventActions";

const { run } = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock("./WalletProvider", () => ({
  useWallet: () => ({ address: "GABC", sign: vi.fn() }),
}));
vi.mock("./useTransaction", () => ({
  useTransaction: () => ({ busy: false, outcome: null, run }),
  TxOutcome: () => null,
}));
vi.mock("./useUsdcBalance", () => ({ useUsdcBalance: () => null }));
vi.mock("./ConnectButton", () => ({ default: () => null }));
vi.mock("../../lib/contract", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/contract")>()),
  inowo: { sponsorEvent: vi.fn(), buyTicket: vi.fn() },
}));

afterEach(() => {
  cleanup();
  run.mockReset();
});

const USDC = (n: number) => String(BigInt(n) * BigInt(10_000_000));

function actions(tiers: TicketTier[]) {
  return (
    <EventActions
      eventId={1}
      status="Active"
      tiers={tiers}
      fundingDeadline={null}
      fundingGoal={USDC(100)}
      balance="0"
    />
  );
}

const sponsorInput = () => screen.getByLabelText("Sponsor amount (USDC)") as HTMLInputElement;

describe("SponsorForm submission", () => {
  it("clears the amount after a successful sponsorship", async () => {
    run.mockResolvedValue(true);
    render(actions([]));

    fireEvent.change(sponsorInput(), { target: { value: "5" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sponsor" }));
    });

    expect(run).toHaveBeenCalledTimes(1);
    expect(sponsorInput().value).toBe("");
  });

  it("keeps the amount when the sponsorship fails so it can be retried", async () => {
    run.mockResolvedValue(false);
    render(actions([]));

    fireEvent.change(sponsorInput(), { target: { value: "5" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sponsor" }));
    });

    expect(sponsorInput().value).toBe("5");
  });
});

describe("BuyTicketForm tier selection", () => {
  const general: TicketTier = { name: "General", price: USDC(5), supply_cap: 10, tickets_sold: 0 };
  const vip: TicketTier = { name: "VIP", price: USDC(20), supply_cap: 2, tickets_sold: 0 };
  const tierSelect = () => screen.getByLabelText("Ticket") as HTMLSelectElement;

  it("falls back to an available tier when the selected one sells out after a refresh", () => {
    const { rerender } = render(actions([general, vip]));
    fireEvent.change(tierSelect(), { target: { value: "1" } });
    expect(tierSelect().value).toBe("1");

    // router.refresh() re-renders with fresh server data: VIP sold out elsewhere.
    rerender(actions([general, { ...vip, tickets_sold: 2 }]));

    expect(tierSelect().value).toBe("0");
    expect((screen.getByRole("button", { name: "Buy ticket" }) as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  it("falls back when the selected tier now exceeds the remaining funding goal", () => {
    const { rerender } = render(actions([general, vip]));
    fireEvent.change(tierSelect(), { target: { value: "1" } });

    rerender(
      <EventActions
        eventId={1}
        status="Active"
        tiers={[general, vip]}
        fundingDeadline={null}
        fundingGoal={USDC(100)}
        balance={USDC(90)}
      />
    );

    expect(tierSelect().value).toBe("0");
  });

  it("keeps showing Sold out when no tier is available any more", () => {
    const { rerender } = render(actions([general, vip]));
    fireEvent.change(tierSelect(), { target: { value: "1" } });

    rerender(
      actions([
        { ...general, tickets_sold: 10 },
        { ...vip, tickets_sold: 2 },
      ])
    );

    expect((screen.getByRole("button", { name: "Sold out" }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });

  it("buys the fallback tier, not the stale selection", async () => {
    run.mockResolvedValue(true);
    const { rerender } = render(actions([general, vip]));
    fireEvent.change(tierSelect(), { target: { value: "1" } });
    rerender(actions([general, { ...vip, tickets_sold: 2 }]));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Buy ticket" }));
    });

    expect(run).toHaveBeenCalledWith(expect.any(Function), "Ticket purchased: General.");
  });
});
