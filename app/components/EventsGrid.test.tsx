// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import EventsGrid from "./EventsGrid";
import type { InowoEvent } from "../lib/types";

vi.mock("next/link", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

afterEach(cleanup);

function makeEvent(overrides: Partial<InowoEvent>): InowoEvent {
  return {
    id: 1,
    organizer: "G".repeat(56),
    name: "Event",
    description: "",
    venue: "Venue",
    date_unix: 0,
    funding_goal: "1000",
    funding_deadline: null,
    balance: "0",
    status: "Active",
    ...overrides,
  };
}

const EVENTS = [
  makeEvent({ id: 1, name: "DevCon Lagos" }),
  makeEvent({ id: 2, name: "ETH Nairobi" }),
  makeEvent({ id: 3, name: "Accra Builders Summit" }),
];

describe("EventsGrid", () => {
  it("shows every event when the search box is empty", () => {
    render(<EventsGrid events={EVENTS} />);
    expect(screen.getByText("DevCon Lagos")).toBeTruthy();
    expect(screen.getByText("ETH Nairobi")).toBeTruthy();
    expect(screen.getByText("Accra Builders Summit")).toBeTruthy();
  });

  it("filters by a case-insensitive partial name match", () => {
    render(<EventsGrid events={EVENTS} />);
    fireEvent.change(screen.getByLabelText("Search events by name"), {
      target: { value: "devcon" },
    });
    expect(screen.getByText("DevCon Lagos")).toBeTruthy();
    expect(screen.queryByText("ETH Nairobi")).toBeNull();
    expect(screen.queryByText("Accra Builders Summit")).toBeNull();
  });

  it("shows an empty state when nothing matches", () => {
    render(<EventsGrid events={EVENTS} />);
    fireEvent.change(screen.getByLabelText("Search events by name"), {
      target: { value: "nonexistent" },
    });
    expect(screen.getByText("No matching events")).toBeTruthy();
  });
});
