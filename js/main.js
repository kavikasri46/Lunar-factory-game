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

    const { GAME_STATES, createStateManager, TERRAIN_TYPES, createTerrainGrid } = window;
    if (!GAME_STATES || typeof createStateManager !== "function") {
        throw new Error("Lunar Factory: stateManager.js must load before main.js.");
    }
    if (!TERRAIN_TYPES || typeof createTerrainGrid !== "function") {
        throw new Error("Lunar Factory: terrainGrid.js must load before main.js.");
    }

    const ui = {
        overlay: document.getElementById("hud-overlay"),
        playingControls: document.getElementById("playing-controls"),
        panelTitle: document.getElementById("panel-title"),
        panelPaused: document.getElementById("panel-paused"),
        panelGameover: document.getElementById("panel-gameover"),
        gameoverSummary: document.getElementById("gameover-summary"),
    };

    const MAX_DPR = 3;
    const MAX_DELTA_SECONDS = 0.05;
    const STAR_COUNT = 180;

    const viewport = {
        width: 0,
        height: 0,
        dpr: 1,
        centerX: 0,
        centerY: 0,
        minDim: 0,
    };

    const state = {
        ambientTime: 0,
        sessionTime: 0,
        lastTimestamp: 0,
        fps: 0,
        rafId: 0,
        isRunning: false,
        dprMediaQuery: null,
        stars: createStarfield(STAR_COUNT),
        pointerX: -1,
        pointerY: -1,
        hoveredTile: null,
    };

    const stateManager = createStateManager(GAME_STATES.TITLE);
    const terrain = createTerrainGrid({ cols: 28, rows: 18, seed: 104729 });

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

    function createStarfield(count) {
        const rand = createRng(20261229);
        const palette = [
            "219, 234, 254",
            "186, 230, 253",
            "248, 250, 252",
            "254, 243, 199",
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

    function formatClock(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        const tenths = Math.floor((seconds * 10) % 10);
        return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
    }

    function configureContext() {
        ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
    }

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
        updateHoveredTile();
        render();
    }

    function updateHoveredTile() {
        if (stateManager.current !== GAME_STATES.PLAYING || state.pointerX < 0 || state.pointerY < 0) {
            state.hoveredTile = null;
            return;
        }
        state.hoveredTile = terrain.screenToTile(state.pointerX, state.pointerY);
    }

    function regenerateTerrain() {
        const nextSeed = (terrain.seed + 7919 + Math.floor(Math.random() * 100000)) >>> 0;
        terrain.regenerate(nextSeed);
        updateHoveredTile();
        render();
    }

    function resetSession() {
        state.sessionTime = 0;
    }

    function syncOverlayUI(activeState) {
        const isTitle = activeState === GAME_STATES.TITLE;
        const isPlaying = activeState === GAME_STATES.PLAYING;
        const isPaused = activeState === GAME_STATES.PAUSED;
        const isGameOver = activeState === GAME_STATES.GAMEOVER;

        if (ui.panelTitle) {
            ui.panelTitle.classList.toggle("hidden", !isTitle);
        }
        if (ui.playingControls) {
            ui.playingControls.classList.toggle("hidden", !isPlaying);
        }
        if (ui.panelPaused) {
            ui.panelPaused.classList.toggle("hidden", !isPaused);
        }
        if (ui.panelGameover) {
            ui.panelGameover.classList.toggle("hidden", !isGameOver);
        }
        if (ui.overlay) {
            ui.overlay.classList.toggle("is-dimmed", isPaused || isGameOver);
        }
        if (isGameOver && ui.gameoverSummary) {
            ui.gameoverSummary.textContent = `Session time: ${formatClock(state.sessionTime)}`;
        }
    }

    function registerGameStates() {
        stateManager.registerHandler(GAME_STATES.TITLE, {
            onEnter: () => {
                resetSession();
                state.hoveredTile = null;
            },
            render: (renderCtx) => {
                terrain.render(renderCtx, viewport);
            },
        });

        stateManager.registerHandler(GAME_STATES.PLAYING, {
            onEnter: (prevState) => {
                if (prevState === GAME_STATES.TITLE || prevState === GAME_STATES.GAMEOVER) {
                    resetSession();
                }
                updateHoveredTile();
            },
            update: (dt) => {
                state.sessionTime += dt;
            },
            render: (renderCtx) => {
                const pulse = 0.85 + 0.15 * Math.sin(state.sessionTime * 5);
                terrain.render(renderCtx, viewport, {
                    hoveredTile: state.hoveredTile,
                    pulse,
                });
                drawPlayingHud(renderCtx);
            },
        });

        stateManager.registerHandler(GAME_STATES.PAUSED, {
            render: (renderCtx) => {
                terrain.render(renderCtx, viewport, {
                    hoveredTile: state.hoveredTile,
                    pulse: 0.45,
                });
            },
        });

        stateManager.registerHandler(GAME_STATES.GAMEOVER, {
            render: (renderCtx) => {
                terrain.render(renderCtx, viewport);
            },
        });

        stateManager.subscribe((nextState) => {
            syncOverlayUI(nextState);
            render();
        });

        syncOverlayUI(stateManager.current);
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

    function drawPlayingHud(renderCtx) {
        const pad = 16;
        const { counts } = terrain;

        renderCtx.save();
        renderCtx.textBaseline = "top";
        renderCtx.textAlign = "left";
        renderCtx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        renderCtx.fillStyle = "rgba(219, 234, 254, 0.94)";
        renderCtx.fillText(`MISSION ${formatClock(state.sessionTime)}  |  SEED ${terrain.seed}`, pad, pad);

        renderCtx.font = "400 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        renderCtx.fillStyle = "rgba(125, 211, 252, 0.72)";
        renderCtx.fillText(
            `REGOLITH ${counts.regolith}  |  RIDGE ${counts.ridge}  |  CRATER ${counts.crater}  |  M: NEW MAP  P: PAUSE  G: END`,
            pad,
            pad + 19
        );

        // Tile inspector readout on bottom-right during hover
        if (state.hoveredTile) {
            const meta = terrain.getMeta(state.hoveredTile.type);
            const colStr = String(state.hoveredTile.col).padStart(2, "0");
            const rowStr = String(state.hoveredTile.row).padStart(2, "0");
            renderCtx.textAlign = "right";
            renderCtx.textBaseline = "bottom";
            renderCtx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
            renderCtx.fillStyle = `rgba(${meta.accentRgb}, 0.95)`;
            renderCtx.fillText(
                `TILE [${colStr}, ${rowStr}]  ${meta.label}  //  ${meta.status}`,
                viewport.width - pad,
                viewport.height - pad
            );
        }

        renderCtx.restore();
    }

    function drawViewportHud() {
        const { width, height, dpr } = viewport;
        const pad = 16;
        const fpsLabel = state.fps > 0 ? `${Math.round(state.fps)} FPS` : "-- FPS";

        ctx.save();
        ctx.textBaseline = "bottom";
        ctx.textAlign = "left";
        ctx.font = "400 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
        ctx.fillText(
            `STATE ${stateManager.current}  |  ${fpsLabel}  |  ${terrain.cols}x${terrain.rows} GRID  |  ${width}x${height} CSS  |  DPR ${dpr.toFixed(2)}`,
            pad,
            height - pad
        );
        ctx.restore();
    }

    /**
     * Advances simulation state strictly separated from rendering.
     * @param {number} dt Clamped elapsed time in seconds.
     */
    function update(dt) {
        if (stateManager.current !== GAME_STATES.PAUSED) {
            state.ambientTime += dt;
        }
        stateManager.update(dt);
    }

    /**
     * Draws the current frame based purely on the latest state.
     */
    function render() {
        drawSpaceBackground();
        drawStarfield(state.ambientTime);
        stateManager.render(ctx, viewport);
        drawViewportHud();
    }

    function frame(timestamp) {
        if (!state.isRunning) {
            return;
        }

        if (!state.lastTimestamp) {
            state.lastTimestamp = timestamp;
        }

        const rawDt = (timestamp - state.lastTimestamp) / 1000;
        const dt = Math.min(MAX_DELTA_SECONDS, Math.max(0, rawDt));
        state.lastTimestamp = timestamp;

        if (rawDt > 0 && rawDt < 1) {
            const instantFps = 1 / rawDt;
            state.fps = state.fps === 0 ? instantFps : state.fps * 0.9 + instantFps * 0.1;
        }

        update(dt);
        render();

        state.rafId = window.requestAnimationFrame(frame);
    }

    function startLoop() {
        if (state.isRunning) {
            return;
        }
        state.isRunning = true;
        state.lastTimestamp = 0;
        state.rafId = window.requestAnimationFrame(frame);
    }

    function stopLoop() {
        state.isRunning = false;
        if (state.rafId) {
            window.cancelAnimationFrame(state.rafId);
            state.rafId = 0;
        }
    }

    function handleAction(action) {
        switch (action) {
            case "play":
            case "resume":
            case "restart":
                stateManager.transition(GAME_STATES.PLAYING);
                break;
            case "pause":
                stateManager.transition(GAME_STATES.PAUSED);
                break;
            case "gameover":
                stateManager.transition(GAME_STATES.GAMEOVER);
                break;
            case "title":
                stateManager.transition(GAME_STATES.TITLE);
                break;
            case "regen-map":
                regenerateTerrain();
                break;
            default:
                break;
        }
    }

    function handlePointerMove(event) {
        const rect = canvas.getBoundingClientRect();
        state.pointerX = event.clientX - rect.left;
        state.pointerY = event.clientY - rect.top;
        updateHoveredTile();
    }

    function handlePointerLeave() {
        state.pointerX = -1;
        state.pointerY = -1;
        state.hoveredTile = null;
    }

    function handleKeyDown(event) {
        if (event.repeat) {
            return;
        }

        const key = event.key.toLowerCase();
        const current = stateManager.current;

        if (current === GAME_STATES.TITLE) {
            if (key === "enter" || key === " ") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PLAYING);
            }
            return;
        }

        if (current === GAME_STATES.PLAYING) {
            if (key === "p" || key === "escape") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PAUSED);
            } else if (key === "g") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.GAMEOVER);
            } else if (key === "m") {
                event.preventDefault();
                regenerateTerrain();
            }
            return;
        }

        if (current === GAME_STATES.PAUSED) {
            if (key === "p" || key === "escape" || key === " ") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PLAYING);
            } else if (key === "r" || key === "backspace") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.TITLE);
            }
            return;
        }

        if (current === GAME_STATES.GAMEOVER) {
            if (key === "enter" || key === " " || key === "r") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PLAYING);
            } else if (key === "escape") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.TITLE);
            }
        }
    }

    function bindEvents() {
        document.querySelectorAll("[data-action]").forEach((button) => {
            button.addEventListener("click", () => {
                handleAction(button.getAttribute("data-action"));
                button.blur();
            });
        });

        canvas.addEventListener("pointermove", handlePointerMove, { passive: true });
        canvas.addEventListener("pointerleave", handlePointerLeave, { passive: true });
        window.addEventListener("keydown", handleKeyDown);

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

        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) {
                state.lastTimestamp = performance.now();
            }
        });
    }

    function init() {
        registerGameStates();
        bindEvents();
        resizeCanvas(true);
        watchDevicePixelRatio();
        startLoop();
    }

    window.LunarFactory = Object.freeze({
        GAME_STATES,
        TERRAIN_TYPES,
        stateManager,
        terrain,
        start: () => stateManager.transition(GAME_STATES.PLAYING),
        pause: () => stateManager.transition(GAME_STATES.PAUSED),
        resume: () => stateManager.transition(GAME_STATES.PLAYING),
        gameOver: () => stateManager.transition(GAME_STATES.GAMEOVER),
        returnToTitle: () => stateManager.transition(GAME_STATES.TITLE),
        regenerateTerrain,
        startLoop,
        stopLoop,
    });

    init();
})();
