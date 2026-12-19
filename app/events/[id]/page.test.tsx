// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventDetailPage from "./page";

const apiMocks = vi.hoisted(() => ({
  event: vi.fn(),
  tiers: vi.fn(),
  sponsorships: vi.fn(),
  payouts: vi.fn(),
  budgetLines: vi.fn(),
  balance: vi.fn(),
}));

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("../../lib/api", () => ({ api: apiMocks, ApiError: class extends Error {} }));
vi.mock("../../components/Nav", () => ({ default: () => null }));
vi.mock("../../components/BackButton", () => ({ default: () => null }));
vi.mock("../../components/CopyEventLinkButton", () => ({ default: () => null }));
vi.mock("../../components/wallet/EventActions", () => ({ default: () => null }));
vi.mock("../../components/wallet/OrganizerPanel", () => ({ default: () => null }));

afterEach(cleanup);

const LONG = "Unbrokenwordwithoutanyspaces".repeat(6);

async function renderLongEvent() {
  apiMocks.event.mockResolvedValue({
    id: 1,
    organizer: "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE",
    name: LONG,
    description: `${LONG} description`,
    venue: `${LONG} venue`,
    date_unix: 1_800_000_000,
    funding_deadline: null,
    funding_goal: "10000000",
    balance: "0",
    status: "Active",
  });
  apiMocks.tiers.mockResolvedValue([
    { name: `${LONG} tier`, price: "10000000", supply_cap: 10, tickets_sold: 0 },
  ]);
  apiMocks.sponsorships.mockResolvedValue([]);
  apiMocks.payouts.mockResolvedValue([]);
  apiMocks.budgetLines.mockResolvedValue([]);
  apiMocks.balance.mockResolvedValue({ balance: "0", total_released: "0" });
  render(await EventDetailPage({ params: Promise.resolve({ id: "1" }) }));
}

// Issue #79 — a very long event name/description/venue must not overflow at 360px.
describe("EventDetailPage with very long values", () => {
  it("wraps the title so it can shrink inside its flex row", async () => {
    await renderLongEvent();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("wrap-anywhere");
    expect(h1.className).toContain("min-w-0");
  });

  it("wraps the venue line and description", async () => {
    await renderLongEvent();
    expect(screen.getByText(new RegExp(`${LONG} venue`)).className).toContain("wrap-anywhere");
    expect(screen.getByText(`${LONG} description`).className).toContain("wrap-anywhere");
  });

  it("wraps the breadcrumb's event-name crumb", async () => {
    await renderLongEvent();
    const crumb = screen.getByText(LONG, { selector: "[aria-current=page]" });
    expect(crumb.className).toContain("wrap-anywhere");
  });

  it("wraps a long tier name", async () => {
    await renderLongEvent();
    const tier = screen.getByText(`${LONG} tier`);
    expect(tier.className).toContain("wrap-anywhere");
    expect(tier.parentElement?.className).toContain("min-w-0");
  });
});
