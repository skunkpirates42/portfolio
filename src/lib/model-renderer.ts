import { buildModel, CANOE_LANTERN, DOCK_LANTERN, type PaddlerPose, type PartName, type PlacedPart, posePaddler } from "./canoe-model";
import { between, IDENTITY, type Matrix, multiply, rotationX, rotationY, rotationZ, scaled, scaling, transformPoint, translation, type Vector } from "./matrix";
import { FLOATS_PER_VERTEX, linearColor } from "./shapes";

export interface CanoePose extends PaddlerPose {
  elevation: number;
  yaw: number;
  pixelsPerUnit: number;
  roll: number;
}

export interface Lighting {
  night: boolean;
  dusk: number;
}

export const DOCK_ANGLE = 0.5;

const VERTEX_SHADER = `
attribute vec3 position;
attribute vec3 normal;
attribute vec3 color;
attribute float lit;
uniform mat4 model;
uniform vec4 view;
varying vec3 world;
varying vec3 facing;
varying vec4 paint;
void main() {
  vec4 placed = model * vec4(position, 1.0);
  world = placed.xyz;
  mat3 turn = mat3(model);
  facing = turn * (normal / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2])));
  paint = vec4(color, lit);
  gl_Position = vec4(placed.x * view.x, placed.y * view.y + view.z, -placed.z * view.w, 1.0);
}`;

const FRAGMENT_SHADER = `
precision highp float;
varying vec3 world;
varying vec3 facing;
varying vec4 paint;
uniform vec3 skyLight;
uniform vec3 groundLight;
uniform vec3 sunLight;
uniform vec4 lantern;
uniform vec3 lanternLight;
uniform vec3 aboveWater;
uniform bool seams;
void main() {
  if (dot(world, aboveWater) < 0.0) discard;
  vec3 color = paint.rgb;
  if (!seams && paint.a > 0.5) {
    vec3 normal = normalize(facing);
    vec3 light = mix(groundLight, skyLight, normal.y * 0.5 + 0.5);
    light += sunLight * max(0.0, dot(normal, normalize(vec3(3.0, 5.0, 4.0))));
    vec3 toLantern = lantern.xyz - world;
    float distance = length(toLantern);
    float reach = clamp(1.0 - pow(distance / lantern.w, 4.0), 0.0, 1.0);
    light += lanternLight * max(0.0, dot(normal, toLantern / distance)) * reach * reach / max(pow(distance, 1.2), 0.01);
    color *= light / 3.14159265;
  }
  vec3 display = mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
  float opacity = seams ? paint.a : 1.0;
  gl_FragColor = vec4(display * opacity, opacity);
}`;

function compile(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader failed");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
  gl.useProgram(program);
  return program;
}

const LAMP_COLOR = linearColor(0xffb45e);
const FLOAT_BYTES = 4;
const FLOATS_PER_SEAM_POINT = 7;
const DEPTH_RANGE = 1 / 50;

