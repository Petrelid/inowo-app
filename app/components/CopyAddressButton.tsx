"use client";

import { useEffect, useState } from "react";

const RESET_AFTER_MS = 2000;

/** Copies a Stellar address to the clipboard with a brief confirmation. */
export default function CopyAddressButton({ address }: { address: string }) {
  const [note, setNote] = useState<"copied" | "failed" | null>(null);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), RESET_AFTER_MS);
    return () => clearTimeout(timer);
  }, [note]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setNote("copied");
    } catch {
      setNote("failed");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={copy}
        aria-label="Copy address"
        className="text-sm text-violet-400 hover:text-violet-300"
      >
        Copy address
      </button>
      <span role="status" className="text-xs text-emerald-400">
        {note === "copied" ? "Copied!" : note === "failed" ? "Couldn't copy" : ""}
      </span>
    </span>
  );
}
