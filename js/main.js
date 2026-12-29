/* ============================================================================
   Lunar Factory Game — Phase 1: Canvas Scaffolding & 2D Context Setup
   ============================================================================ */

(() => {
  "use strict";

  // Logical (virtual) playfield dimensions — preserves 16:9 aspect ratio
  // without stretching on any screen size.
  const VIRTUAL_WIDTH = 960;
  const VIRTUAL_HEIGHT = 540;
  const GRID_SIZE = 32;
  const STAR_COUNT = 140;

  const container = document.getElementById("game-container");
  const canvas = document.getElementById("game-canvas");

  if (!container || !canvas) {
    throw new Error("Game container or canvas element is missing.");
  }

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    throw new Error("Failed to initialize 2D rendering context.");
  }

  // Current viewport & scaling metrics updated on every resize
  const viewport = {
    cssWidth: 0,
    cssHeight: 0,
    dpr: 1,
    backingWidth: 0,
    backingHeight: 0,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  // Deterministic pseudo-random generator for stable background starfield
  function createRng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0xffffffff;
    };
  }

  function generateStars(count) {
    const rng = createRng(0x10a1f4);
    const stars = [];
    const palette = ["#d8e6ff", "#b8d0ff", "#f3f6ff", "#9bb4de", "#ffe9c8"];

    for (let i = 0; i < count; i++) {
      stars.push({
        // Normalized coordinates so resizing never stretches or clusters stars
        nx: rng(),
        ny: rng(),
        size: rng() > 0.85 ? 2 : 1,
        alpha: 0.2 + rng() * 0.65,
        color: palette[Math.floor(rng() * palette.length)],
      });
    }
    return stars;
  }

  const stars = generateStars(STAR_COUNT);

  /**
   * Resizes the canvas backing store to match its CSS size * DPR
   * and computes a uniform (non-distorted) centered transform for the playfield.
   */
  function resizeCanvas() {
    const rect = container.getBoundingClientRect();
    const cssWidth = Math.max(1, Math.round(rect.width));
    const cssHeight = Math.max(1, Math.round(rect.height));
    const dpr = Math.max(1, window.devicePixelRatio || 1);

    const backingWidth = Math.max(1, Math.round(cssWidth * dpr));
    const backingHeight = Math.max(1, Math.round(cssHeight * dpr));

    if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
      canvas.width = backingWidth;
      canvas.height = backingHeight;
    }

    // Uniform scale keeps circles round and squares square at every aspect ratio
    const scale = Math.min(cssWidth / VIRTUAL_WIDTH, cssHeight / VIRTUAL_HEIGHT);
    const offsetX = Math.floor((cssWidth - VIRTUAL_WIDTH * scale) * 0.5);
    const offsetY = Math.floor((cssHeight - VIRTUAL_HEIGHT * scale) * 0.5);

    viewport.cssWidth = cssWidth;
    viewport.cssHeight = cssHeight;
    viewport.dpr = dpr;
    viewport.backingWidth = backingWidth;
    viewport.backingHeight = backingHeight;
    viewport.scale = scale;
    viewport.offsetX = offsetX;
    viewport.offsetY = offsetY;

    // Resizing canvas.width/height resets 2D context state, so re-apply crisp rendering
    ctx.imageSmoothingEnabled = false;

    render();
  }

  function drawStarfield(w, h) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const x = Math.floor(s.nx * w);
      const y = Math.floor(s.ny * h);
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(x, y, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawPlayfieldFrame() {
    // Subtle dark panel backing inside the logical 16:9 playfield
    ctx.fillStyle = "rgba(11, 16, 29, 0.58)";
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    // Faint crisp pixel-aligned grid
    ctx.strokeStyle = "rgba(125, 162, 214, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = GRID_SIZE; x < VIRTUAL_WIDTH; x += GRID_SIZE) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, VIRTUAL_HEIGHT);
    }
    for (let y = GRID_SIZE; y < VIRTUAL_HEIGHT; y += GRID_SIZE) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(VIRTUAL_WIDTH, y + 0.5);
    }
    ctx.stroke();

    // Outer logical viewport border
    ctx.strokeStyle = "rgba(148, 184, 232, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, VIRTUAL_WIDTH - 2, VIRTUAL_HEIGHT - 2);

    // Corner calibration brackets
    const b = 18;
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(0, b);
    ctx.lineTo(0, 0);
    ctx.lineTo(b, 0);
    // Top-right
    ctx.moveTo(VIRTUAL_WIDTH - b, 0);
    ctx.lineTo(VIRTUAL_WIDTH, 0);
    ctx.lineTo(VIRTUAL_WIDTH, b);
    // Bottom-right
    ctx.moveTo(VIRTUAL_WIDTH, VIRTUAL_HEIGHT - b);
    ctx.lineTo(VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    ctx.lineTo(VIRTUAL_WIDTH - b, VIRTUAL_HEIGHT);
    // Bottom-left
    ctx.moveTo(b, VIRTUAL_HEIGHT);
    ctx.lineTo(0, VIRTUAL_HEIGHT);
    ctx.lineTo(0, VIRTUAL_HEIGHT - b);
    ctx.stroke();
  }

  function drawCenterCalibration() {
    const cx = VIRTUAL_WIDTH / 2;
    const cy = VIRTUAL_HEIGHT / 2;

    // Aspect-ratio check circle + square (stays perfectly round/square on resize)
    ctx.strokeStyle = "rgba(125, 211, 252, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(148, 184, 232, 0.22)";
    ctx.strokeRect(cx - 72, cy - 72, 144, 144);

    // Center crosshair
    ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy);
    ctx.lineTo(cx + 16, cy);
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx, cy + 16);
    ctx.stroke();

    // Title & status text
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#e2ecff";
    ctx.font = "bold 28px 'Courier New', Courier, monospace";
    ctx.fillText("LUNAR FACTORY", cx, cy - 118);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "13px 'Courier New', Courier, monospace";
    ctx.fillText("PHASE 1 — CANVAS READY", cx, cy + 112);

    ctx.fillStyle = "rgba(182, 204, 235, 0.65)";
    ctx.font = "11px 'Courier New', Courier, monospace";
    ctx.fillText(
      `LOGICAL ${VIRTUAL_WIDTH}×${VIRTUAL_HEIGHT}  |  CSS ${viewport.cssWidth}×${viewport.cssHeight}  |  BACKING ${viewport.backingWidth}×${viewport.backingHeight}  |  DPR ${viewport.dpr.toFixed(2)}  |  SCALE ${viewport.scale.toFixed(2)}x`,
      cx,
      cy + 136
    );
  }

  function render() {
    // Reset transform and clear entire canvas in backing pixels
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, viewport.backingWidth, viewport.backingHeight);

    // Work in CSS pixels (scaled by DPR) for full-viewport background starfield
    ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    drawStarfield(viewport.cssWidth, viewport.cssHeight);

    // Apply centered uniform scale for distortion-free logical game coordinates
    ctx.setTransform(
      viewport.dpr * viewport.scale,
      0,
      0,
      viewport.dpr * viewport.scale,
      viewport.dpr * viewport.offsetX,
      viewport.dpr * viewport.offsetY
    );
    ctx.imageSmoothingEnabled = false;

    drawPlayfieldFrame();
    drawCenterCalibration();
  }

  // Watch for DPR changes (e.g., dragging window between monitors or zooming)
  let dprMediaQuery = null;
  function watchDprChanges() {
    if (dprMediaQuery) {
      dprMediaQuery.removeEventListener("change", handleDprChange);
    }
    dprMediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprMediaQuery.addEventListener("change", handleDprChange);
  }

  function handleDprChange() {
    resizeCanvas();
    watchDprChanges();
  }

  // Observe container resize + window resize events
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(container);
  }
  window.addEventListener("resize", resizeCanvas);

  // Initial sizing & render
  resizeCanvas();
  watchDprChanges();

  // Expose minimal read-only debug handle on window for future phases/testing
  window.LunarCanvas = {
    canvas,
    ctx,
    get viewport() {
      return { ...viewport };
    },
    VIRTUAL_WIDTH,
    VIRTUAL_HEIGHT,
    resize: resizeCanvas,
  };
})();
