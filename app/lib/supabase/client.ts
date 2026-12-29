import { createBrowserClient } from "@supabase/ssr";

/**
 * createSupabaseClient — browser-side Supabase client.
 * Safe to call in components / hooks; creates a new instance per call
 * (the underlying library de-duplicates by URL + key).
 */
export function createSupabaseClient() {
  // Realtime puts the key in the socket URL, where a trailing newline from a
  // pasted env value gives a 401. HTTP headers hide the same mistake.
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim()
  );
}
