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
uniform float cloudPhase;
uniform vec2 size;
uniform vec4 stars[8];
uniform float flareStrength;
uniform sampler2D lunarSurface;
uniform sampler2D skyline;
uniform vec2 artworkSize;
uniform bool daylight;
uniform float setting;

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

float ridgeHeight(float x) {
  vec2 encodedHeight = texture2D(skyline, vec2(x / artworkSize.x, 0.5)).rg;
  return dot(encodedHeight, vec2(256.0, 1.0)) * 255.0 / 16.0;
}

vec3 daylightClouds(vec3 sky, vec2 point, float aboveRidge, float dusk) {
  if (point.y > 260.0 || aboveRidge <= 0.0) return sky;
  float drift = point.x < 550.0 ? 24.0 : 16.0;
  float travel = sin(cloudPhase) * drift * smoothstep(2.0, 42.0, aboveRidge);
  vec2 source = vec2((point.x - travel) / artworkSize.x, 1.0 - point.y / artworkSize.y);
  // Sample the same row in clear sky to isolate the original cloud stripes.
  float clearRed = texture2D(artwork, vec2(0.56, source.y)).r;
  float cloudRed = texture2D(artwork, source).r;
  float density = clamp((cloudRed - clearRed - 0.018) / (1.0 - clearRed), 0.0, 1.0);
  float coverage = density * smoothstep(1.0, 5.0, aboveRidge);
  vec3 cloud = mix(vec3(1.0), vec3(1.0, 0.73, 0.61), dusk);
  return mix(sky, cloud, coverage * (1.0 - dusk * 0.75));
}

