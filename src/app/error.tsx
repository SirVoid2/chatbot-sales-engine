"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="standalone">
      <h1>We couldn’t load the workspace.</h1>
      <p>
        Check your connection and integration settings, then try again. If you
        are setting up the app, follow the README to configure Supabase or start
        the local demo.
      </p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
