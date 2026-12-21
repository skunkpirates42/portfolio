import ridges from "./hero-ridges.json";
import type { Artwork } from "./hero-artwork";

export function skylineTexture(artwork: Artwork) {
  // Each column of the orbit artwork stores its ridge height in sixteenths of a pixel.
  const heights = atob(ridges[artwork]);
  const profile = new ImageData(heights.length / 2, 1);
  for (let x = 0; x < profile.width; x++) {
    profile.data[x * 4] = heights.charCodeAt(x * 2);
    profile.data[x * 4 + 1] = heights.charCodeAt(x * 2 + 1);
    profile.data[x * 4 + 3] = 255;
  }
  return profile;
}
