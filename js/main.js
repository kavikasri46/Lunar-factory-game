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

    const {
        GAME_STATES,
        createStateManager,
        createSaveSystem,
        createAudioEngine,
        createCamera,
        TERRAIN_TYPES,
        createTerrainGrid,
        RESOURCE_TYPES,
        createResourceManager,
        INVENTORY_KEYS,
        INVENTORY_ORDER,
        createInventory,
        createCommandDepot,
        createPowerGrid,
        BUILDING_TYPES,
        BUILDING_CONFIG,
        createBuildingManager,
        createPathfinder,
        resolveRobotCollisions,
        createParticleSystem,
        createHazardManager,
        createMassDriverManager,
        ROBOT_STATES,
        ROBOT_ROLES,
        createTireTrackSystem,
        Robot,
        createFleetPanel,
        FLEET_UNIT_COSTS,
    } = window;

    if (!GAME_STATES || typeof createStateManager !== "function") {
        throw new Error("Lunar Factory: stateManager.js must load before main.js.");
    }
    if (typeof createSaveSystem !== "function") {
        throw new Error("Lunar Factory: saveSystem.js must load before main.js.");
    }
    if (typeof createAudioEngine !== "function") {
        throw new Error("Lunar Factory: audio.js must load before main.js.");
    }
    if (typeof createCamera !== "function") {
        throw new Error("Lunar Factory: camera.js must load before main.js.");
    }
    if (!TERRAIN_TYPES || typeof createTerrainGrid !== "function") {
        throw new Error("Lunar Factory: terrainGrid.js must load before main.js.");
    }
    if (!RESOURCE_TYPES || typeof createResourceManager !== "function") {
        throw new Error("Lunar Factory: resourceNodes.js must load before main.js.");
    }
    if (!INVENTORY_KEYS || typeof createInventory !== "function" || typeof createCommandDepot !== "function") {
        throw new Error("Lunar Factory: commandDepot.js must load before main.js.");
    }
    if (typeof createPowerGrid !== "function") {
        throw new Error("Lunar Factory: powerGrid.js must load before main.js.");
    }
    if (!BUILDING_TYPES || typeof createBuildingManager !== "function") {
        throw new Error("Lunar Factory: buildings.js must load before main.js.");
    }
    if (typeof createPathfinder !== "function" || typeof resolveRobotCollisions !== "function") {
        throw new Error("Lunar Factory: pathfinding.js must load before main.js.");
    }
    if (typeof createParticleSystem !== "function") {
        throw new Error("Lunar Factory: particles.js must load before main.js.");
    }
    if (typeof createHazardManager !== "function") {
        throw new Error("Lunar Factory: hazards.js must load before main.js.");
    }
    if (typeof createMassDriverManager !== "function") {
        throw new Error("Lunar Factory: massDriver.js must load before main.js.");
    }
    if (!ROBOT_STATES || !ROBOT_ROLES || typeof Robot !== "function" || typeof createTireTrackSystem !== "function") {
        throw new Error("Lunar Factory: robot.js must load before main.js.");
    }
    if (typeof createFleetPanel !== "function") {
        throw new Error("Lunar Factory: fleetPanel.js must load before main.js.");
    }

    const ui = {
        overlay: document.getElementById("hud-overlay"),
        brownoutVignette: document.getElementById("brownout-vignette"),
        inventoryHud: document.getElementById("inventory-hud"),
        powerBar: document.getElementById("power-bar"),
        pwrSolar: document.getElementById("pwr-solar"),
        pwrDemand: document.getElementById("pwr-demand"),
        pwrNet: document.getElementById("pwr-net"),
        pwrBatFill: document.getElementById("pwr-bat-fill"),
        pwrBatPct: document.getElementById("pwr-bat-pct"),
        dayPhaseBadge: document.getElementById("day-phase-badge"),
        cycleClock: document.getElementById("cycle-clock"),
        quotaBadge: document.getElementById("quota-badge"),
        podPips: Array.from(document.querySelectorAll("#pod-pips .pod-pip")),
        overlayBtns: Array.from(document.querySelectorAll("[data-overlay]")),
        muteBtn: document.getElementById("mute-btn"),
        saveBtn: document.getElementById("save-btn"),
        continueBtn: document.getElementById("continue-btn"),
        brownoutBadge: document.getElementById("brownout-badge"),
        launchPodBtn: document.getElementById("launch-pod-btn"),
        buildToolbar: document.getElementById("build-toolbar"),
        buildButtons: Array.from(document.querySelectorAll("[data-build]")),
        eclipseBtn: document.querySelector('[data-action="toggle-eclipse"]'),
        hudMeta: document.getElementById("hud-meta"),
        invValues: {
            [INVENTORY_KEYS.REGOLITH]: document.getElementById("inv-regolith"),
            [INVENTORY_KEYS.ORE]: document.getElementById("inv-ore"),
            [INVENTORY_KEYS.ICE]: document.getElementById("inv-ice"),
            [INVENTORY_KEYS.METAL]: document.getElementById("inv-metal"),
            [INVENTORY_KEYS.FUEL]: document.getElementById("inv-fuel"),
        },
        playingControls: document.getElementById("playing-controls"),
        panelTitle: document.getElementById("panel-title"),
        panelPaused: document.getElementById("panel-paused"),
        panelGameover: document.getElementById("panel-gameover"),
        gameoverEyebrow: document.getElementById("gameover-eyebrow"),
        gameoverHeading: document.getElementById("gameover-heading"),
        gameoverSummary: document.getElementById("gameover-summary"),
    };

    const MAX_DPR = 3;
    const MAX_DELTA_SECONDS = 0.05;
    const STAR_COUNT = 180;
    const INITIAL_INVENTORY = Object.freeze({
        [INVENTORY_KEYS.REGOLITH]: 10,
        [INVENTORY_KEYS.ORE]: 10,
        [INVENTORY_KEYS.ICE]: 10,
        [INVENTORY_KEYS.METAL]: 32,
        [INVENTORY_KEYS.FUEL]: 20,
    });
    const AUTO_SAVE_INTERVAL = 12;

    const viewport = {
        width: 0,
        height: 0,
        dpr: 1,
        centerX: 0,
        centerY: 0,
        minDim: 0,
    };

    const pressedKeys = new Set();

    const state = {
        ambientTime: 0,
        sessionTime: 0,
        lastTimestamp: 0,
        lastHudSync: 0,
        autoSaveTimer: 0,
        saveToastTimer: 0,
        loadingFromSave: false,
        fps: 0,
        rafId: 0,
        isRunning: false,
        dprMediaQuery: null,
        stars: createStarfield(STAR_COUNT),
        pointerX: -1,
        pointerY: -1,
        pointerDown: false,
        hoveredTile: null,
        hoveredWorld: null,
        hoveredRobotId: null,
        selectedRobotId: null,
        selectedBuildType: null,
        miningNodeId: null,
        manualSparkTimer: 0,
    };

    const stateManager = createStateManager(GAME_STATES.TITLE);
    const saveSystem = createSaveSystem();
    const audio = createAudioEngine();
    const terrain = createTerrainGrid({ cols: 28, rows: 18, tileSize: 48, seed: 104729 });
    const camera = createCamera({
        worldWidth: terrain.worldWidth,
        worldHeight: terrain.worldHeight,
        worldTileSize: terrain.worldTileSize,
        maxZoom: 3.2,
        minZoomFactor: 0.85,
        panSpeedPx: 560,
        panMarginTiles: 1.5,
    });
    const resources = createResourceManager();
    resources.generate(terrain);

    const inventory = createInventory(INITIAL_INVENTORY);
    const depot = createCommandDepot(terrain, { unloadRadiusTiles: 3.2 });
    const powerGrid = createPowerGrid({
        batteryCapacity: 160,
        initialBattery: 135,
        cycleDuration: 96,
        minSunlight: 0,
        recoveryThreshold: 0.1,
        onBrownoutChange: (isBrownout) => {
            if (isBrownout) {
                audio.playBrownoutAlarm();
            }
        },
    });
    powerGrid.registerSource("depot-solar", 28, "Depot Solar Array", true);
    powerGrid.registerConsumer("depot-core", 10, "Command Depot Core");
    const buildings = createBuildingManager();
    const pathfinder = createPathfinder();
    const particles = createParticleSystem({ maxParticles: 420 });
    const hazards = createHazardManager({
        minInterval: 20,
        maxInterval: 30,
        initialDelay: 18,
        warningDuration: 2.2,
        blastRadius: 48,
        onImpact: () => {
            audio.playImpactBoom();
        },
    });
    const massDriver = createMassDriverManager({
        victoryQuota: 3,
        chargeDuration: 3.2,
        launchSpikeKw: 48,
        onLaunchComplete: () => {
            audio.playLaunchBoom();
            syncPowerHud();
            syncHudMeta();
        },
        onVictory: () => {
            stateManager.transition(GAME_STATES.GAMEOVER, { victory: true });
        },
    });
    const tireTracks = createTireTrackSystem({ maxMarks: 1000, fadeDuration: 22 });
    const fleetPanel = createFleetPanel({ startCollapsed: false });
    const automationRules = {
        resourcePriority: "AUTO",
        autoRepair: true,
        autoClean: true,
    };
    const overlays = {
        power: true,
        routes: false,
        health: false,
    };

    /** @type {Array<Robot>} */
    let robots = [];

    function spawnStarterRobots() {
        const ts = terrain.worldTileSize;
        tireTracks.clear();
        particles.clear();
        robots = [
            new Robot({
                id: 1,
                name: "HV-01",
                role: ROBOT_ROLES.HARVESTER,
                x: depot.x - ts * 1.48,
                y: depot.y + ts * 0.62,
                heading: Math.PI * 0.85,
                preferredResource: RESOURCE_TYPES.ILMENITE,
                autoDispatch: true,
            }),
            new Robot({
                id: 2,
                name: "HV-02",
                role: ROBOT_ROLES.HARVESTER,
                x: depot.x + ts * 1.48,
                y: depot.y + ts * 0.62,
                heading: Math.PI * 0.15,
                preferredResource: RESOURCE_TYPES.WATER_ICE,
                autoDispatch: true,
            }),
            new Robot({
                id: 3,
                name: "HL-01",
                role: ROBOT_ROLES.HAULER,
                x: depot.x,
                y: depot.y + ts * 1.68,
                heading: Math.PI * 0.5,
                autoDispatch: true,
            }),
            new Robot({
                id: 4,
                name: "MT-01",
                role: ROBOT_ROLES.MAINTENANCE,
                x: depot.x,
                y: depot.y - ts * 1.65,
                heading: -Math.PI * 0.5,
                autoDispatch: true,
            }),
        ];
        state.selectedRobotId = null;
        state.hoveredRobotId = null;
    }

    function deployMaintenanceBot() {
        const cost = { metal: 16 };
        if (!inventory.spend(cost)) {
            return false;
        }
        const id = robots.reduce((max, r) => Math.max(max, r.id), 0) + 1;
        const ts = terrain.worldTileSize;
        const angle = (id * 1.35 + Math.PI * 0.5) % (Math.PI * 2);
        const bot = new Robot({
            id,
            name: `MT-${String(robots.filter((r) => r.role === ROBOT_ROLES.MAINTENANCE).length + 1).padStart(2, "0")}`,
            role: ROBOT_ROLES.MAINTENANCE,
            x: depot.x + Math.cos(angle) * ts * 1.65,
            y: depot.y + Math.sin(angle) * ts * 1.65,
            heading: angle,
            autoDispatch: true,
        });
        robots.push(bot);
        particles.spawnUnloadBurst(bot.position.x, bot.position.y, "#2dd4bf", 10);
        syncInventoryHud();
        syncHudMeta();
        return true;
    }

    function applyResourcePriority(priority) {
        automationRules.resourcePriority = priority || "AUTO";
        const autoRotation = [
            RESOURCE_TYPES.ILMENITE,
            RESOURCE_TYPES.WATER_ICE,
            RESOURCE_TYPES.REGOLITH,
        ];
        const map = {
            ORE: RESOURCE_TYPES.ILMENITE,
            ICE: RESOURCE_TYPES.WATER_ICE,
            REG: RESOURCE_TYPES.REGOLITH,
        };
        let harvIdx = 0;
        for (let i = 0; i < robots.length; i++) {
            const r = robots[i];
            if (r.role !== ROBOT_ROLES.HARVESTER) {
                continue;
            }
            const nextPref =
                automationRules.resourcePriority === "AUTO"
                    ? autoRotation[harvIdx % autoRotation.length]
                    : map[automationRules.resourcePriority] || RESOURCE_TYPES.ILMENITE;
            r.preferredResource = nextPref;
            harvIdx++;
        }
    }

    function deployHarvester() {
        const cost = { metal: FLEET_UNIT_COSTS.HARVESTER };
        if (!inventory.spend(cost)) {
            return false;
        }
        const id = robots.reduce((max, r) => Math.max(max, r.id), 0) + 1;
        const ts = terrain.worldTileSize;
        const angle = (id * 0.9) % (Math.PI * 2);
        const count = robots.filter((r) => r.role === ROBOT_ROLES.HARVESTER).length + 1;
        const bot = new Robot({
            id,
            name: `HV-${String(count).padStart(2, "0")}`,
            role: ROBOT_ROLES.HARVESTER,
            x: depot.x + Math.cos(angle) * ts * 1.65,
            y: depot.y + Math.sin(angle) * ts * 1.65,
            heading: angle,
            autoDispatch: true,
        });
        robots.push(bot);
        applyResourcePriority(automationRules.resourcePriority);
        particles.spawnUnloadBurst(bot.position.x, bot.position.y, "#facc15", 10);
        syncInventoryHud();
        syncHudMeta();
        fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
        return true;
    }

    function deployHauler() {
        const cost = { metal: 15 };
        if (!inventory.spend(cost)) {
            return false;
        }
        const id = robots.reduce((max, r) => Math.max(max, r.id), 0) + 1;
        const ts = terrain.worldTileSize;
        const angle = (id * 1.1) % (Math.PI * 2);
        const hauler = new Robot({
            id,
            name: `HL-${String(robots.filter((r) => r.role === ROBOT_ROLES.HAULER).length + 1).padStart(2, "0")}`,
            role: ROBOT_ROLES.HAULER,
            x: depot.x + Math.cos(angle) * ts * 1.65,
            y: depot.y + Math.sin(angle) * ts * 1.65,
            heading: angle,
            autoDispatch: true,
        });
        robots.push(hauler);
        particles.spawnUnloadBurst(hauler.position.x, hauler.position.y, "#a78bfa", 10);
        syncInventoryHud();
        syncHudMeta();
        return true;
    }

    spawnStarterRobots();

    function findRobotAtWorld(wx, wy) {
        for (let i = robots.length - 1; i >= 0; i--) {
            if (robots[i].containsPoint(wx, wy, 5)) {
                return robots[i];
            }
        }
        return null;
    }

    function getSelectedRobot() {
        if (state.selectedRobotId === null) {
            return null;
        }
        return robots.find((r) => r.id === state.selectedRobotId) || null;
    }

    function syncInventoryHud() {
        for (let i = 0; i < INVENTORY_ORDER.length; i++) {
            const key = INVENTORY_ORDER[i];
            const el = ui.invValues[key];
            if (el) {
                el.textContent = String(Math.floor(inventory.get(key)));
            }
        }
    }

    function syncPowerHud() {
        const snap = powerGrid.getSnapshot();
        if (ui.pwrSolar) {
            ui.pwrSolar.textContent = `+${snap.solarOutput.toFixed(1)}`;
        }
        if (ui.pwrDemand) {
            ui.pwrDemand.textContent = `-${snap.totalDemand.toFixed(1)}`;
        }
        if (ui.pwrNet) {
            const sign = snap.netFlow >= 0 ? "+" : "";
            ui.pwrNet.textContent = `${sign}${snap.netFlow.toFixed(1)}kW`;
            ui.pwrNet.classList.toggle("power-net-pos", snap.netFlow >= 0);
            ui.pwrNet.classList.toggle("power-net-neg", snap.netFlow < 0);
        }
        const pct = Math.round(snap.batteryRatio * 100);
        if (ui.pwrBatPct) {
            ui.pwrBatPct.textContent = `${pct}%`;
        }
        if (ui.pwrBatFill) {
            ui.pwrBatFill.style.width = `${pct}%`;
            ui.pwrBatFill.style.backgroundColor = snap.isBrownout || pct <= 20
                ? "#ef4444"
                : pct <= 45
                  ? "#f59e0b"
                  : "#34d399";
        }
        if (ui.powerBar) {
            ui.powerBar.classList.toggle("is-brownout", snap.isBrownout);
        }
        if (ui.brownoutBadge) {
            ui.brownoutBadge.classList.toggle("hidden", !snap.isBrownout);
        }
        if (ui.dayPhaseBadge) {
            ui.dayPhaseBadge.textContent = `SOL ${snap.dayCount} • ${snap.dayPhase}`;
            ui.dayPhaseBadge.classList.toggle("is-dusk", snap.dayPhase === "DUSK" || snap.dayPhase === "DAWN");
            ui.dayPhaseBadge.classList.toggle("is-night", snap.dayPhase === "NIGHT");
        }
        if (ui.cycleClock) {
            const curSec = Math.floor(snap.cycleTime);
            const totSec = Math.floor(snap.cycleDuration);
            const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
            ui.cycleClock.textContent = `${fmt(curSec)}/${fmt(totSec)}`;
        }
        if (ui.quotaBadge) {
            ui.quotaBadge.textContent =
                massDriver.state === "CHARGING_LAUNCH"
                    ? `PODS ${massDriver.podsLaunched}/${massDriver.victoryQuota} ⚡`
                    : `PODS ${massDriver.podsLaunched}/${massDriver.victoryQuota}`;
        }
        if (ui.podPips) {
            for (let i = 0; i < ui.podPips.length; i++) {
                ui.podPips[i].classList.toggle("is-filled", i < massDriver.podsLaunched);
            }
        }
        if (ui.launchPodBtn) {
            const showLaunch = massDriver.isBuilt && !massDriver.isVictory;
            ui.launchPodBtn.classList.toggle("hidden", !showLaunch);
            if (showLaunch) {
                const check = massDriver.canStartLaunch(inventory, powerGrid);
                ui.launchPodBtn.classList.toggle("is-ready", check.ok);
            }
        }
        if (ui.brownoutVignette) {
            ui.brownoutVignette.classList.toggle(
                "hidden",
                !(snap.isBrownout && stateManager.current === GAME_STATES.PLAYING)
            );
        }
        if (ui.eclipseBtn) {
            ui.eclipseBtn.textContent = snap.isEclipseOverride ? "Daylight" : "Night";
        }
    }

    function setBuildMode(type) {
        state.selectedBuildType = type && BUILDING_CONFIG[type] ? type : null;
        if (state.selectedBuildType) {
            stopPointerMining();
        }
        for (let i = 0; i < ui.buildButtons.length; i++) {
            const btn = ui.buildButtons[i];
            btn.classList.toggle("is-active", btn.getAttribute("data-build") === state.selectedBuildType);
        }
        syncHudMeta();
    }

    function toggleEclipse() {
        if (powerGrid.isEclipseOverride) {
            powerGrid.setSunlightOverride(null);
            powerGrid.setForcedLoad(0);
        } else {
            powerGrid.setSunlightOverride(0);
            powerGrid.setForcedLoad(6);
        }
        syncPowerHud();
    }

    function syncHudMeta() {
        if (ui.hudMeta) {
            const active = robots.filter((r) => r.state !== ROBOT_STATES.BROKEN).length;
            ui.hudMeta.textContent =
                `MISSION ${formatClock(state.sessionTime)}  |  CREW ${active}/${robots.length}  |  ZOOM ${Math.round(camera.zoom * 100)}%  |  CLICK ROBOT + B: FAULT/REPAIR`;
        }
    }

    inventory.subscribe(() => {
        syncInventoryHud();
    });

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
                depth,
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

        camera.setViewport(width, height);
        configureContext();
        updateHoveredTile();
        render();
    }

    function stopPointerMining() {
        if (state.miningNodeId !== null) {
            resources.setMiningActive(state.miningNodeId, false);
            state.miningNodeId = null;
        }
        state.pointerDown = false;
    }

    function stopCameraDrag() {
        if (camera.endDrag()) {
            canvas.classList.remove("is-panning");
        }
    }

    function updateHoveredTile() {
        if (stateManager.current !== GAME_STATES.PLAYING || state.pointerX < 0 || state.pointerY < 0) {
            state.hoveredTile = null;
            state.hoveredWorld = null;
            state.hoveredRobotId = null;
            return;
        }

        state.hoveredWorld = camera.screenToWorld(state.pointerX, state.pointerY);
        state.hoveredTile = camera.screenToTile(state.pointerX, state.pointerY, terrain);

        const hitRobot = findRobotAtWorld(state.hoveredWorld.x, state.hoveredWorld.y);
        state.hoveredRobotId = hitRobot ? hitRobot.id : null;

        if (state.pointerDown && !camera.isDragging) {
            const hoveredNode = state.hoveredTile
                ? resources.getNodeAt(state.hoveredTile.col, state.hoveredTile.row)
                : null;
            const nextId = hoveredNode && !hoveredNode.depleted ? hoveredNode.id : null;
            if (nextId !== state.miningNodeId) {
                if (state.miningNodeId !== null) {
                    resources.setMiningActive(state.miningNodeId, false);
                }
                state.miningNodeId = nextId;
                if (nextId !== null) {
                    resources.setMiningActive(nextId, true);
                }
            }
        }
    }

    function readPanInput() {
        let x = 0;
        let y = 0;
        if (pressedKeys.has("w") || pressedKeys.has("arrowup")) y -= 1;
        if (pressedKeys.has("s") || pressedKeys.has("arrowdown")) y += 1;
        if (pressedKeys.has("a") || pressedKeys.has("arrowleft")) x -= 1;
        if (pressedKeys.has("d") || pressedKeys.has("arrowright")) x += 1;
        return { x, y };
    }

    function regenerateTerrain() {
        stopPointerMining();
        setBuildMode(null);
        const nextSeed = (terrain.seed + 7919 + Math.floor(Math.random() * 100000)) >>> 0;
        terrain.regenerate(nextSeed);
        buildings.clear(powerGrid);
        massDriver.reset(powerGrid);
        hazards.clear();
        resources.generate(terrain);
        spawnStarterRobots();
        camera.reset();
        updateHoveredTile();
        syncPowerHud();
        syncHudMeta();
        render();
    }

    function syncContinueButton() {
        if (ui.continueBtn) {
            ui.continueBtn.classList.toggle("hidden", !saveSystem.hasSave());
        }
    }

    function saveGame(showFeedback = true) {
        const ok = saveSystem.save({
            terrain,
            resources,
            buildings,
            inventory,
            powerGrid,
            robots,
            massDriver,
            hazards,
            automationRules,
            sessionTime: state.sessionTime,
        });
        syncContinueButton();
        if (showFeedback && ok && ui.saveBtn) {
            ui.saveBtn.textContent = "Saved";
            state.saveToastTimer = 1.4;
        }
        return ok;
    }

    function loadSavedGame() {
        const data = saveSystem.load();
        if (!data) {
            return false;
        }

        stopPointerMining();
        stopCameraDrag();
        setBuildMode(null);
        pressedKeys.clear();
        resources.stopAllMining();
        tireTracks.clear();
        particles.clear();
        hazards.clear();

        if (data.terrain && Number.isFinite(data.terrain.seed)) {
            terrain.regenerate(data.terrain.seed);
        }
        if (Array.isArray(data.resources)) {
            resources.restoreNodes(data.resources);
        } else {
            resources.generate(terrain);
        }

        buildings.restoreAll(data.buildings || [], terrain, powerGrid);
        inventory.reset(data.inventory || INITIAL_INVENTORY);
        powerGrid.restoreState(data.powerGrid);
        massDriver.syncWithBuildings(buildings, powerGrid);
        massDriver.restoreProgress(data.massDriver);

        if (data.automationRules) {
            automationRules.resourcePriority = data.automationRules.resourcePriority || "AUTO";
            automationRules.autoRepair = data.automationRules.autoRepair !== false;
            automationRules.autoClean = data.automationRules.autoClean !== false;
        }

        if (Array.isArray(data.robots) && data.robots.length > 0) {
            robots = data.robots.map((r) => {
                const bot = new Robot({
                    id: r.id,
                    name: r.name,
                    role: r.role,
                    x: r.x,
                    y: r.y,
                    heading: r.heading,
                    battery: r.battery,
                    maxBattery: r.maxBattery,
                    health: r.health,
                    maxHealth: r.maxHealth,
                    dust: r.dust || 0,
                    preferredResource: r.preferredResource || null,
                    autoDispatch: true,
                });
                if (r.cargo && r.cargo.amount > 0 && r.cargo.type) {
                    bot.cargo.type = r.cargo.type;
                    bot.cargo.amount = r.cargo.amount;
                }
                bot.tripsCompleted = r.tripsCompleted || 0;
                bot.totalDeposited = r.totalDeposited || 0;
                bot.repairedCount = r.repairedCount || 0;
                bot.cleanedCount = r.cleanedCount || 0;
                if (r.state === "BROKEN") {
                    bot.breakDown("Damaged", resources);
                }
                return bot;
            });
        } else {
            spawnStarterRobots();
        }

        state.sessionTime = Number(data.sessionTime) || 0;
        state.selectedRobotId = null;
        state.hoveredRobotId = null;
        state.loadingFromSave = true;
        camera.reset();
        syncInventoryHud();
        syncPowerHud();
        syncHudMeta();
        fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
        return true;
    }

    function resetSession() {
        stopPointerMining();
        stopCameraDrag();
        setBuildMode(null);
        pressedKeys.clear();
        resources.stopAllMining();
        buildings.clear(powerGrid);
        massDriver.reset(powerGrid);
        hazards.clear();
        state.sessionTime = 0;
        state.autoSaveTimer = 0;
        inventory.reset(INITIAL_INVENTORY);
        powerGrid.reset(135);
        resources.generate(terrain);
        spawnStarterRobots();
        camera.reset();
        syncInventoryHud();
        syncPowerHud();
        syncHudMeta();
    }

    function syncOverlayUI(activeState) {
        const isTitle = activeState === GAME_STATES.TITLE;
        const isPlaying = activeState === GAME_STATES.PLAYING;
        const isPaused = activeState === GAME_STATES.PAUSED;
        const isGameOver = activeState === GAME_STATES.GAMEOVER;

        if (ui.panelTitle) {
            ui.panelTitle.classList.toggle("hidden", !isTitle);
        }
        if (ui.inventoryHud) {
            ui.inventoryHud.classList.toggle("hidden", !isPlaying);
        }
        if (ui.playingControls) {
            ui.playingControls.classList.toggle("hidden", !isPlaying);
        }
        if (ui.buildToolbar) {
            ui.buildToolbar.classList.toggle("hidden", !isPlaying);
        }
        fleetPanel.syncVisibility(isPlaying);
        if (isPlaying) {
            fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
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
        if (ui.brownoutVignette) {
            ui.brownoutVignette.classList.toggle("hidden", !(isPlaying && powerGrid.isBrownout));
        }
        if (isGameOver) {
            const won = massDriver.isVictory;
            if (ui.panelGameover) {
                ui.panelGameover.classList.toggle("is-victory", won);
            }
            if (ui.gameoverEyebrow) {
                ui.gameoverEyebrow.textContent = won ? "Victory Quota Achieved" : "Mission Terminated";
                ui.gameoverEyebrow.classList.toggle("eyebrow-victory", won);
                ui.gameoverEyebrow.classList.toggle("eyebrow-danger", !won);
            }
            if (ui.gameoverHeading) {
                ui.gameoverHeading.textContent = won ? "Mission Victory" : "Game Over";
            }
            if (ui.gameoverSummary) {
                const snap = inventory.getSnapshot();
                ui.gameoverSummary.textContent = won
                    ? `Launched ${massDriver.podsLaunched}/${massDriver.victoryQuota} pods in ${formatClock(state.sessionTime)} (SOL ${powerGrid.dayCount}) | Strikes survived: ${hazards.strikeCount}`
                    : `Session ${formatClock(state.sessionTime)} | PODS ${massDriver.podsLaunched}/${massDriver.victoryQuota} | MTL ${Math.floor(snap.metal)} FUEL ${Math.floor(snap.fuel)}`;
            }
        }
    }

    function renderLunarShadowOverlay(renderCtx) {
        const term = powerGrid.terminator;
        const w = terrain.worldWidth;
        const h = terrain.worldHeight;
        const tilt = h * 0.22; // angled orbital shadow matching NW sun vector
        const softBand = w * 0.14;
        const nightFill = "rgba(2, 5, 16, 0.72)";
        const twilightEdge = "rgba(42, 48, 96, 0.28)";

        if (term.mode === "DAY" && powerGrid.sunlight >= 0.99) {
            return;
        }

        renderCtx.save();
        renderCtx.beginPath();
        renderCtx.rect(0, 0, w, h);
        renderCtx.clip();

        if (term.mode === "NIGHT" || (term.mode === "OVERRIDE" && term.darkness >= 0.98)) {
            renderCtx.fillStyle = nightFill;
            renderCtx.fillRect(0, 0, w, h);
            renderCtx.restore();
            return;
        }

        if (term.mode === "OVERRIDE") {
            renderCtx.fillStyle = `rgba(2, 5, 16, ${(term.darkness * 0.72).toFixed(3)})`;
            renderCtx.fillRect(0, 0, w, h);
            renderCtx.restore();
            return;
        }

        // Dynamic sweeping angled terminator front (left -> right)
        const edgeX = term.edge * w;
        const grad = renderCtx.createLinearGradient(
            edgeX - softBand,
            0,
            edgeX + softBand + tilt,
            h * 0.4
        );

        if (term.mode === "DUSK") {
            // Left of terminator is night; right side remains sunlit
            grad.addColorStop(0, nightFill);
            grad.addColorStop(0.42, nightFill);
            grad.addColorStop(0.62, twilightEdge);
            grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        } else {
            // DAWN: Left side clears into sunlight; receding shadow drifts right
            grad.addColorStop(0, "rgba(0, 0, 0, 0)");
            grad.addColorStop(0.38, twilightEdge);
            grad.addColorStop(0.58, nightFill);
            grad.addColorStop(1, nightFill);
        }

        renderCtx.fillStyle = grad;
        renderCtx.fillRect(0, 0, w, h);
        renderCtx.restore();
    }

    function renderTacticalOverlays(renderCtx) {
        const zoom = camera.zoom;

        // 1. ROUTES overlay: show all active robot A* paths across the map
        if (overlays.routes) {
            renderCtx.save();
            renderCtx.lineWidth = Math.max(1.2, 1.8 / zoom);
            renderCtx.setLineDash([5, 5]);
            for (let i = 0; i < robots.length; i++) {
                const r = robots[i];
                if (!r.path || r.pathIndex >= r.path.length) {
                    continue;
                }
                renderCtx.strokeStyle = `rgba(${r.roleConfig.rgb}, 0.78)`;
                renderCtx.beginPath();
                renderCtx.moveTo(r.position.x, r.position.y);
                for (let p = r.pathIndex; p < r.path.length; p++) {
                    renderCtx.lineTo(r.path[p].x, r.path[p].y);
                }
                renderCtx.stroke();

                const end = r.path[r.path.length - 1];
                renderCtx.fillStyle = r.roleConfig.color;
                renderCtx.beginPath();
                renderCtx.arc(end.x, end.y, 3.2, 0, Math.PI * 2);
                renderCtx.fill();
            }
            renderCtx.setLineDash([]);
            renderCtx.restore();
        }

        // 2. PWR overlay: compact live kW tags above buildings
        if (overlays.power && buildings.list.length > 0) {
            renderCtx.save();
            renderCtx.font = "700 8.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
            renderCtx.textAlign = "center";
            renderCtx.textBaseline = "top";
            for (let i = 0; i < buildings.list.length; i++) {
                const b = buildings.list[i];
                const cfg = BUILDING_CONFIG[b.type];
                let tag = "";
                let color = "#cbd5e1";
                if (cfg.solarOutput > 0) {
                    const kw = cfg.solarOutput * powerGrid.sunlight * (b.efficiency !== undefined ? b.efficiency : 1);
                    tag = powerGrid.isNight ? "OFF" : `+${kw.toFixed(0)}kW`;
                    color = powerGrid.isNight ? "#94a3b8" : "#fde047";
                } else if (cfg.batteryBonus > 0) {
                    tag = `${Math.round(powerGrid.batteryRatio * 100)}%`;
                    color = powerGrid.isBrownout ? "#f87171" : "#6ee7b7";
                } else if (b.type === BUILDING_TYPES.MASS_DRIVER && massDriver.spikeActive) {
                    tag = `-${cfg.demand + massDriver.launchSpikeKw}kW`;
                    color = "#7dd3fc";
                } else if (cfg.demand > 0) {
                    tag = `-${cfg.demand}kW`;
                    color = powerGrid.isBrownout ? "#f87171" : "#e2e8f0";
                }
                if (tag) {
                    renderCtx.fillStyle = "rgba(3, 7, 16, 0.85)";
                    renderCtx.fillRect(b.x - 19, b.y + 22, 38, 11);
                    renderCtx.fillStyle = color;
                    renderCtx.fillText(tag, b.x, b.y + 23.5);
                }
            }
            renderCtx.restore();
        }

        // 3. BAT/HP overlay: crisp dual bars under every rover
        if (overlays.health) {
            renderCtx.save();
            const barW = 26;
            const barH = 3;
            for (let i = 0; i < robots.length; i++) {
                const r = robots[i];
                const bx = r.position.x - barW * 0.5;
                const by = r.position.y + r.radius + 5;
                renderCtx.fillStyle = "rgba(3, 7, 16, 0.9)";
                renderCtx.fillRect(bx - 1, by - 1, barW + 2, barH * 2 + 3);
                renderCtx.fillStyle = r.batteryRatio <= 0.28 ? "#ef4444" : "#34d399";
                renderCtx.fillRect(bx, by, barW * r.batteryRatio, barH);
                renderCtx.fillStyle = r.healthRatio <= 0.4 ? "#ef4444" : "#38bdf8";
                renderCtx.fillRect(bx, by + barH + 1, barW * r.healthRatio, barH);
            }
            renderCtx.restore();
        }
    }

    function drawWorld(renderCtx, options = {}) {
        const shake = hazards.getShakeOffset();
        renderCtx.save();
        renderCtx.translate(shake.x, shake.y);
        camera.applyTransform(renderCtx);
        terrain.render(renderCtx, viewport.dpr, camera.zoom, {
            hoveredTile: state.selectedBuildType ? null : options.hoveredTile || null,
            pulse: options.pulse || 1,
        });
        tireTracks.render(renderCtx);
        hazards.renderGround(renderCtx);
        depot.render(renderCtx, {
            zoom: camera.zoom,
            brownout: powerGrid.isBrownout,
            hideLabel: Boolean(options.hideLabel),
        });
        buildings.render(renderCtx, terrain, depot, powerGrid, camera.zoom, {
            showPowerLinks: overlays.power,
        });
        resources.render(renderCtx, terrain, {
            zoom: camera.zoom,
            hideBars: Boolean(options.hideBars),
        });
        for (let i = 0; i < robots.length; i++) {
            const robot = robots[i];
            robot.render(renderCtx, {
                zoom: camera.zoom,
                resources,
                selected: robot.id === state.selectedRobotId,
                hovered: robot.id === state.hoveredRobotId,
            });
        }

        // Dynamic sweeping lunar day/night terminator shadow overlay
        renderLunarShadowOverlay(renderCtx);

        // Luminous elements stay bright & glowing above the shadow overlay
        depot.renderBeaconGlow(renderCtx, {
            zoom: camera.zoom,
            brownout: powerGrid.isBrownout,
        });
        buildings.renderGlowLayer(renderCtx, terrain, powerGrid, camera.zoom);
        for (let i = 0; i < robots.length; i++) {
            robots[i].renderHeadingGlow(renderCtx, camera.zoom);
        }
        particles.render(renderCtx, camera.zoom);
        massDriver.renderGlowAndPods(renderCtx, powerGrid, camera.zoom);
        hazards.renderTelegraphs(renderCtx, camera.zoom);
        renderTacticalOverlays(renderCtx);

        // Placement ghost preview when building structures
        if (state.selectedBuildType && state.hoveredTile) {
            buildings.renderGhost(
                renderCtx,
                state.selectedBuildType,
                state.hoveredTile.col,
                state.hoveredTile.row,
                { terrain, depot, resources, inventory, powerGrid, robots },
                camera.zoom
            );
        }

        renderCtx.restore();
    }

    function registerGameStates() {
        stateManager.registerHandler(GAME_STATES.TITLE, {
            onEnter: () => {
                state.hoveredTile = null;
                state.hoveredWorld = null;
                state.hoveredRobotId = null;
                syncContinueButton();
            },
            update: (dt) => {
                depot.update(dt);
            },
            render: (renderCtx) => {
                drawWorld(renderCtx, { hideBars: true });
            },
        });

        stateManager.registerHandler(GAME_STATES.PLAYING, {
            onEnter: (prevState) => {
                if (state.loadingFromSave) {
                    state.loadingFromSave = false;
                } else if (prevState === GAME_STATES.TITLE || prevState === GAME_STATES.GAMEOVER) {
                    resetSession();
                }
                updateHoveredTile();
                syncInventoryHud();
                syncPowerHud();
                syncHudMeta();
            },
            onExit: () => {
                stopPointerMining();
                stopCameraDrag();
                pressedKeys.clear();
                audio.updateDrillHum(0, true);
            },
            update: (dt) => {
                state.sessionTime += dt;

                const pan = readPanInput();
                if (pan.x !== 0 || pan.y !== 0) {
                    camera.updatePanInput(pan.x, pan.y, dt);
                    updateHoveredTile();
                }

                depot.update(dt);
                buildings.update(dt, { inventory, powerGrid, particles });
                resources.update(dt);
                tireTracks.update(dt);
                particles.update(dt);
                hazards.update(dt, {
                    terrain,
                    depot,
                    buildings,
                    robots,
                    particles,
                    resources,
                    powerGrid,
                    inventory,
                });
                massDriver.update(dt, {
                    powerGrid,
                    particles,
                    hazards,
                    buildings,
                });

                const chargingCount = robots.filter((r) => r.state === ROBOT_STATES.CHARGING).length;
                powerGrid.setChargingDemand(chargingCount * 10);
                powerGrid.update(dt);

                const robotContext = {
                    terrain,
                    resources,
                    depot,
                    inventory,
                    tracks: tireTracks,
                    pathfinder,
                    robots,
                    particles,
                    powerGrid,
                    buildings,
                    automationRules,
                };
                for (let i = 0; i < robots.length; i++) {
                    robots[i].update(dt, robotContext);
                }
                resolveRobotCollisions(robots, terrain, depot, buildings);

                if (state.miningNodeId !== null) {
                    const node = resources.getNodeById(state.miningNodeId);
                    if (node && !node.depleted) {
                        const meta = resources.getMeta(node.type);
                        const result = resources.mineNode(node, meta.harvestRate * dt);
                        if (result.extracted > 0) {
                            depot.deposit(result.type, result.extracted, inventory);
                            state.manualSparkTimer += dt;
                            if (state.manualSparkTimer >= 0.08) {
                                state.manualSparkTimer %= 0.08;
                                const rect = terrain.tileToWorld(node.col, node.row);
                                particles.spawnSparks(
                                    rect.x + rect.size * 0.5,
                                    rect.y + rect.size * 0.5,
                                    {
                                        count: 3,
                                        color: meta.colorLight,
                                        accentColor: meta.color,
                                        speed: 56,
                                    }
                                );
                            }
                        }
                        if (result.depleted) {
                            state.miningNodeId = null;
                            state.manualSparkTimer = 0;
                        }
                    } else {
                        state.miningNodeId = null;
                        state.manualSparkTimer = 0;
                    }
                }

                const activeDrills =
                    robots.filter((r) => r.state === ROBOT_STATES.MINING).length +
                    (state.miningNodeId !== null ? 1 : 0);
                audio.updateDrillHum(activeDrills, false);

                if (state.saveToastTimer > 0) {
                    state.saveToastTimer = Math.max(0, state.saveToastTimer - dt);
                    if (state.saveToastTimer === 0 && ui.saveBtn) {
                        ui.saveBtn.textContent = "Save";
                    }
                }

                state.autoSaveTimer += dt;
                if (state.autoSaveTimer >= AUTO_SAVE_INTERVAL) {
                    state.autoSaveTimer = 0;
                    saveGame(false);
                }

                if (state.sessionTime - state.lastHudSync >= 0.1) {
                    state.lastHudSync = state.sessionTime;
                    syncPowerHud();
                    syncHudMeta();
                    fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
                }
            },
            render: (renderCtx) => {
                const pulse = 0.85 + 0.15 * Math.sin(state.sessionTime * 5);
                drawWorld(renderCtx, {
                    hoveredTile: state.hoveredTile,
                    pulse,
                });
                drawTileInspector(renderCtx);
            },
        });

        stateManager.registerHandler(GAME_STATES.PAUSED, {
            render: (renderCtx) => {
                drawWorld(renderCtx, {
                    hoveredTile: state.hoveredTile,
                    pulse: 0.45,
                });
            },
        });

        stateManager.registerHandler(GAME_STATES.GAMEOVER, {
            update: (dt) => {
                depot.update(dt);
            },
            render: (renderCtx) => {
                drawWorld(renderCtx, { hideBars: true });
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
        const offsetX = camera.x - terrain.worldWidth * 0.5;
        const offsetY = camera.y - terrain.worldHeight * 0.5;

        for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            const parallax = 0.04 + star.depth * 0.1;
            const rawX = (star.x * width - offsetX * parallax) % width;
            const rawY = (star.y * height - offsetY * parallax) % height;
            const sx = rawX < 0 ? rawX + width : rawX;
            const sy = rawY < 0 ? rawY + height : rawY;

            const twinkle = 0.72 + 0.28 * Math.sin(time * star.twinkleSpeed + star.twinklePhase);
            const alpha = star.baseAlpha * twinkle;

            ctx.fillStyle = `rgba(${star.rgb}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawTileInspector(renderCtx) {
        const pad = 16;
        const inspectedRobot =
            robots.find((r) => r.id === state.hoveredRobotId) ||
            getSelectedRobot();

        renderCtx.save();
        renderCtx.textAlign = "right";
        renderCtx.textBaseline = "bottom";
        renderCtx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

        if (inspectedRobot) {
            const batPct = Math.round(inspectedRobot.batteryRatio * 100);
            const dustPct = Math.round((inspectedRobot.dust || 0) * 100);
            const spdPct = Math.round((inspectedRobot.dustSpeedFactor || 1) * 100);
            const cargoText = `${Math.floor(inspectedRobot.cargo.amount)}/${inspectedRobot.cargoCapacity}`;
            renderCtx.fillStyle = inspectedRobot.state === ROBOT_STATES.BROKEN
                ? "#f87171"
                : inspectedRobot.roleConfig.color;
            renderCtx.fillText(
                `${inspectedRobot.name} [${inspectedRobot.role}]  ${inspectedRobot.state}  |  BAT ${batPct}%  |  CARGO ${cargoText}  |  DUST ${dustPct}% (${spdPct}% SPD)`,
                viewport.width - pad,
                viewport.height - pad
            );
            renderCtx.restore();
            return;
        }

        if (!state.hoveredTile || !state.hoveredWorld) {
            renderCtx.restore();
            return;
        }

        const colStr = String(state.hoveredTile.col).padStart(2, "0");
        const rowStr = String(state.hoveredTile.row).padStart(2, "0");
        const wx = Math.round(state.hoveredWorld.x);
        const wy = Math.round(state.hoveredWorld.y);
        const node = resources.getNodeAt(state.hoveredTile.col, state.hoveredTile.row);

        if (state.selectedBuildType && state.hoveredTile) {
            const cfg = BUILDING_CONFIG[state.selectedBuildType];
            const check = buildings.canPlace(
                state.selectedBuildType,
                state.hoveredTile.col,
                state.hoveredTile.row,
                { terrain, depot, resources, inventory, robots }
            );
            renderCtx.fillStyle = check.valid ? "#34d399" : "#f87171";
            renderCtx.fillText(
                `BUILD ${cfg.label.toUpperCase()} (${cfg.cost.metal} MTL)  //  ${check.reason.toUpperCase()}`,
                viewport.width - pad,
                viewport.height - pad
            );
            renderCtx.restore();
            return;
        }

        const hoveredBuilding = state.hoveredTile
            ? buildings.getBuildingAt(state.hoveredTile.col, state.hoveredTile.row)
            : null;
        if (hoveredBuilding) {
            const cfg = BUILDING_CONFIG[hoveredBuilding.type];
            let info = "";
            if (cfg.solarOutput > 0) {
                const effPct = Math.round((hoveredBuilding.efficiency !== undefined ? hoveredBuilding.efficiency : 1) * 100);
                const dustPct = Math.round((hoveredBuilding.dust || 0) * 100);
                const out = powerGrid.isNight
                    ? "OFFLINE (NIGHT)"
                    : `+${(cfg.solarOutput * powerGrid.sunlight * (hoveredBuilding.efficiency || 1)).toFixed(1)} kW`;
                info = `${out}  •  EFF ${effPct}%  DUST ${dustPct}%${dustPct >= 10 ? " (CLICK CLEAN)" : ""}`;
            } else if (cfg.batteryBonus > 0) {
                info = `+${cfg.batteryBonus} kWh BUFFER (${Math.round(powerGrid.batteryRatio * 100)}%)`;
            } else if (hoveredBuilding.type === BUILDING_TYPES.CHARGING_PAD) {
                info = `INDUCTION PAD  -${cfg.demand} kW  •  R-CLICK SALVAGE`;
            } else if (hoveredBuilding.type === BUILDING_TYPES.MASS_DRIVER) {
                const status = massDriver.state === "CHARGING_LAUNCH"
                    ? `SURGING +${massDriver.launchSpikeKw}kW`
                    : `PODS ${massDriver.podsLaunched}/${massDriver.victoryQuota}  •  [U] LAUNCH`;
                info = `${status}  •  HP ${Math.round(hoveredBuilding.health)}%`;
            } else {
                const status = hoveredBuilding.backlogged
                    ? "BACKLOGGED"
                    : hoveredBuilding.active
                      ? "PROCESSING"
                      : "STANDBY";
                const totalIn = Math.floor(hoveredBuilding.inputBuffer + (hoveredBuilding.altInputBuffer || 0));
                info = `${status} ${Math.round((hoveredBuilding.cycleProgress || 0) * 100)}%  IN ${totalIn}/${hoveredBuilding.inputCapacity}  OUT ${Math.floor(hoveredBuilding.outputBuffer)}/${hoveredBuilding.outputCapacity}`;
            }
            renderCtx.fillStyle = cfg.color;
            renderCtx.fillText(
                `TILE [${colStr},${rowStr}]  ${cfg.label.toUpperCase()}  //  ${info}`,
                viewport.width - pad,
                viewport.height - pad
            );
        } else if (depot.isOccupiedTile(state.hoveredTile.col, state.hoveredTile.row)) {
            renderCtx.fillStyle = "#fbbf24";
            renderCtx.fillText(
                `W(${wx},${wy})  TILE [${colStr},${rowStr}]  COMMAND DEPOT  //  UNLOAD R=${depot.unloadRadiusTiles.toFixed(1)}t`,
                viewport.width - pad,
                viewport.height - pad
            );
        } else if (node) {
            const rMeta = resources.getMeta(node.type);
            const status = node.depleted
                ? "DEPLETED"
                : `${Math.ceil(node.amount)}/${node.maxAmount} (${Math.round(node.ratio * 100)}%)`;
            renderCtx.fillStyle = node.depleted
                ? "rgba(148, 163, 184, 0.85)"
                : rMeta.color;
            renderCtx.fillText(
                `W(${wx},${wy})  TILE [${colStr},${rowStr}]  ${rMeta.label}  //  ${status}`,
                viewport.width - pad,
                viewport.height - pad
            );
        } else {
            const tMeta = terrain.getMeta(state.hoveredTile.type);
            const zoneTag = depot.isInUnloadZone(state.hoveredWorld.x, state.hoveredWorld.y)
                ? "  •  UNLOAD ZONE"
                : "";
            renderCtx.fillStyle = `rgba(${tMeta.accentRgb}, 0.95)`;
            renderCtx.fillText(
                `W(${wx},${wy})  TILE [${colStr},${rowStr}]  ${tMeta.label}  //  ${tMeta.status}${zoneTag}`,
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
        const camX = Math.round(camera.x);
        const camY = Math.round(camera.y);

        ctx.save();
        ctx.textBaseline = "bottom";
        ctx.textAlign = "left";
        ctx.font = "400 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
        ctx.fillText(
            `STATE ${stateManager.current}  |  ${fpsLabel}  |  CAM (${camX},${camY}) @ ${camera.zoom.toFixed(2)}x  |  ${width}x${height} CSS  |  DPR ${dpr.toFixed(2)}`,
            pad,
            height - pad
        );
        ctx.restore();
    }

    function update(dt) {
        if (stateManager.current !== GAME_STATES.PAUSED) {
            state.ambientTime += dt;
        }
        stateManager.update(dt);
    }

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

    function toggleSelectedRobotFault() {
        const robot = getSelectedRobot() || robots[0];
        if (!robot) {
            return;
        }
        if (robot.state === ROBOT_STATES.BROKEN) {
            robot.repair(0.5, resources);
        } else {
            robot.breakDown("Manual fault test", resources);
        }
        syncHudMeta();
    }

    function syncMuteUi() {
        if (ui.muteBtn) {
            ui.muteBtn.textContent = audio.isMuted ? "Muted" : "Audio";
        }
    }

    function cleanAllEquipment() {
        buildings.cleanAll({ powerGrid, particles });
        for (let i = 0; i < robots.length; i++) {
            robots[i].clean(particles);
        }
        audio.playCleanPuff();
        syncPowerHud();
        syncHudMeta();
    }

    function handleAction(action) {
        switch (action) {
            case "play":
            case "resume":
            case "restart":
                state.loadingFromSave = false;
                stateManager.transition(GAME_STATES.PLAYING);
                break;
            case "continue":
                if (loadSavedGame()) {
                    stateManager.transition(GAME_STATES.PLAYING);
                } else {
                    stateManager.transition(GAME_STATES.PLAYING);
                }
                break;
            case "save-game":
                saveGame(true);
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
            case "reset-camera":
                camera.reset();
                updateHoveredTile();
                syncHudMeta();
                render();
                break;
            case "toggle-eclipse":
                toggleEclipse();
                break;
            case "skip-phase":
                powerGrid.skipToNextPhase();
                syncPowerHud();
                break;
            case "clean-all":
                cleanAllEquipment();
                break;
            case "toggle-mute":
                audio.unlock();
                audio.toggleMute();
                syncMuteUi();
                break;
            case "trigger-meteor":
                hazards.triggerStrike(terrain, { depot, buildings });
                break;
            case "launch-pod":
                massDriver.startLaunch({ inventory, powerGrid, buildings });
                syncInventoryHud();
                syncPowerHud();
                break;
            case "cancel-build":
                setBuildMode(null);
                break;
            case "spawn-hauler":
                deployHauler();
                break;
            case "spawn-maint":
                deployMaintenanceBot();
                break;
            default:
                break;
        }
    }

    function handlePointerDown(event) {
        if (stateManager.current !== GAME_STATES.PLAYING) {
            return;
        }

        const rect = canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        state.pointerX = sx;
        state.pointerY = sy;

        if (event.button === 1) {
            event.preventDefault();
            stopPointerMining();
            camera.beginDrag(event.pointerId, sx, sy);
            canvas.classList.add("is-panning");
            if (canvas.setPointerCapture) {
                try {
                    canvas.setPointerCapture(event.pointerId);
                } catch (_) {
                    // Ignore capture errors on synthetic events
                }
            }
            return;
        }

        if (event.button === 2 && state.selectedBuildType) {
            event.preventDefault();
            setBuildMode(null);
            return;
        }

        if (event.button !== 0) {
            return;
        }

        // Build placement takes priority when a structure is selected
        if (state.selectedBuildType) {
            const tile = camera.screenToTile(sx, sy, terrain);
            if (tile) {
                const res = buildings.place(state.selectedBuildType, tile.col, tile.row, {
                    terrain,
                    depot,
                    resources,
                    inventory,
                    powerGrid,
                    particles,
                    robots,
                });
                audio.playPlaceClick(res.placed);
                if (res.placed) {
                    syncInventoryHud();
                    syncPowerHud();
                    syncHudMeta();
                }
            }
            return;
        }

        const worldPos = camera.screenToWorld(sx, sy);
        const hitRobot = findRobotAtWorld(worldPos.x, worldPos.y);
        if (hitRobot) {
            state.selectedRobotId = hitRobot.id;
            if (hitRobot.dust >= 0.15) {
                hitRobot.clean(particles);
            }
            stopPointerMining();
            return;
        }

        // Click a dusty Solar Panel to brush it back to 100% output
        const clickedTile = camera.screenToTile(sx, sy, terrain);
        const clickedBuilding = clickedTile
            ? buildings.getBuildingAt(clickedTile.col, clickedTile.row)
            : null;
        if (clickedBuilding && clickedBuilding.type === BUILDING_TYPES.SOLAR_PANEL && clickedBuilding.dust >= 0.08) {
            buildings.cleanBuilding(clickedBuilding, { powerGrid, particles });
            audio.playCleanPuff();
            syncPowerHud();
            stopPointerMining();
            return;
        }

        state.selectedRobotId = null;
        state.pointerDown = true;
        updateHoveredTile();

        const tile = state.hoveredTile;
        const node = tile ? resources.getNodeAt(tile.col, tile.row) : null;
        if (node && !node.depleted) {
            state.miningNodeId = node.id;
            resources.setMiningActive(node.id, true);
        }
    }

    function handlePointerMove(event) {
        const rect = canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        state.pointerX = sx;
        state.pointerY = sy;

        if (camera.isDragging) {
            camera.updateDrag(event.pointerId, sx, sy);
        }

        updateHoveredTile();
    }

    function handlePointerUp(event) {
        if (camera.endDrag(event.pointerId)) {
            canvas.classList.remove("is-panning");
            if (canvas.releasePointerCapture) {
                try {
                    canvas.releasePointerCapture(event.pointerId);
                } catch (_) {
                    // Ignore release errors if not captured
                }
            }
        }
        stopPointerMining();
    }

    function handlePointerLeave() {
        if (!camera.isDragging) {
            state.pointerX = -1;
            state.pointerY = -1;
            state.hoveredTile = null;
            state.hoveredWorld = null;
            state.hoveredRobotId = null;
            stopPointerMining();
        }
    }

    function handleWheel(event) {
        if (stateManager.current !== GAME_STATES.PLAYING) {
            return;
        }
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        state.pointerX = sx;
        state.pointerY = sy;

        if (camera.handleWheel(sx, sy, event.deltaY, event.deltaMode)) {
            updateHoveredTile();
            syncHudMeta();
        }
    }

    function isPanKey(key) {
        return (
            key === "w" ||
            key === "a" ||
            key === "s" ||
            key === "d" ||
            key === "arrowup" ||
            key === "arrowdown" ||
            key === "arrowleft" ||
            key === "arrowright"
        );
    }

    function handleKeyDown(event) {
        const key = event.key.toLowerCase();
        const current = stateManager.current;

        if (current === GAME_STATES.PLAYING && isPanKey(key)) {
            event.preventDefault();
            pressedKeys.add(key);
            return;
        }

        if (event.repeat) {
            return;
        }

        if (current === GAME_STATES.TITLE) {
            if (key === "enter" || key === " ") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PLAYING);
            }
            return;
        }

        if (current === GAME_STATES.PLAYING) {
            if ((event.ctrlKey || event.metaKey) && key === "s") {
                event.preventDefault();
                saveGame(true);
                return;
            }
            if (key === "1") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.SOLAR_PANEL
                        ? null
                        : BUILDING_TYPES.SOLAR_PANEL
                );
            } else if (key === "2") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.BATTERY_BANK
                        ? null
                        : BUILDING_TYPES.BATTERY_BANK
                );
            } else if (key === "3") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.ORE_SMELTER
                        ? null
                        : BUILDING_TYPES.ORE_SMELTER
                );
            } else if (key === "4") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.ICE_REFINERY
                        ? null
                        : BUILDING_TYPES.ICE_REFINERY
                );
            } else if (key === "5") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.CHARGING_PAD
                        ? null
                        : BUILDING_TYPES.CHARGING_PAD
                );
            } else if (key === "6") {
                event.preventDefault();
                deployHauler();
            } else if (key === "7") {
                event.preventDefault();
                deployMaintenanceBot();
            } else if (key === "escape" && state.selectedBuildType) {
                event.preventDefault();
                setBuildMode(null);
            } else if (key === "p" || key === "escape") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.PAUSED);
            } else if (key === "g") {
                event.preventDefault();
                stateManager.transition(GAME_STATES.GAMEOVER);
            } else if (key === "m") {
                event.preventDefault();
                regenerateTerrain();
            } else if (key === "c") {
                event.preventDefault();
                camera.reset();
                updateHoveredTile();
                syncHudMeta();
            } else if (key === "b") {
                event.preventDefault();
                toggleSelectedRobotFault();
            } else if (key === "l") {
                event.preventDefault();
                toggleEclipse();
            } else if (key === "t") {
                event.preventDefault();
                powerGrid.skipToNextPhase();
                syncPowerHud();
            } else if (key === "k") {
                event.preventDefault();
                cleanAllEquipment();
            } else if (key === "v") {
                event.preventDefault();
                audio.unlock();
                audio.toggleMute();
                syncMuteUi();
            } else if (key === "f") {
                event.preventDefault();
                hazards.triggerStrike(terrain, { depot, buildings });
            } else if (key === "8") {
                event.preventDefault();
                setBuildMode(
                    state.selectedBuildType === BUILDING_TYPES.MASS_DRIVER
                        ? null
                        : BUILDING_TYPES.MASS_DRIVER
                );
            } else if (key === "tab") {
                event.preventDefault();
                fleetPanel.toggleCollapsed();
            } else if (key === "u") {
                event.preventDefault();
                massDriver.startLaunch({ inventory, powerGrid, buildings });
                syncInventoryHud();
                syncPowerHud();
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

    function handleKeyUp(event) {
        pressedKeys.delete(event.key.toLowerCase());
    }

    function bindEvents() {
        fleetPanel.bindEvents({
            onBuildHarvester: deployHarvester,
            onBuildHauler: deployHauler,
            onBuildMaintenance: deployMaintenanceBot,
            onPriorityChange: (prio) => {
                applyResourcePriority(prio);
                fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
            },
            onRuleChange: (ruleKey, value) => {
                automationRules[ruleKey] = value;
            },
            onSelectRobot: (id) => {
                const bot = robots.find((r) => r.id === id);
                if (!bot) {
                    return;
                }
                state.selectedRobotId = bot.id;
                camera.panByWorld(bot.position.x - camera.x, bot.position.y - camera.y);
                updateHoveredTile();
                fleetPanel.update(robots, inventory, state.selectedRobotId, automationRules);
            },
        });

        window.addEventListener("pointerdown", () => audio.unlock(), { once: true, passive: true });
        window.addEventListener("keydown", () => audio.unlock(), { once: true });

        document.addEventListener(
            "pointerenter",
            (event) => {
                const target = event.target;
                if (target && target.closest && target.closest("button")) {
                    audio.playUiHover();
                }
            },
            true
        );

        document.querySelectorAll("[data-action]").forEach((button) => {
            button.addEventListener("click", () => {
                handleAction(button.getAttribute("data-action"));
                button.blur();
            });
        });

        ui.buildButtons.forEach((button) => {
            button.addEventListener("click", () => {
                const type = button.getAttribute("data-build");
                setBuildMode(state.selectedBuildType === type ? null : type);
                button.blur();
            });
        });

        ui.overlayBtns.forEach((button) => {
            button.addEventListener("click", () => {
                const key = button.getAttribute("data-overlay");
                if (key && Object.prototype.hasOwnProperty.call(overlays, key)) {
                    overlays[key] = !overlays[key];
                    button.classList.toggle("is-active", overlays[key]);
                }
                button.blur();
            });
        });

        canvas.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            if (state.selectedBuildType) {
                setBuildMode(null);
                return;
            }
            if (stateManager.current === GAME_STATES.PLAYING) {
                const rect = canvas.getBoundingClientRect();
                const tile = camera.screenToTile(event.clientX - rect.left, event.clientY - rect.top, terrain);
                if (tile && buildings.getBuildingAt(tile.col, tile.row)) {
                    const res = buildings.removeAt(tile.col, tile.row, { powerGrid, inventory, particles });
                    if (res.removed) {
                        syncInventoryHud();
                        syncPowerHud();
                        syncHudMeta();
                    }
                }
            }
        });

        canvas.addEventListener("pointerdown", handlePointerDown);
        canvas.addEventListener("auxclick", (event) => {
            if (event.button === 1) {
                event.preventDefault();
            }
        });
        canvas.addEventListener("pointermove", handlePointerMove, { passive: true });
        window.addEventListener("pointerup", handlePointerUp, { passive: true });
        window.addEventListener("pointercancel", handlePointerUp, { passive: true });
        canvas.addEventListener("pointerleave", handlePointerLeave, { passive: true });
        canvas.addEventListener("wheel", handleWheel, { passive: false });

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", () => {
            pressedKeys.clear();
            stopCameraDrag();
            stopPointerMining();
        });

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
            if (document.hidden) {
                if (stateManager.current === GAME_STATES.PLAYING) {
                    saveGame(false);
                }
                pressedKeys.clear();
                stopCameraDrag();
                stopPointerMining();
            } else {
                state.lastTimestamp = performance.now();
            }
        });

        window.addEventListener("beforeunload", () => {
            if (stateManager.current === GAME_STATES.PLAYING) {
                saveGame(false);
            }
        });
    }

    function init() {
        syncInventoryHud();
        syncPowerHud();
        syncContinueButton();
        registerGameStates();
        bindEvents();
        resizeCanvas(true);
        watchDevicePixelRatio();
        startLoop();
    }

    window.LunarFactory = Object.freeze({
        GAME_STATES,
        TERRAIN_TYPES,
        RESOURCE_TYPES,
        INVENTORY_KEYS,
        BUILDING_TYPES,
        ROBOT_STATES,
        ROBOT_ROLES,
        Robot,
        stateManager,
        saveSystem,
        audio,
        camera,
        terrain,
        resources,
        depot,
        powerGrid,
        buildings,
        inventory,
        pathfinder,
        particles,
        hazards,
        massDriver,
        fleetPanel,
        automationRules,
        overlays,
        tireTracks,
        get robots() {
            return robots;
        },
        start: () => stateManager.transition(GAME_STATES.PLAYING),
        pause: () => stateManager.transition(GAME_STATES.PAUSED),
        resume: () => stateManager.transition(GAME_STATES.PLAYING),
        gameOver: () => stateManager.transition(GAME_STATES.GAMEOVER),
        returnToTitle: () => stateManager.transition(GAME_STATES.TITLE),
        resetCamera: () => camera.reset(),
        regenerateTerrain,
        startLoop,
        stopLoop,
    });

    init();
})();
