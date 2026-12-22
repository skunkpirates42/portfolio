import { isTheme, oppositeTheme, type Theme } from "../lib/theme";
import { advanceLoop, artworkForTheme, coverCrop, loopPhase, pointerInBox, starUniforms, sunsetStages, type Artwork } from "../lib/hero-artwork";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "../lib/hero-shader";
import { skylineTexture } from "../lib/hero-skyline";

const IDLE_FRAME_MS = 1000 / 30;
const INTERACTION_HOLD_MS = 220;
const CLOUD_LOOP_SECONDS = 48;
const BREATHING_STRENGTH = 0.6;
const LARGEST_PIXEL_RATIO = 1.5;
const LEFT_BANK_FADE_MS = 600;
const UNNOTICEABLE_DELAY_MS = 150;

interface HeroElements {
  scene: HTMLElement;
  canvas: HTMLCanvasElement;
  artworks: Record<Artwork, HTMLImageElement>;
  contourMaskUrl: string;
}

function findHeroElements(): HeroElements | null {
  const scene = document.querySelector<HTMLElement>("[data-hero]");
  const canvas = scene?.querySelector<HTMLCanvasElement>("[data-hero-canvas]");
  const night = scene?.querySelector<HTMLImageElement>('[data-hero-artwork="night"]');
  const day = scene?.querySelector<HTMLImageElement>('[data-hero-artwork="day"]');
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

function createRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (!context) throw new Error("WebGL unavailable");
  const gl = context;
  const program = compileProgram(gl);
  drawFullCanvasQuad(gl, program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const width = 1902;
  const height = 827;
  gl.uniform2f(uniform("artworkSize"), width, height);
  const stars = starUniforms(width, height);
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
    return canvas.getBoundingClientRect().width >= 900;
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
  let elapsed = 0;
  let cloudSeconds = 0;
  let previous = performance.now();
  let visible = true;
  let motionReady = false;
  let active = false;
  let frame = 0;
  let interactiveUntil = 0;
  let nextIdleFrame = 0;

  function prioritizeInteraction() {
    interactiveUntil = performance.now() + INTERACTION_HOLD_MS;
  }

  const track = canvas.closest<HTMLElement>("[data-hero-track][data-pinned]");
  const hero = canvas.closest<HTMLElement>("[data-hero]")!;
  const navigation = document.querySelector("body > header");

  function positionPinnedHero() {
    if (!track) return;
    const navigationHeight = navigation?.getBoundingClientRect().height ?? 0;
    // svh, not innerHeight: innerHeight changes when a mobile URL bar hides, which would move the pinned hero
    track.style.setProperty("--hero-pin-top", `min(${navigationHeight}px, calc(100svh - ${hero.offsetHeight}px))`);
  }

  function matchImageCrop() {
    positionPinnedHero();
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(devicePixelRatio, LARGEST_PIXEL_RATIO);
    canvas.width = Math.round(bounds.width * pixelRatio);
    canvas.height = Math.round(bounds.height * pixelRatio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const [positionX, positionY] = getComputedStyle(canvas).objectPosition.split(" ").map((value) => parseFloat(value) / 100);
    const crop = coverCrop({
      boxWidth: bounds.width,
      boxHeight: bounds.height,
      imageWidth: width,
      imageHeight: height,
      positionX,
      positionY,
    });
    const visibleWidth = crop.scale[0];
    const center = Math.min(0.81, Math.max(0.5, 0.5 + (visibleWidth - 0.2) * 0.55));
    crop.offset[0] = Math.max((1 - visibleWidth) / 2, 0.74 - visibleWidth * center);
    gl.uniform1i(uniform("copyOverArtwork"), hasCopyOverArtwork() ? 1 : 0);
    showLeftBankForLayout();
    gl.uniform1f(uniform("lowestStarPixel"), (lowestStar - crop.offset[1]) / crop.scale[1] * bounds.height);
    gl.uniform2f(uniform("coverScale"), ...crop.scale);
    gl.uniform2f(uniform("coverOffset"), ...crop.offset);
    gl.uniform2f(uniform("size"), bounds.width, bounds.height);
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

  function updateScrollLighting() {
    scrollProgress = measureScrollProgress();
    lightOpenSky(scrollProgress);
  }

  function lightOpenSky(progress: number) {
    const { golden, dusk } = sunsetStages(progress);
    hero.style.setProperty("--sunset-golden", golden.toFixed(3));
    hero.style.setProperty("--sunset-dusk", dusk.toFixed(3));
  }

  function measureScrollProgress() {
    if (track) {
      const travel = track.offsetHeight - hero.offsetHeight;
      if (travel > 0) {
        const distance = hero.getBoundingClientRect().top - track.getBoundingClientRect().top;
        return Math.max(0, Math.min(1, distance / travel));
      }
    }
    const bounds = canvas.getBoundingClientRect();
    const artworkTop = bounds.top + window.scrollY;
    const start = Math.max(0, artworkTop + bounds.height * 0.65 - innerHeight);
    const end = artworkTop + bounds.height * 0.35;
    return Math.max(0, Math.min(1, (window.scrollY - start) / Math.max(1, end - start)));
  }

  function animate(now: number) {
    if (!active || !visible || !motionReady) return;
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
    if (active && visible && motionReady) frame = requestAnimationFrame(animate);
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
    matchImageCrop();
    updateScrollLighting();
    draw();
    sceneShownAt = Math.min(sceneShownAt, performance.now());
    resumeAnimation();
  }

  function startMotion(scene: HTMLElement, mask: HTMLImageElement) {
    uploadTexture(gl, 1, mask);
    gl.uniform1f(uniform("driftStrength"), BREATHING_STRENGTH);
    motionReady = true;
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) updateScrollLighting();
      resumeAnimation();
    }).observe(canvas);
    scene.addEventListener("pointermove", (event) => {
      prioritizeInteraction();
      Object.assign(pointer, pointerInBox(event.clientX, event.clientY, canvas.getBoundingClientRect()), { active: true });
    });
    scene.addEventListener("pointerleave", () => { pointer.active = false; });
    resumeAnimation();
  }

  if (track) {
    const observer = new ResizeObserver(() => {
      if (!active) return;
      matchImageCrop();
      updateScrollLighting();
      draw();
    });
    observer.observe(hero);
    if (navigation) observer.observe(navigation);
  }

  window.addEventListener("resize", () => {
    if (!active) return;
    matchImageCrop();
    updateScrollLighting();
    draw();
  });
  window.addEventListener("scroll", () => {
    if (!active || !visible) return;
    prioritizeInteraction();
    updateScrollLighting();
    if (!motionReady) draw();
  }, { passive: true });
  function pause() {
    active = false;
    cancelAnimationFrame(frame);
    lightOpenSky(0);
  }
  showLeftBankForLayout();
  return { show, startMotion, pause };
}

