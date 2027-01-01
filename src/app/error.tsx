"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-5 py-24">
      <h1 className="text-2xl font-semibold">The workspace stopped working</h1>
      <p className="mt-2 text-muted">Your saved prompts are still on this device. Try opening the workspace again.</p>
      <button type="button" className="btn btn-main mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
