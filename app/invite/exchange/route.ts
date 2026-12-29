import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { createSupabaseAdminClient } from "../../lib/supabase/admin";
import { exchangeToken, INVITE_TTL_MINUTES } from "../../lib/invites/contextService";

const INVITE_CONTEXT_COOKIE = "invite_context";
const NONCE_SECRET =
  process.env.INVITE_NONCE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

type ExchangeBody = {
  token?: string;
  nonce?: string;
  nonceSig?: string;
};

function signNonce(nonce: string): string {
  return createHmac("sha256", NONCE_SECRET).update(nonce).digest("hex");
}

function verifyNonce(nonce?: string, nonceSig?: string): boolean {
  if (!nonce || !nonceSig || !NONCE_SECRET) return false;
  const expected = Buffer.from(signNonce(nonce));
  const received = Buffer.from(nonceSig);
  // timingSafeEqual throws when the lengths differ.
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function validateOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin === req.nextUrl.origin;
}

export async function POST(req: NextRequest) {
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  let body: ExchangeBody;
  try {
    body = (await req.json()) as ExchangeBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  if (!verifyNonce(body.nonce, body.nonceSig)) {
    return NextResponse.json({ error: "Invalid request. Reload the invite link." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const result = await exchangeToken(admin, body.token, user.id, user.email ?? null);

  if (!result.ok) {
    const status = result.code === "expired" ? 410 : 400;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }

  // Invited players need no admin: a valid link approves their account.
  const { data: accountStatus, error: accountError } = await admin.rpc("approve_invited_user", {
    p_context_id: result.context.id,
    p_user_id: user.id,
  });
  if (accountError) {
    return NextResponse.json({ error: "Could not open the invite. Try again." }, { status: 500 });
  }
  if (accountStatus !== "approved") {
    const error =
      accountStatus === "blocked"
        ? "This account is blocked. Contact an admin."
        : "This invite link can't be used for a new account. Ask your DM for a new one.";
    return NextResponse.json({ error, code: "not_approved" }, { status: 403 });
  }

  const { data: campaign } = await admin
    .from("campaigns")
    .select("id, name, description")
    .eq("id", result.invite.campaign_id)
    .maybeSingle();

  const { data: pc } = result.invite.pc_id
    ? await admin
        .from("pcs")
        .select("name, race:data->>race, class_name:data->>className, level:data->>level, visual:data->visual")
        .eq("id", result.invite.pc_id)
        // This client bypasses row level security: never show a character from another campaign.
        .eq("campaign_id", result.invite.campaign_id)
        .maybeSingle()
    : { data: null };

  const res = NextResponse.json({
    publicId: result.publicId,
    contextId: result.context.id,
    summary: campaign ?? null,
    character: pc ?? null,
  });

  res.cookies.set(INVITE_CONTEXT_COOKIE, result.context.id, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: INVITE_TTL_MINUTES * 60,
  });

  return res;
}
