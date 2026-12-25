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
uniform float lowestStarPixel;
uniform sampler2D lunarSurface;
uniform sampler2D skyline;
uniform sampler2D pines;
uniform sampler2D leftBank;
uniform float leftBankOpacity;
uniform bool copyOverArtwork;
uniform vec2 artworkSize;
uniform bool daylight;
uniform float setting;
uniform vec2 sunsetStages;
uniform float recession;
uniform float waterlineFromBottom;

// past its edges the artwork continues as its own mirror image, so the view can be wider than the painting
// above it, only a strip shorter than the gap over the highest peak is repeated; the day sky is computed and needs none
const float OPEN_SKY = 0.18;
vec2 artworkUvAt(vec2 canvasUv) {
  vec2 position = canvasUv * coverScale + coverOffset;
  if (!daylight && position.y > 1.0) position.x += 0.37 * floor((position.y - 1.0) / (2.0 * OPEN_SKY) + 0.5);
  position.x = mod(position.x, 2.0);
  if (!daylight && position.y > 1.0) position.y = 1.0 - OPEN_SKY + abs(mod(position.y - 1.0, 2.0 * OPEN_SKY) - OPEN_SKY);
  return vec2(1.0 - abs(1.0 - abs(position.x)), position.y);
}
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

float cloudNoise(vec2 p) {
  float density = 0.0;
  float weight = 0.52;
  for (int octave = 0; octave < 5; octave++) {
    density += turbulence(p) * weight;
    p = mat2(1.72, 1.23, -1.23, 1.72) * p + 17.3;
    weight *= 0.5;
  }
  return density;
}

float cloudBillow(vec2 point, vec2 center, vec2 radius) {
  return 1.0 - length((point - center) / radius);
}

float cloudDensity(vec2 point) {
  float bank = cloudBillow(point, vec2(308.0, 196.0), vec2(290.0, 38.0));
  bank = max(bank, cloudBillow(point, vec2(391.0, 169.0), vec2(92.0, 63.0)));
  bank = max(bank, cloudBillow(point, vec2(265.0, 175.0), vec2(103.0, 45.0)));
  bank = max(bank, cloudBillow(point, vec2(790.0, 112.0), vec2(165.0, 29.0)));
  bank = max(bank, cloudBillow(point, vec2(756.0, 93.0), vec2(81.0, 45.0)));
  bank = max(bank, cloudBillow(point, vec2(1045.0, 178.0), vec2(116.0, 15.0)));
  bank = max(bank, cloudBillow(point, vec2(1790.0, 153.0), vec2(164.0, 36.0)));
  bank = max(bank, cloudBillow(point, vec2(1840.0, 125.0), vec2(75.0, 58.0)));
  if (bank < -0.85) return -1.0;
  return bank * 0.63 + (cloudNoise(point * vec2(0.024, 0.037)) - 0.50) * 1.22;
}

// the top of this sky is the bottom of the CSS sky above it; keep both in step with .lake-sky in LakeScene.astro
vec3 openSunset(float altitude) {
  float low = smoothstep(0.17, 0.36, altitude);
  float horizon = smoothstep(0.32, 0.54, altitude);
  vec3 golden = mix(mix(vec3(0.937, 0.757, 0.773), vec3(0.992, 0.773, 0.659), low), vec3(1.0, 0.808, 0.565), horizon);
  vec3 dusk = mix(mix(vec3(0.612, 0.506, 0.694), vec3(0.784, 0.545, 0.655), low), vec3(0.933, 0.627, 0.549), horizon);
  return mix(golden, dusk, sunsetStages.y);
}

