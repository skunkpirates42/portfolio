import { easeBetween } from "./hero-artwork";
import { isNarrow } from "./lake-framing";
import { DOCK_ANGLE } from "./model-renderer";

export const MODEL_SIZE = 520;
export const CANOE_WATERLINE = 0.6;
export const DOCK_WATERLINE = 0.5;

export interface Placement {
  x: number;
  y: number;
  scale: number;
  elevation: number;
  yaw: number;
}

export interface JourneyView {
  width: number;
  height: number;
  scroll: number;
  scrollLimit: number;
  textRight: number;
  waterHeight: number;
  dock: { left: number; top: number };
  headingBack: number;
}

export interface JourneyMoment {
  placement: Placement;
  docking: number;
  departing: number;
}

const FACING_READER = 0;
const FACING_AWAY = Math.PI;
const MOORED_YAW = DOCK_ANGLE - Math.PI / 2;
const MOORING_DISTANCE = 1.5;
const BENDS = Math.PI * 5;

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

function blend(from: Placement, to: Placement, amount: number): Placement {
  return {
    x: mix(from.x, to.x, amount),
    y: mix(from.y, to.y, amount),
    scale: mix(from.scale, to.scale, amount),
    elevation: mix(from.elevation, to.elevation, amount),
    yaw: mix(from.yaw, to.yaw, amount),
  };
}

export const dockView = (width: number) => ({ scale: isNarrow(width) ? 76 : 96, elevation: 0.36 });

export function mooredAt(dock: JourneyView["dock"], width: number): Placement {
  const { scale, elevation } = dockView(width);
  return {
    x: dock.left + scale * 2.7,
    y: dock.top + MODEL_SIZE * DOCK_WATERLINE + (MOORING_DISTANCE * Math.sin(elevation) - 0.2) * scale,
    scale,
    elevation,
    yaw: MOORED_YAW,
  };
}

function watchingTheSky({ width, height, waterHeight }: JourneyView): Placement {
  const narrow = isNarrow(width);
  return {
    x: width * (narrow ? 0.7 : 0.745),
    y: narrow ? height - waterHeight * 0.55 : height * 0.83,
    scale: narrow ? 32 : 42,
    elevation: 0.2,
    yaw: FACING_AWAY + 0.32,
  };
}

function paddlingDown({ width, height, scroll, scrollLimit, textRight, waterHeight }: JourneyView): Placement {
  const approach = scroll / scrollLimit;
  const drift = Math.sin(approach * BENDS);
  const course = { elevation: mix(0.2, 0.36, approach), yaw: Math.cos(approach * BENDS) * 0.55 };
  if (isNarrow(width)) {
    return { ...course, x: width * (0.6 + 0.14 * drift), y: height - waterHeight * mix(0.55, 0.42, approach), scale: mix(30, 50, approach) };
  }
  const openWater = width - textRight;
  return {
    ...course,
    x: textRight + openWater * (0.55 + 0.17 * drift),
    y: height * mix(0.83, 0.88, easeBetween(0, 1, approach)),
    scale: mix(42, Math.min(112, openWater * 0.24), approach ** 0.75),
  };
}

export function journeyAt(view: JourneyView): JourneyMoment {
  const { width, height, scroll, scrollLimit, dock, headingBack } = view;
  const start = watchingTheSky(view);
  start.yaw = mix(start.yaw, FACING_READER, easeBetween(104, 260, scroll));
  const underway = paddlingDown(view);
  underway.yaw += headingBack * FACING_AWAY;
  const departing = easeBetween(195, 195 + height * 0.6, scroll);
  const docking = 1 - easeBetween(0, 460, scrollLimit - scroll);
  return { placement: blend(blend(start, underway, departing), mooredAt(dock, width), docking), docking, departing };
}
