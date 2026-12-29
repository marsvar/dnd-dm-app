import { NextRequest, NextResponse } from "next/server";
import { mapDndBeyondCharacter } from "../../lib/data/dndbeyondImporter";
import { addAlwaysPrepared, alwaysPreparedLists } from "../../lib/data/dndbeyondSpells";

const DDB_URL = "https://character-service.dndbeyond.com/character/v5";

const fetchDdb = (path: string) =>
  fetch(`${DDB_URL}/${path}`, {
    headers: { Accept: "application/json", "User-Agent": "dnd-dm-app-importer" },
    signal: AbortSignal.timeout(10_000),
  });

/** Adds domain spells and the like. Without them the rest of the character still imports. */
async function loadAlwaysPrepared(data: Record<string, unknown>) {
  await Promise.allSettled(
    alwaysPreparedLists(data).map(async ({ characterClassId, path }) => {
      const res = await fetchDdb(path);
      if (!res.ok) return;
      const { data: spells } = await res.json();
      if (Array.isArray(spells) && spells.length) addAlwaysPrepared(data, characterClassId, spells);
    })
  );
}

/**
 * GET /api/import-dndbeyond?id=<characterId>
 *
 * Fetches a public D&D Beyond character by ID and maps it to the app's Pc type.
 * The character must have sharing enabled (privacyType 3) on D&D Beyond.
 *
 * Returns: { pc: Omit<Pc, "id"> }
 * Errors:  { error: string } with appropriate HTTP status
 */
export async function GET(req: NextRequest) {
  const characterId = req.nextUrl.searchParams.get("id");

  if (!characterId || !/^\d+$/.test(characterId)) {
    return NextResponse.json(
      { error: "Invalid character ID — must be a numeric D&D Beyond character ID" },
      { status: 400 },
    );
  }

  let res: Response;
  try {
    res = await fetchDdb(`character/${characterId}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    return NextResponse.json(
      { error: `Could not reach D&D Beyond: ${msg}` },
      { status: 502 },
    );
  }

  if (!res.ok) {
    if (res.status === 429) {
      return NextResponse.json(
        { error: "D&D Beyond rate limit hit. Please wait a minute and try again." },
        { status: 429 }
      );
    }
    if (res.status === 401 || res.status === 403) {
      return NextResponse.json(
        { error: "Character is private. Enable sharing on D&D Beyond first." },
        { status: 403 },
      );
    }
    if (res.status === 404) {
      return NextResponse.json({ error: "Character not found on D&D Beyond." }, { status: 404 });
    }
    return NextResponse.json(
      { error: `D&D Beyond returned HTTP ${res.status}` },
      { status: 502 },
    );
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return NextResponse.json(
      { error: "D&D Beyond returned an unexpected response format" },
      { status: 502 },
    );
  }

  try {
    const { data } = (json ?? {}) as { data?: Record<string, unknown> };
    if (data) await loadAlwaysPrepared(data);
    const pc = mapDndBeyondCharacter(json);
    return NextResponse.json({ pc });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown mapping error";
    return NextResponse.json({ error: `Import failed: ${msg}` }, { status: 422 });
  }
}