vec3 daylightClouds(vec3 sky, vec2 point, float aboveRidge, float dusk) {
  if (point.y > 280.0 || aboveRidge <= 0.0) return sky;
  vec2 source = point - vec2(sin(cloudPhase) * 21.0, 0.0);
  float density = cloudDensity(source);
  if (density < -0.13) return sky;
  float towardSun = sign(1410.0 - point.x);
  float sunward = cloudDensity(source + vec2(towardSun * 10.0, mix(-6.0, 4.0, dusk)));
  float light = smoothstep(-0.25, 0.28, density - sunward);
  vec3 shade = mix(mix(vec3(0.62, 0.73, 0.87), vec3(0.86, 0.65, 0.72), sunsetStages.x), vec3(0.52, 0.40, 0.60), sunsetStages.y);
  vec3 highlights = mix(mix(vec3(1.0, 0.99, 0.96), vec3(1.0, 0.87, 0.78), sunsetStages.x), vec3(0.98, 0.68, 0.62), sunsetStages.y);
  float opacity = smoothstep(-0.13, 0.46, density) * smoothstep(2.0, 28.0, aboveRidge);
  return mix(sky, mix(shade, highlights, light), opacity * (0.94 - dusk * 0.39));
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
  float radius = (daylight ? 198.0 : 191.0) * recession;
  vec2 center = mix(start, vec2(1310.0, 434.0 + radius), setting);
  vec2 disc = (point - center) / radius;
  float edge = length(point - center) - radius;
  float softness = max(0.5, coverScale.y * artworkSize.y / size.y * 0.55);
  float halo = exp(-max(edge, 0.0) / (29.0 * recession)) * (1.0 - smoothstep(65.0, 96.0, edge / recession));
  halo *= 1.0 - smoothstep(0.78, 0.99, setting);
  vec3 glow = daylight ? vec3(1.0, 0.71, 0.32) : vec3(0.48, 0.72, 0.93);
  sky = mix(sky, glow, halo * 0.38);
  if (edge > softness) return sky;
  vec2 lunarUv = (vec2(649.0, 592.0) + disc * 458.0) / vec2(1312.0, 1199.0);
  vec3 body = daylight ? solarSurface(disc) : texture2D(lunarSurface, vec2(lunarUv.x, 1.0 - lunarUv.y)).rgb;
  return mix(body, sky, smoothstep(-softness, softness, edge));
}

float waveSlope(vec2 water) {
  vec2 time = vec2(cos(phase * 2.0), sin(phase * 2.0));
  return turbulence(water * vec2(0.034, 0.35) + time * 0.63)
       + 0.42 * turbulence(water * vec2(0.11, 0.89) - time)
       + 0.22 * turbulence(water * vec2(0.009, 0.19) + time.yx) - 0.82;
}

