import {
  add, between, length, type Matrix, multiply, rotationBetween, rotationX, rotationY, rotationZ, scaled, scaling, subtract, translation, unit, type Vector,
} from "./matrix";
import { box, capsule, cylinder, linearColor, Mesh, reversed, smoothSurface, sphere, torus, tube } from "./shapes";

export interface PaddlerPose {
  stroke: number;
  effort: number;
  greeting: number;
  waveSwing: number;
}

const CEDAR = { color: 0xb5542c };
const PINE = { color: 0xd9a066 };
const DECKING = { color: 0xb98250 };
const ASH = { color: 0xf0cf98 };
const LEATHER = { color: 0x2b2430 };
const LAMPLIGHT = { color: 0xffd58a, glows: true };
const JACKET = { color: 0xe8743b };
const VEST = { color: 0x23405a };
const TROUSERS = { color: 0x33404d };
const SKIN = { color: 0xd9a27c };
const FELT = { color: 0x6b4a34 };
const HAIR = { color: 0x2c1d18 };
const INK = { color: 0x1d1512, glows: true };
const DOCK_POST = { color: 0x5f4736 };
const PLANKS = [0x9a7a5c, 0x8b6c50, 0xa78767, 0x937357].map((color) => ({ color }));

const HALF_LENGTH = 2.15;
const hullHalfWidth = (t: number) => 0.47 * (1 - Math.abs(t) ** 2.5) ** 0.8;
const hullRim = (t: number) => 0.3 + 0.3 * Math.abs(t) ** 3.6;
const hullKeel = (t: number) => -0.14 + 0.2 * Math.abs(t) ** 5;

function hullPoint(t: number, around: number): Vector {
  const angle = around * Math.PI;
  const depth = Math.max(0, Math.sin(angle)) ** 0.62;
  return [Math.cos(angle) * hullHalfWidth(t), hullRim(t) - (hullRim(t) - hullKeel(t)) * depth, t * HALF_LENGTH];
}

const HULL_STATIONS = Array.from({ length: 41 }, (_, index) => (index / 40) * 2 - 1);

const FLOOR_HEIGHT = 0.03;
const FLOOR_REACH = 0.97;
function floorHalfWidth(t: number) {
  const depth = (hullRim(t) - FLOOR_HEIGHT) / (hullRim(t) - hullKeel(t));
  return depth >= 1 ? 0 : hullHalfWidth(t) * Math.sqrt(1 - depth ** (2 / 0.62));
}

function addHull(canoe: Mesh) {
  const planking = smoothSurface(48, 18, (row, column) => hullPoint((row / 48) * 2 - 1, column / 18));
  canoe.add(planking, CEDAR).add(reversed(planking), PINE);
  const floor = smoothSurface(40, 1, (row, column) => {
    const t = ((row / 40) * 2 - 1) * FLOOR_REACH;
    return [(column * 2 - 1) * floorHalfWidth(t), FLOOR_HEIGHT, t * HALF_LENGTH];
  });
  canoe.add(floor, DECKING).add(reversed(floor), DECKING);
  for (const edge of [0, 1]) canoe.add(tube(HULL_STATIONS.map((t) => hullPoint(t, edge)), 0.032), ASH);
  for (const tip of [-1, 1]) canoe.add(sphere(0.036, 10), ASH, translation(...hullPoint(tip, 0)));
  for (const t of [-0.62, 0.05, 0.58])
    canoe.add(box(hullHalfWidth(t) * 2, 0.04, t < -0.5 ? 0.24 : 0.08), ASH, translation(0, hullRim(t) - 0.05, t * HALF_LENGTH));
}

