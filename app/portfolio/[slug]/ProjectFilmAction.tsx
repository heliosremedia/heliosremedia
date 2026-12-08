"use client";

import { useState } from "react";
import TrackedProjectVideo from "./TrackedProjectVideo";

export default function ProjectFilmAction(props: Parameters<typeof TrackedProjectVideo>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-6 max-w-3xl">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-12 items-center rounded border border-white/40 bg-black/40 px-5 text-sm text-white">
        {open ? "Close film" : "Watch the project film"}
      </button>
      {open && <div className="mt-4 overflow-hidden bg-black"><TrackedProjectVideo {...props} /></div>}
    </div>
  );
}