export function createModelRenderer(size: number, pixelRatio: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * pixelRatio;
  const context = canvas.getContext("webgl", { alpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!context) throw new Error("WebGL unavailable");
  const gl = context;
  const program = compile(gl);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const attribute = (name: string) => gl.getAttribLocation(program, name);
  const model = uniform("model");
  const [position, normal, color, lit] = ["position", "normal", "color", "lit"].map(attribute);

  function upload(vertices: number[]) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    return buffer;
  }

  const { parts, seams } = buildModel();
  const meshes = new Map(Object.entries(parts).map(([name, { vertices }]) => [name as PartName, { buffer: upload(vertices), count: vertices.length / FLOATS_PER_VERTEX }]));
  const seamBuffer = upload(seams);

  for (const location of [position, color, lit]) gl.enableVertexAttribArray(location);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let lampBrightness = { canoe: 0, dock: 0 };

  function setLighting({ night, dusk }: Lighting) {
    const blended = (from: number, to: number, brightness: number) => scaled(between(linearColor(from), linearColor(to), dusk), brightness);
    const skyBrightness = night ? 0.95 : 1.7 - dusk * 0.5;
    gl.uniform3f(uniform("skyLight"), ...blended(night ? 0x7fa6d6 : 0xffffff, night ? 0x5d7fae : 0xd9b3d6, skyBrightness));
    gl.uniform3f(uniform("groundLight"), ...scaled(linearColor(night ? 0x0a2033 : 0x6f9bb0), skyBrightness));
    gl.uniform3f(uniform("sunLight"), ...blended(night ? 0xbcd6ff : 0xfff0d8, night ? 0x8fb4ea : 0xffa877, night ? 1.05 - dusk * 0.25 : 2.2 - dusk * 0.5));
    lampBrightness = { canoe: night ? 5 : dusk * 2.5, dock: night ? 13 : dusk * 5 };
  }

  function drawPart({ part, transform }: PlacedPart) {
    const { buffer, count } = meshes.get(part)!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = FLOATS_PER_VERTEX * FLOAT_BYTES;
    gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, stride, 3 * FLOAT_BYTES);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 6 * FLOAT_BYTES);
    gl.vertexAttribPointer(lit, 1, gl.FLOAT, false, stride, 9 * FLOAT_BYTES);
    gl.uniformMatrix4fv(model, false, transform);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function drawSeams(transform: Matrix) {
    gl.bindBuffer(gl.ARRAY_BUFFER, seamBuffer);
    const stride = FLOATS_PER_SEAM_POINT * FLOAT_BYTES;
    gl.disableVertexAttribArray(normal);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 3 * FLOAT_BYTES);
    gl.vertexAttribPointer(lit, 1, gl.FLOAT, false, stride, 6 * FLOAT_BYTES);
    gl.uniform1i(uniform("seams"), 1);
    gl.uniformMatrix4fv(model, false, transform);
    gl.drawArrays(gl.LINES, 0, seams.length / FLOATS_PER_SEAM_POINT);
    gl.uniform1i(uniform("seams"), 0);
  }

  function frameView(elevation: number, yaw: number, pixelsPerUnit: number, mirrored: boolean, waterline: number): Matrix {
    const zoom = (2 * pixelsPerUnit) / size;
    const side = mirrored ? -1 : 1;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.frontFace(mirrored ? gl.CW : gl.CCW);
    gl.uniform4f(uniform("view"), zoom, zoom, 1 - 2 * waterline, DEPTH_RANGE);
    gl.uniform3f(uniform("aboveWater"), 0, Math.cos(elevation) * side, Math.sin(elevation) * side);
    return multiply(rotationX(elevation), rotationY(yaw), scaling(1, side, 1));
  }

  function lightLantern(at: Vector, brightness: number, reach: number) {
    gl.uniform4f(uniform("lantern"), ...at, reach);
    gl.uniform3f(uniform("lanternLight"), ...scaled(LAMP_COLOR, brightness));
  }

  return {
    setLighting,
    renderCanoe(pose: CanoePose, mirrored: boolean, waterline: number) {
      const view = frameView(pose.elevation, pose.yaw, pose.pixelsPerUnit, mirrored, waterline);
      const canoe = multiply(view, rotationZ(pose.roll));
      lightLantern(transformPoint(canoe, CANOE_LANTERN), lampBrightness.canoe, 5);
      for (const placed of [{ part: "canoe" as const, transform: IDENTITY }, ...posePaddler(pose)])
        drawPart({ part: placed.part, transform: multiply(canoe, placed.transform) });
      drawSeams(canoe);
      return canvas;
    },
    renderDock(elevation: number, pixelsPerUnit: number, mirrored: boolean, waterline: number) {
      const inset = 0.9 - size / pixelsPerUnit / 2;
      const view = frameView(elevation, DOCK_ANGLE, pixelsPerUnit, mirrored, waterline);
      const dock = multiply(view, translation(inset * Math.cos(DOCK_ANGLE), 0, inset * Math.sin(DOCK_ANGLE)));
      lightLantern(transformPoint(dock, DOCK_LANTERN), lampBrightness.dock, 9);
      drawPart({ part: "dock", transform: dock });
      return canvas;
    },
  };
}
