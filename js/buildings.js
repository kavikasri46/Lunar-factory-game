(() => {
    "use strict";

    const BUILDING_TYPES = Object.freeze({
        SOLAR_PANEL: "SOLAR_PANEL",
        BATTERY_BANK: "BATTERY_BANK",
        ORE_SMELTER: "ORE_SMELTER",
        ICE_REFINERY: "ICE_REFINERY",
        ELECTROLYSIS_PLANT: "ICE_REFINERY",
        CHARGING_PAD: "CHARGING_PAD",
        MASS_DRIVER: "MASS_DRIVER",
    });

    const BUILDING_ORDER = Object.freeze([
        BUILDING_TYPES.SOLAR_PANEL,
        BUILDING_TYPES.BATTERY_BANK,
        BUILDING_TYPES.ORE_SMELTER,
        BUILDING_TYPES.ICE_REFINERY,
        BUILDING_TYPES.CHARGING_PAD,
        BUILDING_TYPES.MASS_DRIVER,
    ]);

    const BUILDING_CONFIG = Object.freeze({
        [BUILDING_TYPES.SOLAR_PANEL]: Object.freeze({
            type: BUILDING_TYPES.SOLAR_PANEL,
            label: "Solar Panel",
            shortLabel: "SOLAR",
            hotkey: "1",
            cost: Object.freeze({ metal: 10 }),
            solarOutput: 18,
            batteryBonus: 0,
            demand: 0,
            color: "#38bdf8",
            accent: "#facc15",
            rgb: "56, 189, 248",
        }),
        [BUILDING_TYPES.BATTERY_BANK]: Object.freeze({
            type: BUILDING_TYPES.BATTERY_BANK,
            label: "Battery Bank",
            shortLabel: "BATTERY",
            hotkey: "2",
            cost: Object.freeze({ metal: 12 }),
            solarOutput: 0,
            batteryBonus: 90,
            demand: 0,
            color: "#34d399",
            accent: "#6ee7b7",
            rgb: "52, 211, 153",
        }),
        [BUILDING_TYPES.ORE_SMELTER]: Object.freeze({
            type: BUILDING_TYPES.ORE_SMELTER,
            label: "Ore Smelter",
            shortLabel: "SMELTER",
            hotkey: "3",
            cost: Object.freeze({ metal: 16 }),
            solarOutput: 0,
            batteryBonus: 0,
            demand: 10,
            cycleDuration: 2.4,
            inputKey: "ore",
            altInputKey: "regolith",
            inputAmount: 2,
            altInputAmount: 4,
            inputCapacity: 20,
            outputKey: "metal",
            outputAmount: 1.5,
            altOutputAmount: 1.0,
            outputCapacity: 20,
            color: "#fb923c",
            accent: "#fde68a",
            rgb: "251, 146, 60",
        }),
        [BUILDING_TYPES.ICE_REFINERY]: Object.freeze({
            type: BUILDING_TYPES.ICE_REFINERY,
            label: "Electrolysis Plant",
            shortLabel: "ELECTROLYSIS",
            hotkey: "4",
            cost: Object.freeze({ metal: 18 }),
            solarOutput: 0,
            batteryBonus: 0,
            demand: 12,
            cycleDuration: 2.4,
            inputKey: "ice",
            inputAmount: 2,
            inputCapacity: 20,
            outputKey: "fuel",
            outputAmount: 2,
            outputCapacity: 20,
            color: "#60a5fa",
            accent: "#bae6fd",
            rgb: "96, 165, 250",
        }),
        [BUILDING_TYPES.CHARGING_PAD]: Object.freeze({
            type: BUILDING_TYPES.CHARGING_PAD,
            label: "Charging Pad",
            shortLabel: "CHARGE",
            hotkey: "5",
            cost: Object.freeze({ metal: 12 }),
            solarOutput: 0,
            batteryBonus: 0,
            demand: 4,
            chargeRadiusTiles: 1.45,
            passable: true,
            color: "#34d399",
            accent: "#a7f3d0",
            rgb: "52, 211, 153",
        }),
        [BUILDING_TYPES.MASS_DRIVER]: Object.freeze({
            type: BUILDING_TYPES.MASS_DRIVER,
            label: "Mass Driver",
            shortLabel: "MASS DRV",
            hotkey: "8",
            cost: Object.freeze({ metal: 45, fuel: 20 }),
            maxCount: 1,
            solarOutput: 0,
            batteryBonus: 0,
            demand: 8,
            color: "#e0f2fe",
            accent: "#38bdf8",
            rgb: "56, 189, 248",
        }),
    });

    /**
     * Manages placeable lunar structures, tile-snapped green/red ghost
     * previews, cost deduction, map occupancy registration, power-grid
     * registration, active refining cycles, and deconstruction.
     */
    function createBuildingManager() {
        /** @type {Array<{ id: number, type: string, col: number, row: number, x: number, y: number, cycleTimer: number, active: boolean }>} */
        let buildings = [];
        /** @type {Map<string, object>} */
        const byTile = new Map();
        /** @type {Array<{ x: number, y: number, age: number, maxAge: number, color: string }>} */
        let rings = [];
        let nextId = 1;
        let animTime = 0;

        function tileKey(col, row) {
            return `${col},${row}`;
        }

        function isTileOccupied(col, row) {
            return byTile.has(tileKey(col, row));
        }

        function isTileBlocking(col, row) {
            const b = byTile.get(tileKey(col, row));
            if (!b) {
                return false;
            }
            const cfg = BUILDING_CONFIG[b.type];
            return !cfg.passable;
        }

        function getChargingPads(terrain) {
            const ts = terrain ? terrain.worldTileSize : 48;
            const pads = [];
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                if (b.type === BUILDING_TYPES.CHARGING_PAD) {
                    const cfg = BUILDING_CONFIG[b.type];
                    pads.push({
                        kind: "PAD",
                        id: b.id,
                        col: b.col,
                        row: b.row,
                        x: b.x,
                        y: b.y,
                        radius: (cfg.chargeRadiusTiles || 1.45) * ts,
                    });
                }
            }
            return pads;
        }

        function getBuildingAt(col, row) {
            return byTile.get(tileKey(col, row)) || null;
        }

        function formatCostLabel(cost) {
            return Object.entries(cost)
                .map(([k, v]) => `${v} ${k === "metal" ? "MTL" : k.toUpperCase()}`)
                .join(" + ");
        }

        function countByType(type) {
            let n = 0;
            for (let i = 0; i < buildings.length; i++) {
                if (buildings[i].type === type) {
                    n++;
                }
            }
            return n;
        }

        function syncPowerGrid(powerGrid) {
            if (!powerGrid) {
                return;
            }
            let extraCapacity = 0;
            for (let i = 0; i < buildings.length; i++) {
                const cfg = BUILDING_CONFIG[buildings[i].type];
                if (cfg.batteryBonus > 0) {
                    extraCapacity += cfg.batteryBonus;
                }
            }
            if (typeof powerGrid.setExtraCapacity === "function") {
                powerGrid.setExtraCapacity(extraCapacity);
            }
        }

        function clear(powerGrid) {
            if (powerGrid) {
                for (let i = 0; i < buildings.length; i++) {
                    const b = buildings[i];
                    powerGrid.unregisterSource(`bld-${b.id}`);
                    powerGrid.unregisterConsumer(`bld-${b.id}`);
                }
                if (typeof powerGrid.setExtraCapacity === "function") {
                    powerGrid.setExtraCapacity(0);
                }
            }
            buildings = [];
            byTile.clear();
            rings = [];
            nextId = 1;
        }

        function isRobotOnTile(col, row, terrain, robots) {
            if (!Array.isArray(robots) || !terrain) {
                return false;
            }
            const rect = terrain.tileToWorld(col, row);
            const margin = 4;
            for (let i = 0; i < robots.length; i++) {
                const p = robots[i].position;
                if (
                    p.x >= rect.x - margin &&
                    p.x <= rect.x + rect.size + margin &&
                    p.y >= rect.y - margin &&
                    p.y <= rect.y + rect.size + margin
                ) {
                    return true;
                }
            }
            return false;
        }

        function canPlace(type, col, row, context = {}) {
            const { terrain, depot, resources, inventory, robots } = context;
            const cfg = BUILDING_CONFIG[type];
            if (!cfg || !terrain) {
                return { valid: false, reason: "Invalid building" };
            }
            if (cfg.maxCount && countByType(type) >= cfg.maxCount) {
                return { valid: false, reason: "Already constructed" };
            }
            const tile = terrain.getTile(col, row);
            if (!tile) {
                return { valid: false, reason: "Out of bounds" };
            }
            if (!terrain.isBuildable(col, row)) {
                return { valid: false, reason: `Blocked: ${tile.type}` };
            }
            if (depot && depot.isOccupiedTile(col, row)) {
                return { valid: false, reason: "Blocked: Command Depot" };
            }
            if (isTileOccupied(col, row)) {
                return { valid: false, reason: "Tile occupied" };
            }
            if (resources && resources.getNodeAt(col, row)) {
                return { valid: false, reason: "Blocked: Deposit" };
            }
            if (isRobotOnTile(col, row, terrain, robots)) {
                return { valid: false, reason: "Rover on tile" };
            }
            if (inventory && !inventory.canAfford(cfg.cost)) {
                return { valid: false, reason: `Need ${formatCostLabel(cfg.cost)}` };
            }
            return { valid: true, reason: `${formatCostLabel(cfg.cost)} • OK` };
        }

        function place(type, col, row, context = {}) {
            const check = canPlace(type, col, row, context);
            const { terrain, inventory, powerGrid, particles, robots } = context;

            if (!check.valid) {
                if (terrain) {
                    const rect = terrain.tileToWorld(col, row);
                    rings.push({
                        x: rect.x + rect.size * 0.5,
                        y: rect.y + rect.size * 0.5,
                        age: 0,
                        maxAge: 0.35,
                        color: "248, 113, 113",
                    });
                }
                return { placed: false, reason: check.reason, building: null };
            }

            const cfg = BUILDING_CONFIG[type];
            if (inventory && !inventory.spend(cfg.cost)) {
                return { placed: false, reason: `Need ${formatCostLabel(cfg.cost)}`, building: null };
            }

            const rect = terrain.tileToWorld(col, row);
            const building = {
                id: nextId++,
                type,
                col,
                row,
                x: rect.x + rect.size * 0.5,
                y: rect.y + rect.size * 0.5,
                cycleTimer: 0,
                cycleProgress: 0,
                active: false,
                maxHealth: 100,
                health: 100,
                dust: 0,
                efficiency: 1,
                inputBuffer: 0,
                altInputBuffer: 0,
                outputBuffer: 0,
                inputCapacity: cfg.inputCapacity || 0,
                outputCapacity: cfg.outputCapacity || 0,
                activeRecipe: cfg.inputKey || null,
                backlogged: false,
            };

            buildings.push(building);
            byTile.set(tileKey(col, row), building);

            // Register structure with power grid
            if (powerGrid) {
                if (cfg.solarOutput > 0) {
                    powerGrid.registerSource(`bld-${building.id}`, cfg.solarOutput, cfg.label, true);
                }
                if (cfg.demand > 0) {
                    powerGrid.registerConsumer(`bld-${building.id}`, cfg.demand, cfg.label);
                }
                syncPowerGrid(powerGrid);
            }

            // Force moving rovers to reroute cleanly if a solid structure blocks their planned path
            const cfgPlaced = BUILDING_CONFIG[type];
            if (!cfgPlaced.passable && Array.isArray(robots)) {
                for (let i = 0; i < robots.length; i++) {
                    const r = robots[i];
                    if (Array.isArray(r.path) && r.path.some((wp) => wp.col === col && wp.row === row)) {
                        r.clearPath();
                    }
                }
            }

            rings.push({
                x: building.x,
                y: building.y,
                age: 0,
                maxAge: 0.55,
                color: "52, 211, 153",
            });

            if (particles) {
                particles.spawnUnloadBurst(building.x, building.y, cfg.color, 10);
            }

            return { placed: true, reason: "Built", building };
        }

        function removeAt(col, row, context = {}) {
            const key = tileKey(col, row);
            const b = byTile.get(key);
            if (!b) {
                return { removed: false, refund: 0 };
            }
            const { powerGrid, inventory, particles } = context;
            const cfg = BUILDING_CONFIG[b.type];

            byTile.delete(key);
            buildings = buildings.filter((item) => item.id !== b.id);

            if (powerGrid) {
                powerGrid.unregisterSource(`bld-${b.id}`);
                powerGrid.unregisterConsumer(`bld-${b.id}`);
                syncPowerGrid(powerGrid);
            }

            const refund = Math.floor((cfg.cost.metal || 0) * 0.5);
            if (inventory && refund > 0) {
                inventory.add("metal", refund);
            }

            rings.push({
                x: b.x,
                y: b.y,
                age: 0,
                maxAge: 0.4,
                color: "250, 204, 21",
            });

            if (particles) {
                particles.spawnSparks(b.x, b.y, {
                    count: 8,
                    color: "#fde68a",
                    accentColor: "#f59e0b",
                    speed: 55,
                });
            }

            return { removed: true, refund, type: b.type };
        }

        function getBuildingById(id) {
            for (let i = 0; i < buildings.length; i++) {
                if (buildings[i].id === id) {
                    return buildings[i];
                }
            }
            return null;
        }

        function depositInput(buildingOrId, amount, resourceKey = null) {
            const b = typeof buildingOrId === "number" ? getBuildingById(buildingOrId) : buildingOrId;
            if (!b || !b.inputCapacity || amount <= 0) {
                return 0;
            }
            const cfg = BUILDING_CONFIG[b.type];
            const totalIn = b.inputBuffer + b.altInputBuffer;
            const space = Math.max(0, b.inputCapacity - totalIn);
            const accepted = Math.min(space, amount);
            if (cfg.altInputKey && resourceKey === cfg.altInputKey) {
                b.altInputBuffer += accepted;
            } else {
                b.inputBuffer += accepted;
            }
            return accepted;
        }

        function withdrawOutput(buildingOrId, maxAmount) {
            const b = typeof buildingOrId === "number" ? getBuildingById(buildingOrId) : buildingOrId;
            if (!b || !b.outputCapacity || maxAmount <= 0) {
                return 0;
            }
            const taken = Math.min(b.outputBuffer, maxAmount);
            b.outputBuffer = Math.max(0, b.outputBuffer - taken);
            b.backlogged = b.outputBuffer >= b.outputCapacity * 0.75;
            return taken;
        }

        function getFactoryJobs(inventory) {
            const pickupJobs = [];
            const supplyJobs = [];

            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const cfg = BUILDING_CONFIG[b.type];
                if (!cfg.cycleDuration) {
                    continue;
                }

                // Priority 1: Pick up backlogged / accumulated outputs for delivery to Command Depot
                if (b.outputBuffer >= 2) {
                    const fullness = b.outputBuffer / Math.max(1, b.outputCapacity);
                    pickupJobs.push({
                        kind: "PICKUP_OUTPUT",
                        buildingId: b.id,
                        col: b.col,
                        row: b.row,
                        x: b.x,
                        y: b.y,
                        resourceKey: cfg.outputKey,
                        available: b.outputBuffer,
                        priority: b.backlogged ? 100 + fullness * 50 : 40 + fullness * 40,
                    });
                }

                // Priority 2: Supply starved factory input buffer from Command Depot inventory
                // Smelters prefer ore, falling back to bulk regolith when ore is unavailable.
                const totalInput = b.inputBuffer + b.altInputBuffer;
                const inputSpace = b.inputCapacity - totalInput;
                let chosenKey = cfg.inputKey;
                let depotAvailable = inventory ? inventory.get(cfg.inputKey) : 0;
                if (depotAvailable < 2 && cfg.altInputKey && inventory) {
                    const altAvail = inventory.get(cfg.altInputKey);
                    if (altAvail >= 4) {
                        chosenKey = cfg.altInputKey;
                        depotAvailable = altAvail;
                    }
                }
                if (inputSpace >= 4 && depotAvailable >= 2) {
                    const hunger = 1 - totalInput / Math.max(1, b.inputCapacity);
                    supplyJobs.push({
                        kind: "SUPPLY_INPUT",
                        buildingId: b.id,
                        col: b.col,
                        row: b.row,
                        x: b.x,
                        y: b.y,
                        resourceKey: chosenKey,
                        needed: inputSpace,
                        available: depotAvailable,
                        priority: 20 + hunger * 60,
                    });
                }
            }

            pickupJobs.sort((a, b) => b.priority - a.priority);
            supplyJobs.sort((a, b) => b.priority - a.priority);
            return { pickupJobs, supplyJobs };
        }

        function damageBuilding(buildingOrId, amount, context = {}) {
            const b = typeof buildingOrId === "number" ? getBuildingById(buildingOrId) : buildingOrId;
            if (!b || amount <= 0) {
                return { damaged: false, destroyed: false };
            }
            b.health = Math.max(0, b.health - amount);
            rings.push({
                x: b.x,
                y: b.y,
                age: 0,
                maxAge: 0.35,
                color: "248, 113, 113",
            });
            if (b.health <= 0) {
                removeAt(b.col, b.row, {
                    powerGrid: context.powerGrid,
                    particles: context.particles,
                    inventory: null, // structural destruction yields no salvage refund
                });
                return { damaged: true, destroyed: true };
            }
            return { damaged: true, destroyed: false, health: b.health };
        }

        function repairBuilding(buildingOrId, particles = null) {
            const b = typeof buildingOrId === "number" ? getBuildingById(buildingOrId) : buildingOrId;
            if (!b || b.health >= b.maxHealth) {
                return false;
            }
            b.health = b.maxHealth;
            if (particles) {
                particles.spawnUnloadBurst(b.x, b.y, "#2dd4bf", 8);
            }
            rings.push({
                x: b.x,
                y: b.y,
                age: 0,
                maxAge: 0.4,
                color: "45, 212, 191",
            });
            return true;
        }

        function cleanBuilding(buildingOrId, context = {}) {
            const b = typeof buildingOrId === "number" ? getBuildingById(buildingOrId) : buildingOrId;
            if (!b || b.dust <= 0.01) {
                return false;
            }
            const { powerGrid, particles } = context;
            b.dust = 0;
            b.efficiency = 1;
            if (powerGrid && typeof powerGrid.setSourceEfficiency === "function") {
                powerGrid.setSourceEfficiency(`bld-${b.id}`, 1);
            }
            if (particles) {
                particles.spawnSparks(b.x, b.y, {
                    count: 8,
                    color: "#e2e8f0",
                    accentColor: "#94a3b8",
                    speed: 44,
                });
            }
            rings.push({
                x: b.x,
                y: b.y,
                age: 0,
                maxAge: 0.4,
                color: "186, 230, 253",
            });
            return true;
        }

        function cleanAll(context = {}) {
            let cleaned = 0;
            for (let i = 0; i < buildings.length; i++) {
                if (cleanBuilding(buildings[i], context)) {
                    cleaned++;
                }
            }
            return cleaned;
        }

        function update(dt, context = {}) {
            animTime += dt;

            // Update placement feedback rings
            let writeIdx = 0;
            for (let i = 0; i < rings.length; i++) {
                const ring = rings[i];
                ring.age += dt;
                if (ring.age < ring.maxAge) {
                    rings[writeIdx++] = ring;
                }
            }
            rings.length = writeIdx;

            const { powerGrid, particles } = context;
            const powered = powerGrid ? !powerGrid.isBrownout : true;

            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const cfg = BUILDING_CONFIG[b.type];

                // Gradual lunar dust coating on exposed solar panels (medium difficulty rate)
                if (cfg.solarOutput > 0) {
                    b.dust = Math.min(1, b.dust + dt * 0.0065);
                    b.efficiency = 1 - b.dust * 0.6; // down to 40% when heavily dust-coated
                    if (powerGrid && typeof powerGrid.setSourceEfficiency === "function") {
                        powerGrid.setSourceEfficiency(`bld-${b.id}`, b.efficiency);
                    }
                }

                if (!cfg.cycleDuration) {
                    b.active = cfg.solarOutput > 0 ? (powerGrid ? powerGrid.sunlight > 0.02 : true) : powered;
                    continue;
                }

                const canRunPrimary = b.inputBuffer >= cfg.inputAmount;
                const canRunAlt = Boolean(cfg.altInputKey && b.altInputBuffer >= cfg.altInputAmount);
                const hasInput = canRunPrimary || canRunAlt;
                const outYield = canRunPrimary ? cfg.outputAmount : cfg.altOutputAmount || cfg.outputAmount;
                const hasOutputRoom = b.outputBuffer + outYield <= b.outputCapacity + 0.001;

                b.activeRecipe = canRunPrimary
                    ? cfg.inputKey
                    : canRunAlt
                      ? cfg.altInputKey
                      : cfg.inputKey;
                b.backlogged = b.outputBuffer >= b.outputCapacity * 0.75 || (!hasOutputRoom && hasInput);
                b.active = powered && hasInput && hasOutputRoom;

                if (!b.active) {
                    b.cycleProgress = cfg.cycleDuration > 0 ? Math.min(1, b.cycleTimer / cfg.cycleDuration) : 0;
                    continue;
                }

                b.cycleTimer += dt;
                if (b.cycleTimer >= cfg.cycleDuration) {
                    b.cycleTimer -= cfg.cycleDuration;
                    if (canRunPrimary) {
                        b.inputBuffer = Math.max(0, b.inputBuffer - cfg.inputAmount);
                        b.outputBuffer = Math.min(b.outputCapacity, b.outputBuffer + cfg.outputAmount);
                    } else if (canRunAlt) {
                        b.altInputBuffer = Math.max(0, b.altInputBuffer - cfg.altInputAmount);
                        b.outputBuffer = Math.min(b.outputCapacity, b.outputBuffer + (cfg.altOutputAmount || cfg.outputAmount));
                    }
                    b.backlogged = b.outputBuffer >= b.outputCapacity * 0.75;
                    if (particles) {
                        particles.spawnUnloadBurst(b.x, b.y, cfg.color, 5);
                    }
                }
                b.cycleProgress = Math.min(1, Math.max(0, b.cycleTimer / cfg.cycleDuration));
            }
        }

        function drawSolarPanel(ctx, x, y, tileSize, sunlight, zoom, ghost = false, dust = 0) {
            const w = tileSize * 0.84;
            const h = tileSize * 0.72;
            const left = x - w * 0.5;
            const top = y - h * 0.5;

            ctx.save();
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.56)";
                ctx.fillRect(left + 4, top + 5, w, h);
            }

            ctx.fillStyle = "#334155";
            ctx.fillRect(x - w * 0.24, y - h * 0.14, w * 0.48, h * 0.28);

            const lit = sunlight > 0.02;
            const grad = ctx.createLinearGradient(left, top, left + w, top + h);
            if (lit) {
                grad.addColorStop(0, "#1d4ed8");
                grad.addColorStop(0.5, "#1e3a8a");
                grad.addColorStop(1, "#0f172a");
            } else {
                grad.addColorStop(0, "#172033");
                grad.addColorStop(1, "#0b1120");
            }
            ctx.fillStyle = grad;
            ctx.strokeStyle = lit ? "rgba(186, 230, 253, 0.72)" : "rgba(100, 116, 139, 0.55)";
            ctx.lineWidth = Math.max(1, 1.3 / zoom);
            ctx.fillRect(left, top, w, h);
            ctx.strokeRect(left, top, w, h);

            ctx.strokeStyle = lit
                ? `rgba(125, 211, 252, ${((0.3 + sunlight * 0.45) * (1 - dust * 0.65)).toFixed(3)})`
                : "rgba(100, 116, 139, 0.28)";
            ctx.lineWidth = Math.max(0.7, 0.9 / zoom);
            ctx.beginPath();
            for (let i = 1; i < 4; i++) {
                const gx = left + (w * i) / 4;
                ctx.moveTo(gx, top + 1);
                ctx.lineTo(gx, top + h - 1);
            }
            for (let j = 1; j < 3; j++) {
                const gy = top + (h * j) / 3;
                ctx.moveTo(left + 1, gy);
                ctx.lineTo(left + w - 1, gy);
            }
            ctx.stroke();

            if (lit && !ghost) {
                ctx.fillStyle = `rgba(254, 249, 195, ${(sunlight * 0.16 * (1 - dust * 0.85)).toFixed(3)})`;
                ctx.beginPath();
                ctx.moveTo(left + 2, top + 2);
                ctx.lineTo(left + w * 0.65, top + 2);
                ctx.lineTo(left + w * 0.3, top + h - 2);
                ctx.lineTo(left + 2, top + h - 2);
                ctx.closePath();
                ctx.fill();
            }

            // Matte lunar dust coating gradually dulls the solar cells
            if (!ghost && dust > 0.03) {
                ctx.fillStyle = `rgba(148, 154, 166, ${(dust * 0.68).toFixed(3)})`;
                ctx.fillRect(left + 1, top + 1, w - 2, h - 2);

                ctx.fillStyle = `rgba(196, 200, 208, ${(dust * 0.45).toFixed(3)})`;
                const specks = Math.floor(dust * 10);
                for (let s = 0; s < specks; s++) {
                    const sx = left + 4 + ((s * 17) % Math.max(1, Math.floor(w - 8)));
                    const sy = top + 4 + ((s * 11 + 5) % Math.max(1, Math.floor(h - 8)));
                    ctx.fillRect(sx, sy, 2, 1.5);
                }
            }

            if (!ghost) {
                ctx.fillStyle = dust >= 0.55 ? "#fb923c" : lit ? "#facc15" : "#475569";
                ctx.beginPath();
                ctx.arc(left + w - 5, top + h - 5, 2.2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        function drawBatteryBank(ctx, x, y, tileSize, batteryRatio, isBrownout, zoom, ghost = false) {
            const w = tileSize * 0.78;
            const h = tileSize * 0.78;
            const left = x - w * 0.5;
            const top = y - h * 0.5;

            ctx.save();
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.58)";
                ctx.fillRect(left + 4.5, top + 5.5, w, h);
            }

            const hullGrad = ctx.createLinearGradient(left, top, left + w, top + h);
            hullGrad.addColorStop(0, "#475569");
            hullGrad.addColorStop(0.55, "#283244");
            hullGrad.addColorStop(1, "#111827");
            ctx.fillStyle = hullGrad;
            ctx.strokeStyle = isBrownout ? "rgba(248, 113, 113, 0.85)" : "rgba(203, 213, 225, 0.55)";
            ctx.lineWidth = Math.max(1, 1.35 / zoom);
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(left, top, w, h, 4) : ctx.rect(left, top, w, h);
            ctx.fill();
            ctx.stroke();

            const fillColor = isBrownout || batteryRatio <= 0.2
                ? "#ef4444"
                : batteryRatio <= 0.45
                  ? "#f59e0b"
                  : "#34d399";
            const cellW = w * 0.28;
            const cellH = h * 0.58;
            const cellY = y - cellH * 0.5;
            const offsets = [-w * 0.2, w * 0.2];

            for (let i = 0; i < offsets.length; i++) {
                const cx = x + offsets[i] - cellW * 0.5;
                ctx.fillStyle = "#090f1d";
                ctx.fillRect(cx, cellY, cellW, cellH);

                const fillH = Math.max(0, cellH * batteryRatio);
                if (fillH > 0) {
                    ctx.fillStyle = fillColor;
                    ctx.fillRect(cx + 1, cellY + cellH - fillH, cellW - 2, fillH);
                }

                ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
                ctx.lineWidth = Math.max(0.7, 0.85 / zoom);
                ctx.strokeRect(cx, cellY, cellW, cellH);
            }

            ctx.fillStyle = "#94a3b8";
            ctx.fillRect(x - w * 0.32, top + 3, w * 0.64, 2.5);
            ctx.restore();
        }

        function drawOreSmelter(ctx, x, y, tileSize, active, isBrownout, zoom, ghost = false) {
            const w = tileSize * 0.84;
            const h = tileSize * 0.84;
            const left = x - w * 0.5;
            const top = y - h * 0.5;

            ctx.save();
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.6)";
                ctx.fillRect(left + 5, top + 6, w, h);
            }

            const grad = ctx.createLinearGradient(left, top, left + w, top + h);
            grad.addColorStop(0, "#52525b");
            grad.addColorStop(0.55, "#2f333d");
            grad.addColorStop(1, "#18181b");
            ctx.fillStyle = grad;
            ctx.strokeStyle = isBrownout ? "#f87171" : "rgba(251, 146, 60, 0.78)";
            ctx.lineWidth = Math.max(1, 1.35 / zoom);
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(left, top, w, h, 4) : ctx.rect(left, top, w, h);
            ctx.fill();
            ctx.stroke();

            // Twin smokestacks / vents
            ctx.fillStyle = "#0f172a";
            ctx.beginPath();
            ctx.arc(left + w * 0.28, top + h * 0.28, w * 0.14, 0, Math.PI * 2);
            ctx.arc(left + w * 0.72, top + h * 0.28, w * 0.14, 0, Math.PI * 2);
            ctx.fill();

            // Glowing furnace crucible core
            const pulse = active ? 0.75 + 0.25 * Math.sin(animTime * 7) : 0.25;
            ctx.fillStyle = isBrownout
                ? "rgba(239, 68, 68, 0.45)"
                : active
                  ? `rgba(251, 146, 60, ${pulse.toFixed(3)})`
                  : "#3f2e24";
            ctx.beginPath();
            ctx.arc(x, y + h * 0.14, w * 0.24, 0, Math.PI * 2);
            ctx.fill();

            if (active && !ghost) {
                ctx.fillStyle = "#fef08a";
                ctx.beginPath();
                ctx.arc(x, y + h * 0.14, w * 0.11, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        function drawIceRefinery(ctx, x, y, tileSize, active, isBrownout, zoom, ghost = false) {
            const w = tileSize * 0.84;
            const h = tileSize * 0.84;
            const left = x - w * 0.5;
            const top = y - h * 0.5;

            ctx.save();
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.6)";
                ctx.fillRect(left + 5, top + 6, w, h);
            }

            const grad = ctx.createLinearGradient(left, top, left + w, top + h);
            grad.addColorStop(0, "#475569");
            grad.addColorStop(0.55, "#1e293b");
            grad.addColorStop(1, "#0f172a");
            ctx.fillStyle = grad;
            ctx.strokeStyle = isBrownout ? "#f87171" : "rgba(56, 189, 248, 0.82)";
            ctx.lineWidth = Math.max(1, 1.35 / zoom);
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(left, top, w, h, 4) : ctx.rect(left, top, w, h);
            ctx.fill();
            ctx.stroke();

            // Twin cryo fuel tanks
            ctx.fillStyle = active ? "#0284c7" : "#1e3a5f";
            ctx.fillRect(left + w * 0.16, top + h * 0.2, w * 0.26, h * 0.6);
            ctx.fillStyle = active ? "#0ea5e9" : "#1e3a5f";
            ctx.fillRect(left + w * 0.58, top + h * 0.2, w * 0.26, h * 0.6);

            // Cross condenser manifold
            ctx.fillStyle = "#cbd5e1";
            ctx.fillRect(left + w * 0.12, y - 2.5, w * 0.76, 5);

            // Active status dot
            ctx.fillStyle = isBrownout ? "#ef4444" : active ? "#bae6fd" : "#475569";
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        function drawChargingPad(ctx, x, y, tileSize, active, isBrownout, zoom, ghost = false) {
            const half = tileSize * 0.44;
            const c = tileSize * 0.16;

            ctx.save();
            // Flush octagonal steel induction pad
            ctx.beginPath();
            ctx.moveTo(x - half + c, y - half);
            ctx.lineTo(x + half - c, y - half);
            ctx.lineTo(x + half, y - half + c);
            ctx.lineTo(x + half, y + half - c);
            ctx.lineTo(x + half - c, y + half);
            ctx.lineTo(x - half + c, y + half);
            ctx.lineTo(x - half, y + half - c);
            ctx.lineTo(x - half, y - half + c);
            ctx.closePath();

            ctx.fillStyle = ghost ? "rgba(16, 185, 129, 0.25)" : "#1f2937";
            ctx.fill();
            ctx.strokeStyle = isBrownout
                ? "rgba(248, 113, 113, 0.85)"
                : "rgba(52, 211, 153, 0.78)";
            ctx.lineWidth = Math.max(1, 1.4 / zoom);
            ctx.stroke();

            // Outer induction coil ring
            const pulse = active ? 0.65 + 0.35 * Math.sin(animTime * 5.5) : 0.35;
            ctx.strokeStyle = isBrownout
                ? `rgba(239, 68, 68, ${(0.55 * pulse).toFixed(3)})`
                : `rgba(52, 211, 153, ${(0.8 * pulse).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.2, 2 / zoom);
            ctx.beginPath();
            ctx.arc(x, y, tileSize * 0.28, 0, Math.PI * 2);
            ctx.stroke();

            // Inner glowing charging core
            ctx.fillStyle = isBrownout
                ? "rgba(239, 68, 68, 0.65)"
                : `rgba(110, 231, 183, ${(0.5 + 0.4 * pulse).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, y, tileSize * 0.12, 0, Math.PI * 2);
            ctx.fill();

            // Crisp lightning glyph hint
            if (!ghost) {
                ctx.fillStyle = "#042f2e";
                ctx.beginPath();
                ctx.moveTo(x + 1.5, y - 4);
                ctx.lineTo(x - 2.5, y + 0.5);
                ctx.lineTo(x + 0.2, y + 0.5);
                ctx.lineTo(x - 1.5, y + 4);
                ctx.lineTo(x + 2.5, y - 0.5);
                ctx.lineTo(x - 0.2, y - 0.5);
                ctx.closePath();
                ctx.fill();
            }

            ctx.restore();
        }

        function drawMassDriver(ctx, x, y, tileSize, isBrownout, zoom, ghost = false) {
            ctx.save();
            ctx.translate(x, y);

            // Heavy octagonal anchor pedestal
            const pr = tileSize * 0.44;
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.65)";
                ctx.beginPath();
                ctx.arc(5, 6, pr, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.fillStyle = "#1e293b";
            ctx.strokeStyle = isBrownout ? "#f87171" : "rgba(56, 189, 248, 0.85)";
            ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
            ctx.beginPath();
            ctx.arc(0, 0, pr, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Angled twin electromagnetic accelerator launch rails pointing NE
            ctx.rotate(-Math.PI * 0.25);

            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.55)";
                ctx.fillRect(-26, -7, 62, 20);
            }

            ctx.fillStyle = "#334155";
            ctx.fillRect(-28, -11, 60, 22);
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            ctx.strokeRect(-28, -11, 60, 22);

            // Twin glowing rail accelerator tracks
            ctx.fillStyle = isBrownout ? "#7f1d1d" : "#0ea5e9";
            ctx.fillRect(-25, -7.5, 54, 3);
            ctx.fillRect(-25, 4.5, 54, 3);

            // Capacitor coil ribs
            ctx.fillStyle = "#94a3b8";
            for (let rx = -20; rx <= 22; rx += 10) {
                ctx.fillRect(rx, -10, 3, 20);
            }

            // Seated cargo pod nose inside breech
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.moveTo(6, 0);
            ctx.lineTo(-8, -3.5);
            ctx.lineTo(-8, 3.5);
            ctx.closePath();
            ctx.fill();

            ctx.restore();
        }

        function drawStructureByType(ctx, type, x, y, tileSize, stateInfo, zoom, ghost = false) {
            if (type === BUILDING_TYPES.SOLAR_PANEL) {
                drawSolarPanel(ctx, x, y, tileSize, stateInfo.sunlight, zoom, ghost, stateInfo.dust || 0);
            } else if (type === BUILDING_TYPES.BATTERY_BANK) {
                drawBatteryBank(ctx, x, y, tileSize, stateInfo.batteryRatio, stateInfo.isBrownout, zoom, ghost);
            } else if (type === BUILDING_TYPES.ORE_SMELTER) {
                drawOreSmelter(ctx, x, y, tileSize, stateInfo.active, stateInfo.isBrownout, zoom, ghost);
            } else if (type === BUILDING_TYPES.ICE_REFINERY) {
                drawIceRefinery(ctx, x, y, tileSize, stateInfo.active, stateInfo.isBrownout, zoom, ghost);
            } else if (type === BUILDING_TYPES.CHARGING_PAD) {
                drawChargingPad(ctx, x, y, tileSize, stateInfo.active, stateInfo.isBrownout, zoom, ghost);
            } else if (type === BUILDING_TYPES.MASS_DRIVER) {
                drawMassDriver(ctx, x, y, tileSize, stateInfo.isBrownout, zoom, ghost);
            }
        }

        function drawPowerLinks(ctx, depot, powerGrid, zoom) {
            if (!depot || buildings.length === 0) {
                return;
            }
            const isBrownout = powerGrid ? powerGrid.isBrownout : false;
            const sunlight = powerGrid ? powerGrid.sunlight : 1;

            ctx.save();
            ctx.lineWidth = Math.max(1, 1.3 / zoom);

            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const cfg = BUILDING_CONFIG[b.type];
                const isSolar = cfg.solarOutput > 0;
                const active = isSolar ? sunlight > 0.02 : !isBrownout;
                const color = isBrownout
                    ? "rgba(239, 68, 68, 0.48)"
                    : active
                      ? `rgba(${cfg.rgb}, 0.42)`
                      : "rgba(100, 116, 139, 0.25)";

                ctx.strokeStyle = color;
                ctx.setLineDash(active ? [6, 6] : [3, 5]);
                ctx.lineDashOffset = active ? -animTime * 18 : 0;
                ctx.beginPath();
                ctx.moveTo(b.x, b.y);
                ctx.lineTo(depot.x, depot.y);
                ctx.stroke();
            }

            ctx.setLineDash([]);
            ctx.restore();
        }

        function drawFactoryBuffers(ctx, b, tileSize, cfg) {
            if (!cfg.cycleDuration || !b.inputCapacity) {
                return;
            }
            const barW = 4;
            const barH = tileSize * 0.56;
            const topY = b.y - barH * 0.5;
            const leftX = b.x - tileSize * 0.44 - barW - 1;
            const rightX = b.x + tileSize * 0.44 + 1;

            // Left bar: raw input buffer (ore/regolith or ice)
            const totalInput = b.inputBuffer + b.altInputBuffer;
            const inRatio = Math.min(1, Math.max(0, totalInput / b.inputCapacity));
            ctx.fillStyle = "rgba(4, 8, 18, 0.88)";
            ctx.fillRect(leftX - 1, topY - 1, barW + 2, barH + 2);
            ctx.fillStyle =
                cfg.inputKey === "ore"
                    ? b.inputBuffer >= cfg.inputAmount || b.altInputBuffer === 0
                        ? "#f59e0b"
                        : "#e2c799"
                    : "#38bdf8";
            const inH = barH * inRatio;
            ctx.fillRect(leftX, topY + barH - inH, barW, inH);

            // Right bar: refined output buffer (metal / fuel)
            const outRatio = Math.min(1, Math.max(0, b.outputBuffer / b.outputCapacity));
            ctx.fillStyle = "rgba(4, 8, 18, 0.88)";
            ctx.fillRect(rightX - 1, topY - 1, barW + 2, barH + 2);
            const blink = b.backlogged && Math.sin(animTime * 9) > 0;
            ctx.fillStyle = blink
                ? "#facc15"
                : cfg.outputKey === "metal"
                  ? "#cbd5e1"
                  : "#fb923c";
            const outH = barH * outRatio;
            ctx.fillRect(rightX, topY + barH - outH, barW, outH);
        }

        function render(ctx, terrain, depot, powerGrid, zoom = 1, options = {}) {
            if (options.showPowerLinks !== false) {
                drawPowerLinks(ctx, depot, powerGrid, zoom);
            }

            const sunlight = powerGrid ? powerGrid.sunlight : 1;
            const batteryRatio = powerGrid ? powerGrid.batteryRatio : 0.7;
            const isBrownout = powerGrid ? powerGrid.isBrownout : false;
            const tileSize = terrain.worldTileSize;

            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                drawStructureByType(
                    ctx,
                    b.type,
                    b.x,
                    b.y,
                    tileSize,
                    { sunlight, batteryRatio, isBrownout, active: b.active, dust: b.dust || 0 },
                    zoom,
                    false
                );
                drawFactoryBuffers(ctx, b, tileSize, BUILDING_CONFIG[b.type]);

                // Compact structural damage HP bar when damaged by micrometeoroids
                if (b.health < b.maxHealth) {
                    const barW = tileSize * 0.72;
                    const barH = 3.5;
                    const bx = b.x - barW * 0.5;
                    const by = b.y + tileSize * 0.46 + 2;
                    const ratio = Math.max(0, b.health / b.maxHealth);
                    ctx.fillStyle = "rgba(4, 8, 18, 0.88)";
                    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
                    ctx.fillStyle = ratio <= 0.35 ? "#ef4444" : "#f59e0b";
                    ctx.fillRect(bx, by, barW * ratio, barH);
                }
            }

            // Placement confirmation / rejection pulse rings
            for (let i = 0; i < rings.length; i++) {
                const ring = rings[i];
                const t = ring.age / ring.maxAge;
                const r = tileSize * (0.35 + t * 0.72);
                ctx.save();
                ctx.strokeStyle = `rgba(${ring.color}, ${((1 - t) * 0.9).toFixed(3)})`;
                ctx.lineWidth = Math.max(1.5, 2.4 / zoom);
                ctx.beginPath();
                ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
        }

        function drawProductionProgressBar(ctx, b, tileSize, cfg, isBrownout, zoom) {
            if (!cfg.cycleDuration) {
                return;
            }
            const barW = Math.max(36, tileSize * 0.88);
            const barH = 6;
            const x = b.x - barW * 0.5;
            const y = b.y - tileSize * 0.5 - barH - 6;

            let label = `${Math.round(b.cycleProgress * 100)}%`;
            let fillColor = cfg.color;
            let borderColor = `rgba(${cfg.rgb}, 0.85)`;
            let textColor = "#f1f5f9";

            if (isBrownout) {
                label = "NO PWR";
                fillColor = "#ef4444";
                borderColor = "#f87171";
                textColor = Math.sin(animTime * 10) > 0 ? "#fca5a5" : "#ef4444";
            } else if (b.backlogged && b.outputBuffer >= b.outputCapacity - 0.1) {
                label = "FULL";
                fillColor = "#facc15";
                borderColor = "#facc15";
                textColor = "#fde047";
            } else if (!b.active) {
                label = "WAIT";
                fillColor = "#475569";
                borderColor = "rgba(148, 163, 184, 0.55)";
                textColor = "#94a3b8";
            } else if (b.activeRecipe === "regolith") {
                fillColor = "#e2c799";
            }

            ctx.save();
            // Dark contrast pill backdrop
            ctx.fillStyle = "rgba(4, 8, 18, 0.92)";
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(x - 2, y - 2, barW + 4, barH + 4, 3) : ctx.rect(x - 2, y - 2, barW + 4, barH + 4);
            ctx.fill();
            ctx.strokeStyle = borderColor;
            ctx.lineWidth = Math.max(0.9, 1.1 / zoom);
            ctx.stroke();

            // Track
            ctx.fillStyle = "rgba(30, 41, 59, 0.9)";
            ctx.fillRect(x, y, barW, barH);

            // Live fill
            const fillW = Math.max(0, barW * (isBrownout ? 1 : b.cycleProgress));
            if (fillW > 0) {
                ctx.fillStyle = fillColor;
                ctx.fillRect(x, y, fillW, barH);
                ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
                ctx.fillRect(x, y, fillW, 2);
            }

            // Crisp micro-label directly above bar
            ctx.font = "700 8.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            ctx.fillStyle = textColor;
            ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
            ctx.shadowBlur = 3;
            ctx.fillText(label, b.x, y - 3);
            ctx.restore();
        }

        function renderGlowLayer(ctx, terrain, powerGrid, zoom = 1) {
            if (buildings.length === 0) {
                return;
            }
            const sunlight = powerGrid ? powerGrid.sunlight : 1;
            const batteryRatio = powerGrid ? powerGrid.batteryRatio : 0.7;
            const isBrownout = powerGrid ? powerGrid.isBrownout : false;
            const tileSize = terrain.worldTileSize;

            ctx.save();
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const cfg = BUILDING_CONFIG[b.type];
                if (b.type === BUILDING_TYPES.BATTERY_BANK) {
                    const color = isBrownout || batteryRatio <= 0.2
                        ? "rgba(239, 68, 68, 0.5)"
                        : batteryRatio <= 0.45
                          ? "rgba(245, 158, 11, 0.42)"
                          : "rgba(52, 211, 153, 0.42)";
                    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, tileSize * 0.55);
                    g.addColorStop(0, color);
                    g.addColorStop(1, "rgba(0, 0, 0, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, tileSize * 0.55, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.type === BUILDING_TYPES.ORE_SMELTER && b.active) {
                    const g = ctx.createRadialGradient(b.x, b.y + 4, 0, b.x, b.y + 4, tileSize * 0.65);
                    g.addColorStop(0, "rgba(251, 146, 60, 0.52)");
                    g.addColorStop(1, "rgba(0, 0, 0, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(b.x, b.y + 4, tileSize * 0.65, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.type === BUILDING_TYPES.ICE_REFINERY && b.active) {
                    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, tileSize * 0.6);
                    g.addColorStop(0, "rgba(56, 189, 248, 0.45)");
                    g.addColorStop(1, "rgba(0, 0, 0, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, tileSize * 0.6, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.type === BUILDING_TYPES.CHARGING_PAD) {
                    const color = isBrownout ? "rgba(239, 68, 68, 0.45)" : "rgba(52, 211, 153, 0.48)";
                    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, tileSize * 0.72);
                    g.addColorStop(0, color);
                    g.addColorStop(1, "rgba(0, 0, 0, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(b.x, b.y, tileSize * 0.72, 0, Math.PI * 2);
                    ctx.fill();
                } else if (b.type === BUILDING_TYPES.SOLAR_PANEL && sunlight > 0.02) {
                    ctx.fillStyle = "rgba(250, 204, 21, 0.5)";
                    ctx.beginPath();
                    ctx.arc(b.x + tileSize * 0.28, b.y + tileSize * 0.22, 3, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Live production progress bar rendered ABOVE the night shadow overlay
                if (cfg.cycleDuration) {
                    drawProductionProgressBar(ctx, b, tileSize, cfg, isBrownout, zoom);
                }
            }
            ctx.restore();
        }

        function renderGhost(ctx, type, col, row, context = {}, zoom = 1) {
            const { terrain, powerGrid } = context;
            if (!type || !terrain) {
                return;
            }
            const rect = terrain.tileToWorld(col, row);
            const cx = rect.x + rect.size * 0.5;
            const cy = rect.y + rect.size * 0.5;
            const check = canPlace(type, col, row, context);
            const mainColor = check.valid ? "#34d399" : "#f87171";

            ctx.save();
            ctx.fillStyle = check.valid ? "rgba(52, 211, 153, 0.18)" : "rgba(248, 113, 113, 0.22)";
            ctx.fillRect(rect.x, rect.y, rect.size, rect.size);

            ctx.globalAlpha = 0.8;
            drawStructureByType(
                ctx,
                type,
                cx,
                cy,
                rect.size,
                {
                    sunlight: powerGrid ? powerGrid.sunlight : 1,
                    batteryRatio: powerGrid ? powerGrid.batteryRatio : 0.7,
                    isBrownout: false,
                    active: true,
                },
                zoom,
                true
            );

            ctx.globalAlpha = 1;
            ctx.strokeStyle = mainColor;
            ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
            ctx.strokeRect(rect.x, rect.y, rect.size, rect.size);

            // Crisp snapped corner brackets
            const br = 8;
            ctx.lineWidth = Math.max(2, 2.8 / zoom);
            ctx.beginPath();
            ctx.moveTo(rect.x - 2, rect.y + br);
            ctx.lineTo(rect.x - 2, rect.y - 2);
            ctx.lineTo(rect.x + br, rect.y - 2);

            ctx.moveTo(rect.x + rect.size - br, rect.y - 2);
            ctx.lineTo(rect.x + rect.size + 2, rect.y - 2);
            ctx.lineTo(rect.x + rect.size + 2, rect.y + br);

            ctx.moveTo(rect.x - 2, rect.y + rect.size - br);
            ctx.lineTo(rect.x - 2, rect.y + rect.size + 2);
            ctx.lineTo(rect.x + br, rect.y + rect.size + 2);

            ctx.moveTo(rect.x + rect.size - br, rect.y + rect.size + 2);
            ctx.lineTo(rect.x + rect.size + 2, rect.y + rect.size + 2);
            ctx.lineTo(rect.x + rect.size + 2, rect.y + rect.size - br);
            ctx.stroke();

            // Inline floating validity pill directly above the ghost tile
            ctx.font = "700 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
            const textW = ctx.measureText(check.reason).width;
            const pillW = textW + 12;
            const pillH = 16;
            const px = cx - pillW * 0.5;
            const py = rect.y - pillH - 6;

            ctx.fillStyle = "rgba(4, 8, 18, 0.92)";
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(px, py, pillW, pillH, 4) : ctx.rect(px, py, pillW, pillH);
            ctx.fill();
            ctx.strokeStyle = mainColor;
            ctx.lineWidth = Math.max(1, 1.2 / zoom);
            ctx.stroke();

            ctx.fillStyle = mainColor;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(check.reason, cx, py + pillH * 0.5 + 0.5);

            ctx.restore();
        }

        function getCounts() {
            const counts = { total: buildings.length, solar: 0, battery: 0, smelter: 0, refinery: 0, chargingPad: 0, massDriver: 0 };
            for (let i = 0; i < buildings.length; i++) {
                const t = buildings[i].type;
                if (t === BUILDING_TYPES.SOLAR_PANEL) counts.solar++;
                else if (t === BUILDING_TYPES.BATTERY_BANK) counts.battery++;
                else if (t === BUILDING_TYPES.ORE_SMELTER) counts.smelter++;
                else if (t === BUILDING_TYPES.ICE_REFINERY) counts.refinery++;
                else if (t === BUILDING_TYPES.CHARGING_PAD) counts.chargingPad++;
                else if (t === BUILDING_TYPES.MASS_DRIVER) counts.massDriver++;
            }
            return counts;
        }

        function restoreAll(savedBuildings, terrain, powerGrid) {
            clear(powerGrid);
            if (!Array.isArray(savedBuildings) || !terrain) {
                return false;
            }
            let maxId = 0;
            for (let i = 0; i < savedBuildings.length; i++) {
                const s = savedBuildings[i];
                const cfg = s && BUILDING_CONFIG[s.type];
                if (!cfg) {
                    continue;
                }
                const id = Number(s.id) || nextId++;
                if (id > maxId) maxId = id;
                const rect = terrain.tileToWorld(Number(s.col) || 0, Number(s.row) || 0);
                const dust = Math.min(1, Math.max(0, Number(s.dust) || 0));
                const efficiency = cfg.solarOutput > 0 ? 1 - dust * 0.6 : 1;
                const b = {
                    id,
                    type: s.type,
                    col: Number(s.col) || 0,
                    row: Number(s.row) || 0,
                    x: rect.x + rect.size * 0.5,
                    y: rect.y + rect.size * 0.5,
                    cycleTimer: Math.max(0, Number(s.cycleTimer) || 0),
                    cycleProgress: cfg.cycleDuration ? Math.min(1, (Number(s.cycleTimer) || 0) / cfg.cycleDuration) : 0,
                    active: false,
                    maxHealth: 100,
                    health: Math.min(100, Math.max(1, Number(s.health) || 100)),
                    dust,
                    efficiency,
                    inputBuffer: Math.max(0, Number(s.inputBuffer) || 0),
                    altInputBuffer: Math.max(0, Number(s.altInputBuffer) || 0),
                    outputBuffer: Math.max(0, Number(s.outputBuffer) || 0),
                    inputCapacity: cfg.inputCapacity || 0,
                    outputCapacity: cfg.outputCapacity || 0,
                    activeRecipe: s.activeRecipe || cfg.inputKey || null,
                    backlogged: false,
                };
                buildings.push(b);
                byTile.set(tileKey(b.col, b.row), b);
                if (powerGrid) {
                    if (cfg.solarOutput > 0) {
                        powerGrid.registerSource(`bld-${b.id}`, cfg.solarOutput, cfg.label, true);
                        if (typeof powerGrid.setSourceEfficiency === "function") {
                            powerGrid.setSourceEfficiency(`bld-${b.id}`, efficiency);
                        }
                    }
                    if (cfg.demand > 0) {
                        powerGrid.registerConsumer(`bld-${b.id}`, cfg.demand, cfg.label);
                    }
                }
            }
            nextId = maxId + 1;
            syncPowerGrid(powerGrid);
            return true;
        }

        return Object.freeze({
            get list() {
                return buildings;
            },
            isTileOccupied,
            isTileBlocking,
            getChargingPads,
            getBuildingById,
            getBuildingAt,
            depositInput,
            withdrawOutput,
            getFactoryJobs,
            damageBuilding,
            repairBuilding,
            cleanBuilding,
            cleanAll,
            canPlace,
            place,
            removeAt,
            restoreAll,
            clear,
            update,
            render,
            renderGlowLayer,
            renderGhost,
            getCounts,
        });
    }

    window.BUILDING_TYPES = BUILDING_TYPES;
    window.BUILDING_ORDER = BUILDING_ORDER;
    window.BUILDING_CONFIG = BUILDING_CONFIG;
    window.createBuildingManager = createBuildingManager;
})();
