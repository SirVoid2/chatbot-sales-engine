import Link from "next/link";
export default function NotFound() {
  return (
    <main className="standalone">
      <h1>This page is unavailable.</h1>
      <p>
        The chatbot may still need configuration, or the requested record does
        not exist.
      </p>
      <Link href="/overview">Return to your workspace →</Link>
    </main>
  );
}
