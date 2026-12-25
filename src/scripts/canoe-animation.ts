import { CANOE_WATERLINE, DOCK_WATERLINE, dockView, journeyAt, MODEL_SIZE, mooredAt, type Placement } from "../lib/canoe-journey";
import { easeBetween } from "../lib/hero-artwork";
import { isNarrow } from "../lib/lake-framing";
import { type CanoePose, createModelRenderer } from "../lib/model-renderer";
import { onMotionPreferenceChange, reducedMotion } from "../lib/motion-preference";

const TURN_BACK_AFTER = 160;
const IDLE_FRAME_MS = 1000 / 30;
const WAKE_SPACING = 34;
const WAKE_LIFE_MS = 2200;
const RESTING_STROKE = 0.6;

interface WakeRipple {
  x: number;
  y: number;
  born: number;
  size: number;
}

const root = document.documentElement;
const isNight = () => root.dataset.theme === "dark";
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

function startCanoe() {
  const lake = find("[data-lake]");
  const scene = find<HTMLCanvasElement>("[data-lake-canvas]");
  const nearWater = find<HTMLCanvasElement>("[data-near-water]");
  const boat = find<HTMLCanvasElement>("[data-canoe]");
  const dock = find<HTMLCanvasElement>("[data-dock]");
  const work = find("#work");

  const pixelRatio = Math.min(devicePixelRatio, 2);
  const models = createModelRenderer(MODEL_SIZE, pixelRatio);
  for (const canvas of [boat, dock]) canvas.width = canvas.height = MODEL_SIZE * pixelRatio;

  let textRight = 0;
  let wake: WakeRipple[] = [];
  let sinceRipple = 0;
  let stroke = RESTING_STROKE;
  let effort = 0;
  let greeting = 0;
  let headingBack = 0;
  let turnedBack = false;
  let sameWayFor = 0;
  let previousScroll = scrollY;
  let previousFrame = performance.now();
  let lastDrawn = 0;

  const duskAt = (scroll: number, scrollLimit: number) => (reducedMotion.matches ? 0 : easeBetween(0, scrollLimit, scroll));

  function layout() {
    const bounds = work.getBoundingClientRect();
    textRight = Math.min(bounds.left + 24 + 672, bounds.right - 24);
    drawDock();
  }

  function drawDock() {
    const { scale, elevation } = dockView(root.clientWidth);
    const context = dock.getContext("2d")!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, dock.width, dock.height);
    models.setLighting({ night: isNight(), dusk: reducedMotion.matches ? 0 : 1 });
    context.globalAlpha = 0.3;
    context.drawImage(models.renderDock(elevation, scale, true, DOCK_WATERLINE), 0, 0);
    context.globalAlpha = 1;
    context.drawImage(models.renderDock(elevation, scale, false, DOCK_WATERLINE), 0, 0);
    if (reducedMotion.matches) drawMooredCanoe(context);
  }

  function drawMooredCanoe(context: CanvasRenderingContext2D) {
    const moored = mooredAt({ left: 0, top: 0 }, root.clientWidth);
    const left = moored.x - MODEL_SIZE / 2;
    const top = moored.y - MODEL_SIZE * CANOE_WATERLINE;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, left * pixelRatio, top * pixelRatio);
    const pose = poseFor(moored, 1, 0);
    drawReflection(context, pose, 0);
    context.drawImage(models.renderCanoe(pose, false, CANOE_WATERLINE), 0, 0, MODEL_SIZE, MODEL_SIZE);
  }

  function poseFor({ elevation, yaw, scale }: Placement, wave: number, now: number): CanoePose {
    return {
      elevation,
      yaw,
      pixelsPerUnit: scale,
      stroke,
      effort: 0.35 + effort * 0.65,
      greeting: wave,
      waveSwing: Math.sin(now / 190),
      roll: Math.sin(now / 1100) * 0.025,
    };
  }

  function drawReflection(context: CanvasRenderingContext2D, pose: CanoePose, now: number) {
    const image = models.renderCanoe(pose, true, CANOE_WATERLINE);
    const unit = pose.pixelsPerUnit;
    const waterline = MODEL_SIZE * CANOE_WATERLINE;
    const depth = unit * 2.6;
    for (let y = Math.floor(waterline - unit * 1.6); y < Math.min(MODEL_SIZE, waterline + unit * 2.2); y += 2) {
      const below = Math.max(0, y - waterline);
      context.globalAlpha = 0.42 * Math.max(0, 1 - below / depth);
      const sway = Math.sin(y * 0.42 + now / 420) * (0.6 + below * 0.035);
      context.drawImage(image, 0, y * pixelRatio, image.width, 2 * pixelRatio, sway, y, MODEL_SIZE, 2);
    }
    context.globalAlpha = 1;
  }

  function drawWake(context: CanvasRenderingContext2D, placement: Placement, now: number) {
    wake = wake.filter(({ born }) => now - born < WAKE_LIFE_MS);
    const flatten = Math.max(0.16, Math.sin(placement.elevation));
    context.strokeStyle = isNight() ? "#cfe6ff" : "#fff4ea";
    context.lineWidth = 1.3;
    for (const ripple of wake) {
      const age = (now - ripple.born) / WAKE_LIFE_MS;
      const x = ripple.x - placement.x + MODEL_SIZE / 2;
      const y = ripple.y - placement.y + MODEL_SIZE * CANOE_WATERLINE;
      const radius = ripple.size * (0.3 + age * 0.95);
      context.globalAlpha = 0.5 * (1 - age) ** 1.6;
      for (const side of [0, Math.PI]) {
        context.beginPath();
        context.ellipse(x, y, radius, radius * flatten, 0, side - 0.75, side + 0.75);
        context.stroke();
      }
    }
    context.globalAlpha = 1;
  }

  function drawBoat(placement: Placement, now: number) {
    const fromBottom = placement.y - innerHeight + MODEL_SIZE * (1 - CANOE_WATERLINE);
    boat.style.transform = `translate3d(${(placement.x - MODEL_SIZE / 2).toFixed(2)}px, ${fromBottom.toFixed(2)}px, 0)`;
    const context = boat.getContext("2d")!;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, MODEL_SIZE, MODEL_SIZE);
    const pose = poseFor(placement, greeting, now);
    drawReflection(context, pose, now);
    drawWake(context, placement, now);
    context.drawImage(models.renderCanoe(pose, false, CANOE_WATERLINE), 0, 0, MODEL_SIZE, MODEL_SIZE);
  }

  function drawWaterOverPanels() {
    const ratio = scene.height / scene.clientHeight;
    const height = Math.round(nearWater.clientHeight * ratio);
    if (!height) return;
    if (nearWater.width !== scene.width) nearWater.width = scene.width;
    if (nearWater.height !== height) nearWater.height = height;
    nearWater.getContext("2d")!.drawImage(scene, 0, scene.height - height, scene.width, height, 0, 0, scene.width, height);
  }

  function noteDirection(distance: number) {
    if (Math.sign(distance) !== Math.sign(sameWayFor)) sameWayFor = 0;
    sameWayFor += distance;
    if (sameWayFor < -TURN_BACK_AFTER) turnedBack = true;
    if (sameWayFor > 24) turnedBack = false;
  }

  function trailWake(placement: Placement, distance: number, now: number) {
    sinceRipple += Math.abs(distance);
    if (sinceRipple < WAKE_SPACING) return;
    sinceRipple = 0;
    const { x, y, yaw, scale, elevation } = placement;
    wake.push({ x: x - Math.sin(yaw) * scale * 1.4, y: y - scale * 1.5 * Math.sin(elevation) * Math.cos(yaw), born: now, size: scale });
  }

  function animate(now: number) {
    if (reducedMotion.matches) return;
    requestAnimationFrame(animate);
    const distance = scrollY - previousScroll;
    const settled = !distance && effort < 0.02 && Math.abs(headingBack - Number(turnedBack)) < 0.01;
    if (settled && now - lastDrawn < IDLE_FRAME_MS - 1) return;
    lastDrawn = now;
    const seconds = Math.min(0.05, (now - previousFrame) / 1000);
    previousFrame = now;
    previousScroll = scrollY;
    if (distance) noteDirection(distance);
    headingBack += (Number(turnedBack) - headingBack) * Math.min(1, seconds * 3.2);
    const speed = Math.min(1, Math.abs(distance) / 14);
    effort += (speed - effort) * Math.min(1, seconds * (speed > effort ? 9 : 2.2));
    stroke += seconds * effort * 6.5;

    const scrollLimit = Math.max(1, root.scrollHeight - innerHeight);
    const { placement, docking, departing } = journeyAt({
      width: root.clientWidth,
      height: innerHeight,
      scroll: scrollY,
      scrollLimit,
      textRight,
      waterHeight: parseFloat(lake.style.getPropertyValue("--water-height")) || 0,
      dock: dock.getBoundingClientRect(),
      headingBack,
    });
    greeting += (Number(docking > 0.97) - greeting) * Math.min(1, seconds * 4);
    if (departing > 0.02 && docking < 0.99) trailWake(placement, distance, now);
    models.setLighting({ night: isNight(), dusk: duskAt(scrollY, scrollLimit) });
    if (isNarrow(root.clientWidth)) drawWaterOverPanels();
    drawBoat(placement, now);
  }

  function start() {
    layout();
    lake.dataset.canoeAfloat = "true";
    if (!reducedMotion.matches) requestAnimationFrame(animate);
  }

  new ResizeObserver(layout).observe(work);
  new MutationObserver(drawDock).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  onMotionPreferenceChange(start);
  start();
}

try {
  startCanoe();
} catch (error) {
  console.warn("The canoe could not be drawn", error);
}
