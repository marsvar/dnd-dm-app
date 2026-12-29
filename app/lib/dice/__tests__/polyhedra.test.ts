import test from "node:test";
import assert from "node:assert/strict";
import { apply, facesOf, orientation } from "../polyhedra.ts";

const CORNERS: Record<number, number> = { 4: 3, 6: 4, 8: 3, 10: 4, 12: 5, 20: 3 };

test("each die has as many faces as sides, with the right number of corners", () => {
  for (const [sides, corners] of Object.entries(CORNERS)) {
    const faces = facesOf(Number(sides));
    assert.equal(faces.length, Number(sides));
    assert.ok(faces.every((f) => f.points.length === corners), `d${sides}`);
  }
});

test("a settled die shows the chosen face to the viewer, upright and unmirrored", () => {
  for (const sides of [4, 6, 8, 10, 12, 20]) {
    const faces = facesOf(sides);
    for (const face of faces) {
      const m = orientation(face, 1, 3);
      const depth = faces.map((f) => apply(m, f.normal)[2]);
      assert.equal(depth.indexOf(Math.max(...depth)), faces.indexOf(face), `d${sides}`);
      assert.ok(apply(m, face.up)[1] > 0.9);
      assert.ok(apply(m, face.right)[0] > 0.9);
    }
  }
});

test("unknown dice borrow the d20", () => {
  assert.equal(facesOf(100).length, 20);
});
