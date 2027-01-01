import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-24">
      <h1 className="text-2xl font-semibold">This page does not exist</h1>
      <p className="mt-2 text-muted">Your saved prompts are not affected. They are on your device.</p>
      <Link href="/" className="btn btn-main mt-6">Open the workspace</Link>
    </main>
  );
}
