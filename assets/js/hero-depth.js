// The hero picture, bent by its depth map and lit by a spot that follows the pointer.
// If anything here cannot run, the plain <img> underneath simply stays on screen.

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform vec2 uMouse;
uniform vec2 uLight;
uniform float uAspect;
uniform float uDim;
varying vec2 vUv;
void main() {
  vec2 uv = vUv * uScale + uOffset;
  float depth = texture2D(uDepth, uv).r;
  vec3 color = texture2D(uImage, uv + (depth - 0.5) * uMouse * 0.035).rgb;
  vec2 d = (vUv - uLight) * vec2(uAspect, 1.0);
  float spot = exp(-dot(d, d) * 3.0);
  float lit = mix(uDim, 1.0 + 0.2 * smoothstep(0.2, 0.9, depth), spot);
  color = color * lit + vec3(1.0, 0.36, 0.62) * spot * spot * 0.045;
  gl_FragColor = vec4(color, 1.0);
}`;

const FOCUS_Y = 0.42;   // matches object-position on the <img>
const ZOOM = 1.035;     // hides the edges the displacement would otherwise uncover

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load ${src}`));
    img.src = src;
  });
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/** @param {Element} hero @param {{mode?: 'full'|'lite'}} [opts] @returns {() => void} */
export function init(hero, { mode = 'full' } = {}) {
  const canvas = hero.querySelector('[data-hero-canvas]');
  const still = hero.querySelector('[data-hero-fallback]');
  if (!canvas || !still) return () => {};

  let gl = null;
  try { gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false }); } catch { /* blocked */ }
  if (!gl) return () => {};

  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs) return () => {};
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {};
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = {};
  for (const name of ['uImage', 'uDepth', 'uScale', 'uOffset', 'uMouse', 'uLight', 'uAspect', 'uDim']) u[name] = gl.getUniformLocation(program, name);
  gl.uniform1f(u.uDim, mode === 'full' ? 0.5 : 0.64);

  // State
  let alive = true, ready = false, onScreen = true, running = false, raf = 0, last = 0;
  let imageW = 3, imageH = 2, quality = 1;
  let hadInput = false, lastInput = 0;
  const pointer = { x: 0, y: 0, lx: 0.5, ly: 0.56 };   // where the pointer asks us to be
  const now = { x: 0, y: 0, lx: 0.5, ly: 0.56 };       // where we are, eased
  const stats = { frames: 0, total: 0 };

  // Fits a picture inside the largest texture this device accepts.
  function fit(img) {
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (img.naturalWidth <= max && img.naturalHeight <= max) return img;
    const k = max / Math.max(img.naturalWidth, img.naturalHeight);
    const small = document.createElement('canvas');
    small.width = Math.floor(img.naturalWidth * k);
    small.height = Math.floor(img.naturalHeight * k);
    small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
    return small;
  }

  function texture(unit, img) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fit(img));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // Sizes the drawing surface and reproduces "object-fit: cover" in texture space.
  function resize() {
    if (!alive) return;
    const box = hero.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, mode === 'full' ? 1.5 : 1) * quality;
    const w = Math.max(1, Math.round(box.width * dpr));
    const h = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    const surface = w / h;
    const picture = imageW / imageH;
    let sx = 1, sy = 1;
    if (surface > picture) sy = picture / surface; else sx = surface / picture;
    let ox = (1 - sx) * 0.5;
    let oy = (1 - sy) * (1 - FOCUS_Y);
    ox += sx * (1 - 1 / ZOOM) / 2;
    oy += sy * (1 - 1 / ZOOM) / 2;
    gl.uniform2f(u.uScale, sx / ZOOM, sy / ZOOM);
    gl.uniform2f(u.uOffset, ox, oy);
    gl.uniform1f(u.uAspect, surface);
  }

  function fallBack() {
    alive = false;
    sync();
    canvas.classList.remove('is-ready');
    canvas.hidden = true;
  }

  function frame(time) {
    raf = 0;
    if (!running) return;
    const elapsed = time - last;
    last = time;
    const dt = Math.min(0.05, Math.max(0.001, elapsed / 1000));
    const t = time / 1000;

    // Slow hardware: first draw fewer pixels, then give up and show the still picture.
    if (elapsed > 0 && elapsed < 250) {
      stats.frames += 1;
      stats.total += elapsed;
      if (stats.frames === 70) {
        const average = stats.total / stats.frames;
        stats.frames = 0;
        stats.total = 0;
        if (average > 42) {
          if (quality === 1) { quality = 0.6; resize(); } else { fallBack(); return; }
        }
      }
    }

    // Without a pointer (or a recent touch) the picture sways on its own.
    const drifting = !hadInput || (mode !== 'full' && time - lastInput > 2200);
    let tx, ty, lx, ly;
    if (drifting) {
      tx = Math.sin(t * 0.32) * 0.55;
      ty = Math.cos(t * 0.24) * 0.35;
      lx = 0.5 + Math.sin(t * 0.27) * 0.2;
      ly = 0.56 + Math.cos(t * 0.21) * 0.1;
    } else {
      tx = pointer.x + Math.sin(t * 0.6) * 0.04;
      ty = pointer.y + Math.cos(t * 0.5) * 0.03;
      lx = pointer.lx;
      ly = pointer.ly;
    }
    const k = 1 - Math.exp(-dt * 4);
    const kLight = 1 - Math.exp(-dt * 2.6);
    now.x += (tx - now.x) * k;
    now.y += (ty - now.y) * k;
    now.lx += (lx - now.lx) * kLight;
    now.ly += (ly - now.ly) * kLight;

    gl.uniform2f(u.uMouse, now.x, now.y);
    gl.uniform2f(u.uLight, now.lx, now.ly);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  }

  // Draws only while the hero is on screen, the tab is visible and the context is alive.
  function sync() {
    const should = alive && ready && onScreen && !document.hidden;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function onPointer(e) {
    const box = hero.getBoundingClientRect();
    if (e.clientY > box.bottom || box.width === 0) return;
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    pointer.x = x * 2 - 1;
    pointer.y = -(y * 2 - 1);
    pointer.lx = x;
    pointer.ly = 1 - y;
    hadInput = true;
    lastInput = performance.now();
  }
  function onLost(e) { e.preventDefault(); fallBack(); }
  function onVisibility() { sync(); }

  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); });
  seen.observe(hero);
  const sized = new ResizeObserver(() => { if (ready) resize(); });
  sized.observe(hero);
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onLost);

  // Small screens and touch devices get the lighter picture.
  const picked = still.currentSrc || still.src;
  const pictureUrl = mode === 'full' ? picked : new URL('hero-1200.webp', picked).href;
  const depthUrl = new URL('hero-depth.webp', picked).href;
  Promise.all([loadImage(pictureUrl), loadImage(depthUrl)]).then(([picture, depth]) => {
    if (!alive || gl.isContextLost()) return;
    imageW = picture.naturalWidth;
    imageH = picture.naturalHeight;
    texture(0, picture);
    texture(1, depth);
    gl.uniform1i(u.uImage, 0);
    gl.uniform1i(u.uDepth, 1);
    ready = true;
    canvas.hidden = false;
    resize();
    gl.uniform2f(u.uMouse, 0, 0);
    gl.uniform2f(u.uLight, now.lx, now.ly);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(() => canvas.classList.add('is-ready'));
    sync();
  }).catch(() => { /* the still picture stays */ });

  return () => {
    alive = false;
    sync();
    seen.disconnect();
    sized.disconnect();
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('pointerdown', onPointer);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.classList.remove('is-ready');
    canvas.hidden = true;
  };
}
