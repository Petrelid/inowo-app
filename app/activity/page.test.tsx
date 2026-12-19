// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityPage from "./page";

const apiMocks = vi.hoisted(() => ({ activity: vi.fn(), event: vi.fn() }));

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("../lib/api", () => ({ api: apiMocks }));
vi.mock("../components/Nav", () => ({ default: () => null }));

afterEach(cleanup);

const ADDRESS = "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE";
const LONG_NAME = "Supercalifragilistic".repeat(6);

async function renderFeed() {
  apiMocks.activity.mockResolvedValue({
    data: [
      {
        type: "sponsored",
        event_id: 7,
        address: ADDRESS,
        amount: "123456789000",
        timestamp: new Date().toISOString(),
        tx_hash: "ab".repeat(32),
        ledger: 1,
      },
    ],
    total: 1,
  });
  apiMocks.event.mockResolvedValue({ name: LONG_NAME });
  render(await ActivityPage({ searchParams: Promise.resolve({}) }));
}

// Issue #77 — feed rows at 360px width.
describe("ActivityPage feed rows", () => {
  it("stacks the amount below the text on mobile and beside it from sm up", async () => {
    await renderFeed();
    const row = screen.getByRole("listitem");
    expect(row.className).toContain("flex-col");
    expect(row.className).toContain("sm:flex-row");
  });

  it("lets the text column shrink and wraps a long event name", async () => {
    await renderFeed();
    const link = screen.getByRole("link", { name: LONG_NAME });
    expect(link.className).toContain("wrap-anywhere");
    expect(link.closest("div")?.className).toContain("min-w-0");
  });
});
