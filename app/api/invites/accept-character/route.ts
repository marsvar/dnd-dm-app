import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import { createSupabaseAdminClient } from "../../../lib/supabase/admin";
import { acceptCharacterError } from "../../../lib/invites/inviteRpc";

const INVITE_CONTEXT_COOKIE = "invite_context";

/** Joins the campaign and takes the character the DM put in the invite. */
export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contextId = (await cookies()).get(INVITE_CONTEXT_COOKIE)?.value;
  if (!contextId) {
    return NextResponse.json({ error: acceptCharacterError("invalid_context") }, { status: 410 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .rpc("accept_character_invite", { p_context_id: contextId, p_user_id: user.id })
    .single<{ status: string; pc_id: string | null; campaign_id: string | null }>();
  if (error) {
    return NextResponse.json({ error: "Could not join. Try again." }, { status: 500 });
  }
  if (data.status !== "completed") {
    return NextResponse.json({ error: acceptCharacterError(data.status) }, { status: 409 });
  }

  const res = NextResponse.json({ pcId: data.pc_id, campaignId: data.campaign_id });
  res.cookies.delete(INVITE_CONTEXT_COOKIE);
  return res;
}
