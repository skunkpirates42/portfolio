import { describe, it, expect } from "vitest";
import {
  LOOP_SECONDS,
  advanceLoop,
  artworkForTheme,
  coverCrop,
  loopPhase,
  pointerInBox,
  starUniforms,
  sunsetStages,
} from "../src/lib/hero-artwork";

describe("coverCrop", () => {
  it("shows the whole artwork when the box has the same shape", () => {
    const crop = coverCrop({ boxWidth: 951, boxHeight: 413.5, imageWidth: 1902, imageHeight: 827, positionX: 0.5, positionY: 0.25 });
    expect(crop.scale[0]).toBeCloseTo(1);
    expect(crop.scale[1]).toBeCloseTo(1);
    expect(crop.offset[0]).toBeCloseTo(0);
    expect(crop.offset[1]).toBeCloseTo(0);
  });

  it("crops the sides of a tall box around the horizontal position", () => {
    const crop = coverCrop({ boxWidth: 400, boxHeight: 827, imageWidth: 1902, imageHeight: 827, positionX: 0.87, positionY: 1 });
    expect(crop.scale[0]).toBeCloseTo(400 / 1902);
    expect(crop.scale[1]).toBeCloseTo(1);
    expect(crop.offset[0]).toBeCloseTo(((1902 - 400) * 0.87) / 1902);
    expect(crop.offset[1]).toBeCloseTo(0);
  });

  it("crops the top and bottom of a wide box, measured from the bottom because the texture is flipped", () => {
    const crop = coverCrop({ boxWidth: 3804, boxHeight: 827, imageWidth: 1902, imageHeight: 827, positionX: 0.5, positionY: 0.25 });
    const drawnHeight = 827 * 2;
    const hiddenAbove = (drawnHeight - 827) * 0.25;
    expect(crop.scale[0]).toBeCloseTo(1);
    expect(crop.scale[1]).toBeCloseTo(0.5);
    expect(crop.offset[1]).toBeCloseTo(1 - (827 + hiddenAbove) / drawnHeight);
  });
});

describe("advanceLoop", () => {
  it("adds the elapsed time", () => {
    expect(advanceLoop(1, 0.016)).toBeCloseTo(1.016);
  });

  it("caps a long pause so the scene does not jump after a background tab", () => {
    expect(advanceLoop(1, 30)).toBeCloseTo(1.05);
  });

  it("wraps at the end of the loop", () => {
    expect(advanceLoop(LOOP_SECONDS - 0.01, 0.03)).toBeCloseTo(0.02);
  });
});

describe("loopPhase", () => {
  it("runs one full turn per loop, so the end matches the start", () => {
    expect(loopPhase(0)).toBe(0);
    expect(loopPhase(LOOP_SECONDS / 2)).toBeCloseTo(Math.PI);
    expect(loopPhase(LOOP_SECONDS)).toBeCloseTo(2 * Math.PI);
  });
});

describe("pointerInBox", () => {
  it("measures from the bottom left, as the shader does", () => {
    const point = pointerInBox(150, 50, { left: 100, top: 0, width: 200, height: 200 });
    expect(point.x).toBeCloseTo(0.25);
    expect(point.y).toBeCloseTo(0.75);
  });
});

describe("artworkForTheme", () => {
  it("uses the night artwork with twinkling stars in dark mode", () => {
    expect(artworkForTheme("dark")).toEqual({ artwork: "night", starsTwinkle: true });
  });

  it("uses the daylight artwork, which has no stars, in light mode", () => {
    expect(artworkForTheme("light")).toEqual({ artwork: "day", starsTwinkle: false });
  });
});

describe("starUniforms", () => {
  it("gives each star its flipped texture position and timing, four values per star", () => {
    const values = starUniforms(1902, 827);
    expect(values).toHaveLength(32);
    expect(values[0]).toBeCloseTo(41.8 / 1902);
    expect(values[1]).toBeCloseTo(1 - 38.3 / 827);
    expect(values[3]).toBeCloseTo(0.4);
  });
});

describe("sunsetStages", () => {
  it("keeps the sky in daylight before the scroll starts", () => {
    expect(sunsetStages(0)).toEqual({ golden: 0, dusk: 0 });
  });

  it("turns golden before dusk begins", () => {
    const { golden, dusk } = sunsetStages(0.45);
    expect(golden).toBeGreaterThan(0.8);
    expect(dusk).toBe(0);
  });

  it("finishes in full dusk", () => {
    expect(sunsetStages(1)).toEqual({ golden: 1, dusk: 1 });
  });
});
