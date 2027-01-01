"use client";

import dynamic from "next/dynamic";
import { Logo } from "./ui";

/** Saved work lives in the browser, so the workspace itself is only built there. */
const Workspace = dynamic(() => import("./Workspace"), { ssr: false, loading: Loading });

export default Workspace;

function Loading() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 items-center border-b border-line px-4"><Logo /></header>
      <main className="mx-auto w-full max-w-2xl px-5 py-10">
        <p className="text-lg">Write, check and keep your AI prompts. Private, with no account.</p>
        <p className="mt-2 text-muted" role="status">Opening your workspace…</p>
        <noscript><p className="mt-4">ValidPrompt runs in your browser and needs JavaScript turned on.</p></noscript>
      </main>
    </div>
  );
}
