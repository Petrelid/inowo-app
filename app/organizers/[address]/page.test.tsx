// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrganizerPage from "./page";

const apiMocks = vi.hoisted(() => ({
  organizerStats: vi.fn(),
  organizerEvents: vi.fn(),
  event: vi.fn(),
}));
const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  })
);

vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("../../lib/api", () => ({ api: apiMocks }));
vi.mock("../../components/Nav", () => ({ default: () => null }));
vi.mock("../../components/Breadcrumbs", () => ({ default: () => null }));
vi.mock("../../components/BackButton", () => ({ default: () => null }));
vi.mock("../../components/EventCard", () => ({ default: () => null }));

afterEach(cleanup);

const OWNER = "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE";

const EMPTY_STATS = {
  events_created: 0,
  events_ended: 0,
  events_cancelled: 0,
  total_raised: "0",
  total_released: "0",
  total_refunded: "0",
};

async function renderPage() {
  apiMocks.organizerStats.mockResolvedValue(EMPTY_STATS);
  apiMocks.organizerEvents.mockResolvedValue({ data: [], total: 0 });
  render(await OrganizerPage({ params: Promise.resolve({ address: OWNER }) }));
}

describe("OrganizerPage", () => {
  it("links to the inowo-Contract source on GitHub in a new tab", async () => {
    await renderPage();

    const link = screen.getByRole("link", { name: /view on github/i });
    expect(link.getAttribute("href")).toBe("https://github.com/inowo-labs/inowo-Contract");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("copies the exact organizer address and confirms it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: /copy address/i }));

    expect(await screen.findByText("Copied!")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(OWNER);
  });

  it("shows the empty state instead of a 404 for a valid address with no events", async () => {
    apiMocks.organizerStats.mockResolvedValue({
      events_created: 0,
      events_ended: 0,
      events_cancelled: 0,
      total_raised: "0",
      total_released: "0",
      total_refunded: "0",
    });
    apiMocks.organizerEvents.mockResolvedValue({ data: [], total: 0 });

    const ui = await OrganizerPage({
      params: Promise.resolve({ address: OWNER }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(screen.getByText("Nothing organized yet")).toBeTruthy();
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("shows an Older link when the organizer has more events than the page size, and passes offset through", async () => {
    apiMocks.organizerStats.mockResolvedValue({
      events_created: 60,
      events_ended: 0,
      events_cancelled: 0,
      total_raised: "0",
      total_released: "0",
      total_refunded: "0",
    });
    apiMocks.organizerEvents.mockResolvedValue({ data: [1], total: 60 });
    apiMocks.event.mockResolvedValue({
      id: 1,
      name: "Event 1",
      status: "Active",
      date_unix: 0,
    });

    const ui = await OrganizerPage({
      params: Promise.resolve({ address: OWNER }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(apiMocks.organizerEvents).toHaveBeenCalledWith(OWNER, { limit: 50, offset: 0 });
    expect(screen.getByRole("link", { name: /older/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /newer/i })).toBeNull();
  });

  it("requests the next page of events via the offset search param", async () => {
    apiMocks.organizerStats.mockResolvedValue({
      events_created: 60,
      events_ended: 0,
      events_cancelled: 0,
      total_raised: "0",
      total_released: "0",
      total_refunded: "0",
    });
    apiMocks.organizerEvents.mockResolvedValue({
      data: Array.from({ length: 10 }, (_, i) => 51 + i),
      total: 60,
    });
    apiMocks.event.mockImplementation((id: number) => ({
      id,
      name: `Event ${id}`,
      status: "Active",
      date_unix: 0,
    }));

    const ui = await OrganizerPage({
      params: Promise.resolve({ address: OWNER }),
      searchParams: Promise.resolve({ offset: "50" }),
    });
    render(ui);

    expect(apiMocks.organizerEvents).toHaveBeenCalledWith(OWNER, { limit: 50, offset: 50 });
    expect(screen.getByRole("link", { name: /newer/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /older/i })).toBeNull();
  });
});
