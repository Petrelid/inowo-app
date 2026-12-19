// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CopyAddressButton from "./CopyAddressButton";

const ADDRESS = "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE";

function stubClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CopyAddressButton", () => {
  it("hides the confirmation again after a moment", async () => {
    vi.useFakeTimers();
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    render(<CopyAddressButton address={ADDRESS} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy address" }));
    });
    expect(screen.getByText("Copied!")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText("Copied!")).toBeNull();
  });

  it("says so when the clipboard write is refused", async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    render(<CopyAddressButton address={ADDRESS} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy address" }));

    expect(await screen.findByText(/couldn.t copy/i)).toBeTruthy();
    expect(screen.queryByText("Copied!")).toBeNull();
  });
});
