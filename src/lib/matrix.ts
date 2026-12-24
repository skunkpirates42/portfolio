export type Vector = readonly [number, number, number];
// column-major, as WebGL expects
export type Matrix = readonly number[];

export const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scaled = (a: Vector, by: number): Vector => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vector) => Math.hypot(...a);
export const unit = (a: Vector): Vector => scaled(a, 1 / (length(a) || 1));
export const between = (a: Vector, b: Vector, amount: number): Vector => add(a, scaled(subtract(b, a), amount));

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function multiply(...matrices: Matrix[]): Matrix {
  return matrices.reduce((a, b) => {
    const product = new Array<number>(16);
    for (let column = 0; column < 4; column++)
      for (let row = 0; row < 4; row++) {
        let sum = 0;
        for (let i = 0; i < 4; i++) sum += a[i * 4 + row] * b[column * 4 + i];
        product[column * 4 + row] = sum;
      }
    return product;
  });
}

export const translation = (x: number, y: number, z: number): Matrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const scaling = (x: number, y: number, z: number): Matrix => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];

export function rotationX(angle: number): Matrix {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

export function rotationY(angle: number): Matrix {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

export function rotationZ(angle: number): Matrix {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function rotationBetween(from: Vector, to: Vector): Matrix {
  const cosine = dot(from, to);
  if (cosine < -0.99999) return rotationX(Math.PI);
  const [x, y, z] = cross(from, to);
  const k = 1 / (1 + cosine);
  return [
    x * x * k + cosine, x * y * k + z, x * z * k - y, 0,
    x * y * k - z, y * y * k + cosine, y * z * k + x, 0,
    x * z * k + y, y * z * k - x, z * z * k + cosine, 0,
    0, 0, 0, 1,
  ];
}

export const transformPoint = (m: Matrix, [x, y, z]: Vector): Vector => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

// inverse transpose, simplified: every transform here is rotations, reflections and a scale applied first, so its columns stay perpendicular
export function transformNormal(m: Matrix, [x, y, z]: Vector): Vector {
  const a = x / (m[0] ** 2 + m[1] ** 2 + m[2] ** 2);
  const b = y / (m[4] ** 2 + m[5] ** 2 + m[6] ** 2);
  const c = z / (m[8] ** 2 + m[9] ** 2 + m[10] ** 2);
  return unit([m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c]);
}
