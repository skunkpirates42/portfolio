import { describe, expect, it } from "vitest";
import { buildModel, posePaddler } from "../src/lib/canoe-model";
import { type Matrix, multiply, rotationBetween, scaling, transformNormal, transformPoint, translation, unit, type Vector } from "../src/lib/matrix";
import { box, capsule, cylinder, FLOATS_PER_VERTEX, type Shape, sphere, torus, tube } from "../src/lib/shapes";

const expectVector = (actual: Vector, expected: Vector) => actual.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis]));
const center = (transform: Matrix) => transformPoint(transform, [0, 0, 0]);

describe("matrix", () => {
  it("applies the last transform first", () => {
    expectVector(transformPoint(multiply(translation(1, 0, 0), scaling(2, 2, 2)), [1, 1, 1]), [3, 2, 2]);
  });

  it("turns one direction onto another", () => {
    const to = unit([1, 2, -3]);
    expectVector(transformPoint(rotationBetween([0, 1, 0], to), [0, 1, 0]), to);
  });

  it("keeps normals perpendicular to a flattened surface", () => {
    const slope = transformNormal(scaling(1, 0.5, 1), unit([1, 1, 0]));
    expectVector(slope, unit([1, 2, 0]));
  });
});

describe("shapes", () => {
  const facesOutward = (shape: Shape) =>
    shape.every(([a, b, c]) => {
      const [u, v] = [b, c].map(({ position }) => position.map((value, axis) => value - a.position[axis]));
      const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      return face.reduce((sum, value, axis) => sum + value * (a.normal[axis] + b.normal[axis] + c.normal[axis]), 0) >= -1e-9;
    });

  it.each([
    ["sphere", sphere(1)],
    ["capsule", capsule(0.2, 0.5, 12)],
    ["cylinder", cylinder(0.5, 1, 2)],
    ["box", box(1, 2, 3)],
    ["torus", torus(1, 0.2)],
    ["tube", tube([[0, 0, 0], [0, 0.1, 1], [0.1, 0.2, 2]], 0.1)],
  ])("winds every face of a %s outward, or it would be drawn inside out", (_, shape) => {
    expect(facesOutward(shape)).toBe(true);
  });
});

describe("canoe model", () => {
  it("has only complete triangles with finite numbers", () => {
    for (const { vertices } of Object.values(buildModel().parts)) {
      expect(vertices.length % (FLOATS_PER_VERTEX * 3)).toBe(0);
      expect(vertices.every(Number.isFinite)).toBe(true);
    }
  });

  it("dips the paddle blade in the water during a stroke", () => {
    const heights = Array.from({ length: 40 }, (_, step) =>
      center(posePaddler({ stroke: step / 6, effort: 1, greeting: 0, waveSwing: 0 }).find(({ part }) => part === "blade")!.transform)[1]);
    expect(Math.min(...heights)).toBeLessThan(0);
    expect(Math.max(...heights)).toBeGreaterThan(0);
  });

  it("raises a hand above the hat to greet", () => {
    const highestHand = (greeting: number) =>
      Math.max(...posePaddler({ stroke: 0.6, effort: 0.35, greeting, waveSwing: 0 }).filter(({ part }) => part === "hand").map(({ transform }) => center(transform)[1]));
    expect(highestHand(1)).toBeGreaterThan(1.5);
    expect(highestHand(0)).toBeLessThan(1.3);
  });
});

describe("canoe floor", () => {
  it("covers everything inside the hull that sits below the water, so the lake never shows through", () => {
    const { vertices } = buildModel().parts.canoe;
    const points = Array.from({ length: vertices.length / FLOATS_PER_VERTEX }, (_, index) => vertices.slice(index * FLOATS_PER_VERTEX, index * FLOATS_PER_VERTEX + 3));
    const reach = (inside: (height: number) => boolean) => Math.max(...points.filter(([, y]) => inside(y)).map(([, , z]) => Math.abs(z)));
    expect(reach((y) => Math.abs(y - 0.03) < 1e-6)).toBeGreaterThan(reach((y) => y < 0));
  });
});
