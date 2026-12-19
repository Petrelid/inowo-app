// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inowo } from "../../lib/contract";
import OrganizerPanel, { AddTierForm, EditEventDetailsForm } from "./OrganizerPanel";

vi.mock("./WalletProvider", () => ({
  useWallet: () => ({
    address: "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE",
    sign: vi.fn(),
  }),
}));
vi.mock("./useTransaction", () => ({
  useTransaction: () => ({ busy: false, outcome: null, run: vi.fn(async () => true) }),
  TxOutcome: () => null,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fillForm(price: string) {
  const onSubmit = vi.fn().mockResolvedValue(true);
  render(<AddTierForm busy={false} onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText("Tier name"), { target: { value: "Student" } });
  fireEvent.change(screen.getByLabelText("Price (USDC)"), { target: { value: price } });
  fireEvent.change(screen.getByLabelText("Supply cap"), { target: { value: "50" } });
  const button = screen.getByRole("button", { name: "Add tier" }) as HTMLButtonElement;
  return { onSubmit, button };
}

const ORGANIZER = "GC7ULAOVNNIP5VP5LRMXXOOIP34IK2I7JN55Z6KVCQYWQ753ZKJRQDWE";

function renderPanel(
  budgetLines: {
    id: number;
    recipient: string;
    amount: string;
    purpose: string;
    released: string;
  }[] = []
) {
  return render(
    <OrganizerPanel
      eventId={1}
      status="Active"
      organizer={ORGANIZER}
      balance="0"
      fundingGoal="20000000"
      name="Community event"
      description="Description"
      venue="Venue"
      tiers={[]}
      payouts={[]}
      budgetLines={budgetLines}
    />
  );
}

describe("AddTierForm", () => {
  it.each(["0", "-5"])("rejects a %s price before calling onSubmit", (price) => {
    const { onSubmit, button } = fillForm(price);
    expect(button.disabled).toBe(true);
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("OrganizerPanel", () => {
  it("closes the end confirmation on Escape", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "End event" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("warns when a budget line uses all remaining headroom without blocking submission", () => {
    renderPanel([
      { id: 1, recipient: ORGANIZER, amount: "10000000", purpose: "Venue", released: "0" },
    ]);
    fireEvent.change(screen.getByLabelText("Recipient address"), { target: { value: ORGANIZER } });
    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("What is this for?"), { target: { value: "Sound" } });

    expect(screen.getByText("This uses all remaining funding-goal headroom.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Add budget line" }) as HTMLButtonElement).disabled
    ).toBe(false);

    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "0.9" } });
    expect(screen.queryByText("This uses all remaining funding-goal headroom.")).toBeNull();
  });

  it("marks fully released budget lines", () => {
    renderPanel([
      { id: 1, recipient: ORGANIZER, amount: "10000000", purpose: "Venue", released: "10000000" },
      { id: 2, recipient: ORGANIZER, amount: "5000000", purpose: "Sound", released: "0" },
    ]);

    expect(screen.getAllByLabelText("Fully released")).toHaveLength(1);
  });
});

describe("TierList", () => {
  it("only shows an Edit control for tiers with zero tickets sold", () => {
    const tiers = [
      { name: "General", price: "5000000", supply_cap: 100, tickets_sold: 0 },
      { name: "VIP", price: "10000000", supply_cap: 50, tickets_sold: 5 },
    ];
    render(
      <OrganizerPanel
        eventId={1}
        status="Active"
        organizer={ORGANIZER}
        balance="0"
        fundingGoal="20000000"
        name="Community event"
        description="Description"
        venue="Venue"
        tiers={tiers}
        payouts={[]}
        budgetLines={[]}
      />
    );

    const editButtons = screen.queryAllByRole("button", { name: "Edit" });
    expect(editButtons).toHaveLength(1);
    expect(editButtons[0]).toBeTruthy();
  });
});

describe("EditEventDetailsForm", () => {
  function renderForm(name = "", description = "", venue = "") {
    render(
      <EditEventDetailsForm
        initialName={name}
        initialDescription={description}
        initialVenue={venue}
        busy={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(true)}
      />
    );
    return screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  }

  it("disables Save when every field is empty", () => {
    expect(renderForm().disabled).toBe(true);
  });

  it.each([
    ["name", "Event name"],
    ["description", "Description"],
    ["venue", "Venue"],
  ])("disables Save when only %s is blank", (_field, label) => {
    const save = renderForm("Meetup", "Monthly meetup", "Lagos");
    fireEvent.change(screen.getByLabelText(label), { target: { value: "   " } });
    expect(save.disabled).toBe(true);
  });

  it("enables Save once all three fields have content", () => {
    const save = renderForm();
    fireEvent.change(screen.getByLabelText("Event name"), { target: { value: "Meetup" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Monthly meetup" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "Lagos" } });
    expect(save.disabled).toBe(false);
  });
});

describe("Copy sponsor addresses", () => {
  function stubClipboard() {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    return writeText;
  }
  const copyButton = () => screen.getByRole("button", { name: "Copy sponsor addresses" });

  it("copies every distinct sponsor address, one per line", async () => {
    const writeText = stubClipboard();
    vi.spyOn(inowo, "sponsorAddresses").mockResolvedValue(["GA", "GB"]);
    renderPanel();

    fireEvent.click(copyButton());

    expect((await screen.findByText("Copied 2 sponsor addresses.")).getAttribute("role")).toBe(
      "status"
    );
    expect(inowo.sponsorAddresses).toHaveBeenCalledWith(1);
    expect(writeText).toHaveBeenCalledWith("GA\nGB");
  });

  it("says so instead of copying an empty list", async () => {
    const writeText = stubClipboard();
    vi.spyOn(inowo, "sponsorAddresses").mockResolvedValue([]);
    renderPanel();

    fireEvent.click(copyButton());

    expect(await screen.findByText("This event has no sponsors yet.")).toBeTruthy();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("reports a failed read or clipboard write", async () => {
    stubClipboard();
    vi.spyOn(inowo, "sponsorAddresses").mockRejectedValue(new Error("rpc down"));
    renderPanel();

    fireEvent.click(copyButton());

    expect(await screen.findByText(/couldn.t copy the sponsor addresses/i)).toBeTruthy();
  });
});

describe("tier editing", () => {
  const tiers = [
    { name: "General", price: "10000000", supply_cap: 10, tickets_sold: 0 },
    { name: "VIP", price: "50000000", supply_cap: 5, tickets_sold: 0 },
  ];

  it("disables the other tiers' Edit buttons while one tier is being edited", () => {
    render(
      <OrganizerPanel
        eventId={1}
        status="Active"
        organizer={ORGANIZER}
        balance="0"
        fundingGoal="20000000"
        name="Community event"
        description="Description"
        venue="Venue"
        tiers={tiers}
        payouts={[]}
        budgetLines={[]}
      />
    );
    const edits = () => screen.getAllByRole("button", { name: "Edit" }) as HTMLButtonElement[];
    expect(edits().every((b) => !b.disabled)).toBe(true);

    fireEvent.click(edits()[0]);

    expect(edits()).toHaveLength(1);
    expect(edits()[0].disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(edits().every((b) => !b.disabled)).toBe(true);
  });
});

describe("unsaved input guard", () => {
  const confirm = () => vi.spyOn(window, "confirm");
  const clickLink = () => {
    const link = document.createElement("a");
    link.href = "/events";
    document.body.append(link);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    link.remove();
    return event;
  };

  it("asks before an in-app link discards typed add-tier input", () => {
    const ask = confirm().mockReturnValue(false);
    render(<AddTierForm busy={false} onSubmit={vi.fn()} />);

    expect(clickLink().defaultPrevented).toBe(false);
    expect(ask).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Tier name"), { target: { value: "Student" } });
    expect(clickLink().defaultPrevented).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("does not ask for an edit-details form left at its saved values", () => {
    const ask = confirm().mockReturnValue(false);
    render(
      <EditEventDetailsForm
        initialName="Meetup"
        initialDescription="Monthly"
        initialVenue="Lagos"
        busy={false}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(clickLink().defaultPrevented).toBe(false);

    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "Abuja" } });
    expect(clickLink().defaultPrevented).toBe(true);

    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "Lagos" } });
    expect(clickLink().defaultPrevented).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("lets the navigation through once the user confirms", () => {
    confirm().mockReturnValue(true);
    render(<AddTierForm busy={false} onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Tier name"), { target: { value: "Student" } });
    expect(clickLink().defaultPrevented).toBe(false);
  });

  it("registers a beforeunload prompt only while dirty", () => {
    render(<AddTierForm busy={false} onSubmit={vi.fn()} />);
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    fireEvent.change(screen.getByLabelText("Tier name"), { target: { value: "Student" } });
    expect(unload()).toBe(true);
  });
});

// Issue #76 — mobile (360px) usability. jsdom has no layout engine, so these
// pin the responsive classes that keep long values wrapping and controls tappable.
describe("OrganizerPanel at narrow widths", () => {
  const LONG = "A".repeat(120);

  function renderFull() {
    return render(
      <OrganizerPanel
        eventId={1}
        status="Active"
        organizer={ORGANIZER}
        balance="0"
        fundingGoal="20000000000"
        name="Community event"
        description="Description"
        venue="Venue"
        tiers={[{ name: LONG, price: "50000000", supply_cap: 10, tickets_sold: 0 }]}
        payouts={[]}
        budgetLines={[
          { id: 1, recipient: ORGANIZER, amount: "10000000", purpose: LONG, released: "0" },
        ]}
      />
    );
  }

  it("lets a long tier name wrap instead of pushing the row off-screen", () => {
    renderFull();
    const name = screen.getAllByText(LONG)[0];
    expect(name.className).toContain("wrap-anywhere");
    expect(name.parentElement?.className).toContain("flex-wrap");
  });

  it("lets a long budget line purpose wrap instead of pushing the row off-screen", () => {
    renderFull();
    const purpose = screen.getAllByText(LONG)[1];
    expect(purpose.className).toContain("wrap-anywhere");
    expect(purpose.closest("li")?.className).toContain("flex-wrap");
  });

  it("gives the small inline Edit and Remove buttons a 44px tap target on mobile", () => {
    renderFull();
    for (const label of ["Edit", "Remove"]) {
      expect(screen.getByRole("button", { name: label }).className).toContain("min-h-11");
    }
  });

  it("uses a 16px input font on mobile so iOS doesn't zoom on focus", () => {
    renderFull();
    expect(screen.getByLabelText("Tier name").className).toContain("text-base");
  });

  it("uses tighter panel padding on mobile", () => {
    const { container } = renderFull();
    const panel = container.firstElementChild as HTMLElement;
    expect(panel.className).toContain("p-4");
    expect(panel.className).toContain("sm:p-6");
  });
});
