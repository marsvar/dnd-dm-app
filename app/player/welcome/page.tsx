import { createHmac } from "node:crypto";
import WelcomeClient from "./WelcomeClient";

// The nonce must be fresh per request, so this page can never be prerendered.
export const dynamic = "force-dynamic";

const NONCE_SECRET =
  process.env.INVITE_NONCE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function signNonce(nonce: string): string {
  return createHmac("sha256", NONCE_SECRET).update(nonce).digest("hex");
}

export default function PlayerWelcomePage() {
  const nonce = crypto.randomUUID();
  return <WelcomeClient nonce={nonce} nonceSig={signNonce(nonce)} />;
}
