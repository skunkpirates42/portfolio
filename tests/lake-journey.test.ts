import { describe, expect, it } from "vitest";
import { type JourneyView, journeyAt, mooredAt } from "../src/lib/canoe-journey";
import { ARTWORK_HEIGHT, ARTWORK_WIDTH, frameLake, type LakeFrame, type LakeView, paintingHeight } from "../src/lib/lake-framing";

const desktop: LakeView = { width: 1440, height: 843, introBottom: 470, journeyProgress: 0, screensRemaining: 8 };
const phone: LakeView = { width: 390, height: 787, introBottom: 410, journeyProgress: 0, screensRemaining: 9 };
const shortPhone: LakeView = { ...phone, height: 607, introBottom: 395 };

const screenX = ({ scale, offset }: LakeFrame, { width }: LakeView, artworkX: number) => ((artworkX / ARTWORK_WIDTH - offset[0]) / scale[0]) * width;
const screenY = ({ scale, offset }: LakeFrame, { height }: LakeView, artworkY: number) => (1 - (1 - artworkY / ARTWORK_HEIGHT - offset[1]) / scale[1]) * height;
const SUN_TOP = 132;
const SUN_CENTER_X = 0.74 * ARTWORK_WIDTH;

describe("frameLake", () => {
  it.each([["desktop", desktop], ["phone", phone]])("shows more of the scene as the canoe leaves the far shore on %s", (_, view) => {
    const start = frameLake(view);
    const end = frameLake({ ...view, journeyProgress: 1 });
    expect(end.scale[0]).toBeGreaterThan(start.scale[0] * 1.25);
    expect(end.scale[1]).toBeGreaterThan(start.scale[1] * 1.25);
  });

  it.each([["desktop", desktop], ["phone", phone]])("keeps the sun and the waterline in place while the scene recedes on %s", (_, view) => {
    const start = frameLake(view);
    const later = { ...view, journeyProgress: 0.7 };
    const end = frameLake(later);
    expect(screenX(end, later, SUN_CENTER_X)).toBeCloseTo(screenX(start, view, SUN_CENTER_X));
    expect(end.waterline).toBeCloseTo(start.waterline);
  });

  it("keeps the sun below the intro on a phone", () => {
    expect(screenY(frameLake(phone), phone, SUN_TOP)).toBeGreaterThan(phone.introBottom);
  });

  it("lets the sun reach no further than the bottom of the links on a short phone", () => {
    expect(screenY(frameLake(shortPhone), shortPhone, SUN_TOP)).toBeGreaterThan(shortPhone.introBottom - 20);
  });

  it("raises the water on a phone only as the canoe reaches the dock", () => {
    expect(frameLake({ ...phone, screensRemaining: 1 }).waterline).toBeCloseTo(0.17);
    expect(frameLake({ ...phone, screensRemaining: 0 }).waterline).toBeCloseTo(0.29);
  });

  it("measures where the painting ends and open sky begins", () => {
    const frame = frameLake(phone);
    expect(phone.height - paintingHeight(frame, phone.height)).toBeCloseTo(screenY(frame, phone, 0));
  });
});

describe("journeyAt", () => {
  const onDesktop: JourneyView = { width: 1440, height: 900, scroll: 0, scrollLimit: 7000, textRight: 900, waterHeight: 244, dock: { left: 920, top: 7300 }, headingBack: 0 };
  const onPhone: JourneyView = { width: 390, height: 664, scroll: 2500, scrollLimit: 7500, textRight: 366, waterHeight: 103, dock: { left: -10, top: 5300 }, headingBack: 0 };
  const facesAway = (yaw: number) => Math.cos(yaw) < 0;

  it("starts with the canoe facing the sunset, then turns it toward the reader", () => {
    expect(facesAway(journeyAt(onDesktop).placement.yaw)).toBe(true);
    expect(facesAway(journeyAt({ ...onDesktop, scroll: 1500 }).placement.yaw)).toBe(false);
  });

  it("turns the canoe around when the reader heads back up", () => {
    expect(facesAway(journeyAt({ ...onDesktop, scroll: 3000, headingBack: 1 }).placement.yaw)).toBe(true);
  });

  it("brings the canoe closer, beside the text", () => {
    const early = journeyAt({ ...onDesktop, scroll: 1000 }).placement;
    const late = journeyAt({ ...onDesktop, scroll: 6000 }).placement;
    expect(late.scale).toBeGreaterThan(early.scale * 1.5);
    expect(Math.min(early.x, late.x)).toBeGreaterThan(onDesktop.textRight);
  });

  it.each([0, 800, 2500, 6000])("keeps the canoe on the water when a phone's address bar hides (scroll %i)", (scroll) => {
    const barShown = { ...onPhone, scroll };
    const barHidden = { ...barShown, height: onPhone.height + 56 };
    for (const view of [barShown, barHidden]) {
      const { y } = journeyAt(view).placement;
      expect(y).toBeGreaterThan(view.height - view.waterHeight);
      expect(y).toBeLessThan(view.height);
    }
  });

  it("ends moored at the dock", () => {
    const atEnd = { ...onDesktop, scroll: onDesktop.scrollLimit, dock: { left: 920, top: 420 } };
    const { placement, docking } = journeyAt(atEnd);
    expect(docking).toBe(1);
    expect(placement).toEqual(mooredAt(atEnd.dock, atEnd.width));
  });
});
