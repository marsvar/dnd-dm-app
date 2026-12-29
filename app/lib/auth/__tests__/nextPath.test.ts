import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath, withNext } from "../nextPath.ts";

describe("nextPath", () => {
  it("keeps same-site paths with their query", () => {
    assert.equal(safeNextPath("/player/welcome?token=abc"), "/player/welcome?token=abc");
  });

  it("rejects targets on other origins", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "/a/..//evil.test", "/.//evil.test", "javascript:alert(1)", "", null]) {
      assert.equal(safeNextPath(bad), null, String(bad));
    }
  });

  it("round-trips through an auth link", () => {
    const link = withNext("/login", "/player/welcome?token=a&x=1");
    const next = new URL(link, "http://localhost").searchParams.get("next");
    assert.equal(safeNextPath(next), "/player/welcome?token=a&x=1");
    assert.equal(withNext("/login", "//evil.test"), "/login");
  });
});
