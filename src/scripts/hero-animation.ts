import { isTheme, oppositeTheme, type Theme } from "../lib/theme";
import { advanceLoop, artworkForTheme, coverCrop, loopPhase, pointerInBox, starUniforms, type Artwork } from "../lib/hero-artwork";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "../lib/hero-shader";

const BREATHING_STRENGTH = 0.6;
const LARGEST_PIXEL_RATIO = 1.5;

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

// the inactive theme's artwork has no src until it is first needed, so first load fetches only one
async function loadArtwork(image: HTMLImageElement): Promise<HTMLImageElement> {
  if (!image.getAttribute("src") && image.dataset.src) image.src = image.dataset.src;
  await image.decode();
  return image;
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
}

function artworkFor(artworks: Record<Artwork, HTMLImageElement>, theme: Theme): HTMLImageElement {
  return artworks[artworkForTheme(theme).artwork];
}

function isDecoded(image: HTMLImageElement): boolean {
  return Boolean(image.getAttribute("src")) && image.complete && image.naturalWidth > 0;
}

function preloadOtherThemeOnToggleIntent(artworks: Record<Artwork, HTMLImageElement>) {
  const toggle = document.querySelector("[data-theme-toggle]");
  const preload = () => loadArtwork(artworkFor(artworks, oppositeTheme(currentTheme())));
  toggle?.addEventListener("pointerenter", preload);
  toggle?.addEventListener("focus", preload);
}

async function startHeroAnimation({ scene, canvas, artworks, contourMaskUrl }: HeroElements) {
  let swapArtwork = async () => {
    await loadArtwork(artworkFor(artworks, currentTheme()));
  };
  let latestSwap = 0;
  // a theme whose artwork is still downloading shows no artwork, rather than the other theme's under the new colours
  new MutationObserver(async () => {
    const swap = ++latestSwap;
    if (!isDecoded(artworkFor(artworks, currentTheme()))) scene.dataset.heroArtworkLoading = "true";
    await swapArtwork();
    if (swap === latestSwap) delete scene.dataset.heroArtworkLoading;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  preloadOtherThemeOnToggleIntent(artworks);

  // the artwork fades in whole once decoded, rather than painting top-down as it downloads
  const firstArtwork = artworks[artworkForTheme(currentTheme()).artwork];
  await loadArtwork(firstArtwork);
  scene.dataset.heroArtworkShown = "true";

  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // the mask only drives the animation, so it waits rather than share a slow connection with the visible artwork
  const contourMask = await loadImage(contourMaskUrl);

  const program = compileProgram(gl);
  drawFullCanvasQuad(gl, program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  uploadTexture(gl, 1, contourMask);
  gl.uniform1i(uniform("artwork"), 0);
  gl.uniform1i(uniform("contourMask"), 1);
  gl.uniform1f(uniform("driftStrength"), BREATHING_STRENGTH);
  gl.uniform4fv(uniform("stars"), starUniforms(firstArtwork.naturalWidth, firstArtwork.naturalHeight));

  const pointer = { x: 0, y: 0, active: false };
  let elapsed = 0;
  let previous = performance.now();

  async function showArtworkForTheme() {
    const theme = currentTheme();
    const { artwork, starsTwinkle } = artworkForTheme(theme);
    await loadArtwork(artworks[artwork]);
    if (currentTheme() !== theme) return;
    uploadTexture(gl!, 0, artworks[artwork]);
    gl!.uniform1f(uniform("flareStrength"), starsTwinkle && !reducedMotion ? 1 : 0);
  }

  function matchImageCrop() {
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(devicePixelRatio, LARGEST_PIXEL_RATIO);
    canvas.width = Math.round(bounds.width * pixelRatio);
    canvas.height = Math.round(bounds.height * pixelRatio);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    const [positionX, positionY] = getComputedStyle(firstArtwork).objectPosition.split(" ").map((value) => parseFloat(value) / 100);
    const crop = coverCrop({
      boxWidth: bounds.width,
      boxHeight: bounds.height,
      imageWidth: firstArtwork.naturalWidth,
      imageHeight: firstArtwork.naturalHeight,
      positionX,
      positionY,
    });
    gl!.uniform2f(uniform("coverScale"), ...crop.scale);
    gl!.uniform2f(uniform("coverOffset"), ...crop.offset);
    gl!.uniform2f(uniform("size"), bounds.width, bounds.height);
  }

  function draw() {
    gl!.uniform1f(uniform("phase"), loopPhase(elapsed));
    gl!.uniform2f(uniform("pointer"), pointer.x, pointer.y);
    gl!.uniform1f(uniform("pointerActive"), pointer.active ? 1 : 0);
    gl!.drawArrays(gl!.TRIANGLES, 0, 6);
  }

  function animate(now: number) {
    elapsed = advanceLoop(elapsed, (now - previous) / 1000);
    previous = now;
    draw();
    requestAnimationFrame(animate);
  }

  await showArtworkForTheme();
  matchImageCrop();
  draw();
  scene.dataset.heroReady = "true";

  swapArtwork = async () => {
    await showArtworkForTheme();
    draw();
  };
  window.addEventListener("resize", () => {
    matchImageCrop();
    draw();
  });
  if (reducedMotion) return;

  scene.addEventListener("pointermove", (event) => {
    Object.assign(pointer, pointerInBox(event.clientX, event.clientY, canvas.getBoundingClientRect()), { active: true });
  });
  scene.addEventListener("pointerleave", () => {
    pointer.active = false;
  });
  previous = performance.now();
  requestAnimationFrame(animate);
}

const heroElements = findHeroElements();
if (heroElements) startHeroAnimation(heroElements);