function startHeroAnimation({ scene, canvas, artworks, contourMaskUrl }: HeroElements) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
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
    loadImage(contourMaskUrl).then(mask => renderer?.startMotion(scene, mask)).catch(() => {
      maskRequested = false;
    });
  }

  async function displayTheme() {
    const request = ++requested;
    const theme = currentTheme();
    const animate = !failed && !reducedMotion.matches;
    scene.dataset.heroArtworkLoading = "true";
    try {
      if (animate) renderer ??= createRenderer(canvas);
      const { image, lunarSurface } = await prepare(theme, animate);
      if (request !== requested) return;
      if (animate && renderer) {
        renderer.show(theme, image, lunarSurface);
        scene.dataset.heroReady = "true";
        delete scene.dataset.heroStatic;
        requestAnimationFrame(() => requestAnimationFrame(loadMotionMask));
      } else {
        renderer?.pause();
        delete scene.dataset.heroReady;
        scene.dataset.heroStatic = "true";
      }
      scene.dataset.heroArtworkShown = "true";
      delete scene.dataset.heroArtworkLoading;
    } catch {
      if (request !== requested || !animate) return;
      failed = true;
      void displayTheme();
    }
  }

  const preload = () => prepare(oppositeTheme(currentTheme()), !failed && !reducedMotion.matches).catch(() => {});
  toggle?.addEventListener("pointerenter", preload);
  toggle?.addEventListener("focus", preload);
  reducedMotion.addEventListener("change", displayTheme);
  new MutationObserver(displayTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  void displayTheme();
}

const heroElements = findHeroElements();
if (heroElements) startHeroAnimation(heroElements);
