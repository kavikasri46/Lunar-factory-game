(() => {
    "use strict";

    const TERRAIN_TYPES = Object.freeze({
        REGOLITH: "REGOLITH",
        RIDGE: "RIDGE",
        CRATER: "CRATER",
    });

    const TERRAIN_META = Object.freeze({
        [TERRAIN_TYPES.REGOLITH]: Object.freeze({
            label: "REGOLITH",
            status: "BUILDABLE",
            buildable: true,
            passable: true,
            elevation: 0,
            accentRgb: "125, 211, 252",
        }),
        [TERRAIN_TYPES.RIDGE]: Object.freeze({
            label: "RIDGE",
            status: "IMPASSABLE",
            buildable: false,
            passable: false,
            elevation: 1,
            accentRgb: "248, 113, 113",
        }),
        [TERRAIN_TYPES.CRATER]: Object.freeze({
            label: "CRATER",
            status: "DEPRESSION",
            buildable: false,
            passable: true,
            elevation: -1,
            accentRgb: "148, 163, 184",
        }),
    });

    // Normalized sunlight direction coming from upper-left (NW) toward lower-right (SE).
    const SUN_LIGHT_ANGLE = Math.PI * 0.25; // lower-right inner wall faces the sun
    const SUN_SHADOW_ANGLE = -Math.PI * 0.75; // upper-left inner wall is in shadow
    const SUN_DIR_X = Math.cos(SUN_LIGHT_ANGLE); // +0.707
    const SUN_DIR_Y = Math.sin(SUN_LIGHT_ANGLE); // +0.707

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

    /**
     * Deterministic integer hash returning [0..1).
     */
    function hash2D(x, y, seed) {
        let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
        h = (h ^ (h >>> 13)) | 0;
        h = Math.imul(h, 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    function smoothstep(t) {
        return t * t * (3 - 2 * t);
    }

    function valueNoise2D(x, y, seed) {
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const fx = smoothstep(x - x0);
        const fy = smoothstep(y - y0);

        const n00 = hash2D(x0, y0, seed);
        const n10 = hash2D(x0 + 1, y0, seed);
        const n01 = hash2D(x0, y0 + 1, seed);
        const n11 = hash2D(x0 + 1, y0 + 1, seed);

        const nx0 = n00 + (n10 - n00) * fx;
        const nx1 = n01 + (n11 - n01) * fx;
        return nx0 + (nx1 - nx0) * fy;
    }

    function fbm2D(x, y, seed, octaves = 3) {
        let value = 0;
        let amplitude = 0.5;
        let frequency = 1;
        let norm = 0;
        for (let i = 0; i < octaves; i++) {
            value += valueNoise2D(x * frequency, y * frequency, seed + i * 97) * amplitude;
            norm += amplitude;
            amplitude *= 0.5;
            frequency *= 2.02;
        }
        return value / norm;
    }

    /**
     * Generates a seamless offscreen lunar dust grain texture canvas.
     * @param {number} seed
     */
    function createDustTextureCanvas(seed) {
        const size = 256;
        const dustCanvas = document.createElement("canvas");
        dustCanvas.width = size;
        dustCanvas.height = size;
        const dctx = dustCanvas.getContext("2d");
        if (!dctx) {
            return dustCanvas;
        }

        const rand = createRng(seed ^ 0x9e3779b9);

        // Soft regolith mottling clouds (wrapped for seamless tiling)
        for (let i = 0; i < 42; i++) {
            const x = rand() * size;
            const y = rand() * size;
            const r = 18 + rand() * 38;
            const bright = rand() > 0.48;
            const alpha = 0.025 + rand() * 0.03;
            const color = bright ? `rgba(218, 226, 238, ${alpha})` : `rgba(12, 18, 30, ${alpha})`;

            for (let ox = -size; ox <= size; ox += size) {
                for (let oy = -size; oy <= size; oy += size) {
                    if (
                        x + ox + r < 0 ||
                        x + ox - r > size ||
                        y + oy + r < 0 ||
                        y + oy - r > size
                    ) {
                        continue;
                    }
                    const g = dctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
                    g.addColorStop(0, color);
                    g.addColorStop(1, "rgba(0, 0, 0, 0)");
                    dctx.fillStyle = g;
                    dctx.beginPath();
                    dctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
                    dctx.fill();
                }
            }
        }

        // Fine mineral dust specks via direct pixel manipulation
        const imageData = dctx.getImageData(0, 0, size, size);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
            const grain = (rand() - 0.5) * 26;
            const currentAlpha = data[i + 3];
            const speckAlpha = Math.abs(grain) > 9 ? 26 : 12;

            if (grain > 0) {
                const mix = Math.min(1, speckAlpha / 255);
                data[i] = Math.min(255, Math.round(data[i] * (1 - mix) + 210 * mix));
                data[i + 1] = Math.min(255, Math.round(data[i + 1] * (1 - mix) + 220 * mix));
                data[i + 2] = Math.min(255, Math.round(data[i + 2] * (1 - mix) + 236 * mix));
            } else {
                const mix = Math.min(1, speckAlpha / 255);
                data[i] = Math.round(data[i] * (1 - mix) + 10 * mix);
                data[i + 1] = Math.round(data[i + 1] * (1 - mix) + 14 * mix);
                data[i + 2] = Math.round(data[i + 2] * (1 - mix) + 24 * mix);
            }
            data[i + 3] = Math.min(255, Math.max(currentAlpha, speckAlpha));
        }
        dctx.putImageData(imageData, 0, 0);

        // Micro-pits for tactile lunar regolith feel
        for (let i = 0; i < 65; i++) {
            const x = rand() * size;
            const y = rand() * size;
            const r = 0.8 + rand() * 2.2;
            dctx.fillStyle = "rgba(8, 12, 22, 0.22)";
            dctx.beginPath();
            dctx.arc(x, y, r, 0, Math.PI * 2);
            dctx.fill();

            dctx.fillStyle = "rgba(220, 230, 245, 0.16)";
            dctx.beginPath();
            dctx.arc(x + r * 0.35, y + r * 0.35, r * 0.65, 0, Math.PI * 2);
            dctx.fill();
        }

        return dustCanvas;
    }

    /**
     * Builds and manages a 2D lunar terrain tile grid with deterministic
     * regolith zones, impassable rocky ridges, and crater depressions.
     *
     * @param {{ cols?: number, rows?: number, seed?: number }} [options]
     */
    function createTerrainGrid(options = {}) {
        const cols = options.cols || 28;
        const rows = options.rows || 18;
        let seed = (options.seed === undefined ? 104729 : options.seed) >>> 0;

        /** @type {Array<Array<object>>} */
        let tiles = [];
        /** @type {Array<object>} */
        let craters = [];
        let counts = { total: cols * rows, regolith: 0, ridge: 0, crater: 0 };

        // Offscreen rendering cache
        const cacheCanvas = document.createElement("canvas");
        const cacheCtx = cacheCanvas.getContext("2d");
        let dustCanvas = createDustTextureCanvas(seed);
        let cacheKey = "";

        const layout = {
            originX: 0,
            originY: 0,
            tileSize: 32,
            width: cols * 32,
            height: rows * 32,
            dpr: 1,
        };

        function generate(newSeed) {
            seed = (newSeed === undefined ? seed : newSeed) >>> 0;
            const rand = createRng(seed);
            const centerCol = (cols - 1) * 0.5;
            const centerRow = (rows - 1) * 0.5;
            const safePadRadius = Math.min(cols, rows) * 0.21;

            tiles = new Array(rows);
            craters = [];

            // 1. Base flat regolith + coherent noise-driven rocky ridges
            for (let row = 0; row < rows; row++) {
                tiles[row] = new Array(cols);
                for (let col = 0; col < cols; col++) {
                    const dx = col - centerCol;
                    const dy = row - centerRow;
                    const distFromCenter = Math.hypot(dx, dy);

                    // Subtle border weight encourages natural crater-rim mountain ranges
                    const edgeX = Math.min(col, cols - 1 - col) / (cols * 0.5);
                    const edgeY = Math.min(row, rows - 1 - row) / (rows * 0.5);
                    const edgeBias = Math.max(0, 1 - Math.min(edgeX, edgeY) * 2.15) * 0.17;

                    const ridgeNoise = fbm2D(col * 0.21 + 7.3, row * 0.21 + 3.1, seed, 3);
                    const shadeNoise = fbm2D(col * 0.16, row * 0.16, seed + 511, 2);

                    let type = TERRAIN_TYPES.REGOLITH;
                    if (distFromCenter > safePadRadius && ridgeNoise + edgeBias > 0.72) {
                        type = TERRAIN_TYPES.RIDGE;
                    }

                    const meta = TERRAIN_META[type];
                    tiles[row][col] = {
                        col,
                        row,
                        type,
                        buildable: meta.buildable,
                        passable: meta.passable,
                        elevation: meta.elevation,
                        shade: shadeNoise,
                        variant: rand(),
                        ridgeHeight: type === TERRAIN_TYPES.RIDGE ? 0.55 + rand() * 0.45 : 0,
                        craterId: -1,
                    };
                }
            }

            // 2. Clean up tiny isolated single-tile ridges for cohesive mountain bands
            for (let row = 1; row < rows - 1; row++) {
                for (let col = 1; col < cols - 1; col++) {
                    const tile = tiles[row][col];
                    if (tile.type !== TERRAIN_TYPES.RIDGE) {
                        continue;
                    }
                    let neighbors = 0;
                    if (tiles[row - 1][col].type === TERRAIN_TYPES.RIDGE) neighbors++;
                    if (tiles[row + 1][col].type === TERRAIN_TYPES.RIDGE) neighbors++;
                    if (tiles[row][col - 1].type === TERRAIN_TYPES.RIDGE) neighbors++;
                    if (tiles[row][col + 1].type === TERRAIN_TYPES.RIDGE) neighbors++;
                    if (neighbors === 0 && rand() < 0.72) {
                        setTileType(col, row, TERRAIN_TYPES.REGOLITH);
                    }
                }
            }

            // 3. Stamp organic crater depressions (mix of small bowls and larger multi-tile craters)
            const targetMajorCraters = Math.max(4, Math.round((cols * rows) / 85));
            const targetMinorCraters = Math.max(5, Math.round((cols * rows) / 60));

            placeCraterBatch(targetMajorCraters, 1.35, 2.15, safePadRadius + 1.8, rand, centerCol, centerRow);
            placeCraterBatch(targetMinorCraters, 0.72, 1.05, safePadRadius + 0.8, rand, centerCol, centerRow);

            recount();
            dustCanvas = createDustTextureCanvas(seed);
            cacheKey = "";
        }

        function setTileType(col, row, type) {
            const tile = tiles[row][col];
            const meta = TERRAIN_META[type];
            tile.type = type;
            tile.buildable = meta.buildable;
            tile.passable = meta.passable;
            tile.elevation = meta.elevation;
            if (type !== TERRAIN_TYPES.RIDGE) {
                tile.ridgeHeight = 0;
            }
        }

        function placeCraterBatch(targetCount, minRadius, maxRadius, minDistFromCenter, rand, centerCol, centerRow) {
            let placed = 0;
            let attempts = 0;
            const maxAttempts = targetCount * 35;

            while (placed < targetCount && attempts < maxAttempts) {
                attempts++;
                const radius = minRadius + rand() * (maxRadius - minRadius);
                const cx = 1.1 + radius * 0.45 + rand() * (cols - 2.2 - radius * 0.9);
                const cy = 1.1 + radius * 0.45 + rand() * (rows - 2.2 - radius * 0.9);

                // Keep central starter pad flat and buildable
                if (Math.hypot(cx - centerCol, cy - centerRow) < minDistFromCenter + radius * 0.5) {
                    continue;
                }

                // Prevent craters from swallowing one another excessively
                let overlaps = false;
                for (let i = 0; i < craters.length; i++) {
                    const other = craters[i];
                    if (Math.hypot(cx - other.cx, cy - other.cy) < (radius + other.radius) * 0.88) {
                        overlaps = true;
                        break;
                    }
                }
                if (overlaps) {
                    continue;
                }

                // Prefer placing craters in regolith plains
                const checkCol = Math.max(0, Math.min(cols - 1, Math.floor(cx)));
                const checkRow = Math.max(0, Math.min(rows - 1, Math.floor(cy)));
                if (tiles[checkRow][checkCol].type === TERRAIN_TYPES.RIDGE) {
                    continue;
                }

                const craterId = craters.length;
                craters.push({
                    id: craterId,
                    cx,
                    cy,
                    radius,
                    depth: 0.65 + rand() * 0.35,
                    rimScale: 1.16 + rand() * 0.14,
                    hasPeak: radius >= 1.55 && rand() > 0.35,
                    angleOffset: rand() * Math.PI * 2,
                    pebbleSeed: Math.floor(rand() * 100000),
                });

                // Mark covered tiles as CRATER depressions
                const minC = Math.max(0, Math.floor(cx - radius));
                const maxC = Math.min(cols - 1, Math.floor(cx + radius));
                const minR = Math.max(0, Math.floor(cy - radius));
                const maxR = Math.min(rows - 1, Math.floor(cy + radius));

                for (let r = minR; r <= maxR; r++) {
                    for (let c = minC; c <= maxC; c++) {
                        const dist = Math.hypot(c + 0.5 - cx, r + 0.5 - cy);
                        if (dist <= Math.max(0.55, radius * 0.88)) {
                            setTileType(c, r, TERRAIN_TYPES.CRATER);
                            tiles[r][c].craterId = craterId;
                        }
                    }
                }

                placed++;
            }
        }

        function recount() {
            let regolith = 0;
            let ridge = 0;
            let crater = 0;
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const t = tiles[r][c].type;
                    if (t === TERRAIN_TYPES.REGOLITH) regolith++;
                    else if (t === TERRAIN_TYPES.RIDGE) ridge++;
                    else crater++;
                }
            }
            counts = { total: cols * rows, regolith, ridge, crater };
        }

        function computeLayout(viewport) {
            const padX = Math.max(24, Math.min(64, viewport.width * 0.04));
            const padTop = Math.max(58, Math.min(78, viewport.height * 0.09));
            const padBottom = Math.max(46, Math.min(64, viewport.height * 0.07));
            const availW = Math.max(cols * 8, viewport.width - padX * 2);
            const availH = Math.max(rows * 8, viewport.height - padTop - padBottom);

            const tileSize = Math.max(8, Math.floor(Math.min(availW / cols, availH / rows)));
            const width = tileSize * cols;
            const height = tileSize * rows;
            const originX = Math.floor((viewport.width - width) * 0.5);
            const originY = Math.floor(padTop + (availH - height) * 0.5);

            layout.originX = originX;
            layout.originY = originY;
            layout.tileSize = tileSize;
            layout.width = width;
            layout.height = height;
            layout.dpr = viewport.dpr;
        }

        function rebuildCache() {
            if (!cacheCtx) {
                return;
            }

            const { width, height, tileSize, dpr } = layout;
            const pixelW = Math.max(1, Math.round(width * dpr));
            const pixelH = Math.max(1, Math.round(height * dpr));

            if (cacheCanvas.width !== pixelW || cacheCanvas.height !== pixelH) {
                cacheCanvas.width = pixelW;
                cacheCanvas.height = pixelH;
            }

            cacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            cacheCtx.imageSmoothingEnabled = true;
            cacheCtx.imageSmoothingQuality = "high";
            cacheCtx.clearRect(0, 0, width, height);

            // Clip all surface features cleanly to the lunar sector boundary
            cacheCtx.save();
            cacheCtx.beginPath();
            cacheCtx.rect(0, 0, width, height);
            cacheCtx.clip();

            // 1. Base lunar mare / highland gradient
            const baseGrad = cacheCtx.createLinearGradient(0, 0, width, height);
            baseGrad.addColorStop(0, "#4f5968");
            baseGrad.addColorStop(0.5, "#3f4856");
            baseGrad.addColorStop(1, "#303846");
            cacheCtx.fillStyle = baseGrad;
            cacheCtx.fillRect(0, 0, width, height);

            // 2. Subtle per-tile regolith elevation tinting
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const tile = tiles[r][c];
                    const x = c * tileSize;
                    const y = r * tileSize;
                    const shadeDelta = (tile.shade - 0.5) * 0.16;
                    if (shadeDelta > 0) {
                        cacheCtx.fillStyle = `rgba(216, 226, 240, ${shadeDelta.toFixed(3)})`;
                    } else {
                        cacheCtx.fillStyle = `rgba(12, 18, 28, ${(-shadeDelta).toFixed(3)})`;
                    }
                    cacheCtx.fillRect(x, y, tileSize, tileSize);
                }
            }

            // 3. Tiled procedural lunar dust texture
            const pattern = cacheCtx.createPattern(dustCanvas, "repeat");
            if (pattern) {
                cacheCtx.save();
                cacheCtx.globalAlpha = 0.72;
                cacheCtx.fillStyle = pattern;
                cacheCtx.fillRect(0, 0, width, height);
                cacheCtx.restore();
            }

            // 4. Scattered subtle micro-craters & pebbles on flat regolith
            drawRegolithDetails(cacheCtx, tileSize);

            // 5. Crisp crater depressions with directional ejecta & inner crescent shadows
            for (let i = 0; i < craters.length; i++) {
                drawCrater(cacheCtx, craters[i], tileSize);
            }

            // 6. Impassable rocky ridges with cast shadows & faceted sunlit slopes
            drawRidgeCastShadows(cacheCtx, tileSize);
            drawRidges(cacheCtx, tileSize);

            // 7. Crisp physical-pixel-aligned 2D tile grid lines
            drawGridLines(cacheCtx, width, height, tileSize, dpr);

            // 8. Highlight starter buildable regolith pad outline subtly
            drawCenterPadMarker(cacheCtx, tileSize, dpr);

            // 9. Very faint orbital vignette along sector edges
            const edgeGrad = cacheCtx.createRadialGradient(
                width * 0.5,
                height * 0.5,
                Math.min(width, height) * 0.34,
                width * 0.5,
                height * 0.5,
                Math.max(width, height) * 0.72
            );
            edgeGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
            edgeGrad.addColorStop(1, "rgba(3, 6, 14, 0.34)");
            cacheCtx.fillStyle = edgeGrad;
            cacheCtx.fillRect(0, 0, width, height);

            cacheCtx.restore();
        }

        function drawRegolithDetails(g, tileSize) {
            const rand = createRng(seed ^ 0x51a7b3);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const tile = tiles[r][c];
                    if (tile.type !== TERRAIN_TYPES.REGOLITH) {
                        continue;
                    }

                    const baseX = c * tileSize;
                    const baseY = r * tileSize;

                    // Occasional micro-craterlet for realism
                    if (rand() < 0.28) {
                        const mx = baseX + (0.2 + rand() * 0.6) * tileSize;
                        const my = baseY + (0.2 + rand() * 0.6) * tileSize;
                        const mr = tileSize * (0.06 + rand() * 0.09);

                        g.fillStyle = "rgba(15, 22, 34, 0.34)";
                        g.beginPath();
                        g.arc(mx, my, mr, 0, Math.PI * 2);
                        g.fill();

                        g.strokeStyle = "rgba(218, 228, 244, 0.2)";
                        g.lineWidth = Math.max(0.75, mr * 0.22);
                        g.beginPath();
                        g.arc(mx, my, mr * 0.92, -0.35, Math.PI * 0.85);
                        g.stroke();
                    }

                    // Tiny dust pebbles
                    const pebbleCount = rand() < 0.5 ? 2 : 1;
                    for (let p = 0; p < pebbleCount; p++) {
                        const px = baseX + (0.1 + rand() * 0.8) * tileSize;
                        const py = baseY + (0.1 + rand() * 0.8) * tileSize;
                        const pr = Math.max(0.7, tileSize * (0.02 + rand() * 0.026));

                        g.fillStyle = "rgba(12, 16, 26, 0.28)";
                        g.beginPath();
                        g.arc(px + pr * 0.55, py + pr * 0.55, pr, 0, Math.PI * 2);
                        g.fill();

                        g.fillStyle = "rgba(196, 206, 222, 0.3)";
                        g.beginPath();
                        g.arc(px, py, pr * 0.88, 0, Math.PI * 2);
                        g.fill();
                    }
                }
            }
        }

        function drawCrater(g, crater, tileSize) {
            const cx = crater.cx * tileSize;
            const cy = crater.cy * tileSize;
            const r = crater.radius * tileSize;
            const rimR = r * crater.rimScale;

            g.save();

            // Subtle bright ejecta blanket surrounding the crater rim
            const ejecta = g.createRadialGradient(cx, cy, r * 0.92, cx, cy, rimR * 1.32);
            ejecta.addColorStop(0, "rgba(205, 214, 228, 0.16)");
            ejecta.addColorStop(0.45, "rgba(176, 188, 206, 0.07)");
            ejecta.addColorStop(1, "rgba(0, 0, 0, 0)");
            g.fillStyle = ejecta;
            g.beginPath();
            g.arc(cx, cy, rimR * 1.32, 0, Math.PI * 2);
            g.fill();

            // Outer cast shadow cast by the raised rim toward lower-right (+SUN_DIR)
            const outerShadowX = cx + SUN_DIR_X * r * 0.16;
            const outerShadowY = cy + SUN_DIR_Y * r * 0.16;
            const outerShadow = g.createRadialGradient(
                outerShadowX,
                outerShadowY,
                r * 0.82,
                outerShadowX,
                outerShadowY,
                rimR * 1.08
            );
            outerShadow.addColorStop(0, "rgba(5, 8, 15, 0.55)");
            outerShadow.addColorStop(0.75, "rgba(8, 12, 22, 0.25)");
            outerShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
            g.fillStyle = outerShadow;
            g.beginPath();
            g.arc(outerShadowX, outerShadowY, rimR * 1.08, 0, Math.PI * 2);
            g.fill();

            // Raised rim sunlit collar (brighter on upper-left outer slope facing sun)
            const rimGrad = g.createLinearGradient(cx - rimR, cy - rimR, cx + rimR, cy + rimR);
            rimGrad.addColorStop(0, "rgba(218, 227, 240, 0.42)");
            rimGrad.addColorStop(0.45, "rgba(122, 134, 154, 0.16)");
            rimGrad.addColorStop(1, "rgba(18, 24, 36, 0.36)");
            g.fillStyle = rimGrad;
            g.beginPath();
            g.arc(cx, cy, rimR, 0, Math.PI * 2);
            g.fill();

            // Clip inside crater depression bowl
            g.save();
            g.beginPath();
            g.arc(cx, cy, r, 0, Math.PI * 2);
            g.clip();

            // Basin floor base gradient (slightly deeper slate)
            const floorGrad = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
            floorGrad.addColorStop(0, "#1c2331");
            floorGrad.addColorStop(0.48, "#2b3343");
            floorGrad.addColorStop(1, "#455064");
            g.fillStyle = floorGrad;
            g.fillRect(cx - r, cy - r, r * 2, r * 2);

            // Crisp crescent inner shadow cast by the upper-left rim wall
            g.fillStyle = "rgba(7, 11, 20, 0.78)";
            g.beginPath();
            g.arc(cx, cy, r * 1.02, 0, Math.PI * 2);
            g.arc(
                cx + SUN_DIR_X * r * (0.28 + crater.depth * 0.12),
                cy + SUN_DIR_Y * r * (0.28 + crater.depth * 0.12),
                r * 0.92,
                0,
                Math.PI * 2,
                true
            );
            g.fill("evenodd");

            // Secondary softer penumbra band inside the shadow edge
            g.fillStyle = "rgba(10, 15, 27, 0.32)";
            g.beginPath();
            g.arc(cx, cy, r * 1.02, 0, Math.PI * 2);
            g.arc(
                cx + SUN_DIR_X * r * (0.4 + crater.depth * 0.12),
                cy + SUN_DIR_Y * r * (0.4 + crater.depth * 0.12),
                r * 0.89,
                0,
                Math.PI * 2,
                true
            );
            g.fill("evenodd");

            // Crisp sunlit inner wall crescent along lower-right basin edge
            g.fillStyle = "rgba(218, 228, 242, 0.24)";
            g.beginPath();
            g.arc(cx, cy, r, 0, Math.PI * 2);
            g.arc(
                cx - SUN_DIR_X * r * 0.14,
                cy - SUN_DIR_Y * r * 0.14,
                r * 0.93,
                0,
                Math.PI * 2,
                true
            );
            g.fill("evenodd");

            // Subtle central peak for larger craters
            if (crater.hasPeak) {
                const pr = r * 0.19;
                const peakShadow = g.createRadialGradient(
                    cx + SUN_DIR_X * pr * 0.55,
                    cy + SUN_DIR_Y * pr * 0.55,
                    0,
                    cx + SUN_DIR_X * pr * 0.55,
                    cy + SUN_DIR_Y * pr * 0.55,
                    pr * 1.45
                );
                peakShadow.addColorStop(0, "rgba(7, 11, 20, 0.58)");
                peakShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
                g.fillStyle = peakShadow;
                g.beginPath();
                g.arc(cx + SUN_DIR_X * pr * 0.55, cy + SUN_DIR_Y * pr * 0.55, pr * 1.45, 0, Math.PI * 2);
                g.fill();

                const peakGrad = g.createLinearGradient(cx - pr, cy - pr, cx + pr, cy + pr);
                peakGrad.addColorStop(0, "#7f8da3");
                peakGrad.addColorStop(1, "#252d3c");
                g.fillStyle = peakGrad;
                g.beginPath();
                g.arc(cx, cy, pr * 0.72, 0, Math.PI * 2);
                g.fill();
            }

            // Tiny crater floor boulders
            const prand = createRng(crater.pebbleSeed);
            const floorRocks = Math.floor(2 + crater.radius * 2);
            for (let i = 0; i < floorRocks; i++) {
                const a = prand() * Math.PI * 2;
                const dist = prand() * r * 0.62;
                const bx = cx + Math.cos(a) * dist;
                const by = cy + Math.sin(a) * dist;
                const br = Math.max(0.8, tileSize * (0.02 + prand() * 0.032));
                g.fillStyle = "rgba(8, 12, 20, 0.45)";
                g.beginPath();
                g.arc(bx + 1, by + 1, br, 0, Math.PI * 2);
                g.fill();
                g.fillStyle = "rgba(148, 160, 178, 0.42)";
                g.beginPath();
                g.arc(bx, by, br * 0.85, 0, Math.PI * 2);
                g.fill();
            }

            g.restore(); // end crater bowl clip

            // Crisp thin rim lip highlight on lower-right inner edge & dark shadow on upper-left edge
            g.strokeStyle = "rgba(226, 234, 246, 0.36)";
            g.lineWidth = Math.max(1, tileSize * 0.032);
            g.beginPath();
            g.arc(cx, cy, r, SUN_LIGHT_ANGLE - Math.PI * 0.45, SUN_LIGHT_ANGLE + Math.PI * 0.45);
            g.stroke();

            g.strokeStyle = "rgba(6, 10, 18, 0.66)";
            g.lineWidth = Math.max(1, tileSize * 0.036);
            g.beginPath();
            g.arc(cx, cy, r, SUN_SHADOW_ANGLE - Math.PI * 0.45, SUN_SHADOW_ANGLE + Math.PI * 0.45);
            g.stroke();

            g.restore();
        }

        function isRidge(col, row) {
            if (col < 0 || col >= cols || row < 0 || row >= rows) {
                return false;
            }
            return tiles[row][col].type === TERRAIN_TYPES.RIDGE;
        }

        function drawRidgeCastShadows(g, tileSize) {
            const offsetX = tileSize * 0.28;
            const offsetY = tileSize * 0.28;
            g.save();
            g.fillStyle = "rgba(6, 10, 19, 0.56)";
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (tiles[r][c].type !== TERRAIN_TYPES.RIDGE) {
                        continue;
                    }
                    const x = c * tileSize + offsetX;
                    const y = r * tileSize + offsetY;
                    g.fillRect(x, y, tileSize, tileSize);
                }
            }
            g.restore();
        }

        function drawRidges(g, tileSize) {
            const rand = createRng(seed ^ 0x33cc77);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const tile = tiles[r][c];
                    if (tile.type !== TERRAIN_TYPES.RIDGE) {
                        continue;
                    }

                    const x = c * tileSize;
                    const y = r * tileSize;
                    const pad = tileSize * 0.04;
                    const top = isRidge(c, r - 1) ? 0 : pad;
                    const bottom = isRidge(c, r + 1) ? 0 : pad;
                    const left = isRidge(c - 1, r) ? 0 : pad;
                    const right = isRidge(c + 1, r) ? 0 : pad;

                    const bx = x + left;
                    const by = y + top;
                    const bw = tileSize - left - right;
                    const bh = tileSize - top - bottom;

                    // Angular rocky peak offset toward sunlit side
                    const peakX = bx + bw * (0.36 + rand() * 0.24);
                    const peakY = by + bh * (0.32 + rand() * 0.24);

                    // Dark base block
                    g.fillStyle = "#1a212e";
                    g.fillRect(bx, by, bw, bh);

                    // Four crisp directional rock facets meeting at peak
                    // North facet (lit)
                    g.fillStyle = "#7a8698";
                    g.beginPath();
                    g.moveTo(bx, by);
                    g.lineTo(bx + bw, by);
                    g.lineTo(peakX, peakY);
                    g.closePath();
                    g.fill();

                    // West facet (brightest sunlight)
                    g.fillStyle = "#8d99ac";
                    g.beginPath();
                    g.moveTo(bx, by);
                    g.lineTo(peakX, peakY);
                    g.lineTo(bx, by + bh);
                    g.closePath();
                    g.fill();

                    // East facet (shadow side)
                    g.fillStyle = "#364050";
                    g.beginPath();
                    g.moveTo(bx + bw, by);
                    g.lineTo(bx + bw, by + bh);
                    g.lineTo(peakX, peakY);
                    g.closePath();
                    g.fill();

                    // South facet (deepest shadow)
                    g.fillStyle = "#222938";
                    g.beginPath();
                    g.moveTo(bx, by + bh);
                    g.lineTo(peakX, peakY);
                    g.lineTo(bx + bw, by + bh);
                    g.closePath();
                    g.fill();

                    // Sharp sunlit ridge crest lines
                    g.strokeStyle = "rgba(226, 234, 246, 0.32)";
                    g.lineWidth = Math.max(0.75, tileSize * 0.025);
                    g.beginPath();
                    g.moveTo(bx, by);
                    g.lineTo(peakX, peakY);
                    g.stroke();

                    // Dark shadow edge along exposed bottom/right boundaries
                    g.strokeStyle = "rgba(5, 8, 16, 0.68)";
                    g.lineWidth = Math.max(0.8, tileSize * 0.032);
                    g.beginPath();
                    if (!isRidge(c, r + 1)) {
                        g.moveTo(bx, by + bh);
                        g.lineTo(bx + bw, by + bh);
                    }
                    if (!isRidge(c + 1, r)) {
                        g.moveTo(bx + bw, by);
                        g.lineTo(bx + bw, by + bh);
                    }
                    g.stroke();

                    // Subtle dust highlight on exposed top/left boundaries
                    g.strokeStyle = "rgba(226, 234, 246, 0.28)";
                    g.lineWidth = Math.max(0.8, tileSize * 0.028);
                    g.beginPath();
                    if (!isRidge(c, r - 1)) {
                        g.moveTo(bx, by);
                        g.lineTo(bx + bw, by);
                    }
                    if (!isRidge(c - 1, r)) {
                        g.moveTo(bx, by);
                        g.lineTo(bx, by + bh);
                    }
                    g.stroke();
                }
            }
        }

        function drawGridLines(g, width, height, tileSize, dpr) {
            const snap = (v) => (Math.round(v * dpr) + 0.5) / dpr;
            g.save();
            g.lineWidth = 1 / dpr;
            g.strokeStyle = "rgba(186, 206, 232, 0.11)";
            g.beginPath();

            for (let c = 1; c < cols; c++) {
                const px = snap(c * tileSize);
                g.moveTo(px, 0);
                g.lineTo(px, height);
            }
            for (let r = 1; r < rows; r++) {
                const py = snap(r * tileSize);
                g.moveTo(0, py);
                g.lineTo(width, py);
            }
            g.stroke();
            g.restore();
        }

        function drawCenterPadMarker(g, tileSize, dpr) {
            const padCols = 4;
            const padRows = 4;
            const startCol = Math.floor((cols - padCols) * 0.5);
            const startRow = Math.floor((rows - padRows) * 0.5);
            const x = startCol * tileSize;
            const y = startRow * tileSize;
            const w = padCols * tileSize;
            const h = padRows * tileSize;
            const bracket = Math.max(8, tileSize * 0.34);

            g.save();
            g.fillStyle = "rgba(56, 189, 248, 0.045)";
            g.fillRect(x, y, w, h);

            g.strokeStyle = "rgba(125, 211, 252, 0.42)";
            g.lineWidth = 1.5;
            g.beginPath();
            // Top-left
            g.moveTo(x, y + bracket);
            g.lineTo(x, y);
            g.lineTo(x + bracket, y);
            // Top-right
            g.moveTo(x + w - bracket, y);
            g.lineTo(x + w, y);
            g.lineTo(x + w, y + bracket);
            // Bottom-left
            g.moveTo(x, y + h - bracket);
            g.lineTo(x, y + h);
            g.lineTo(x + bracket, y + h);
            // Bottom-right
            g.moveTo(x + w - bracket, y + h);
            g.lineTo(x + w, y + h);
            g.lineTo(x + w, y + h - bracket);
            g.stroke();
            g.restore();
        }

        function getTile(col, row) {
            if (col < 0 || col >= cols || row < 0 || row >= rows) {
                return null;
            }
            return tiles[row][col];
        }

        function isBuildable(col, row) {
            const tile = getTile(col, row);
            return Boolean(tile && tile.buildable);
        }

        function isPassable(col, row) {
            const tile = getTile(col, row);
            return Boolean(tile && tile.passable);
        }

        function screenToTile(screenX, screenY) {
            const localX = screenX - layout.originX;
            const localY = screenY - layout.originY;
            if (localX < 0 || localY < 0 || localX >= layout.width || localY >= layout.height) {
                return null;
            }
            const col = Math.floor(localX / layout.tileSize);
            const row = Math.floor(localY / layout.tileSize);
            return getTile(col, row);
        }

        function tileToScreen(col, row) {
            return {
                x: layout.originX + col * layout.tileSize,
                y: layout.originY + row * layout.tileSize,
                size: layout.tileSize,
            };
        }

        function drawTileHighlight(ctx, tile, pulse = 1) {
            const meta = TERRAIN_META[tile.type];
            const rect = tileToScreen(tile.col, tile.row);
            const b = Math.max(5, Math.min(11, rect.size * 0.28));

            ctx.save();
            ctx.fillStyle = `rgba(${meta.accentRgb}, ${(0.12 * pulse).toFixed(3)})`;
            ctx.fillRect(rect.x, rect.y, rect.size, rect.size);

            ctx.strokeStyle = `rgba(${meta.accentRgb}, ${(0.88 * pulse).toFixed(3)})`;
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            ctx.moveTo(rect.x, rect.y + b);
            ctx.lineTo(rect.x, rect.y);
            ctx.lineTo(rect.x + b, rect.y);

            ctx.moveTo(rect.x + rect.size - b, rect.y);
            ctx.lineTo(rect.x + rect.size, rect.y);
            ctx.lineTo(rect.x + rect.size, rect.y + b);

            ctx.moveTo(rect.x, rect.y + rect.size - b);
            ctx.lineTo(rect.x, rect.y + rect.size);
            ctx.lineTo(rect.x + b, rect.y + rect.size);

            ctx.moveTo(rect.x + rect.size - b, rect.y + rect.size);
            ctx.lineTo(rect.x + rect.size, rect.y + rect.size);
            ctx.lineTo(rect.x + rect.size, rect.y + rect.size - b);
            ctx.stroke();
            ctx.restore();
        }

        function render(ctx, viewport, options = {}) {
            computeLayout(viewport);
            const nextKey = `${seed}|${layout.tileSize}|${viewport.dpr}`;
            if (cacheKey !== nextKey) {
                rebuildCache();
                cacheKey = nextKey;
            }

            const { originX, originY, width, height, dpr } = layout;

            // Subtle orbital shadow separating the lunar surface slab from deep space
            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
            ctx.shadowBlur = 32;
            ctx.shadowOffsetY = 12;
            ctx.fillStyle = "#040711";
            ctx.fillRect(originX, originY, width, height);
            ctx.restore();

            // Crisp 1:1 physical-pixel terrain cache blit
            ctx.drawImage(cacheCanvas, originX, originY, width, height);

            // Clean thin sector frame border
            ctx.save();
            const snap = (v) => (Math.round(v * dpr) + 0.5) / dpr;
            ctx.strokeStyle = "rgba(125, 211, 252, 0.32)";
            ctx.lineWidth = 1 / dpr;
            ctx.strokeRect(snap(originX), snap(originY), width, height);
            ctx.restore();

            if (options.hoveredTile) {
                drawTileHighlight(ctx, options.hoveredTile, options.pulse || 1);
            }
        }

        generate(seed);

        return Object.freeze({
            cols,
            rows,
            get seed() {
                return seed;
            },
            get tiles() {
                return tiles;
            },
            get craters() {
                return craters;
            },
            get counts() {
                return counts;
            },
            getLayout: () => ({ ...layout }),
            getTile,
            getMeta: (type) => TERRAIN_META[type],
            isBuildable,
            isPassable,
            screenToTile,
            tileToScreen,
            regenerate: (newSeed) => generate(newSeed),
            render,
        });
    }

    window.TERRAIN_TYPES = TERRAIN_TYPES;
    window.TERRAIN_META = TERRAIN_META;
    window.createTerrainGrid = createTerrainGrid;
})();
