(() => {
    "use strict";

    const INVENTORY_KEYS = Object.freeze({
        REGOLITH: "regolith",
        ORE: "ore",
        ICE: "ice",
        METAL: "metal",
        FUEL: "fuel",
    });

    const INVENTORY_ORDER = Object.freeze([
        INVENTORY_KEYS.REGOLITH,
        INVENTORY_KEYS.ORE,
        INVENTORY_KEYS.ICE,
        INVENTORY_KEYS.METAL,
        INVENTORY_KEYS.FUEL,
    ]);

    const INVENTORY_META = Object.freeze({
        [INVENTORY_KEYS.REGOLITH]: Object.freeze({
            key: INVENTORY_KEYS.REGOLITH,
            label: "Regolith",
            shortLabel: "REG",
            color: "#e2c799",
            rgb: "226, 199, 153",
        }),
        [INVENTORY_KEYS.ORE]: Object.freeze({
            key: INVENTORY_KEYS.ORE,
            label: "Ore",
            shortLabel: "ORE",
            color: "#f59e0b",
            rgb: "245, 158, 11",
        }),
        [INVENTORY_KEYS.ICE]: Object.freeze({
            key: INVENTORY_KEYS.ICE,
            label: "Ice",
            shortLabel: "ICE",
            color: "#38bdf8",
            rgb: "56, 189, 248",
        }),
        [INVENTORY_KEYS.METAL]: Object.freeze({
            key: INVENTORY_KEYS.METAL,
            label: "Metal",
            shortLabel: "MTL",
            color: "#cbd5e1",
            rgb: "203, 213, 225",
        }),
        [INVENTORY_KEYS.FUEL]: Object.freeze({
            key: INVENTORY_KEYS.FUEL,
            label: "Fuel",
            shortLabel: "FUEL",
            color: "#fb923c",
            rgb: "251, 146, 60",
        }),
    });

    const RESOURCE_TO_INVENTORY = Object.freeze({
        REGOLITH: INVENTORY_KEYS.REGOLITH,
        ILMENITE: INVENTORY_KEYS.ORE,
        WATER_ICE: INVENTORY_KEYS.ICE,
    });

    function mapResourceToInventoryKey(resourceOrKey) {
        if (!resourceOrKey) {
            return null;
        }
        if (Object.prototype.hasOwnProperty.call(INVENTORY_META, resourceOrKey)) {
            return resourceOrKey;
        }
        return RESOURCE_TO_INVENTORY[resourceOrKey] || null;
    }

    /**
     * Creates the global lunar factory inventory tracking regolith, ore, ice,
     * metal, and fuel.
     *
     * @param {Partial<Record<string, number>>} [initialValues]
     */
    function createInventory(initialValues = {}) {
        const defaults = {
            [INVENTORY_KEYS.REGOLITH]: 0,
            [INVENTORY_KEYS.ORE]: 0,
            [INVENTORY_KEYS.ICE]: 0,
            [INVENTORY_KEYS.METAL]: 25,
            [INVENTORY_KEYS.FUEL]: 50,
        };

        const stock = { ...defaults };
        /** @type {Set<Function>} */
        const listeners = new Set();

        function applyValues(values) {
            for (let i = 0; i < INVENTORY_ORDER.length; i++) {
                const key = INVENTORY_ORDER[i];
                if (Object.prototype.hasOwnProperty.call(values, key)) {
                    const num = Number(values[key]);
                    stock[key] = Number.isFinite(num) ? Math.max(0, num) : 0;
                }
            }
        }

        function notify(changedKey, delta) {
            listeners.forEach((listener) => listener(stock, changedKey, delta));
        }

        applyValues(initialValues);

        function get(keyOrResource) {
            const key = mapResourceToInventoryKey(keyOrResource);
            return key ? stock[key] : 0;
        }

        function add(keyOrResource, amount) {
            const key = mapResourceToInventoryKey(keyOrResource);
            if (!key || !Number.isFinite(amount) || amount <= 0) {
                return 0;
            }
            stock[key] += amount;
            notify(key, amount);
            return stock[key];
        }

        function set(keyOrResource, value) {
            const key = mapResourceToInventoryKey(keyOrResource);
            if (!key || !Number.isFinite(value)) {
                return false;
            }
            const next = Math.max(0, value);
            const delta = next - stock[key];
            stock[key] = next;
            notify(key, delta);
            return true;
        }

        function canAfford(costMap = {}) {
            const entries = Object.entries(costMap);
            for (let i = 0; i < entries.length; i++) {
                const [rawKey, required] = entries[i];
                const key = mapResourceToInventoryKey(rawKey);
                if (!key || required < 0 || stock[key] < required) {
                    return false;
                }
            }
            return true;
        }

        function spend(costMap = {}) {
            if (!canAfford(costMap)) {
                return false;
            }
            const entries = Object.entries(costMap);
            for (let i = 0; i < entries.length; i++) {
                const [rawKey, required] = entries[i];
                const key = mapResourceToInventoryKey(rawKey);
                if (key && required > 0) {
                    stock[key] = Math.max(0, stock[key] - required);
                    notify(key, -required);
                }
            }
            return true;
        }

        function reset(nextValues = defaults) {
            for (let i = 0; i < INVENTORY_ORDER.length; i++) {
                const key = INVENTORY_ORDER[i];
                stock[key] = 0;
            }
            applyValues(nextValues);
            notify(null, 0);
        }

        function getSnapshot() {
            return {
                [INVENTORY_KEYS.REGOLITH]: stock[INVENTORY_KEYS.REGOLITH],
                [INVENTORY_KEYS.ORE]: stock[INVENTORY_KEYS.ORE],
                [INVENTORY_KEYS.ICE]: stock[INVENTORY_KEYS.ICE],
                [INVENTORY_KEYS.METAL]: stock[INVENTORY_KEYS.METAL],
                [INVENTORY_KEYS.FUEL]: stock[INVENTORY_KEYS.FUEL],
            };
        }

        function subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }

        return Object.freeze({
            get,
            add,
            set,
            canAfford,
            spend,
            reset,
            getSnapshot,
            subscribe,
        });
    }

    /**
     * Places the central Lunar Command Depot on the guaranteed flat center pad,
     * with an animated amber beacon, dashed unloading zone radius, and deposit
     * hook into the global inventory.
     *
     * @param {object} terrain
     * @param {{ unloadRadiusTiles?: number }} [options]
     */
    function createCommandDepot(terrain, options = {}) {
        const tileSize = terrain.worldTileSize;
        const centerCol = terrain.cols * 0.5;
        const centerRow = terrain.rows * 0.5;
        const x = centerCol * tileSize;
        const y = centerRow * tileSize;

        const footprintCols = 2;
        const footprintRows = 2;
        const minCol = Math.floor(centerCol - footprintCols * 0.5);
        const minRow = Math.floor(centerRow - footprintRows * 0.5);
        const maxCol = minCol + footprintCols - 1;
        const maxRow = minRow + footprintRows - 1;
        const width = footprintCols * tileSize;
        const height = footprintRows * tileSize;

        const unloadRadiusTiles = options.unloadRadiusTiles || 3.2;
        const unloadRadius = unloadRadiusTiles * tileSize;

        let animTime = 0;
        let depositPulse = 0;
        let depositColorRgb = "245, 158, 11";

        function isOccupiedTile(col, row) {
            return col >= minCol && col <= maxCol && row >= minRow && row <= maxRow;
        }

        function isInUnloadZone(worldX, worldY) {
            return Math.hypot(worldX - x, worldY - y) <= unloadRadius;
        }

        function isTileInUnloadZone(col, row) {
            const tileCenterX = (col + 0.5) * tileSize;
            const tileCenterY = (row + 0.5) * tileSize;
            return isInUnloadZone(tileCenterX, tileCenterY);
        }

        function triggerUnloadPulse(keyOrResource) {
            const key = mapResourceToInventoryKey(keyOrResource);
            depositColorRgb = key ? INVENTORY_META[key].rgb : "245, 158, 11";
            depositPulse = 1;
        }

        function deposit(keyOrResource, amount, inventory) {
            if (!inventory || amount <= 0) {
                return false;
            }
            const key = mapResourceToInventoryKey(keyOrResource);
            if (!key) {
                return false;
            }
            inventory.add(key, amount);
            triggerUnloadPulse(key);
            return true;
        }

        function update(dt) {
            animTime += dt;
            if (depositPulse > 0) {
                depositPulse = Math.max(0, depositPulse - dt * 1.85);
            }
        }

        function drawUnloadZone(ctx, zoom, brownout = false) {
            ctx.save();
            const zoneRgb = brownout ? "248, 113, 113" : "245, 158, 11";

            // Soft amber (or red warning during brownout) tint across unloading apron
            const zoneFill = ctx.createRadialGradient(
                x,
                y,
                tileSize * 0.85,
                x,
                y,
                unloadRadius
            );
            zoneFill.addColorStop(0, `rgba(${zoneRgb}, 0.16)`);
            zoneFill.addColorStop(0.75, `rgba(${zoneRgb}, 0.055)`);
            zoneFill.addColorStop(1, `rgba(${zoneRgb}, 0.11)`);
            ctx.fillStyle = zoneFill;
            ctx.beginPath();
            ctx.arc(x, y, unloadRadius, 0, Math.PI * 2);
            ctx.fill();

            // Expanding deposit pulse ring when resources arrive
            if (depositPulse > 0) {
                const waveProgress = 1 - depositPulse;
                const pulseR = tileSize * 0.9 + (unloadRadius - tileSize * 0.9) * waveProgress;
                ctx.strokeStyle = `rgba(${depositColorRgb}, ${(depositPulse * 0.65).toFixed(3)})`;
                ctx.lineWidth = Math.max(1.5, 2.6 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, pulseR, 0, Math.PI * 2);
                ctx.stroke();
            }

            // Crisp rotating dashed perimeter border
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(animTime * 0.08);
            ctx.setLineDash([10, 7]);
            ctx.strokeStyle = `rgba(${zoneRgb}, ${brownout ? 0.82 : 0.58})`;
            ctx.lineWidth = Math.max(1, 1.5 / zoom);
            ctx.beginPath();
            ctx.arc(0, 0, unloadRadius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // Subtle inner guide ring + four cardinal docking markers
            ctx.strokeStyle = brownout ? "rgba(248, 113, 113, 0.35)" : "rgba(251, 191, 36, 0.2)";
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            ctx.beginPath();
            ctx.arc(x, y, unloadRadius - 10, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = brownout ? "rgba(248, 113, 113, 0.9)" : "rgba(251, 191, 36, 0.72)";
            for (let i = 0; i < 4; i++) {
                const angle = i * Math.PI * 0.5;
                const mx = x + Math.cos(angle) * unloadRadius;
                const my = y + Math.sin(angle) * unloadRadius;
                ctx.save();
                ctx.translate(mx, my);
                ctx.rotate(angle);
                ctx.beginPath();
                ctx.moveTo(4, 0);
                ctx.lineTo(-4, -3.5);
                ctx.lineTo(-4, 3.5);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }

            ctx.restore();
        }

        function drawChamferedRect(ctx, rx, ry, rw, rh, c) {
            ctx.beginPath();
            ctx.moveTo(rx + c, ry);
            ctx.lineTo(rx + rw - c, ry);
            ctx.lineTo(rx + rw, ry + c);
            ctx.lineTo(rx + rw, ry + rh - c);
            ctx.lineTo(rx + rw - c, ry + rh);
            ctx.lineTo(rx + c, ry + rh);
            ctx.lineTo(rx, ry + rh - c);
            ctx.lineTo(rx, ry + c);
            ctx.closePath();
        }

        function drawDepotStructure(ctx, zoom) {
            const left = x - width * 0.5;
            const top = y - height * 0.5;
            const padMargin = tileSize * 0.08;
            const slabX = left + padMargin;
            const slabY = top + padMargin;
            const slabW = width - padMargin * 2;
            const slabH = height - padMargin * 2;
            const chamfer = tileSize * 0.24;

            ctx.save();

            // Cast shadow matching NW sun direction (+x, +y)
            ctx.fillStyle = "rgba(4, 8, 16, 0.62)";
            drawChamferedRect(ctx, slabX + 9, slabY + 10, slabW, slabH, chamfer);
            ctx.fill();

            // Base heavy structural foundation slab
            const slabGrad = ctx.createLinearGradient(slabX, slabY, slabX + slabW, slabY + slabH);
            slabGrad.addColorStop(0, "#4b5563");
            slabGrad.addColorStop(0.5, "#2f3745");
            slabGrad.addColorStop(1, "#1e2531");
            ctx.fillStyle = slabGrad;
            drawChamferedRect(ctx, slabX, slabY, slabW, slabH, chamfer);
            ctx.fill();

            ctx.strokeStyle = "rgba(226, 232, 240, 0.34)";
            ctx.lineWidth = Math.max(1, 1.3 / zoom);
            ctx.stroke();

            // Corner amber docking stripes
            ctx.fillStyle = "rgba(245, 158, 11, 0.85)";
            const stripe = tileSize * 0.14;
            ctx.fillRect(slabX + chamfer * 0.8, slabY + 4, stripe * 1.4, 3);
            ctx.fillRect(slabX + slabW - chamfer * 0.8 - stripe * 1.4, slabY + 4, stripe * 1.4, 3);
            ctx.fillRect(slabX + chamfer * 0.8, slabY + slabH - 7, stripe * 1.4, 3);
            ctx.fillRect(slabX + slabW - chamfer * 0.8 - stripe * 1.4, slabY + slabH - 7, stripe * 1.4, 3);

            // Side solar/radiator wing arrays
            const wingW = tileSize * 0.24;
            const wingH = tileSize * 0.78;
            ctx.fillStyle = "#172554";
            ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            ctx.fillRect(slabX + 5, y - wingH * 0.5, wingW, wingH);
            ctx.strokeRect(slabX + 5, y - wingH * 0.5, wingW, wingH);
            ctx.fillRect(slabX + slabW - wingW - 5, y - wingH * 0.5, wingW, wingH);
            ctx.strokeRect(slabX + slabW - wingW - 5, y - wingH * 0.5, wingW, wingH);

            // Solar cell ribs
            ctx.strokeStyle = "rgba(56, 189, 248, 0.38)";
            for (let i = 1; i <= 3; i++) {
                const ry = y - wingH * 0.5 + (wingH * i) / 4;
                ctx.beginPath();
                ctx.moveTo(slabX + 6, ry);
                ctx.lineTo(slabX + 4 + wingW, ry);
                ctx.moveTo(slabX + slabW - wingW - 4, ry);
                ctx.lineTo(slabX + slabW - 6, ry);
                ctx.stroke();
            }

            // Airlock docking ports (N & S)
            const portW = tileSize * 0.44;
            const portH = tileSize * 0.14;
            ctx.fillStyle = "#334155";
            ctx.strokeStyle = "rgba(203, 213, 225, 0.35)";
            ctx.fillRect(x - portW * 0.5, slabY + 9, portW, portH);
            ctx.strokeRect(x - portW * 0.5, slabY + 9, portW, portH);
            ctx.fillRect(x - portW * 0.5, slabY + slabH - portH - 9, portW, portH);
            ctx.strokeRect(x - portW * 0.5, slabY + slabH - portH - 9, portW, portH);

            // Pressurized octagonal command dome / central core
            const domeR = tileSize * 0.56;
            const domeShadowGrad = ctx.createRadialGradient(
                x + 4,
                y + 5,
                domeR * 0.2,
                x + 4,
                y + 5,
                domeR * 1.15
            );
            domeShadowGrad.addColorStop(0, "rgba(4, 8, 16, 0.65)");
            domeShadowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
            ctx.fillStyle = domeShadowGrad;
            ctx.beginPath();
            ctx.arc(x + 4, y + 5, domeR * 1.15, 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
                const a = (Math.PI / 4) * i + Math.PI / 8;
                const px = x + Math.cos(a) * domeR;
                const py = y + Math.sin(a) * domeR;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();

            const hullGrad = ctx.createLinearGradient(x - domeR, y - domeR, x + domeR, y + domeR);
            hullGrad.addColorStop(0, "#e2e8f0");
            hullGrad.addColorStop(0.42, "#94a3b8");
            hullGrad.addColorStop(1, "#334155");
            ctx.fillStyle = hullGrad;
            ctx.fill();

            ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
            ctx.lineWidth = Math.max(1, 1.4 / zoom);
            ctx.stroke();

            // Inner recessed roof ring
            ctx.strokeStyle = "rgba(241, 245, 249, 0.55)";
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            ctx.beginPath();
            ctx.arc(x, y, domeR * 0.66, 0, Math.PI * 2);
            ctx.stroke();

            // Tinted command viewport ring
            ctx.fillStyle = "#0c1e35";
            ctx.beginPath();
            ctx.arc(x, y, domeR * 0.44, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
            ctx.lineWidth = Math.max(0.8, 1.1 / zoom);
            ctx.stroke();

            ctx.restore();
        }

        function drawAmberBeacon(ctx, zoom, brownout = false) {
            // Double-flash amber strobe normally; urgent flashing red warning strobe in brownout
            const cycle = brownout ? animTime % 0.75 : animTime % 1.8;
            let strobe = 0.25;
            if (brownout) {
                strobe = cycle < 0.35 ? 0.3 + 0.7 * Math.sin((cycle / 0.35) * Math.PI) : 0.2;
            } else if (cycle < 0.18) {
                strobe = 0.25 + 0.75 * Math.sin((cycle / 0.18) * Math.PI);
            } else if (cycle > 0.3 && cycle < 0.46) {
                strobe = 0.25 + 0.6 * Math.sin(((cycle - 0.3) / 0.16) * Math.PI);
            }

            const pulseWave = brownout ? (animTime * 1.45) % 1 : (animTime * 0.65) % 1;
            const haloR = tileSize * (brownout ? 0.65 + strobe * 0.75 : 0.42 + strobe * 0.48);

            ctx.save();

            // Expanding beacon ping ring
            ctx.strokeStyle = brownout
                ? `rgba(239, 68, 68, ${((1 - pulseWave) * 0.78).toFixed(3)})`
                : `rgba(251, 191, 36, ${((1 - pulseWave) * 0.5).toFixed(3)})`;
            ctx.lineWidth = Math.max(1, (brownout ? 2.2 : 1.4) / zoom);
            ctx.beginPath();
            ctx.arc(x, y, tileSize * (0.28 + pulseWave * (brownout ? 1.5 : 1.15)), 0, Math.PI * 2);
            ctx.stroke();

            // Soft radial amber or red warning glow
            const glow = ctx.createRadialGradient(x, y, 0, x, y, haloR);
            if (brownout) {
                glow.addColorStop(0, `rgba(254, 202, 202, ${(0.55 + strobe * 0.4).toFixed(3)})`);
                glow.addColorStop(0.32, `rgba(239, 68, 68, ${(0.5 + strobe * 0.45).toFixed(3)})`);
                glow.addColorStop(1, "rgba(239, 68, 68, 0)");
            } else {
                glow.addColorStop(0, `rgba(254, 243, 199, ${(0.55 + strobe * 0.4).toFixed(3)})`);
                glow.addColorStop(0.28, `rgba(245, 158, 11, ${(0.45 + strobe * 0.45).toFixed(3)})`);
                glow.addColorStop(1, "rgba(245, 158, 11, 0)");
            }
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(x, y, haloR, 0, Math.PI * 2);
            ctx.fill();

            // Metallic beacon socket
            ctx.fillStyle = "#1e293b";
            ctx.beginPath();
            ctx.arc(x, y, tileSize * 0.145, 0, Math.PI * 2);
            ctx.fill();

            // Glowing beacon lens core
            ctx.fillStyle = brownout
                ? strobe > 0.55 ? "#fecaca" : "#ef4444"
                : strobe > 0.6 ? "#fef3c7" : "#f59e0b";
            ctx.beginPath();
            ctx.arc(x, y, tileSize * 0.095, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        function drawLabel(ctx, zoom, brownout = false) {
            if (zoom < 0.55) {
                return;
            }
            ctx.save();
            ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillStyle = brownout ? "rgba(252, 165, 165, 0.96)" : "rgba(253, 230, 138, 0.92)";
            ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
            ctx.shadowBlur = 4;
            ctx.fillText(brownout ? "BROWNOUT // LOW POWER" : "COMMAND DEPOT", x, y + height * 0.5 + 6);
            ctx.restore();
        }

        function render(ctx, options = {}) {
            const zoom = options.zoom || 1;
            const brownout = Boolean(options.brownout);
            drawUnloadZone(ctx, zoom, brownout);
            drawDepotStructure(ctx, zoom);
            drawAmberBeacon(ctx, zoom, brownout);
            if (!options.hideLabel) {
                drawLabel(ctx, zoom, brownout);
            }
        }

            return Object.freeze({
            x,
            y,
            width,
            height,
            footprintCols,
            footprintRows,
            minCol,
            minRow,
            maxCol,
            maxRow,
            unloadRadiusTiles,
            unloadRadius,
            isOccupiedTile,
            isInUnloadZone,
            isTileInUnloadZone,
            triggerUnloadPulse,
            deposit,
            update,
            render,
            renderBeaconGlow: (ctx, options = {}) => drawAmberBeacon(ctx, options.zoom || 1, Boolean(options.brownout)),
        });
    }

    window.INVENTORY_KEYS = INVENTORY_KEYS;
    window.INVENTORY_ORDER = INVENTORY_ORDER;
    window.INVENTORY_META = INVENTORY_META;
    window.mapResourceToInventoryKey = mapResourceToInventoryKey;
    window.createInventory = createInventory;
    window.createCommandDepot = createCommandDepot;
})();
