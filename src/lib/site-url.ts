// Absolute origin for links baked into QR codes and vCards. Set NEXT_PUBLIC_APP_URL
// in every deployed environment. Without it, callers fall back to the request's own
// origin and must not let that response be cached (a spoofed Host header could
// otherwise poison a shared QR code).
export const configuredSiteUrl = (): string | null =>
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || null;
