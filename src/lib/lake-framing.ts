import { coverCrop, easeBetween } from "./hero-artwork";

export const ARTWORK_WIDTH = 1902;
export const ARTWORK_HEIGHT = 827;
export const NARROW_BELOW = 900;

const NEAREST_RECESSION = 0.92;
const FARTHEST_RECESSION = 1.62;
const SUN_X = 0.74;
const PAINTED_WATERLINE = 0.29;
const NARROW_RECESSION = 1.3;
const NARROW_SUN_ON_SCREEN = 0.72;
const NARROW_WATERLINE = 0.17;
const SUN_TOP_ABOVE_WATER = 455;
const SMALLEST_NARROW_SCALE = 0.27;
const WATER_RISES_WITHIN_SCREENS = 0.7;

export interface LakeView {
  width: number;
  height: number;
  introBottom: number;
  journeyProgress: number;
  screensRemaining: number;
}

export interface LakeFrame {
  scale: [number, number];
  offset: [number, number];
  recession: number;
  waterline: number;
}

export const isNarrow = (width: number) => width < NARROW_BELOW;

function frameAroundSun(width: number, height: number, zoom: number, waterline: number, sunOnScreen?: number): Pick<LakeFrame, "scale" | "offset"> {
  const crop = coverCrop({
    boxWidth: width,
    boxHeight: height,
    imageWidth: ARTWORK_WIDTH,
    imageHeight: ARTWORK_HEIGHT,
    positionX: 0.5,
    positionY: isNarrow(width) ? 1 : 0.25,
  });
  const visibleWidth = crop.scale[0];
  const center = Math.min(0.81, Math.max(0.5, 0.5 + (visibleWidth - 0.2) * 0.55));
  const left = Math.max((1 - visibleWidth) / 2, SUN_X - visibleWidth * center);
  const sun = sunOnScreen ?? (SUN_X - left) / visibleWidth;
  const scale: [number, number] = [visibleWidth * zoom, crop.scale[1] * zoom];
  return { scale, offset: [SUN_X - sun * scale[0], crop.offset[1] + PAINTED_WATERLINE * crop.scale[1] - waterline * scale[1]] };
}

function zoomThatFitsBelowIntro({ width, height, introBottom }: LakeView) {
  const room = height * (1 - NARROW_WATERLINE) - introBottom - 12;
  const largestScale = Math.max(0.44, width / 1500);
  const screenPixelsPerArtworkPixel = Math.max(SMALLEST_NARROW_SCALE, Math.min(largestScale, room / SUN_TOP_ABOVE_WATER));
  const coveringScale = Math.max(width / ARTWORK_WIDTH, height / ARTWORK_HEIGHT);
  return coveringScale / screenPixelsPerArtworkPixel;
}

export function frameLake(view: LakeView): LakeFrame {
  const { width, height, journeyProgress, screensRemaining } = view;
  if (!isNarrow(width)) {
    const recession = NEAREST_RECESSION + (FARTHEST_RECESSION - NEAREST_RECESSION) * journeyProgress;
    return { ...frameAroundSun(width, height, recession, PAINTED_WATERLINE), recession, waterline: PAINTED_WATERLINE };
  }
  const recession = 1 + (NARROW_RECESSION - 1) * journeyProgress;
  const arrival = 1 - easeBetween(0, WATER_RISES_WITHIN_SCREENS, screensRemaining);
  const waterline = NARROW_WATERLINE + (PAINTED_WATERLINE - NARROW_WATERLINE) * arrival;
  return { ...frameAroundSun(width, height, recession * zoomThatFitsBelowIntro(view), waterline, NARROW_SUN_ON_SCREEN), recession, waterline };
}

export const paintingHeight = ({ scale, offset }: LakeFrame, screenHeight: number) => ((1 - offset[1]) / scale[1]) * screenHeight;
