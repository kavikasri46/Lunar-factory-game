(() => {
    "use strict";

    const BUILDING_TYPES = Object.freeze({
        SOLAR_PANEL: "SOLAR_PANEL",
        BATTERY_BANK: "BATTERY_BANK",
    });

    const BUILDING_ORDER = Object.freeze([
        BUILDING_TYPES.SOLAR_PANEL,
        BUILDING_TYPES.BATTERY_BANK,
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
            batteryBonus: 80,
            demand: 0,
            color: "#34d399",
            accent: "#6ee7b7",
            rgb: "52, 211, 153",
        }),
    });

    /**
     * Manages placeable lunar structures (Solar Panels, Battery Banks),
     * power-grid registration, subtle power cables, placement validation,
     * and crisp world-space rendering (with ghost previews).
     */
    function createBuildingManager() {
        /** @type {Array<{ id: number, type: string, col: number, row: number, x: number, y: number }>} */
        let buildings = [];
        /** @type {Map<string, object>} */
        const byTile = new Map();
        let nextId = 1;
        let animTime = 0;

        function tileKey(col, row) {
            return `${col},${row}`;
        }

        function isTileOccupied(col, row) {
            return byTile.has(tileKey(col, row));
        }

        function getBuildingAt(col, row) {
            return byTile.get(tileKey(col, row)) || null;
        }

        function syncPowerGrid(powerGrid) {
            if (!powerGrid) {
                return;
            }
            let extraCapacity = 0;
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const cfg = BUILDING_CONFIG[b.type];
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
            nextId = 1;
        }

        function canPlace(type, col, row, context = {}) {
            const { terrain, depot, resources, inventory } = context;
            const cfg = BUILDING_CONFIG[type];
            if (!cfg || !terrain) {
                return { valid: false, reason: "Invalid building" };
            }
            if (!terrain.isBuildable(col, row)) {
                return { valid: false, reason: "Requires flat regolith" };
            }
            if (depot && depot.isOccupiedTile(col, row)) {
                return { valid: false, reason: "Blocked by Command Depot" };
            }
            if (isTileOccupied(col, row)) {
                return { valid: false, reason: "Tile occupied" };
            }
            if (resources && resources.getNodeAt(col, row)) {
                return { valid: false, reason: "Blocked by deposit" };
            }
            if (inventory && !inventory.canAfford(cfg.cost)) {
                return { valid: false, reason: "Insufficient metal" };
            }
            return { valid: true, reason: "Valid placement" };
        }

        function place(type, col, row, context = {}) {
            const check = canPlace(type, col, row, context);
            if (!check.valid) {
                return { placed: false, reason: check.reason, building: null };
            }

            const { terrain, inventory, powerGrid, particles } = context;
            const cfg = BUILDING_CONFIG[type];
            if (inventory && !inventory.spend(cfg.cost)) {
                return { placed: false, reason: "Insufficient metal", building: null };
            }

            const rect = terrain.tileToWorld(col, row);
            const building = {
                id: nextId++,
                type,
                col,
                row,
                x: rect.x + rect.size * 0.5,
                y: rect.y + rect.size * 0.5,
            };

            buildings.push(building);
            byTile.set(tileKey(col, row), building);

            if (powerGrid) {
                if (cfg.solarOutput > 0) {
                    powerGrid.registerSource(`bld-${building.id}`, cfg.solarOutput, cfg.label, true);
                }
                if (cfg.demand > 0) {
                    powerGrid.registerConsumer(`bld-${building.id}`, cfg.demand, cfg.label);
                }
                syncPowerGrid(powerGrid);
            }

            if (particles) {
                particles.spawnUnloadBurst(building.x, building.y, cfg.color, 10);
            }

            return { placed: true, reason: "Built", building };
        }

        function update(dt) {
            animTime += dt;
        }

        function drawSolarPanel(ctx, x, y, tileSize, sunlight, zoom, ghost = false) {
            const w = tileSize * 0.84;
            const h = tileSize * 0.72;
            const left = x - w * 0.5;
            const top = y - h * 0.5;

            ctx.save();
            if (!ghost) {
                ctx.fillStyle = "rgba(4, 8, 16, 0.56)";
                ctx.fillRect(left + 4, top + 5, w, h);
            }

            // Support pedestal base
            ctx.fillStyle = "#334155";
            ctx.fillRect(x - w * 0.24, y - h * 0.14, w * 0.48, h * 0.28);

            // Photovoltaic cell frame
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

            // Silver solar grid busbars
            ctx.strokeStyle = lit
                ? `rgba(125, 211, 252, ${(0.3 + sunlight * 0.45).toFixed(3)})`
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

            // Sunlit specular sheen bar during day
            if (lit && !ghost) {
                ctx.fillStyle = `rgba(254, 249, 195, ${(sunlight * 0.16).toFixed(3)})`;
                ctx.beginPath();
                ctx.moveTo(left + 2, top + 2);
                ctx.lineTo(left + w * 0.65, top + 2);
                ctx.lineTo(left + w * 0.3, top + h - 2);
                ctx.lineTo(left + 2, top + h - 2);
                ctx.closePath();
                ctx.fill();
            }

            // Corner status LED
            if (!ghost) {
                ctx.fillStyle = lit ? "#facc15" : "#475569";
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

            // Armored industrial enclosure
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

            // Twin glowing capacitor charge bars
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

            // Terminal bar
            ctx.fillStyle = "#94a3b8";
            ctx.fillRect(x - w * 0.32, top + 3, w * 0.64, 2.5);
            ctx.restore();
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
                const isSolar = b.type === BUILDING_TYPES.SOLAR_PANEL;
                const active = isSolar ? sunlight > 0.02 : !isBrownout;
                const color = isBrownout
                    ? "rgba(239, 68, 68, 0.45)"
                    : active
                      ? isSolar
                        ? "rgba(250, 204, 21, 0.38)"
                        : "rgba(52, 211, 153, 0.42)"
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

        function render(ctx, terrain, depot, powerGrid, zoom = 1) {
            drawPowerLinks(ctx, depot, powerGrid, zoom);

            const sunlight = powerGrid ? powerGrid.sunlight : 1;
            const batteryRatio = powerGrid ? powerGrid.batteryRatio : 0.7;
            const isBrownout = powerGrid ? powerGrid.isBrownout : false;
            const tileSize = terrain.worldTileSize;

            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                if (b.type === BUILDING_TYPES.SOLAR_PANEL) {
                    drawSolarPanel(ctx, b.x, b.y, tileSize, sunlight, zoom, false);
                } else {
                    drawBatteryBank(ctx, b.x, b.y, tileSize, batteryRatio, isBrownout, zoom, false);
                }
            }
        }

        function renderGlowLayer(ctx, terrain, powerGrid) {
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
                } else if (sunlight > 0.02) {
                    ctx.fillStyle = "rgba(250, 204, 21, 0.5)";
                    ctx.beginPath();
                    ctx.arc(b.x + tileSize * 0.28, b.y + tileSize * 0.22, 3, 0, Math.PI * 2);
                    ctx.fill();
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

            ctx.save();
            ctx.fillStyle = check.valid ? "rgba(52, 211, 153, 0.16)" : "rgba(248, 113, 113, 0.2)";
            ctx.fillRect(rect.x, rect.y, rect.size, rect.size);

            ctx.globalAlpha = 0.78;
            if (type === BUILDING_TYPES.SOLAR_PANEL) {
                drawSolarPanel(ctx, cx, cy, rect.size, powerGrid ? powerGrid.sunlight : 1, zoom, true);
            } else {
                drawBatteryBank(
                    ctx,
                    cx,
                    cy,
                    rect.size,
                    powerGrid ? powerGrid.batteryRatio : 0.7,
                    false,
                    zoom,
                    true
                );
            }

            ctx.globalAlpha = 1;
            ctx.strokeStyle = check.valid ? "#34d399" : "#f87171";
            ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
            ctx.strokeRect(rect.x, rect.y, rect.size, rect.size);
            ctx.restore();
        }

        function getCounts() {
            let solar = 0;
            let battery = 0;
            for (let i = 0; i < buildings.length; i++) {
                if (buildings[i].type === BUILDING_TYPES.SOLAR_PANEL) solar++;
                else if (buildings[i].type === BUILDING_TYPES.BATTERY_BANK) battery++;
            }
            return { total: buildings.length, solar, battery };
        }

        return Object.freeze({
            get list() {
                return buildings;
            },
            isTileOccupied,
            getBuildingAt,
            canPlace,
            place,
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
