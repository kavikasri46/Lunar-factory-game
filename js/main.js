(() => {
    "use strict";

    /** @type {HTMLCanvasElement | null} */
    const canvas = document.getElementById("game-canvas");
    if (!canvas) {
        throw new Error('Lunar Factory: Could not find <canvas id="game-canvas">.');
    }

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
        throw new Error("Lunar Factory: 2D Canvas rendering context is unavailable.");
    }

    const MAX_DPR = 3;
    const MAX_DELTA_SECONDS = 0.05;
    const STAR_COUNT = 180;
    const GRID_SIZE = 64;

    const viewport = {
        width: 0,
        height: 0,
        dpr: 1,
        centerX: 0,
        centerY: 0,
        minDim: 0,
    };

    const state = {
        elapsed: 0,
        lastTimestamp: 0,
        rafId: 0,
        dprMediaQuery: null,
        stars: createStarfield(STAR_COUNT),
    };

    /**
     * Deterministic pseudo-random generator (Mulberry32) so the background
     * starfield stays consistent across reloads and resizes.
     * @param {number} seed
     */
    function createRng(seed) {
        let a = seed >>> 0;
        return () => {
            a |= 0;
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Stores stars in normalized [0..1] viewport coordinates so resizing never
     * stretches or clips them.
     * @param {number} count
     */
    function createStarfield(count) {
        const rand = createRng(20261229);
        const palette = [
            "219, 234, 254", // cool white-blue
            "186, 230, 253", // faint cyan
            "248, 250, 252", // pure starlight
            "254, 243, 199", // subtle warm star
        ];

        const stars = new Array(count);
        for (let i = 0; i < count; i++) {
            const depth = rand();
            stars[i] = {
                x: rand(),
                y: rand(),
                radius: 0.45 + Math.pow(depth, 2) * 1.65,
                baseAlpha: 0.2 + depth * 0.72,
                twinkleSpeed: 0.6 + rand() * 1.8,
                twinklePhase: rand() * Math.PI * 2,
                rgb: palette[Math.floor(rand() * palette.length)],
            };
        }
        return stars;
    }

    /**
     * Aligns a CSS-pixel coordinate to the center of the nearest physical pixel
     * for razor-sharp 1px hairlines across all DPRs (including fractional scaling).
     * @param {number} value
     */
    function snapPixel(value) {
        return (Math.round(value * viewport.dpr) + 0.5) / viewport.dpr;
    }

    /**
     * Applies baseline 2D context settings. Called after every backing-store
     * resize because changing canvas.width/height resets context state.
     */
    function configureContext() {
        ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
    }

    /**
     * Tracks devicePixelRatio changes (e.g. moving a window across monitors or
     * changing browser zoom) so the backing buffer stays crisp.
     */
    function watchDevicePixelRatio() {
        if (state.dprMediaQuery && state.dprMediaQuery.removeEventListener) {
            state.dprMediaQuery.removeEventListener("change", handleDprChange);
        }

        if (typeof window.matchMedia !== "function") {
            return;
        }

        const currentDpr = window.devicePixelRatio || 1;
        const mq = window.matchMedia(`(resolution: ${currentDpr}dppx)`);
        state.dprMediaQuery = mq;

        if (mq.addEventListener) {
            mq.addEventListener("change", handleDprChange, { once: true });
        }
    }

    function handleDprChange() {
        resizeCanvas(true);
        watchDevicePixelRatio();
    }

    /**
     * Resizes the canvas backing buffer to match its rendered CSS size multiplied
     * by devicePixelRatio, keeping coordinates in CSS pixels.
     * @param {boolean} [forceRender]
     */
    function resizeCanvas(forceRender = false) {
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width || window.innerWidth));
        const height = Math.max(1, Math.round(rect.height || window.innerHeight));
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), MAX_DPR);

        const unchanged =
            width === viewport.width &&
            height === viewport.height &&
            dpr === viewport.dpr;

        if (unchanged && !forceRender) {
            return;
        }

        const pixelWidth = Math.round(width * dpr);
        const pixelHeight = Math.round(height * dpr);

        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
        }

        viewport.width = width;
        viewport.height = height;
        viewport.dpr = dpr;
        viewport.centerX = width * 0.5;
        viewport.centerY = height * 0.5;
        viewport.minDim = Math.min(width, height);

        configureContext();

        // Render immediately on resize to prevent blank/flicker frames.
        render();
    }

    function drawSpaceBackground() {
        const { width, height, centerX, centerY } = viewport;
        const outerRadius = Math.max(width, height) * 0.78;

        const gradient = ctx.createRadialGradient(
            centerX,
            height * 0.42,
            0,
            centerX,
            centerY,
            outerRadius
        );
        gradient.addColorStop(0, "#101c36");
        gradient.addColorStop(0.45, "#091021");
        gradient.addColorStop(1, "#040711");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
    }

    function drawStarfield(time) {
        const { width, height } = viewport;
        const stars = state.stars;

        for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            const twinkle = 0.72 + 0.28 * Math.sin(time * star.twinkleSpeed + star.twinklePhase);
            const alpha = star.baseAlpha * twinkle;

            ctx.fillStyle = `rgba(${star.rgb}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(star.x * width, star.y * height, star.radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawCoordinateGrid() {
        const { width, height, centerX, centerY, dpr } = viewport;
        const hairline = 1 / dpr;

        ctx.save();
        ctx.lineWidth = hairline;
        ctx.strokeStyle = "rgba(125, 211, 252, 0.065)";
        ctx.beginPath();

        // Expand outward from the center so the grid remains balanced on any aspect ratio.
        const startOffsetX = centerX % GRID_SIZE;
        for (let x = startOffsetX; x <= width; x += GRID_SIZE) {
            const px = snapPixel(x);
            ctx.moveTo(px, 0);
            ctx.lineTo(px, height);
        }

        const startOffsetY = centerY % GRID_SIZE;
        for (let y = startOffsetY; y <= height; y += GRID_SIZE) {
            const py = snapPixel(y);
            ctx.moveTo(0, py);
            ctx.lineTo(width, py);
        }
        ctx.stroke();

        // Subtle center axes
        ctx.strokeStyle = "rgba(125, 211, 252, 0.14)";
        ctx.beginPath();
        const cx = snapPixel(centerX);
        const cy = snapPixel(centerY);
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, height);
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();

        ctx.restore();
    }

    function drawCenterReticle() {
        const { centerX, centerY, minDim, dpr } = viewport;
        const radius = Math.max(28, Math.min(54, minDim * 0.07));
        const tickGap = radius + 8;
        const tickLen = 10;

        ctx.save();
        ctx.strokeStyle = "rgba(125, 211, 252, 0.35)";
        ctx.lineWidth = 1.25;

        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(219, 234, 254, 0.45)";
        ctx.lineWidth = 1 / dpr;
        const cx = snapPixel(centerX);
        const cy = snapPixel(centerY);
        ctx.beginPath();
        ctx.moveTo(cx, centerY - tickGap);
        ctx.lineTo(cx, centerY - tickGap - tickLen);
        ctx.moveTo(cx, centerY + tickGap);
        ctx.lineTo(cx, centerY + tickGap + tickLen);
        ctx.moveTo(centerX - tickGap, cy);
        ctx.lineTo(centerX - tickGap - tickLen, cy);
        ctx.moveTo(centerX + tickGap, cy);
        ctx.lineTo(centerX + tickGap + tickLen, cy);
        ctx.stroke();

        ctx.fillStyle = "rgba(125, 211, 252, 0.85)";
        ctx.beginPath();
        ctx.arc(centerX, centerY, 2.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    function drawViewportHud() {
        const { width, height, dpr } = viewport;
        const pad = Math.max(16, Math.min(28, Math.round(viewport.minDim * 0.03)));

        ctx.save();
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        ctx.fillStyle = "rgba(219, 234, 254, 0.92)";
        ctx.fillText("LUNAR FACTORY", pad, pad);

        ctx.font = "400 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        ctx.fillStyle = "rgba(125, 211, 252, 0.65)";
        ctx.fillText("PHASE 1 // VIEWPORT INITIALIZED", pad, pad + 19);

        ctx.textBaseline = "bottom";
        ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
        ctx.fillText(
            `${width} x ${height} CSS px  |  ${canvas.width} x ${canvas.height} buffer  |  DPR ${dpr.toFixed(2)}`,
            pad,
            height - pad
        );
        ctx.restore();
    }

    function update(dt) {
        state.elapsed += dt;
    }

    function render() {
        drawSpaceBackground();
        drawStarfield(state.elapsed);
        drawCoordinateGrid();
        drawCenterReticle();
        drawViewportHud();
    }

    function loop(timestamp) {
        if (!state.lastTimestamp) {
            state.lastTimestamp = timestamp;
        }

        const dt = Math.min(MAX_DELTA_SECONDS, Math.max(0, (timestamp - state.lastTimestamp) / 1000));
        state.lastTimestamp = timestamp;

        update(dt);
        render();

        state.rafId = window.requestAnimationFrame(loop);
    }

    function handleVisibilityChange() {
        // Prevent a large delta jump after switching back from a background tab.
        if (!document.hidden) {
            state.lastTimestamp = performance.now();
        }
    }

    function init() {
        resizeCanvas(true);
        watchDevicePixelRatio();

        if (typeof ResizeObserver === "function" && canvas.parentElement) {
            const observer = new ResizeObserver(() => resizeCanvas());
            observer.observe(canvas.parentElement);
        } else {
            window.addEventListener("resize", () => resizeCanvas(), { passive: true });
        }

        window.addEventListener("orientationchange", () => resizeCanvas(true), { passive: true });
        if (window.visualViewport) {
            window.visualViewport.addEventListener("resize", () => resizeCanvas(), { passive: true });
        }
        document.addEventListener("visibilitychange", handleVisibilityChange);

        state.rafId = window.requestAnimationFrame(loop);
    }

    init();
})();
