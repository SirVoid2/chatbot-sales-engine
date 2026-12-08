export const mock = () =>
  process.env.MOCK_MODE === "true" && process.env.NODE_ENV !== "production";
export function required(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not configured`);
  return v;
}
export function appUrl() {
  return process.env.APP_URL || "http://localhost:3000";
}
export function externalOperations() {
  if (process.env.LIVE_OPERATIONS_ENABLED !== "true")
    throw new Error(
      "External email and Checkout are disabled. Enable only after test setup and authorization.",
    );
}