// skyUv is sceneUv before leftRidgeUv bends the terrain, so the sun and moon stay round
vec3 landscape(vec2 sceneUv, vec2 skyUv, float reflectionFade) {
  vec2 artUv = artworkUvAt(sceneUv);
  vec2 point = vec2(artUv.x, 1.0 - artUv.y) * artworkSize;
  float aboveRidge = ridgeHeight(point.x) - point.y;
  float corridor = smoothstep(1020.0, 1040.0, point.x) * (1.0 - smoothstep(1710.0, 1730.0, point.x));
  vec2 pixel = sceneUv * size;
  // star pixels are also in the contour mask, so stars are held still and only the contour lines move
  float contour = texture2D(contourMask, artUv).r;
  float starDistance = 1e4;
  if (pixel.y >= lowestStarPixel - 40.0 && (!daylight || contour > 0.0)) {
    starDistance = nearestStarDistance(pixel);
    contour *= smoothstep(4.0, 10.0, starDistance);
  }
  float drift = (sin(pixel.x * 0.0078 + pixel.y * 0.0027 - phase * 4.0) * 2.4 + sin(pixel.x * 0.0034 - pixel.y * 0.004 + phase * 2.0) * 1.5) * driftStrength;
  float pointerDistance = length((uv - pointer) * size);
  float ripple = sin(pointerDistance * 0.045 - phase * 6.0) * exp(-pointerDistance / 110.0) * 3.0 * pointerActive;
  vec2 offset = vec2(drift * 0.35 + ripple * 0.5, drift + ripple) * contour / size;

  float motion = mix(1.0, smoothstep(1.0, 10.0, -aboveRidge), corridor);
  vec3 color = texture2D(artwork, artworkUvAt(sceneUv + offset * motion)).rgb;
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
    float altitude = point.y / artworkSize.y;
    if (!copyOverArtwork) clearSky = mix(vec3(0.741, 0.867, 0.969), vec3(0.925, 0.957, 0.988), smoothstep(0.17, 0.6, altitude));
    vec3 afternoon = vec3(0.11, -0.01, 0.01) * sunsetStages.x * (1.0 - sunsetStages.x) * 4.0;
    vec3 sky = mix(clearSky, openSunset(altitude), sunsetStages.x) + afternoon * smoothstep(0.2, 0.5, altitude);
    color = mix(color, daylightClouds(sky, point, aboveRidge, dusk), blueSky);
    color = mix(color, vec3(dot(color, vec3(0.3, 0.6, 0.1))), warmInk * (0.56 + 0.36 * dusk - 0.39 * grazingLight));
    color *= mix(vec3(1.0), vec3(0.44, 0.49, 0.67), mix(shadow, 0.0, blueSky));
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
  float skyX = skyUv.x * coverScale.x + coverOffset.x;
  vec2 skyPoint = vec2(1.0 - abs(1.0 - abs(skyX)), 1.0 - skyUv.y * coverScale.y - coverOffset.y) * artworkSize;
  float widening = max(0.0, recession - 1.0);
  float skyLeft = 1020.0 - 330.0 * widening;
  float skyRight = 1710.0 + 200.0 * widening;
  float skyCorridor = smoothstep(skyLeft, skyLeft + 20.0, skyPoint.x) * (1.0 - smoothstep(skyRight, skyRight + 20.0, skyPoint.x));
  float skyCoverage = skyCorridor * smoothstep(-0.45, 0.65, aboveRidge);
  if (skyCoverage > 0.0) color = mix(color, skyColor(color, skyPoint), skyCoverage);
  if (!daylight && starDistance <= 40.0) color += starburstsAt(pixel);
  if (copyOverArtwork) {
    float lowSunHaze = daylight ? sunsetStages.x : 0.6;
    float distantHaze = (1.0 - smoothstep(0.24 + 0.16 * lowSunHaze, 0.64, sceneUv.x)) * smoothstep(-1.0, 1.0, -aboveRidge);
    vec3 horizon = daylight ? mix(vec3(0.925, 0.957, 0.988), openSunset(0.42), sunsetStages.x) : vec3(0.012, 0.03, 0.065);
    float valleyMist = smoothstep(450.0, 525.0, point.y) * lowSunHaze;
    float haze = mix(0.3 + 0.12 * lowSunHaze + 0.36 * valleyMist, 0.88, reflectionFade);
    color = mix(color, horizon, distantHaze * haze);
  }
  return color;
}

float sway(float x, float height) {
  float wind = sin(phase * 2.0 + x * 0.031) * 2.3 + sin(phase * 3.0 + x * 0.081);
  vec2 delta = (uv - pointer) * size;
  float brush = pointerActive * exp(-dot(delta, delta) / 9500.0) * delta.x * 0.09;
  return (wind * 0.17 + brush) * smoothstep(8.0, 66.0, height);
}


vec3 pineStrip(vec3 lake, float across, float water, float wave, float scale, float x) {
  if (across < 0.0 || across > 1.0 || abs(water) > scale) return lake;
  float ripple = wave * smoothstep(0.0, 32.0, water);
  float height = abs(water) + max(0.0, water) * 0.28 + ripple * 14.0;
  float bend = sway(x, height) + ripple * 6.0;
  vec2 samplePoint = vec2(across + bend / 400.0, height / scale + 0.012);
  if (samplePoint.y > 1.0 || across < 0.0) return lake;
  vec4 trees = texture2D(pines, samplePoint);
  float light = dot(trees.rgb, vec3(0.3, 0.6, 0.1));
  vec3 foliage = daylight ? mix(trees.rgb, vec3(0.04, 0.12, 0.18) + light * 0.8, 0.55)
                          : vec3(0.004, 0.023, 0.045) + light * vec3(0.23, 0.45, 0.62);
  foliage *= 1.0 - setting * 0.51;
  float opacity = smoothstep(0.04, 0.84, trees.a);
  if (water > 0.0) opacity *= 0.89 * exp(-water * 0.012);
  return mix(lake, foliage, opacity);
}


