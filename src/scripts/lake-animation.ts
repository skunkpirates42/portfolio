import { isTheme, oppositeTheme, type Theme } from "../lib/theme";
import { advanceLoop, artworkForTheme, loopPhase, pointerInBox, starUniforms, sunsetStages, type Artwork } from "../lib/hero-artwork";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "../lib/hero-shader";
import { skylineTexture } from "../lib/hero-skyline";
import { ARTWORK_HEIGHT, ARTWORK_WIDTH, frameLake, isNarrow, type LakeFrame, paintingHeight } from "../lib/lake-framing";
import { onMotionPreferenceChange, reducedMotion } from "../lib/motion-preference";

const IDLE_FRAME_MS = 1000 / 30;
const INTERACTION_HOLD_MS = 220;
const CLOUD_LOOP_SECONDS = 48;
const BREATHING_STRENGTH = 0.6;
const LARGEST_PIXEL_RATIO = 1.5;
const LEFT_BANK_FADE_MS = 600;
const UNNOTICEABLE_DELAY_MS = 150;

interface LakeElements {
  scene: HTMLElement;
  canvas: HTMLCanvasElement;
  artworks: Record<Artwork, HTMLImageElement>;
  contourMaskUrl: string;
}

function findLakeElements(): LakeElements | null {
  const scene = document.querySelector<HTMLElement>("[data-lake]");
  const canvas = scene?.querySelector<HTMLCanvasElement>("[data-lake-canvas]");
  const night = scene?.querySelector<HTMLImageElement>('[data-lake-artwork="night"]');
  const day = scene?.querySelector<HTMLImageElement>('[data-lake-artwork="day"]');
  const contourMaskUrl = canvas?.dataset.contourMask;
  if (!scene || !canvas || !night || !day || !contourMaskUrl) return null;
  return { scene, canvas, artworks: { night, day }, contourMaskUrl };
}

function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return isTheme(theme) ? theme : "light";
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function compileProgram(gl: WebGLRenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader failed");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
  gl.useProgram(program);
  return program;
}

function drawFullCanvasQuad(gl: WebGLRenderingContext, program: WebGLProgram) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
}

function uploadTexture(gl: WebGLRenderingContext, unit: number, source: TexImageSource) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  return texture;
}

function uploadMinifiedTexture(gl: WebGLRenderingContext, unit: number, source: TexImageSource) {
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const texture = uploadTexture(gl, unit, source);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}