function addGuitarCase(canoe: Mesh) {
  const place = multiply(translation(0.04, 0.24, 0.42), rotationX(1.02), rotationZ(0.1));
  canoe.add(sphere(0.25), LEATHER, multiply(place, scaling(1, 1.05, 0.42)));
  canoe.add(sphere(0.19), LEATHER, multiply(place, translation(0, 0.29, 0), scaling(1, 1, 0.5)));
  canoe.add(box(0.13, 0.62, 0.11), LEATHER, multiply(place, translation(0, 0.68, 0)));
}

function addLantern(canoe: Mesh) {
  canoe.add(cylinder(0.018, 0.018, 0.42), LEATHER, translation(0, 0.58, 1.72));
  canoe.add(sphere(0.085), LAMPLIGHT, translation(0, 0.82, 1.72));
  canoe.add(cylinder(0, 0.1, 0.08), LEATHER, translation(0, 0.93, 1.72));
}

const SEAT = translation(0, 0, -0.62);

function addSeatedLegs(canoe: Mesh) {
  for (const side of [-1, 1])
    canoe.add(capsule(0.1, 0.42, 12), TROUSERS, multiply(SEAT, translation(side * 0.13, 0.36, 0.27), rotationX(Math.PI / 2)));
  canoe.add(torus(0.11, 0.045), JACKET, multiply(SEAT, translation(0, 1.07, 0), rotationX(Math.PI / 2)));
}

function buildCanoe() {
  const canoe = new Mesh();
  addHull(canoe);
  addGuitarCase(canoe);
  addLantern(canoe);
  addSeatedLegs(canoe);
  return canoe;
}

function buildHead() {
  const head = new Mesh()
    .add(sphere(0.145), SKIN, scaling(0.92, 1.08, 0.95))
    .add(sphere(0.152), HAIR, translation(0, 0.02, -0.03))
    .add(cylinder(0.27, 0.29, 0.025, 28), FELT, translation(0, 0.075, 0))
    .add(cylinder(0.125, 0.16, 0.17), FELT, translation(0, 0.16, 0))
    .add(cylinder(0.163, 0.166, 0.04), JACKET, translation(0, 0.1, 0))
    .add(torus(0.042, 0.009, Math.PI), INK, multiply(translation(0, -0.05, 0.128), rotationZ(Math.PI)));
  for (const side of [-1, 1]) head.add(sphere(0.017, 8), INK, translation(side * 0.05, 0.005, 0.135));
  return head;
}

export const DOCK_LANTERN: Vector = [0.35, 2.2, -0.2];
export const CANOE_LANTERN: Vector = [0, 0.98, 1.72];

function buildDock() {
  const dock = new Mesh();
  for (let index = 0; index < 26; index++)
    dock.add(box(0.282, 0.09, 1.5), PLANKS[(index * 7) % 4], translation(index * 0.3, 0.5, ((index * 37) % 5) * 0.015));
  for (const side of [-0.62, 0.62]) {
    dock.add(box(7.5, 0.14, 0.1), DOCK_POST, translation(3.75, 0.38, side));
    for (const x of [0.05, 2.6, 5.2]) dock.add(cylinder(0.1, 0.1, 1.5, 14), DOCK_POST, translation(x, 0.12, side * 1.16));
  }
  dock.add(cylinder(0.045, 0.055, 1.7, 10), DOCK_POST, translation(0.12, 1.25, -0.6));
  return dock.add(sphere(0.13), LAMPLIGHT, translation(0.12, 2.16, -0.6));
}

function seamLines() {
  const vertices: number[] = [];
  const addLine = (points: Vector[], color: number, opacity: number) => {
    for (let index = 1; index < points.length; index++)
      for (const point of [points[index - 1], points[index]]) vertices.push(...point, ...linearColor(color), opacity);
  };
  for (const seam of [0.05, 0.1, 0.15, 0.2, 0.8, 0.85, 0.9, 0.95])
    addLine(HULL_STATIONS.map((t) => scaled(hullPoint(t, seam), 1.004)), 0x4a1c10, 0.55);
  for (let t = -0.8; t <= 0.8; t += 0.16)
    addLine(Array.from({ length: 13 }, (_, index) => scaled(hullPoint(t, index / 12), 0.985)), 0x6d3f1e, 0.7);
  return vertices;
}

