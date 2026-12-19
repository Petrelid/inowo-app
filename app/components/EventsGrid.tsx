"use client";

import { useState } from "react";
import EventCard from "./EventCard";
import type { InowoEvent } from "../lib/types";

export default function EventsGrid({ events }: { events: InowoEvent[] }) {
  const [query, setQuery] = useState("");
  const filtered = events.filter((event) =>
    event.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search events by name…"
        aria-label="Search events by name"
        className="w-full mb-6 bg-slate-900 border border-white/10 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/50"
      />

      {filtered.length === 0 ? (
        <div className="border border-dashed border-white/10 rounded-xl p-12 text-center">
          <p className="text-slate-300 font-medium mb-2">No matching events</p>
          <p className="text-slate-500 text-sm">Try a different search term.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}