float grain(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float turbulence(vec2 p) {
  vec2 cell = floor(p);
  vec2 blend = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  return mix(mix(grain(cell), grain(cell + vec2(1, 0)), blend.x),
             mix(grain(cell + vec2(0, 1)), grain(cell + vec2(1, 1)), blend.x), blend.y);
}

vec3 solarSurface(vec2 disc) {
  float facing = sqrt(max(0.0, 1.0 - dot(disc, disc)));
  vec2 surface = disc / (1.0 + facing);
  float convection = turbulence(surface * 18.0);
  float cells = turbulence(surface * 92.0 + convection * 3.0);
  float granules = turbulence(surface * 220.0);
  float intensity = 0.67 * facing + 0.13 * convection + 0.12 * cells + 0.08 * granules;
  vec3 color = mix(vec3(1.0, 0.39, 0.075), vec3(1.0, 0.88, 0.42), intensity);
  float spots = smoothstep(0.83, 0.98, convection * 0.55 + cells * 0.45);
  return color * (0.96 + granules * 0.06 - 0.45 * spots);
}

vec3 skyColor(vec3 sky, vec2 point) {
  vec2 start = daylight ? vec2(1410.0, 330.0) : vec2(1403.0, 324.0);
  float radius = daylight ? 198.0 : 191.0;
  vec2 center = mix(start, vec2(1310.0, 434.0 + radius), setting);
  vec2 disc = (point - center) / radius;
  float edge = length(point - center) - radius;
  float softness = max(0.5, coverScale.y * artworkSize.y / size.y * 0.55);
  float halo = exp(-max(edge, 0.0) / 29.0) * (1.0 - smoothstep(65.0, 96.0, edge));
  halo *= 1.0 - smoothstep(0.78, 0.99, setting);
  vec3 glow = daylight ? vec3(1.0, 0.71, 0.32) : vec3(0.48, 0.72, 0.93);
  sky = mix(sky, glow, halo * 0.38);
  if (edge > softness) return sky;
  vec2 lunarUv = (vec2(649.0, 592.0) + disc * 458.0) / vec2(1312.0, 1199.0);
  vec3 body = daylight ? solarSurface(disc) : texture2D(lunarSurface, vec2(lunarUv.x, 1.0 - lunarUv.y)).rgb;
  return mix(body, sky, smoothstep(-softness, softness, edge));
}

void main() {
  vec2 artUv = artworkUvAt(uv);
  vec2 point = vec2(artUv.x, 1.0 - artUv.y) * artworkSize;
  float aboveRidge = ridgeHeight(point.x) - point.y;
  float corridor = smoothstep(1020.0, 1040.0, point.x) * (1.0 - smoothstep(1710.0, 1730.0, point.x));
  vec2 pixel = uv * size;
  // star pixels are also in the contour mask, so stars are held still and only the contour lines move
  float contour = texture2D(contourMask, artworkUvAt(uv)).r * smoothstep(4.0, 10.0, nearestStarDistance(pixel));
  float drift = (sin(pixel.x * 0.0078 + pixel.y * 0.0027 - phase * 4.0) * 2.4 + sin(pixel.x * 0.0034 - pixel.y * 0.004 + phase * 2.0) * 1.5) * driftStrength;
  float pointerDistance = length((uv - pointer) * size);
  float ripple = sin(pointerDistance * 0.045 - phase * 6.0) * exp(-pointerDistance / 110.0) * 3.0 * pointerActive;
  vec2 offset = vec2(drift * 0.35 + ripple * 0.5, drift + ripple) * contour / size;

  float motion = mix(1.0, smoothstep(1.0, 10.0, -aboveRidge), corridor);
  vec3 color = texture2D(artwork, artworkUvAt(uv + offset * motion)).rgb;
  float twilightEnd = smoothstep(0.89, 1.0, setting);
  float dusk = smoothstep(0.08, 1.0, setting);
  vec2 toSaddle = (point - vec2(1310.0, 431.0)) / vec2(270.0, 135.0);
  float afterglow = exp(-dot(toSaddle, toSaddle));
  float ridgeLight = exp(-abs(aboveRidge) / 12.0) * afterglow;
  float depth = smoothstep(0.0, 205.0, -aboveRidge);
  float exposed = exp(-abs(aboveRidge) / 42.0);
  float distanceFromLight = (point.x - mix(1405.0, 1310.0, setting)) / 245.0;
  float grazingLight = exp(-distanceFromLight * distanceFromLight) * exposed;
  float elevation = clamp((550.0 - point.y) / 360.0, 0.0, 1.0);
  float shadow = smoothstep(0.04 + elevation * 0.59, 0.58 + elevation * 0.42, setting);
  float alpineEdge = exp(-abs(aboveRidge) / 20.0) * smoothstep(0.5, 0.94, elevation);
  float lastLight = alpineEdge * smoothstep(0.4, 0.82, setting) * (1.0 - smoothstep(0.94, 1.0, setting));
  float warmInk = smoothstep(0.08, 0.32, color.r - color.b);
  if (daylight) {
    float sunset = smoothstep(0.08, 0.52, point.y / artworkSize.y);
    float blueSky = smoothstep(-0.5, 1.5, aboveRidge);
    vec3 twilight = mix(vec3(0.15, 0.27, 0.54), vec3(1.0, 0.57, 0.32), sunset);
    twilight = mix(twilight, vec3(1.0, 0.84, 0.51), afterglow * (0.86 - 0.64 * twilightEnd));
    twilight = mix(twilight, mix(vec3(0.075, 0.12, 0.29), vec3(0.65, 0.36, 0.50), sunset), twilightEnd * 0.67);
    vec3 haze = mix(vec3(1.0, 0.85, 0.68), twilight, dusk);
    color = mix(color, haze, (1.0 - blueSky) * (1.0 - depth) * (0.09 + 0.18 * grazingLight));
    vec3 clearSky = mix(vec3(0.39, 0.65, 0.88), vec3(0.91, 0.95, 0.99), smoothstep(-0.12, 0.8, point.y / artworkSize.y));
    vec3 sky = mix(clearSky, twilight, dusk * 0.86);
    color = mix(color, daylightClouds(sky, point, aboveRidge, dusk), blueSky);
    color = mix(color, vec3(dot(color, vec3(0.3, 0.6, 0.1))), warmInk * (0.56 + 0.36 * dusk - 0.39 * grazingLight));
    color *= mix(vec3(1.0), vec3(0.44, 0.49, 0.67), mix(shadow, dusk * 0.28, blueSky));
    color = mix(color, vec3(1.0, 0.61, 0.36), ridgeLight * 0.58 * dusk * (1.0 - twilightEnd) * (1.0 - blueSky));
  } else {
    float highlight = smoothstep(0.03, 0.63, color.g);
    float dimming = shadow * (1.0 - ridgeLight * (1.0 - smoothstep(0.87, 1.0, setting)));
    color *= mix(vec3(1.0), vec3(0.29, 0.40, 0.56), dimming * (0.38 + 0.62 * highlight));
    vec3 mist = vec3(0.23, 0.36, 0.53) * (1.0 - 0.47 * dusk);
    float haze = (0.17 + 0.27 * grazingLight) * (1.0 - depth);
    color = mix(color, mist, haze * smoothstep(0.0, 4.0, -aboveRidge));
    color += vec3(0.06, 0.11, 0.18) * afterglow * smoothstep(0.0, 1.5, aboveRidge) * dusk * (1.0 - smoothstep(0.90, 1.0, setting));
  }
  float litCrest = lastLight * smoothstep(0.0, 1.0, -aboveRidge) * smoothstep(0.12, 0.74, color.g);
  color = mix(color, daylight ? vec3(1.0, 0.66, 0.35) : vec3(0.79, 0.88, 1.0), litCrest * 0.95);
  color *= 1.0 - 0.18 * twilightEnd * smoothstep(0.0, 120.0, -aboveRidge);
  float skyCoverage = corridor * smoothstep(-0.45, 0.65, aboveRidge);
  if (skyCoverage > 0.0) color = mix(color, skyColor(color, point), skyCoverage);
  gl_FragColor = vec4(color + starburstsAt(pixel), 1.0);
}`;
