/**
 * polyhedra.ts — the shapes behind the animated dice, and how they turn.
 * Pure geometry: DieFigure draws what these functions return.
 */
export type Vec = [number, number, number];
/** Rows are the images of the screen axes: x right, y up, z towards the viewer. */
export type Mat = [Vec, Vec, Vec];

export type Face = { points: Vec[]; center: Vec; right: Vec; up: Vec; normal: Vec };

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));

export const apply = (m: Mat, v: Vec): Vec => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];

const multiply = (a: Mat, b: Mat): Mat => {
  const col = (j: number): Vec => [b[0][j], b[1][j], b[2][j]];
  return a.map((row) => [dot(row, col(0)), dot(row, col(1)), dot(row, col(2))]) as Mat;
};

const rotation = (axis: Vec, angle: number): Mat => {
  const [x, y, z] = unit(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
};

const PHI = (1 + Math.sqrt(5)) / 2;
const signs = [-1, 1];

function vertices(sides: number): Vec[] {
  if (sides === 4) return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  if (sides === 6) return signs.flatMap((x) => signs.flatMap((y) => signs.map((z): Vec => [x, y, z])));
  if (sides === 8) return signs.flatMap((s): Vec[] => [[s, 0, 0], [0, s, 0], [0, 0, s]]);
  if (sides === 10) {
    // Ten kites: two tips and a zigzag belt, placed so that each kite is flat.
    const tip = 1.15;
    const c = Math.cos(Math.PI / 5);
    const belt = (tip * (1 - c)) / (1 + c);
    return [
      [0, 0, tip], [0, 0, -tip],
      ...Array.from({ length: 10 }, (_, i): Vec => [
        Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5), i % 2 ? belt : -belt,
      ]),
    ];
  }
  const golden = (a: number, b: number) =>
    signs.flatMap((s) => signs.flatMap((t): Vec[] => [
      [0, s * a, t * b], [s * a, t * b, 0], [t * b, 0, s * a],
    ]));
  if (sides === 12) return [...vertices(6), ...golden(1 / PHI, PHI)];
  return golden(1, PHI);
}

function buildFaces(sides: number): Face[] {
  const raw = vertices(sides);
  const radius = Math.max(...raw.map((v) => Math.hypot(...v)));
  const points = raw.map((v) => scale(v, 1 / radius));
  const faces: Face[] = [];
  const seen = new Set<string>();
  // The shapes are convex: three corners span a face when no corner lies outside.
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      for (let k = j + 1; k < points.length; k++) {
        let normal = unit(cross(sub(points[j], points[i]), sub(points[k], points[i])));
        let distance = dot(normal, points[i]);
        if (distance < 0) {
          normal = scale(normal, -1);
          distance = -distance;
        }
        if (points.some((p) => dot(normal, p) > distance + 1e-6)) continue;
        const onFace = points.filter((p) => dot(normal, p) > distance - 1e-6);
        const key = onFace.map((p) => points.indexOf(p)).join();
        if (seen.has(key)) continue;
        seen.add(key);

        const center = scale(onFace.reduce(add), 1 / onFace.length);
        // Numbers point at a corner, on a cube at an edge, on a d10 at the sharp tip.
        const top =
          sides === 6 ? scale(add(onFace[0], onFace.find((p) => {
            const d = sub(p, onFace[0]);
            return Math.abs(dot(d, d) - 4 / 3) < 1e-6;
          })!), 0.5)
          : sides === 10 ? onFace.reduce((a, b) => (Math.abs(b[2]) > Math.abs(a[2]) ? b : a))
          : onFace[0];
        const up = unit(sub(top, center));
        const right = cross(up, normal);
        const angle = (p: Vec) => Math.atan2(dot(sub(p, center), up), dot(sub(p, center), right));
        faces.push({
          points: [...onFace].sort((a, b) => angle(a) - angle(b)),
          center, right, up, normal,
        });
      }
  return faces;
}

const cache = new Map<number, Face[]>();

/** Dice without a shape of their own, such as d3 and d100, borrow the d20. */
export function facesOf(sides: number): Face[] {
  const shape = [4, 6, 8, 10, 12].includes(sides) ? sides : 20;
  let faces = cache.get(shape);
  if (!faces) {
    faces = buildFaces(shape);
    cache.set(shape, faces);
  }
  return faces;
}

/**
 * How a die is turned at `progress` 0..1. At 1 `face` looks at the viewer with its
 * number upright, tipped slightly so the die still reads as a solid.
 */
export function orientation(face: Face, progress: number, seed: number): Mat {
  const rest = multiply(rotation([1, -0.8, 0], 0.22), [face.right, face.up, face.normal]);
  const left = (1 - progress) ** 3;
  if (left <= 0) return rest;
  const axis: Vec = [1 + Math.sin(seed * 7.1), Math.cos(seed * 3.7), Math.sin(seed * 5.3) * 0.6];
  return multiply(rotation(axis, left * Math.PI * (4 + (seed % 3))), rest);
}
