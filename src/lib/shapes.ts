import { add, cross, IDENTITY, type Matrix, scaled, subtract, transformNormal, transformPoint, unit, type Vector } from "./matrix";

interface Vertex {
  position: Vector;
  normal: Vector;
}
type Triangle = readonly [Vertex, Vertex, Vertex];
export type Shape = readonly Triangle[];

export const FLOATS_PER_VERTEX = 10;

export interface Paint {
  color: number;
  glows?: boolean;
}

export class Mesh {
  readonly vertices: number[] = [];

  add(shape: Shape, paint: Paint, transform: Matrix = IDENTITY): this {
    const color = linearColor(paint.color);
    for (const triangle of shape)
      for (const { position, normal } of triangle)
        this.vertices.push(...transformPoint(transform, position), ...transformNormal(transform, normal), ...color, paint.glows ? 0 : 1);
    return this;
  }
}

export function linearColor(hex: number): Vector {
  const channel = (shift: number) => {
    const value = ((hex >> shift) & 255) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return [channel(16), channel(8), channel(0)];
}

function surface(rows: number, columns: number, vertexAt: (row: number, column: number) => Vertex): Shape {
  const triangles: Triangle[] = [];
  const vertices = Array.from({ length: rows + 1 }, (_, row) => Array.from({ length: columns + 1 }, (_, column) => vertexAt(row, column)));
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const [a, b] = [vertices[row][column], vertices[row][column + 1]];
      const [c, d] = [vertices[row + 1][column], vertices[row + 1][column + 1]];
      triangles.push([a, c, b], [c, d, b]);
    }
  return triangles;
}

export function smoothSurface(rows: number, columns: number, pointAt: (row: number, column: number) => Vector): Shape {
  const normals = new Map<string, Vector>();
  const flat = surface(rows, columns, (row, column) => ({ position: pointAt(row, column), normal: [row, column, 0] }));
  for (const [a, b, c] of flat) {
    const facing = cross(subtract(b.position, a.position), subtract(c.position, a.position));
    for (const { normal } of [a, b, c]) normals.set(normal.join(), add(normals.get(normal.join()) ?? [0, 0, 0], facing));
  }
  return flat.map((triangle) => triangle.map(({ position, normal }) => ({ position, normal: unit(normals.get(normal.join())!) })) as unknown as Triangle);
}

export const reversed = (shape: Shape): Shape =>
  shape.map(([a, b, c]) => [a, c, b].map(({ position, normal }) => ({ position, normal: scaled(normal, -1) })) as unknown as Triangle);

interface ProfilePoint {
  radius: number;
  y: number;
  outward: number;
  upward: number;
}

function turned(profile: ProfilePoint[], sides: number): Shape {
  return surface(profile.length - 1, sides, (row, column) => {
    const { radius, y, outward, upward } = profile[row];
    const angle = (column / sides) * Math.PI * 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    return { position: [x * radius, y, z * radius], normal: unit([x * outward, upward, z * outward]) };
  });
}

function arc(radius: number, fromAngle: number, toAngle: number, steps: number, centerY = 0): ProfilePoint[] {
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = fromAngle + ((toAngle - fromAngle) * step) / steps;
    return { radius: Math.sin(angle) * radius, y: centerY + Math.cos(angle) * radius, outward: Math.sin(angle), upward: Math.cos(angle) };
  });
}

export const sphere = (radius: number, sides = 20): Shape => turned(arc(radius, 0, Math.PI, Math.ceil(sides * 0.75)), sides);

export const capsule = (radius: number, height: number, sides: number): Shape =>
  turned([...arc(radius, 0, Math.PI / 2, 8, height / 2), ...arc(radius, Math.PI / 2, Math.PI, 8, -height / 2)], sides);

export function cylinder(topRadius: number, bottomRadius: number, height: number, sides = 24): Shape {
  const upward = (bottomRadius - topRadius) / height;
  const top = height / 2;
  return turned(
    [
      { radius: 0, y: top, outward: 0, upward: 1 },
      { radius: topRadius, y: top, outward: 0, upward: 1 },
      { radius: topRadius, y: top, outward: 1, upward },
      { radius: bottomRadius, y: -top, outward: 1, upward },
      { radius: bottomRadius, y: -top, outward: 0, upward: -1 },
      { radius: 0, y: -top, outward: 0, upward: -1 },
    ],
    sides,
  );
}

export function box(width: number, height: number, depth: number): Shape {
  const half: Vector = [width / 2, height / 2, depth / 2];
  return [0, 1, 2].flatMap((axis) =>
    [-1, 1].flatMap((side) => {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      return surface(1, 1, (row, column) => {
        const position = [0, 0, 0];
        const normal = [0, 0, 0];
        position[axis] = side * half[axis];
        position[u] = (row * 2 - 1) * half[u];
        position[v] = (column * 2 - 1) * side * half[v];
        normal[axis] = side;
        return { position: position as unknown as Vector, normal: normal as unknown as Vector };
      });
    }),
  );
}

export function torus(radius: number, thickness: number, sweep = Math.PI * 2): Shape {
  return surface(20, 8, (row, column) => {
    const around = (row / 20) * sweep;
    const tube = (column / 8) * Math.PI * 2;
    const outward: Vector = [Math.cos(around), Math.sin(around), 0];
    const normal: Vector = [outward[0] * Math.cos(tube), outward[1] * Math.cos(tube), Math.sin(tube)];
    return { position: add(scaled(outward, radius), scaled(normal, thickness)), normal };
  });
}

export function tube(path: Vector[], thickness: number): Shape {
  return surface(path.length - 1, 8, (row, column) => {
    const along = unit(subtract(path[Math.min(row + 1, path.length - 1)], path[Math.max(row - 1, 0)]));
    const side = unit(cross(along, [0, 1, 0]));
    const lift = cross(side, along);
    const angle = (column / 8) * Math.PI * 2;
    const normal = add(scaled(side, Math.cos(angle)), scaled(lift, Math.sin(angle)));
    return { position: add(path[row], scaled(normal, thickness)), normal };
  });
}
