// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventActions from "./EventActions";

vi.mock("./WalletProvider", () => ({
  useWallet: vi.fn(() => ({
    address: null,
    connecting: false,
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    sign: vi.fn(),
  })),
}));

vi.mock("./useTransaction", () => ({
  useTransaction: () => ({ busy: false, outcome: null, run: vi.fn() }),
  TxOutcome: () => null,
}));

vi.mock("../../lib/contract", () => ({
  inowo: {
    sponsorTotal: vi.fn(),
    refundSponsorship: vi.fn(),
  },
  parseUsdc: () => null,
}));

afterEach(cleanup);

function renderActions(balance: string) {
  return render(
    <EventActions
      eventId={1}
      status="Active"
      tiers={[]}
      fundingDeadline={Math.floor(Date.now() / 1000) - 60}
      fundingGoal="10000000"
      balance={balance}
    />
  );
}

describe("EventActions expired state", () => {
  it.each(["10000000", "20000000"])(
    "suppresses the expired banner when the goal was met (balance %s)",
    (balance) => {
      renderActions(balance);
      expect(screen.queryByText(/missed its funding deadline/i)).toBeNull();
      expect(screen.queryByRole("button", { name: /cancel and open refunds/i })).toBeNull();
    }
  );

  it("still shows the expired banner when a past deadline missed the goal", () => {
    renderActions("9999999");
    expect(screen.getByText(/missed its funding deadline/i)).toBeTruthy();
  });
});

describe("RefundPanel", () => {
  it("shows 'nothing to refund' for a sponsor with a zero running total", async () => {
    const { useWallet } = await import("./WalletProvider");
    const { inowo } = await import("../../lib/contract");

    vi.mocked(useWallet).mockReturnValue({
      address: "GSPENDER123456789",
      connecting: false,
      error: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      sign: vi.fn(),
      connectedNotice: false,
      dismissConnectedNotice: vi.fn(),
    });
    vi.mocked(inowo.sponsorTotal).mockResolvedValue(BigInt(0));

    render(
      <EventActions
        eventId={1}
        status="Cancelled"
        tiers={[]}
        fundingDeadline={null}
        fundingGoal="10000000"
        balance="0"
      />
    );

    const noRefundText = await screen.findByText(/no sponsorship left to refund/i);
    expect(noRefundText).toBeTruthy();
  });
});
