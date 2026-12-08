export default async function Unsubscribe({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="standalone">
      <h1>Unsubscribe from campaign emails</h1>
      <p>
        Confirm below to permanently suppress your address from this sender’s
        campaigns.
      </p>
      <form action="/api/unsubscribe" method="post">
        <input type="hidden" name="token" value={token || ""} />
        <button>Unsubscribe</button>
      </form>
    </main>
  );
}
