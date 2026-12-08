import { createClient } from "@supabase/supabase-js";
if (process.env.SEED_FICTIONAL_DATA !== "yes")
  throw Error(
    "Set SEED_FICTIONAL_DATA=yes and SEED_OWNER_ID for a test workspace.",
  );
const owner = process.env.SEED_OWNER_ID;
if (!owner)
  throw Error(
    "Create a Supabase test user, then set SEED_OWNER_ID to its UUID.",
  );
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);
const { data: c, error } = await db
  .from("campaigns")
  .insert({ owner_id: owner, name: "Fictional neighborhood launch" })
  .select()
  .single();
if (error) throw error;
const { error: pError } = await db.from("prospects").insert(
  ["Willow Paper Studio", "Copper Lantern Workshop"].map((name, i) => ({
    owner_id: owner,
    campaign_id: c.id,
    name,
    email: `fictional${i}@example.com`,
    website: "https://example.com",
    contact_source: "Fictional seed; not a real business contact",
  })),
);
if (pError) throw pError;
console.log("Fictional campaign and two prospects created. No email sent.");
