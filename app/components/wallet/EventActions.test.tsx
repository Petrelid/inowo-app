// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventActions from "./EventActions";

vi.mock("./WalletProvider", () => ({
  useWallet: () => ({
    address: null,
    connecting: false,
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    sign: vi.fn(),
  }),
}));

vi.mock("./useTransaction", () => ({
  useTransaction: () => ({ busy: false, outcome: null, run: vi.fn() }),
  TxOutcome: () => null,
}));

vi.mock("../../lib/contract", () => ({
  inowo: {},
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

describe("EventActions funding deadline countdown", () => {
  it("shows the days left to reach the funding goal for a future deadline", () => {
    const fundingDeadline = Math.floor(Date.now() / 1000) + 3 * 24 * 60 * 60;
    render(
      <EventActions
        eventId={1}
        status="Active"
        tiers={[]}
        fundingDeadline={fundingDeadline}
        fundingGoal="10000000"
        balance="0"
      />
    );
    expect(screen.getByText(/days left to reach the funding goal/i)).toBeTruthy();
  });

  it("hides the countdown once the deadline has passed", () => {
    renderActions("9999999");
    expect(screen.queryByText(/left to reach the funding goal/i)).toBeNull();
  });

  it("hides the countdown when there is no funding deadline", () => {
    render(
      <EventActions
        eventId={1}
        status="Active"
        tiers={[]}
        fundingDeadline={null}
        fundingGoal="10000000"
        balance="0"
      />
    );
    expect(screen.queryByText(/left to reach the funding goal/i)).toBeNull();
  });
});
