export const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position;
  gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAGMENT_SHADER = `
precision highp float;
varying vec2 uv;
uniform sampler2D artwork;
uniform sampler2D contourMask;
uniform float driftStrength;
uniform vec2 coverScale;
uniform vec2 coverOffset;
uniform vec2 pointer;
uniform float pointerActive;
uniform float phase;
uniform vec2 size;
uniform vec4 stars[8];
uniform float flareStrength;

vec2 artworkUvAt(vec2 canvasUv) { return canvasUv * coverScale + coverOffset; }
vec2 starPixelAt(vec4 star) { return (star.xy - coverOffset) / coverScale * size; }

float nearestStarDistance(vec2 pixel) {
  float nearest = 1e4;
  for (int index = 0; index < 8; index++) nearest = min(nearest, length(pixel - starPixelAt(stars[index])));
  return nearest;
}

// each star is (artwork uv, unused, timing offset) and flares once per loop, so the loop stays seamless
vec3 starburstsAt(vec2 pixel) {
  vec3 light = vec3(0.0);
  for (int index = 0; index < 8; index++) {
    vec4 star = stars[index];
    vec2 toStar = pixel - starPixelAt(star);
    float distanceToStar = length(toStar);
    if (distanceToStar > 40.0) continue;
    float flare = pow(max(0.0, sin(phase + star.w)), 3.0) * flareStrength;
    float halo = exp(-distanceToStar / (1.5 + 3.0 * flare));
    float spikes = 0.0;
    for (int arm = 0; arm < 4; arm++) {
      float angle = float(arm) * 0.785398;
      vec2 direction = vec2(cos(angle), sin(angle));
      float along = abs(dot(toStar, direction));
      float across = abs(dot(toStar, vec2(-direction.y, direction.x)));
      float reach = (arm == 0 || arm == 2) ? 14.5 : 9.0;
      spikes += exp(-across * 1.4) * exp(-along / (reach * flare + 0.001));
    }
    light += vec3(0.86, 0.92, 1.0) * flare * (halo * 0.5 + spikes * 0.25);
  }
  return light;
}

void main() {
  vec2 pixel = uv * size;
  // star pixels are also in the contour mask, so stars are held still and only the contour lines move
  float contour = texture2D(contourMask, artworkUvAt(uv)).r * smoothstep(4.0, 10.0, nearestStarDistance(pixel));
  float drift = (sin(pixel.x * 0.0078 + pixel.y * 0.0027 - phase * 4.0) * 2.4 + sin(pixel.x * 0.0034 - pixel.y * 0.004 + phase * 2.0) * 1.5) * driftStrength;
  float pointerDistance = length((uv - pointer) * size);
  float ripple = sin(pointerDistance * 0.045 - phase * 6.0) * exp(-pointerDistance / 110.0) * 3.0 * pointerActive;
  vec2 offset = vec2(drift * 0.35 + ripple * 0.5, drift + ripple) * contour / size;
  vec3 color = texture2D(artwork, artworkUvAt(uv + offset)).rgb;
  gl_FragColor = vec4(color + starburstsAt(pixel), 1.0);
}`;
