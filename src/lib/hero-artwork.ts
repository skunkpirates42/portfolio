import type { Theme } from "./theme";

export const LOOP_SECONDS = 12;
const LONGEST_FRAME_SECONDS = 0.05;

const STAR_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [41.8, 38.3],
  [156, 92.3],
  [895.2, 60.4],
  [1123.8, 111.8],
  [997.1, 262.4],
  [57.7, 259.9],
  [1725.7, 64.9],
  [1831.2, 89.2],
];
const FLARE_TIMING_OFFSETS = [0.4, 2.9, 4.6, 1.7, 5.5, 3.3, 0.9, 2.2];

export interface CoverCropInput {
  boxWidth: number;
  boxHeight: number;
  imageWidth: number;
  imageHeight: number;
  positionX: number;
  positionY: number;
}

export interface CoverCrop {
  scale: [number, number];
  offset: [number, number];
}

// matches the <img>'s object-fit: cover, so the canvas lines up with the image it replaces
export function coverCrop({ boxWidth, boxHeight, imageWidth, imageHeight, positionX, positionY }: CoverCropInput): CoverCrop {
  const scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
  const drawnWidth = imageWidth * scale;
  const drawnHeight = imageHeight * scale;
  const hiddenLeft = (drawnWidth - boxWidth) * positionX;
  const hiddenAbove = (drawnHeight - boxHeight) * positionY;
  return {
    scale: [boxWidth / drawnWidth, boxHeight / drawnHeight],
    offset: [hiddenLeft / drawnWidth, 1 - (boxHeight + hiddenAbove) / drawnHeight],
  };
}

export function advanceLoop(elapsedSeconds: number, frameSeconds: number): number {
  return (elapsedSeconds + Math.min(LONGEST_FRAME_SECONDS, frameSeconds)) % LOOP_SECONDS;
}

export function loopPhase(elapsedSeconds: number): number {
  return (elapsedSeconds / LOOP_SECONDS) * Math.PI * 2;
}

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function pointerInBox(clientX: number, clientY: number, bounds: Bounds): { x: number; y: number } {
  return {
    x: (clientX - bounds.left) / bounds.width,
    y: 1 - (clientY - bounds.top) / bounds.height,
  };
}

export type Artwork = "night" | "day";

export function artworkForTheme(theme: Theme): { artwork: Artwork; starsTwinkle: boolean } {
  return theme === "dark" ? { artwork: "night", starsTwinkle: true } : { artwork: "day", starsTwinkle: false };
}

export function starUniforms(imageWidth: number, imageHeight: number): number[] {
  return STAR_POSITIONS.flatMap(([x, y], index) => [x / imageWidth, 1 - y / imageHeight, 0, FLARE_TIMING_OFFSETS[index]]);
}

export interface SunsetStages {
  golden: number;
  dusk: number;
}

export function easeBetween(start: number, end: number, value: number): number {
  const progress = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return progress * progress * (3 - 2 * progress);
}

export function sunsetStages(scrollProgress: number): SunsetStages {
  return { golden: easeBetween(0.04, 0.55, scrollProgress), dusk: easeBetween(0.48, 1, scrollProgress) };
}