function createRenderer(scene: HTMLElement, canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!context) throw new Error("WebGL unavailable");
  const gl = context;
  const program = compileProgram(gl);
  drawFullCanvasQuad(gl, program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.uniform2f(uniform("artworkSize"), ARTWORK_WIDTH, ARTWORK_HEIGHT);
  const stars = starUniforms(ARTWORK_WIDTH, ARTWORK_HEIGHT);
  gl.uniform4fv(uniform("stars"), stars);
  const lowestStar = Math.min(...stars.filter((_, index) => index % 4 === 1));
  for (const [unit, name] of ["artwork", "contourMask", "lunarSurface", "skyline", "pines", "leftBank"].entries()) {
    gl.uniform1i(uniform(name), unit);
  }
  const empty = new ImageData(1, 1);
  uploadTexture(gl, 1, empty);
  uploadTexture(gl, 2, empty);
  uploadTexture(gl, 4, empty);
  uploadTexture(gl, 5, empty);
  loadImage("/images/hero/pines.webp").then(image => {
    uploadTexture(gl, 4, image);
  }).catch(() => {});
  const requestedBanks = new Set<string>();
  let shownBank = "";
  let leftBankArrival = Infinity;
  let sceneShownAt = Infinity;

  function hasCopyOverArtwork() {
    return !isNarrow(canvas.clientWidth);
  }

  function showLeftBankForLayout() {
    showLeftBank(hasCopyOverArtwork() ? "/images/hero/forest-bank.webp" : "/images/hero/forest-strip.webp");
  }

  function showLeftBank(url: string) {
    if (url !== shownBank) leftBankArrival = banks.has(url) ? -Infinity : Infinity;
    shownBank = url;
    if (requestedBanks.has(url)) {
      const texture = banks.get(url);
      if (texture) bindLeftBank(texture);
      return;
    }
    requestedBanks.add(url);
    loadImage(url).then((image) => {
      const texture = uploadMinifiedTexture(gl, 5, image)!;
      banks.set(url, texture);
      if (shownBank === url) fadeInLeftBank();
      else showLeftBank(shownBank);
    }).catch(() => requestedBanks.delete(url));
  }

  function fadeInLeftBank() {
    const now = performance.now();
    const arrivedLate = now - sceneShownAt > UNNOTICEABLE_DELAY_MS;
    leftBankArrival = arrivedLate ? now : -Infinity;
    drawUntilLeftBankIsOpaque();
  }

  function drawUntilLeftBankIsOpaque() {
    if (!motionReady) redraw();
    if (leftBankOpacity() < 1) requestAnimationFrame(drawUntilLeftBankIsOpaque);
  }

  function leftBankOpacity() {
    return Math.max(0, Math.min(1, (performance.now() - leftBankArrival) / LEFT_BANK_FADE_MS));
  }

  function bindLeftBank(texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  const banks = new Map<string, WebGLTexture>();
  const backgrounds = new Map<Artwork, WebGLTexture>();
  const skylines = new Map<Artwork, WebGLTexture>();
  const pointer = { x: 0, y: 0, active: false };
  let scrollProgress = 0;
  let introBottom = 0;
  let elapsed = 0;
  let cloudSeconds = 0;
  let previous = performance.now();
  let motionReady = false;
  let active = false;
  let frame = 0;
  let interactiveUntil = 0;
  let nextIdleFrame = 0;

  function prioritizeInteraction() {
    interactiveUntil = performance.now() + INTERACTION_HOLD_MS;
  }

  const intro = document.querySelector("[data-intro]")!;
  const progressAtScroll = () => (reducedMotion.matches ? 0 : Math.min(1, scrollY / scrollLimit()));

  function scrollLimit() {
    return Math.max(1, document.documentElement.scrollHeight - innerHeight);
  }

  function matchScreen() {
    const pixelRatio = Math.min(devicePixelRatio, LARGEST_PIXEL_RATIO);
    canvas.width = Math.round(canvas.clientWidth * pixelRatio);
    canvas.height = Math.round(canvas.clientHeight * pixelRatio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1i(uniform("copyOverArtwork"), hasCopyOverArtwork() ? 1 : 0);
    gl.uniform2f(uniform("size"), canvas.clientWidth, canvas.clientHeight);
    showLeftBankForLayout();
    introBottom = intro.getBoundingClientRect().bottom + scrollY - canvas.getBoundingClientRect().top;
    const atStart = frameAt(0, Infinity);
    scene.style.setProperty("--painting-height-at-start", `${paintingHeight(atStart, canvas.clientHeight).toFixed(1)}px`);
    frameScene();
  }

  function frameAt(journeyProgress: number, screensRemaining: number): LakeFrame {
    return frameLake({ width: canvas.clientWidth, height: canvas.clientHeight, introBottom, journeyProgress, screensRemaining });
  }

  function frameScene() {
    const screensRemaining = reducedMotion.matches ? Infinity : Math.max(0, scrollLimit() - scrollY) / innerHeight;
    const frame = frameAt(scrollProgress, screensRemaining);
    const { scale, offset, recession, waterline } = frame;
    scene.style.setProperty("--water-height", `${(waterline * canvas.clientHeight).toFixed(1)}px`);
    scene.style.setProperty("--painting-height", `${paintingHeight(frame, canvas.clientHeight).toFixed(1)}px`);
    gl.uniform1f(uniform("waterlineFromBottom"), waterline);
    gl.uniform1f(uniform("recession"), recession);
    gl.uniform1f(uniform("lowestStarPixel"), (lowestStar - offset[1]) / scale[1] * canvas.clientHeight);
    gl.uniform2f(uniform("coverScale"), ...scale);
    gl.uniform2f(uniform("coverOffset"), ...offset);
  }

  function draw() {
    gl.uniform1f(uniform("phase"), loopPhase(elapsed));
    gl.uniform1f(uniform("cloudPhase"), cloudSeconds * 2 * Math.PI / CLOUD_LOOP_SECONDS);
    gl.uniform2f(uniform("pointer"), pointer.x, pointer.y);
    gl.uniform1f(uniform("pointerActive"), pointer.active ? 1 : 0);
    gl.uniform1f(uniform("setting"), scrollProgress);
    const { golden, dusk } = sunsetStages(scrollProgress);
    gl.uniform2f(uniform("sunsetStages"), golden, dusk);
    gl.uniform1f(uniform("leftBankOpacity"), leftBankOpacity());
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function redraw() {
    if (active) draw();
  }

  function followScroll() {
    scrollProgress = progressAtScroll();
    lightOpenSky(scrollProgress);
    frameScene();
  }

  function lightOpenSky(progress: number) {
    const { golden, dusk } = sunsetStages(progress);
    scene.style.setProperty("--sunset-golden", golden.toFixed(3));
    scene.style.setProperty("--sunset-dusk", dusk.toFixed(3));
  }

  function animate(now: number) {
    if (!active || !motionReady || reducedMotion.matches) return;
    frame = requestAnimationFrame(animate);
    if (now >= interactiveUntil && now < nextIdleFrame - 0.5) return;
    const missedDeadline = now - nextIdleFrame >= IDLE_FRAME_MS;
    nextIdleFrame = (now < interactiveUntil || missedDeadline ? now : nextIdleFrame) + IDLE_FRAME_MS;
    const seconds = Math.max(0, now - previous) / 1000;
    elapsed = advanceLoop(elapsed, seconds);
    cloudSeconds = (cloudSeconds + Math.min(seconds, 0.05)) % CLOUD_LOOP_SECONDS;
    previous = now;
    draw();
  }

  function resumeAnimation() {
    cancelAnimationFrame(frame);
    previous = performance.now();
    nextIdleFrame = previous;
    if (active && motionReady && !reducedMotion.matches) frame = requestAnimationFrame(animate);
  }

  function show(theme: Theme, image: HTMLImageElement, moon?: HTMLImageElement) {
    const { artwork, starsTwinkle } = artworkForTheme(theme);
    if (!backgrounds.has(artwork)) {
      backgrounds.set(artwork, uploadTexture(gl, 0, image)!);
      skylines.set(artwork, uploadTexture(gl, 3, skylineTexture(artwork))!);
      if (moon) uploadTexture(gl, 2, moon);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, backgrounds.get(artwork)!);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, skylines.get(artwork)!);
    gl.uniform1f(uniform("flareStrength"), starsTwinkle ? 1 : 0);
    gl.uniform1i(uniform("daylight"), artwork === "day" ? 1 : 0);
    active = true;
    followScroll();
    matchScreen();
    draw();
    sceneShownAt = Math.min(sceneShownAt, performance.now());
    resumeAnimation();
  }

  function startMotion(mask: HTMLImageElement) {
    uploadTexture(gl, 1, mask);
    gl.uniform1f(uniform("driftStrength"), BREATHING_STRENGTH);
    motionReady = true;
    const page = document.documentElement;
    page.addEventListener("pointermove", (event) => {
      prioritizeInteraction();
      Object.assign(pointer, pointerInBox(event.clientX, event.clientY, canvas.getBoundingClientRect()), { active: true });
    });
    page.addEventListener("pointerleave", () => { pointer.active = false; });
    resumeAnimation();
  }

  new ResizeObserver(() => {
    if (!active) return;
    followScroll();
    matchScreen();
    draw();
  }).observe(canvas);

  window.addEventListener("scroll", () => {
    if (!active || reducedMotion.matches) return;
    prioritizeInteraction();
    followScroll();
    if (!motionReady) draw();
  }, { passive: true });

  function pause() {
    active = false;
    cancelAnimationFrame(frame);
    lightOpenSky(0);
  }
  followScroll();
  matchScreen();
  return { show, startMotion, pause };
}

function startLakeAnimation({ scene, canvas, artworks, contourMaskUrl }: LakeElements) {
  const toggle = document.querySelector("[data-theme-toggle]");
  let renderer: ReturnType<typeof createRenderer> | undefined;
  let moon: Promise<HTMLImageElement> | undefined;
  let failed = false;
  let requested = 0;
  let maskRequested = false;

  async function prepare(theme: Theme, animate: boolean) {
    const artwork = artworkForTheme(theme).artwork;
    const image = artworks[artwork];
    const source = animate ? image.dataset.orbit! : image.dataset.src!;
    if (image.getAttribute("src") !== source) image.src = source;
    const needsMoon = animate && artwork === "night";
    if (needsMoon) moon ??= loadImage("/images/hero/moon-disc-optimized.webp");
    const [, lunarSurface] = await Promise.all([image.decode(), needsMoon ? moon : undefined]);
    return { image, lunarSurface };
  }

  function loadMotionMask() {
    if (maskRequested) return;
    maskRequested = true;
    loadImage(contourMaskUrl).then(mask => renderer?.startMotion(mask)).catch(() => {
      maskRequested = false;
    });
  }

  async function displayTheme() {
    const request = ++requested;
    const theme = currentTheme();
    const animate = !failed;
    scene.dataset.artworkLoading = "true";
    try {
      if (animate) renderer ??= createRenderer(scene, canvas);
      const { image, lunarSurface } = await prepare(theme, animate);
      if (request !== requested) return;
      if (animate && renderer) {
        renderer.show(theme, image, lunarSurface);
        scene.dataset.ready = "true";
        delete scene.dataset.still;
        if (!reducedMotion.matches) requestAnimationFrame(() => requestAnimationFrame(loadMotionMask));
      } else {
        renderer?.pause();
        delete scene.dataset.ready;
        scene.dataset.still = "true";
      }
      scene.dataset.artworkShown = "true";
      delete scene.dataset.artworkLoading;
    } catch {
      if (request !== requested || !animate) return;
      failed = true;
      void displayTheme();
    }
  }

  const preload = () => prepare(oppositeTheme(currentTheme()), !failed).catch(() => {});
  toggle?.addEventListener("pointerenter", preload);
  toggle?.addEventListener("focus", preload);
  onMotionPreferenceChange(displayTheme);
  new MutationObserver(displayTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  void displayTheme();
}

const lakeElements = findLakeElements();
if (lakeElements) startLakeAnimation(lakeElements);