const buildParts = () => ({
  canoe: buildCanoe(),
  dock: buildDock(),
  head: buildHead(),
  torso: new Mesh().add(capsule(0.2, 0.42, 18), VEST, scaling(1.08, 1, 0.8)),
  upperArm: new Mesh().add(cylinder(0.072, 0.072, 1, 10), JACKET),
  forearm: new Mesh().add(cylinder(0.06, 0.06, 1, 10), JACKET),
  elbow: new Mesh().add(sphere(0.072, 10), JACKET),
  hand: new Mesh().add(sphere(0.06, 10), SKIN),
  shaft: new Mesh().add(cylinder(0.022, 0.022, 1, 10), ASH),
  blade: new Mesh().add(sphere(0.5, 14), JACKET, scaling(0.2, 0.52, 0.05)),
});

export type PartName = keyof ReturnType<typeof buildParts>;
export const buildModel = () => ({ parts: buildParts(), seams: seamLines() });

export interface PlacedPart {
  part: PartName;
  transform: Matrix;
}

function stretched(part: PartName, from: Vector, to: Vector): PlacedPart {
  const span = subtract(to, from);
  return { part, transform: multiply(translation(...between(from, to, 0.5)), rotationBetween([0, 1, 0], unit(span)), scaling(1, length(span), 1)) };
}

const STROKES_PER_SIDE = 4;

function paddlingSide(stroke: number) {
  const phase = ((stroke / (Math.PI * 2)) % (STROKES_PER_SIDE * 2)) / STROKES_PER_SIDE;
  return Math.max(-1, Math.min(1, Math.sin(phase * Math.PI) * 9));
}

export function posePaddler({ stroke, effort, greeting, waveSwing }: PaddlerPose): PlacedPart[] {
  const side = paddlingSide(stroke);
  const reach = Math.cos(stroke) * 0.36 * effort;
  const lift = Math.max(0, -Math.sin(stroke)) * 0.3 * effort + (1 - Math.abs(side)) * 0.45;
  const top = between([side * 0.1, 1.12 + lift * 0.2, 0.36 + reach * 0.35], [-0.62, 0.52, 0.36], greeting);
  const bottom = between([side * 0.62, -0.12 + lift, 0.34 + reach], [0.66, 0.44, 0.42], greeting);
  const downShaft = unit(subtract(bottom, top));
  const lowerGrip = between(top, bottom, 0.5 - greeting * 0.2);
  const placed: PlacedPart[] = [
    { part: "torso", transform: multiply(translation(0, 0.66, 0), rotationY(side * reach * 0.6)) },
    { part: "head", transform: multiply(translation(0, 1.23, 0), rotationY(-side * 0.12)) },
    stretched("shaft", top, bottom),
    { part: "blade", transform: multiply(translation(...add(bottom, scaled(downShaft, 0.16))), rotationBetween([0, -1, 0], downShaft)) },
  ];
  for (const armSide of [-1, 1]) {
    const shoulder: Vector = [armSide * 0.22, 0.93, 0];
    const gripsTop = armSide * side < 0 && greeting < 0.5;
    const resting = gripsTop ? top : lowerGrip;
    const hand = armSide === 1 ? between(resting, [0.6 + waveSwing * 0.13, 1.62, -0.36], greeting) : resting;
    const elbow = add(between(shoulder, hand, 0.5), [armSide * 0.12, -0.1, -0.04]);
    placed.push(
      stretched("upperArm", shoulder, elbow),
      stretched("forearm", elbow, hand),
      { part: "elbow", transform: translation(...elbow) },
      { part: "hand", transform: translation(...hand) },
    );
  }
  return placed.map(({ part, transform }) => ({ part, transform: multiply(SEAT, transform) }));
}
