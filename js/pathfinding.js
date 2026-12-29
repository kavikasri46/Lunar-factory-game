(() => {
    "use strict";

    const DIRS_8 = Object.freeze([
        { dc: 1, dr: 0, cost: 1 },
        { dc: -1, dr: 0, cost: 1 },
        { dc: 0, dr: 1, cost: 1 },
        { dc: 0, dr: -1, cost: 1 },
        { dc: 1, dr: 1, cost: Math.SQRT2 },
        { dc: -1, dr: 1, cost: Math.SQRT2 },
        { dc: 1, dr: -1, cost: Math.SQRT2 },
        { dc: -1, dr: -1, cost: Math.SQRT2 },
    ]);

    function octileHeuristic(c1, r1, c2, r2) {
        const dx = Math.abs(c1 - c2);
        const dy = Math.abs(r1 - r2);
        return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
    }

    function tileKey(col, row, cols) {
        return row * cols + col;
    }

    function createPathfinder() {
        /**
         * Determines whether a tile is blocked by impassable terrain (ridges),
         * crater depressions, or occupied buildings (Command Depot / future structures).
         */
        function isTileBlocked(col, row, terrain, depot, options = {}) {
            const tile = terrain.getTile(col, row);
            if (!tile) {
                return true;
            }

            const { TERRAIN_TYPES } = window;
            if (tile.type === TERRAIN_TYPES.RIDGE) {
                return true;
            }

            if (depot && typeof depot.isOccupiedTile === "function" && depot.isOccupiedTile(col, row)) {
                return true;
            }

            if (typeof options.isBuildingBlocked === "function" && options.isBuildingBlocked(col, row)) {
                return true;
            }

            // Route around crater depressions unless explicitly permitted (e.g., entering a crater ice node)
            if (tile.type === TERRAIN_TYPES.CRATER && !options.allowCraters) {
                if (
                    options.allowCraterId !== undefined &&
                    options.allowCraterId !== -1 &&
                    tile.craterId === options.allowCraterId
                ) {
                    return false;
                }
                if (
                    options.goalCol !== undefined &&
                    options.goalRow !== undefined &&
                    col === options.goalCol &&
                    row === options.goalRow
                ) {
                    return false;
                }
                return true;
            }

            return false;
        }

        function tileCost(col, row, terrain, options = {}) {
            const tile = terrain.getTile(col, row);
            if (!tile) {
                return Infinity;
            }
            const { TERRAIN_TYPES } = window;
            // Discourage cutting through crater bowls when allowed (e.g. reaching crater ice)
            if (tile.type === TERRAIN_TYPES.CRATER) {
                return options.allowCraters ? 3.2 : 2.1;
            }
            return 1;
        }

        /**
         * Finds the nearest walkable tile to (targetCol, targetRow), preferring
         * tiles closest to (fromCol, fromRow) on ties (ideal for docking around
         * the Command Depot).
         */
        function findNearestWalkableTile(targetCol, targetRow, fromCol, fromRow, terrain, depot, options = {}) {
            if (!isTileBlocked(targetCol, targetRow, terrain, depot, options)) {
                return { col: targetCol, row: targetRow };
            }

            let best = null;
            let bestScore = Infinity;

            for (let radius = 1; radius <= 5; radius++) {
                for (let dr = -radius; dr <= radius; dr++) {
                    for (let dc = -radius; dc <= radius; dc++) {
                        if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) {
                            continue;
                        }
                        const c = targetCol + dc;
                        const r = targetRow + dr;
                        if (isTileBlocked(c, r, terrain, depot, options)) {
                            continue;
                        }
                        const distToTarget = Math.hypot(dc, dr);
                        const distToFrom = Math.hypot(c - fromCol, r - fromRow);
                        const score = distToTarget * 2 + distToFrom * 0.35;
                        if (score < bestScore) {
                            bestScore = score;
                            best = { col: c, row: r };
                        }
                    }
                }
                if (best) {
                    return best;
                }
            }
            return null;
        }

        function runAStar(startCol, startRow, goalCol, goalRow, terrain, depot, options) {
            const cols = terrain.cols;
            const rows = terrain.rows;
            const startKey = tileKey(startCol, startRow, cols);
            const goalKey = tileKey(goalCol, goalRow, cols);

            if (startKey === goalKey) {
                return [{ col: goalCol, row: goalRow }];
            }

            const gScore = new Map();
            const fScore = new Map();
            const cameFrom = new Map();
            const closed = new Set();
            /** @type {Array<{ key: number, col: number, row: number, f: number }>} */
            const open = [];

            const initialF = octileHeuristic(startCol, startRow, goalCol, goalRow);
            gScore.set(startKey, 0);
            fScore.set(startKey, initialF);
            open.push({ key: startKey, col: startCol, row: startRow, f: initialF });

            let iterations = 0;
            const maxIterations = cols * rows * 2;

            while (open.length > 0 && iterations < maxIterations) {
                iterations++;

                // Pop lowest-f node from open list
                let bestIdx = 0;
                let bestF = open[0].f;
                for (let i = 1; i < open.length; i++) {
                    if (open[i].f < bestF) {
                        bestF = open[i].f;
                        bestIdx = i;
                    }
                }
                const current = open.splice(bestIdx, 1)[0];
                if (closed.has(current.key)) {
                    continue;
                }

                if (current.key === goalKey) {
                    const path = [];
                    let trace = goalKey;
                    while (trace !== undefined) {
                        const r = Math.floor(trace / cols);
                        const c = trace - r * cols;
                        path.push({ col: c, row: r });
                        trace = cameFrom.get(trace);
                    }
                    path.reverse();
                    return path;
                }

                closed.add(current.key);
                const currentG = gScore.get(current.key);

                for (let i = 0; i < DIRS_8.length; i++) {
                    const d = DIRS_8[i];
                    const nc = current.col + d.dc;
                    const nr = current.row + d.dr;
                    if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) {
                        continue;
                    }

                    const nKey = tileKey(nc, nr, cols);
                    if (closed.has(nKey)) {
                        continue;
                    }

                    if (isTileBlocked(nc, nr, terrain, depot, options)) {
                        continue;
                    }

                    // Strict corner-cutting prevention on diagonal steps
                    if (d.dc !== 0 && d.dr !== 0) {
                        if (
                            isTileBlocked(current.col + d.dc, current.row, terrain, depot, options) ||
                            isTileBlocked(current.col, current.row + d.dr, terrain, depot, options)
                        ) {
                            continue;
                        }
                    }

                    const stepCost = d.cost * tileCost(nc, nr, terrain, options);
                    const tentativeG = currentG + stepCost;
                    const prevG = gScore.get(nKey);
                    if (prevG !== undefined && tentativeG >= prevG) {
                        continue;
                    }

                    cameFrom.set(nKey, current.key);
                    gScore.set(nKey, tentativeG);
                    const f = tentativeG + octileHeuristic(nc, nr, goalCol, goalRow);
                    fScore.set(nKey, f);
                    open.push({ key: nKey, col: nc, row: nr, f });
                }
            }

            return null;
        }

        function simplifyWaypoints(tilePath) {
            if (!tilePath || tilePath.length <= 2) {
                return tilePath;
            }
            const simplified = [tilePath[0]];
            for (let i = 1; i < tilePath.length - 1; i++) {
                const prev = simplified[simplified.length - 1];
                const curr = tilePath[i];
                const next = tilePath[i + 1];
                const d1c = Math.sign(curr.col - prev.col);
                const d1r = Math.sign(curr.row - prev.row);
                const d2c = Math.sign(next.col - curr.col);
                const d2r = Math.sign(next.row - curr.row);
                if (d1c !== d2c || d1r !== d2r) {
                    simplified.push(curr);
                }
            }
            simplified.push(tilePath[tilePath.length - 1]);
            return simplified;
        }

        /**
         * Plans a grid-aware world-space waypoint path from (startX, startY) to
         * (goalCol, goalRow), routing around craters, ridges, and buildings.
         */
        function findWorldPath(startX, startY, goalCol, goalRow, terrain, depot, options = {}) {
            const ts = terrain.worldTileSize;
            const startCol = Math.max(0, Math.min(terrain.cols - 1, Math.floor(startX / ts)));
            const startRow = Math.max(0, Math.min(terrain.rows - 1, Math.floor(startY / ts)));

            const goalTile = terrain.getTile(goalCol, goalRow);
            const primaryOpts = {
                ...options,
                goalCol,
                goalRow,
                allowCraterId:
                    options.allowCraterId !== undefined
                        ? options.allowCraterId
                        : goalTile && goalTile.craterId !== undefined
                          ? goalTile.craterId
                          : -1,
                allowCraters: false,
            };

            const resolvedGoal = findNearestWalkableTile(
                goalCol,
                goalRow,
                startCol,
                startRow,
                terrain,
                depot,
                primaryOpts
            );
            if (!resolvedGoal) {
                return [];
            }

            let tilePath = runAStar(
                startCol,
                startRow,
                resolvedGoal.col,
                resolvedGoal.row,
                terrain,
                depot,
                primaryOpts
            );

            // Fallback: if craters completely isolate the target, allow costly crater transit (still avoiding ridges & buildings)
            if (!tilePath) {
                const fallbackOpts = { ...primaryOpts, allowCraters: true };
                tilePath = runAStar(
                    startCol,
                    startRow,
                    resolvedGoal.col,
                    resolvedGoal.row,
                    terrain,
                    depot,
                    fallbackOpts
                );
            }

            if (!tilePath) {
                return [];
            }

            const simplified = simplifyWaypoints(tilePath);
            // Skip current tile center when we have subsequent waypoints for smoother departure
            const startIdx = simplified.length > 1 ? 1 : 0;
            const worldPath = [];
            for (let i = startIdx; i < simplified.length; i++) {
                const t = simplified[i];
                worldPath.push({
                    x: (t.col + 0.5) * ts,
                    y: (t.row + 0.5) * ts,
                    col: t.col,
                    row: t.row,
                });
            }
            return worldPath;
        }

        return Object.freeze({
            isTileBlocked,
            findNearestWalkableTile,
            findWorldPath,
        });
    }

    /**
     * Resolves pairwise rover overlaps and keeps every rover clear of the
     * Command Depot building core and world edges so rovers never stack.
     */
    function resolveRobotCollisions(robots, terrain, depot, buildings = null) {
        if (!robots || robots.length === 0) {
            return;
        }

        const minPad = 3.5;

        // 1. Pairwise robot separation solver (4 relaxation passes handle tight 3+ clusters)
        for (let pass = 0; pass < 4; pass++) {
            for (let i = 0; i < robots.length; i++) {
                const a = robots[i];
                for (let j = i + 1; j < robots.length; j++) {
                    const b = robots[j];
                    let dx = b.position.x - a.position.x;
                    let dy = b.position.y - a.position.y;
                    let dist = Math.hypot(dx, dy);
                    const minDist = a.radius + b.radius + minPad;

                    if (dist >= minDist) {
                        continue;
                    }

                    // Deterministic tie-break if two robots share the exact same coordinate
                    if (dist < 1e-4) {
                        const angle = ((a.id * 2.39996 + b.id) % (Math.PI * 2));
                        dx = Math.cos(angle);
                        dy = Math.sin(angle);
                        dist = 1;
                    }

                    const nx = dx / dist;
                    const ny = dy / dist;
                    const overlap = minDist - dist;

                    const aFixed = a.state === "BROKEN";
                    const bFixed = b.state === "BROKEN";

                    if (aFixed && !bFixed) {
                        b.position.x += nx * overlap;
                        b.position.y += ny * overlap;
                    } else if (!aFixed && bFixed) {
                        a.position.x -= nx * overlap;
                        a.position.y -= ny * overlap;
                    } else {
                        const half = overlap * 0.5;
                        a.position.x -= nx * half;
                        a.position.y -= ny * half;
                        b.position.x += nx * half;
                        b.position.y += ny * half;
                    }
                }
            }
        }

        // 2. Push rovers cleanly outside Command Depot core, placed buildings & world borders
        for (let i = 0; i < robots.length; i++) {
            const r = robots[i];
            if (depot) {
                const halfW = depot.width * 0.5 + r.radius + 2;
                const halfH = depot.height * 0.5 + r.radius + 2;
                const dx = r.position.x - depot.x;
                const dy = r.position.y - depot.y;
                if (Math.abs(dx) < halfW && Math.abs(dy) < halfH) {
                    const penX = halfW - Math.abs(dx);
                    const penY = halfH - Math.abs(dy);
                    if (penX < penY) {
                        r.position.x = depot.x + (dx >= 0 ? halfW : -halfW);
                    } else {
                        r.position.y = depot.y + (dy >= 0 ? halfH : -halfH);
                    }
                }
            }

            if (buildings && Array.isArray(buildings.list) && terrain) {
                const halfTile = terrain.worldTileSize * 0.5;
                for (let j = 0; j < buildings.list.length; j++) {
                    const b = buildings.list[j];
                    if (b.type === "CHARGING_PAD") {
                        continue; // Flush passable docking pad
                    }
                    const halfW = halfTile + r.radius + 1;
                    const halfH = halfTile + r.radius + 1;
                    const dx = r.position.x - b.x;
                    const dy = r.position.y - b.y;
                    if (Math.abs(dx) < halfW && Math.abs(dy) < halfH) {
                        const penX = halfW - Math.abs(dx);
                        const penY = halfH - Math.abs(dy);
                        if (penX < penY) {
                            r.position.x = b.x + (dx >= 0 ? halfW : -halfW);
                        } else {
                            r.position.y = b.y + (dy >= 0 ? halfH : -halfH);
                        }
                    }
                }
            }

            if (terrain) {
                const pad = r.radius + 2;
                r.position.x = Math.min(terrain.worldWidth - pad, Math.max(pad, r.position.x));
                r.position.y = Math.min(terrain.worldHeight - pad, Math.max(pad, r.position.y));
            }
        }
    }

    window.createPathfinder = createPathfinder;
    window.resolveRobotCollisions = resolveRobotCollisions;
})();