vec3 distantForest(vec3 color, float x, float depth, float wave) {
  float height = abs(depth) + max(depth, 0.0) * 0.45;
  if (height > 48.0) return color;
  float position = x + sway(x, height) + wave * smoothstep(0.0, 10.0, depth) * 4.0;
  float hills = turbulence(vec2(position * 0.014, 7.0));
  float crown = turbulence(vec2(position * 0.48, 1.0));
  float canopy = 4.0 + 10.0 * hills + crown * (3.0 + grain(vec2(floor(position / 3.3), 4.0)) * 7.0);
  vec3 ink = daylight ? vec3(0.17, 0.32, 0.40) : vec3(0.022, 0.084, 0.136);
  ink *= (0.8 + hills * 0.46) * (1.0 - setting * 0.52);
  return mix(color, ink, smoothstep(-1.0, 1.0, canopy - height) * (depth > 0.0 ? 0.72 : 1.0));
}

// (left, width, height, bottom below shore) of the painted left bank, in artwork pixels
vec4 leftBankFrame() { return copyOverArtwork ? vec4(-20.0, 1210.0, 145.0, 85.0) : vec4(0.0, 1300.0, 162.0, 12.0); }

float leftShoreDepth(float x) {
  return copyOverArtwork ? 0.06 * max(0.0, 1190.0 - x) : 0.0;
}

vec4 leftBankAt(float x, float belowShore) {
  vec4 frame = leftBankFrame();
  vec2 position = vec2((x - frame.x) / frame.y, (frame.w - belowShore) / frame.z);
  if (position.x < 0.0 || position.x > 1.0 || position.y < 0.0 || position.y > 1.0) return vec4(0.0);
  vec4 trees = texture2D(leftBank, position, -0.8);
  float brightness = dot(trees.rgb, vec3(0.3, 0.6, 0.1)) / max(trees.a, 0.001);
  trees.rgb *= mix(0.5, 1.05, smoothstep(0.06, 0.46, brightness));
  float light = dot(trees.rgb, vec3(0.3, 0.6, 0.1));
  vec3 foliage = daylight ? mix(trees.rgb, vec3(0.04, 0.12, 0.18) * trees.a + light * 0.8, 0.45)
                          : vec3(0.004, 0.023, 0.045) * trees.a + light * vec3(0.23, 0.45, 0.62);
  foliage *= 1.0 - setting * 0.51;
  return vec4(foliage, trees.a) * leftBankOpacity;
}

vec3 leftForest(vec3 scene, float x, float depth, float wave) {
  float waterline = copyOverArtwork ? depth : depth - 9.0;
  float edge = depth - waterline + leftShoreDepth(x);
  if (waterline > -1.0) {
    float ripple = wave * smoothstep(0.0, 32.0, waterline);
    float height = (copyOverArtwork ? 3.0 : 13.0) + waterline * 1.28 + ripple * 14.0;
    vec4 reflected = leftBankAt(x + sway(x, height) + ripple * 7.0, edge - height);
    scene = mix(scene, reflected.rgb / max(reflected.a, 0.001), reflected.a * 0.95 * exp(-max(waterline, 0.0) * 0.005));
  }
  vec4 bank = leftBankAt(x + sway(x, max(0.0, -waterline)), edge + waterline);
  if (!copyOverArtwork) bank *= 1.0 - smoothstep(-0.5, 0.5, waterline);
  return scene * (1.0 - bank.a) + bank.rgb;
}

vec3 woodedBank(vec3 lake, float x, float depth, float wave) {
  float forestStart = copyOverArtwork ? 1120.0 : 1080.0;
  lake = mix(lake, distantForest(lake, x, depth, wave), smoothstep(forestStart - 60.0, forestStart, x));
  float waterline = depth - 9.0;
  float understory = smoothstep(1510.0, 1900.0, x);
  float cover = understory * (47.0 + 12.0 * turbulence(vec2(x * 0.1, 1.0)));
  vec3 shade = daylight ? vec3(0.08, 0.17, 0.19) : vec3(0.009, 0.033, 0.058);
  vec3 forest = mix(lake, shade * (1.0 - setting * 0.5), smoothstep(-1.0, 1.0, cover - abs(waterline)) * understory);
  return pineStrip(forest, (1920.0 - x) / 470.0, waterline, wave, 112.0, x);
}

