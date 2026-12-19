"use client";

import { useState } from "react";

/** Copies the current page's URL so a sponsor or ticket buyer can share this event. */
export default function CopyEventLinkButton() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      onClick={copy}
      className="text-sm text-violet-400 hover:text-violet-300 disabled:opacity-50"
    >
      {copied ? "Copied!" : "Copy event link"}
    </button>
  );
}
