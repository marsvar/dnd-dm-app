import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { beginRemoteLoad, finishRemoteLoad, getRemoteWriteMode } from "../remoteSync.ts";

describe("remote sync gate", () => {
  it("writes nothing before the remote state is loaded", () => {
    assert.equal(getRemoteWriteMode(null, "a"), "skip");
    assert.equal(getRemoteWriteMode(beginRemoteLoad(null, "a"), "a"), "skip");
  });

  it("allows deletes only after a successful load", () => {
    const loading = beginRemoteLoad(null, "a");
    assert.equal(getRemoteWriteMode(finishRemoteLoad(loading, "a", true), "a"), "full");
    assert.equal(getRemoteWriteMode(finishRemoteLoad(loading, "a", false), "a"), "upsert-only");
  });

  it("keeps a loaded user ready through a refetch, even if it fails", () => {
    const ready = finishRemoteLoad(beginRemoteLoad(null, "a"), "a", true);
    const refetch = beginRemoteLoad(ready, "a");
    assert.equal(getRemoteWriteMode(refetch, "a"), "full");
    assert.equal(getRemoteWriteMode(finishRemoteLoad(refetch, "a", false), "a"), "full");
  });

  it("does not carry readiness over to another user", () => {
    const ready = finishRemoteLoad(beginRemoteLoad(null, "a"), "a", true);
    assert.equal(getRemoteWriteMode(ready, "b"), "skip");
    const loadingB = beginRemoteLoad(ready, "b");
    assert.equal(getRemoteWriteMode(finishRemoteLoad(loadingB, "a", true), "b"), "skip");
  });
});
