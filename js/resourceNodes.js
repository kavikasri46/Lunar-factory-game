(() => {
    "use strict";

    const RESOURCE_TYPES = Object.freeze({
        REGOLITH: "REGOLITH",
        ILMENITE: "ILMENITE",
        WATER_ICE: "WATER_ICE",
    });

    const RESOURCE_META = Object.freeze({
        [RESOURCE_TYPES.REGOLITH]: Object.freeze({
            key: RESOURCE_TYPES.REGOLITH,
            label: "REGOLITH",
            shortLabel: "REG",
            color: "#e2c799",
            colorLight: "#f5e6c8",
            colorDark: "#8a6f47",
            rgb: "226, 199, 153",
            minAmount: 240,
            maxAmount: 420,
            harvestRate: 60,
            targetCount: 7,
        }),
        [RESOURCE_TYPES.ILMENITE]: Object.freeze({
            key: RESOURCE_TYPES.ILMENITE,
            label: "ILMENITE ORE",
            shortLabel: "ILM",
            color: "#f59e0b",
            colorLight: "#fde68a",
            colorDark: "#92400e",
            rgb: "245, 158, 11",
            minAmount: 160,
            maxAmount: 300,
            harvestRate: 48,
            targetCount: 6,
        }),
        [RESOURCE_TYPES.WATER_ICE]: Object.freeze({
            key: RESOURCE_TYPES.WATER_ICE,
            label: "WATER ICE",
            shortLabel: "ICE",
            color: "#38bdf8",
            colorLight: "#bae6fd",
            colorDark: "#0369a1",
            rgb: "56, 189, 248",
            minAmount: 120,
            maxAmount: 240,
            harvestRate: 40,
            targetCount: 6,
        }),
    });

    const RESOURCE_ORDER = Object.freeze([
        RESOURCE_TYPES.REGOLITH,
        RESOURCE_TYPES.ILMENITE,
        RESOURCE_TYPES.WATER_ICE,
    ]);

    const PULSE_LINGER_SECONDS = 0.45;

    /**
     * Deterministic Mulberry32 PRNG.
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

    function shuffle(array, rand) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            const tmp = array[i];
            array[i] = array[j];
            array[j] = tmp;
        }
        return array;
    }

    function hasAdjacentType(terrain, col, row, targetType) {
        const dirs = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
        ];
        for (let i = 0; i < dirs.length; i++) {
            const tile = terrain.getTile(col + dirs[i][0], row + dirs[i][1]);
            if (tile && tile.type === targetType) {
                return true;
            }
        }
        return false;
    }

    function isInsideStarterPad(terrain, col, row) {
        const centerCol = (terrain.cols - 1) * 0.5;
        const centerRow = (terrain.rows - 1) * 0.5;
        return Math.hypot(col - centerCol, row - centerRow) < 4.0;
    }

    /**
     * Manages finite lunar resource deposits (Regolith, Ilmenite Ore, Water Ice),
     * active mining state, depletion tracking, color-coded icons, and progress bars.
     */
    function createResourceManager() {
        /** @type {Array<object>} */
        let nodes = [];
        /** @type {Map<string, object>} */
        const nodeByTileKey = new Map();
        /** @type {Map<number, object>} */
        const nodeById = new Map();
        let nextNodeId = 1;
        let animationTime = 0;

        function tileKey(col, row) {
            return `${col},${row}`;
        }

        function resolveNode(nodeOrId) {
            if (!nodeOrId) {
                return null;
            }
            if (typeof nodeOrId === "number") {
                return nodeById.get(nodeOrId) || null;
            }
            return nodeById.get(nodeOrId.id) || null;
        }

        function clear() {
            nodes = [];
            nodeByTileKey.clear();
            nodeById.clear();
            nextNodeId = 1;
        }

        function isFarEnough(col, row, minSpacing) {
            for (let i = 0; i < nodes.length; i++) {
                const other = nodes[i];
                if (Math.hypot(col - other.col, row - other.row) < minSpacing) {
                    return false;
                }
            }
            return true;
        }

        function spawnBatch(type, candidates, targetCount, rand, minSpacing) {
            const meta = RESOURCE_META[type];
            let spawned = 0;

            for (let i = 0; i < candidates.length && spawned < targetCount; i++) {
                const tile = candidates[i];
                const key = tileKey(tile.col, tile.row);
                if (nodeByTileKey.has(key)) {
                    continue;
                }
                if (!isFarEnough(tile.col, tile.row, minSpacing)) {
                    continue;
                }

                const rawAmount =
                    meta.minAmount + rand() * (meta.maxAmount - meta.minAmount);
                const maxAmount = Math.round(rawAmount / 10) * 10;

                const node = {
                    id: nextNodeId++,
                    type,
                    col: tile.col,
                    row: tile.row,
                    amount: maxAmount,
                    maxAmount,
                    depleted: false,
                    heldActive: false,
                    miningTimer: 0,
                    pulsePhase: rand() * Math.PI * 2,
                    get activeMining() {
                        return !this.depleted && (this.heldActive || this.miningTimer > 0);
                    },
                    get ratio() {
                        return this.maxAmount > 0 ? Math.max(0, this.amount / this.maxAmount) : 0;
                    },
                };

                nodes.push(node);
                nodeByTileKey.set(key, node);
                nodeById.set(node.id, node);
                spawned++;
            }

            return spawned;
        }

        /**
         * Deterministically spawns distinct finite deposits across the terrain grid.
         * @param {object} terrain Terrain grid from createTerrainGrid().
         * @param {number} [seedOffset]
         */
        function generate(terrain, seedOffset = 0x41c64e6d) {
            clear();
            const { TERRAIN_TYPES } = window;
            const seed = (terrain.seed ^ seedOffset) >>> 0;
            const rand = createRng(seed);

            const regolithTiles = [];
            const nearRidgeTiles = [];
            const craterTiles = [];
            const nearCraterTiles = [];

            for (let row = 0; row < terrain.rows; row++) {
                for (let col = 0; col < terrain.cols; col++) {
                    const tile = terrain.getTile(col, row);
                    if (!tile || isInsideStarterPad(terrain, col, row)) {
                        continue;
                    }

                    if (tile.type === TERRAIN_TYPES.REGOLITH) {
                        regolithTiles.push(tile);
                        if (hasAdjacentType(terrain, col, row, TERRAIN_TYPES.RIDGE)) {
                            nearRidgeTiles.push(tile);
                        }
                        if (hasAdjacentType(terrain, col, row, TERRAIN_TYPES.CRATER)) {
                            nearCraterTiles.push(tile);
                        }
                    } else if (tile.type === TERRAIN_TYPES.CRATER) {
                        craterTiles.push(tile);
                    }
                }
            }

            shuffle(nearRidgeTiles, rand);
            shuffle(regolithTiles, rand);
            shuffle(craterTiles, rand);
            shuffle(nearCraterTiles, rand);

            // 1. Water Ice inside permanently shadowed crater depressions (with safe fallback)
            const iceCandidates = craterTiles.concat(nearCraterTiles, regolithTiles);
            spawnBatch(
                RESOURCE_TYPES.WATER_ICE,
                iceCandidates,
                RESOURCE_META[RESOURCE_TYPES.WATER_ICE].targetCount,
                rand,
                2.6
            );

            // 2. Ilmenite Ore veins near elevated rocky ridges (with safe fallback)
            const ilmCandidates = nearRidgeTiles.concat(regolithTiles);
            spawnBatch(
                RESOURCE_TYPES.ILMENITE,
                ilmCandidates,
                RESOURCE_META[RESOURCE_TYPES.ILMENITE].targetCount,
                rand,
                2.6
            );

            // 3. Rich Regolith extraction deposits on flat buildable plains
            spawnBatch(
                RESOURCE_TYPES.REGOLITH,
                regolithTiles,
                RESOURCE_META[RESOURCE_TYPES.REGOLITH].targetCount,
                rand,
                2.5
            );
        }

        function getNodeAt(col, row) {
            return nodeByTileKey.get(tileKey(col, row)) || null;
        }

        function getSummary() {
            const summary = {
                total: nodes.length,
                activeCount: 0,
                depletedCount: 0,
                byType: {},
            };

            for (let i = 0; i < RESOURCE_ORDER.length; i++) {
                summary.byType[RESOURCE_ORDER[i]] = {
                    nodes: 0,
                    remaining: 0,
                    max: 0,
                    depleted: 0,
                };
            }

            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                const bucket = summary.byType[node.type];
                bucket.nodes++;
                bucket.remaining += node.amount;
                bucket.max += node.maxAmount;
                if (node.depleted) {
                    bucket.depleted++;
                    summary.depletedCount++;
                }
                if (node.activeMining) {
                    summary.activeCount++;
                }
            }

            return summary;
        }

        /**
         * Explicitly marks a node as actively mined (for automated harvesters or hold-to-mine).
         */
        function setMiningActive(nodeOrId, isActive) {
            const node = resolveNode(nodeOrId);
            if (!node) {
                return false;
            }
            if (node.depleted) {
                node.heldActive = false;
                node.miningTimer = 0;
                return false;
            }
            node.heldActive = Boolean(isActive);
            if (!node.heldActive) {
                node.miningTimer = 0;
            }
            return true;
        }

        function stopAllMining() {
            for (let i = 0; i < nodes.length; i++) {
                nodes[i].heldActive = false;
                nodes[i].miningTimer = 0;
            }
        }

        /**
         * Extracts up to `requestedAmount` units from a finite deposit and triggers
         * active mining visual feedback (icon pulse + depletion progress bar).
         */
        function mineNode(nodeOrId, requestedAmount) {
            const node = resolveNode(nodeOrId);
            if (!node || node.depleted || requestedAmount <= 0) {
                return { extracted: 0, remaining: node ? node.amount : 0, depleted: true, type: node ? node.type : null };
            }

            const extracted = Math.min(node.amount, requestedAmount);
            node.amount = Math.max(0, node.amount - extracted);
            node.miningTimer = PULSE_LINGER_SECONDS;

            if (node.amount <= 0.0001) {
                node.amount = 0;
                node.depleted = true;
                node.heldActive = false;
                node.miningTimer = 0;
            }

            return {
                extracted,
                remaining: node.amount,
                depleted: node.depleted,
                type: node.type,
            };
        }

        function update(dt) {
            animationTime += dt;
            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                if (node.miningTimer > 0) {
                    node.miningTimer = Math.max(0, node.miningTimer - dt);
                }
            }
        }

        function drawRegolithIcon(ctx, cx, cy, r, meta, alpha) {
            ctx.save();
            ctx.globalAlpha = alpha;
            // Layered regolith mound
            ctx.fillStyle = meta.colorDark;
            ctx.beginPath();
            ctx.moveTo(cx - r * 0.9, cy + r * 0.58);
            ctx.lineTo(cx - r * 0.42, cy - r * 0.35);
            ctx.lineTo(cx + r * 0.08, cy - r * 0.58);
            ctx.lineTo(cx + r * 0.55, cy - r * 0.12);
            ctx.lineTo(cx + r * 0.92, cy + r * 0.58);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = meta.color;
            ctx.beginPath();
            ctx.moveTo(cx - r * 0.72, cy + r * 0.38);
            ctx.lineTo(cx - r * 0.36, cy - r * 0.28);
            ctx.lineTo(cx + r * 0.06, cy - r * 0.52);
            ctx.lineTo(cx + r * 0.24, cy + r * 0.38);
            ctx.closePath();
            ctx.fill();

            // Strata highlight line
            ctx.strokeStyle = meta.colorLight;
            ctx.lineWidth = Math.max(1, r * 0.16);
            ctx.beginPath();
            ctx.moveTo(cx - r * 0.48, cy + r * 0.14);
            ctx.lineTo(cx + r * 0.5, cy + r * 0.14);
            ctx.stroke();
            ctx.restore();
        }

        function drawIlmeniteIcon(ctx, cx, cy, r, meta, alpha) {
            ctx.save();
            ctx.globalAlpha = alpha;
            // Faceted hexagonal ore crystal
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const angle = (Math.PI / 3) * i - Math.PI / 2;
                const px = cx + Math.cos(angle) * r * 0.85;
                const py = cy + Math.sin(angle) * r * 0.92;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = meta.colorDark;
            ctx.fill();

            // Lit NW facet
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.92);
            ctx.lineTo(cx - r * 0.74, cy - r * 0.46);
            ctx.lineTo(cx - r * 0.74, cy + r * 0.46);
            ctx.lineTo(cx, cy + r * 0.12);
            ctx.closePath();
            ctx.fillStyle = meta.color;
            ctx.fill();

            // Top specular bevel
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.92);
            ctx.lineTo(cx + r * 0.74, cy - r * 0.46);
            ctx.lineTo(cx, cy + r * 0.12);
            ctx.closePath();
            ctx.fillStyle = meta.colorLight;
            ctx.fill();

            ctx.strokeStyle = "rgba(254, 243, 199, 0.75)";
            ctx.lineWidth = Math.max(0.8, r * 0.12);
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.92);
            ctx.lineTo(cx, cy + r * 0.12);
            ctx.lineTo(cx, cy + r * 0.92);
            ctx.stroke();
            ctx.restore();
        }

        function drawWaterIceIcon(ctx, cx, cy, r, meta, alpha) {
            ctx.save();
            ctx.globalAlpha = alpha;
            // Geometric cryo crystal + 6-point frost arms
            ctx.fillStyle = meta.colorDark;
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.92);
            ctx.lineTo(cx + r * 0.66, cy);
            ctx.lineTo(cx, cy + r * 0.92);
            ctx.lineTo(cx - r * 0.66, cy);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = meta.color;
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.92);
            ctx.lineTo(cx, cy + r * 0.92);
            ctx.lineTo(cx - r * 0.66, cy);
            ctx.closePath();
            ctx.fill();

            // Crisp crossed snowflake specular arms
            ctx.strokeStyle = meta.colorLight;
            ctx.lineWidth = Math.max(1, r * 0.18);
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.72);
            ctx.lineTo(cx, cy + r * 0.72);
            ctx.moveTo(cx - r * 0.62, cy - r * 0.36);
            ctx.lineTo(cx + r * 0.62, cy + r * 0.36);
            ctx.moveTo(cx + r * 0.62, cy - r * 0.36);
            ctx.lineTo(cx - r * 0.62, cy + r * 0.36);
            ctx.stroke();
            ctx.restore();
        }

        function drawNodeIcon(ctx, node, cx, cy, iconRadius) {
            const meta = RESOURCE_META[node.type];
            const alpha = node.depleted ? 0.32 : 1;

            if (node.type === RESOURCE_TYPES.REGOLITH) {
                drawRegolithIcon(ctx, cx, cy, iconRadius, meta, alpha);
            } else if (node.type === RESOURCE_TYPES.ILMENITE) {
                drawIlmeniteIcon(ctx, cx, cy, iconRadius, meta, alpha);
            } else {
                drawWaterIceIcon(ctx, cx, cy, iconRadius, meta, alpha);
            }
        }

        function drawDepletionBar(ctx, node, cx, tileTop, tileSize, zoom) {
            const meta = RESOURCE_META[node.type];
            const ratio = node.ratio;
            const barW = Math.max(36, tileSize * 1.18);
            const barH = Math.max(6, Math.min(9, tileSize * 0.16));
            const x = cx - barW * 0.5;
            const y = tileTop - barH - Math.max(6, tileSize * 0.14);

            // Bar color shifts toward warning red when nearly depleted
            let fillColor = meta.color;
            if (ratio <= 0.25) {
                fillColor = "#f87171";
            }

            ctx.save();

            // Backing pill for sharp legibility over any terrain
            const pad = 2.5;
            ctx.fillStyle = "rgba(4, 8, 18, 0.92)";
            ctx.beginPath();
            ctx.roundRect
                ? ctx.roundRect(x - pad, y - pad, barW + pad * 2, barH + pad * 2, 3)
                : ctx.rect(x - pad, y - pad, barW + pad * 2, barH + pad * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(${meta.rgb}, 0.78)`;
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            ctx.stroke();

            // Empty track
            ctx.fillStyle = "rgba(30, 41, 59, 0.92)";
            ctx.fillRect(x, y, barW, barH);

            // Remaining fill
            const fillW = Math.max(0, barW * ratio);
            if (fillW > 0) {
                ctx.fillStyle = fillColor;
                ctx.fillRect(x, y, fillW, barH);

                // Subtle top specular highlight on active bar
                ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
                ctx.fillRect(x, y, fillW, Math.max(1, barH * 0.32));
            }

            // Compact remaining readout directly above bar
            const fontSize = Math.max(9, Math.min(13, Math.round(11 / Math.max(0.75, zoom * 0.78))));
            ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            ctx.fillStyle = "rgba(241, 245, 249, 0.96)";
            ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
            ctx.shadowBlur = 4;
            ctx.fillText(`${Math.ceil(node.amount)}/${node.maxAmount}`, cx, y - 4);

            ctx.restore();
        }

        function render(ctx, terrain, options = {}) {
            const tileSize = terrain.worldTileSize;
            const zoom = options.zoom || 1;
            const baseBadgeR = Math.max(10, tileSize * 0.36);
            const iconR = baseBadgeR * 0.68;

            // Pass 1: Deposit markers & color-coded icons in world space
            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                const meta = RESOURCE_META[node.type];
                const rect = terrain.tileToWorld(node.col, node.row);
                const cx = rect.x + rect.size * 0.5;
                const cy = rect.y + rect.size * 0.5;
                const isActive = node.activeMining;

                ctx.save();

                // Grounded contact shadow matching NW sun direction
                if (!node.depleted) {
                    ctx.fillStyle = "rgba(5, 9, 18, 0.52)";
                    ctx.beginPath();
                    ctx.arc(cx + baseBadgeR * 0.16, cy + baseBadgeR * 0.2, baseBadgeR * 1.04, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Soft glowing extraction halo when actively mined
                if (isActive) {
                    const wave = 0.5 + 0.5 * Math.sin(animationTime * 7 + node.pulsePhase);
                    const ringR = baseBadgeR * (1.28 + wave * 0.34);

                    ctx.fillStyle = `rgba(${meta.rgb}, ${(0.18 + wave * 0.12).toFixed(3)})`;
                    ctx.beginPath();
                    ctx.arc(cx, cy, baseBadgeR * 1.45, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.strokeStyle = `rgba(${meta.rgb}, ${(0.85 - wave * 0.45).toFixed(3)})`;
                    ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                    ctx.beginPath();
                    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
                    ctx.stroke();
                }

                // Crisp dark circular backing badge so icons pop over any terrain tone
                ctx.fillStyle = node.depleted
                    ? "rgba(10, 15, 25, 0.46)"
                    : "rgba(6, 11, 22, 0.78)";
                ctx.beginPath();
                ctx.arc(cx, cy, baseBadgeR, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = node.depleted
                    ? "rgba(100, 116, 139, 0.38)"
                    : isActive
                      ? meta.colorLight
                      : `rgba(${meta.rgb}, 0.85)`;
                ctx.lineWidth = isActive ? Math.max(1.5, 2.1 / zoom) : Math.max(1, 1.4 / zoom);
                ctx.stroke();

                // Color-coded deposit vector icon
                drawNodeIcon(ctx, node, cx, cy, iconR);

                ctx.restore();
            }

            // Pass 2: Depletion progress bars drawn above icons for every actively mined node
            if (!options.hideBars) {
                for (let i = 0; i < nodes.length; i++) {
                    const node = nodes[i];
                    if (!node.activeMining) {
                        continue;
                    }
                    const rect = terrain.tileToWorld(node.col, node.row);
                    const cx = rect.x + rect.size * 0.5;
                    drawDepletionBar(ctx, node, cx, rect.y, rect.size, zoom);
                }
            }
        }

        function restoreNodes(savedNodes) {
            if (!Array.isArray(savedNodes)) {
                return false;
            }
            clear();
            let maxId = 0;
            for (let i = 0; i < savedNodes.length; i++) {
                const s = savedNodes[i];
                if (!s || !RESOURCE_META[s.type]) {
                    continue;
                }
                const id = Number(s.id) || nextNodeId++;
                if (id > maxId) maxId = id;
                const maxAmount = Math.max(0, Number(s.maxAmount) || 100);
                const amount = Math.min(maxAmount, Math.max(0, Number(s.amount) || 0));
                const node = {
                    id,
                    type: s.type,
                    col: Number(s.col) || 0,
                    row: Number(s.row) || 0,
                    amount,
                    maxAmount,
                    depleted: Boolean(s.depleted) || amount <= 0,
                    heldActive: false,
                    miningTimer: 0,
                    pulsePhase: (id * 1.37) % (Math.PI * 2),
                    get activeMining() {
                        return !this.depleted && (this.heldActive || this.miningTimer > 0);
                    },
                    get ratio() {
                        return this.maxAmount > 0 ? Math.max(0, this.amount / this.maxAmount) : 0;
                    },
                };
                nodes.push(node);
                nodeByTileKey.set(tileKey(node.col, node.row), node);
                nodeById.set(node.id, node);
            }
            nextNodeId = maxId + 1;
            return true;
        }

        return Object.freeze({
            get nodes() {
                return nodes;
            },
            generate,
            restoreNodes,
            getNodeAt,
            getNodeById: (id) => nodeById.get(id) || null,
            getMeta: (type) => RESOURCE_META[type],
            getSummary,
            mineNode,
            setMiningActive,
            stopAllMining,
            update,
            render,
        });
    }

    window.RESOURCE_TYPES = RESOURCE_TYPES;
    window.RESOURCE_META = RESOURCE_META;
    window.RESOURCE_ORDER = RESOURCE_ORDER;
    window.createResourceManager = createResourceManager;
})();