vec2 leftRidgeUv(vec2 sceneUv, float shore) {
  vec2 source = artworkUvAt(sceneUv);
  float x = source.x * artworkSize.x;
  float rise = smoothstep(530.0, 967.0, x) * (1.0 - smoothstep(972.0, 1200.0, x));
  float elevation = 1.0 - source.y;
  float slope = smoothstep(0.26, 0.41, elevation) * (1.0 - smoothstep(0.51, 0.99, elevation));
  float farPeaks = (1.0 - smoothstep(480.0, 800.0, x)) * smoothstep(0.24, 0.44, elevation);
  vec2 followShore = vec2(0.0, shore - 587.0) * farPeaks;
  return sceneUv + (vec2(54.0, -40.0) * rise * slope + followShore) / (artworkSize * coverScale);
}

void main() {
  vec2 original = artworkUvAt(uv);
  float x = original.x * artworkSize.x;
  float artworkY = (1.0 - original.y) * artworkSize.y;
  float shore = max(518.0, (1.0 - coverOffset.y - waterlineFromBottom * coverScale.y) * artworkSize.y);
  float distanceToWater = shore - artworkY;
  float depthInLake = max(0.0, -distanceToWater);
  float bankDistance = artworkY - shore - leftShoreDepth(x);
  bool inWater = bankDistance > 0.0;
  float wave = 0.0;
  float reflectionFade = 0.0;
  vec2 sceneUv = uv;
  if (inWater) {
    wave = waveSlope(vec2(x, depthInLake));
    float wake = length((uv - pointer) * size);
    wave += pointerActive * sin(wake * 0.16 - phase * 8.0) * exp(-wake / 105.0) * 0.38;
    float chop = smoothstep(0.0, 145.0, depthInLake);
    float reflectedHeight = shore - 170.0;
    float rippleReach = 1.0;
    if (copyOverArtwork) {
      float farPeaks = 1.0 - smoothstep(420.0, 900.0, x);
      reflectedHeight = mix(reflectedHeight, 178.0, farPeaks);
      reflectionFade = 0.15 * farPeaks;
      rippleReach = 1.0 - 0.5 * farPeaks;
    }
    float reflection = depthInLake * reflectedHeight / (artworkSize.y * (1.0 - coverOffset.y) - shore);
    sceneUv.y += (depthInLake + reflection + wave * rippleReach * (4.0 + 16.0 * chop)) / (artworkSize.y * coverScale.y);
    sceneUv.x += wave * rippleReach * 10.0 * chop / (artworkSize.x * coverScale.x);
  }
  vec3 color = landscape(leftRidgeUv(sceneUv, shore), sceneUv, reflectionFade);
  if (inWater) {
    vec3 tint = daylight ? vec3(0.015, 0.39, 0.43) : vec3(0.005, 0.15, 0.22);
    float sparkle = smoothstep(0.46, 0.66, wave);
    float path = (x - mix(1405.0, 1310.0, setting)) / (52.0 + depthInLake * 0.25);
    vec3 shine = daylight ? vec3(1.0, 0.75, 0.34) : vec3(0.63, 0.88, 1.0);
    color = mix(color, tint * (1.0 - setting * 0.64), 0.29 + wave * 0.13);
    color += shine * exp(-path * path) * (0.11 + sparkle) * (1.0 - smoothstep(0.35, 0.95, setting));
    color += tint * (wave * 0.17 + 0.4 * exp(-depthInLake * 0.6));
  }
  if (abs(bankDistance) < 122.0) color = woodedBank(color, x, bankDistance, wave);
  if (x < 1310.0) color = leftForest(color, x, bankDistance, wave);
  gl_FragColor = vec4(color, 1.0);
}`;
