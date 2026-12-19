// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CopyEventLinkButton from "./CopyEventLinkButton";

afterEach(cleanup);

describe("CopyEventLinkButton", () => {
  it("copies the current page URL and shows a confirmation", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<CopyEventLinkButton />);
    fireEvent.click(screen.getByRole("button", { name: "Copy event link" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.href));
    expect(screen.getByRole("button", { name: "Copied!" })).toBeTruthy();
  });
});
