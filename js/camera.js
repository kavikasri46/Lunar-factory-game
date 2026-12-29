(() => {
    "use strict";

    /**
     * Creates a clamped 2D orbital camera supporting WASD/arrow panning,
     * middle-mouse dragging, cursor-anchored wheel zooming, and exact
     * screen <-> world <-> tile coordinate conversions.
     *
     * @param {{
     *   worldWidth: number,
     *   worldHeight: number,
     *   worldTileSize: number,
     *   maxZoom?: number,
     *   minZoomFactor?: number,
     *   panSpeedPx?: number,
     *   panMarginTiles?: number,
     * }} config
     */
    function createCamera(config) {
        const worldTileSize = config.worldTileSize || 48;
        let worldWidth = config.worldWidth || 1;
        let worldHeight = config.worldHeight || 1;
        const maxZoom = config.maxZoom || 3.2;
        const minZoomFactor = config.minZoomFactor || 0.85;
        const panSpeedPx = config.panSpeedPx || 560;
        const panMarginTiles = config.panMarginTiles === undefined ? 1.5 : config.panMarginTiles;

        let x = worldWidth * 0.5;
        let y = worldHeight * 0.5;
        let zoom = 1;
        let fitZoom = 1;
        let minZoom = 0.4;
        let vpWidth = 1;
        let vpHeight = 1;
        let initialized = false;
        let isDragging = false;
        let lastDragScreenX = 0;
        let lastDragScreenY = 0;
        let activePointerId = null;

        function computeFitZoom(width, height) {
            const padX = Math.max(24, Math.min(64, width * 0.04));
            const padTop = Math.max(58, Math.min(78, height * 0.09));
            const padBottom = Math.max(46, Math.min(64, height * 0.07));
            const availW = Math.max(120, width - padX * 2);
            const availH = Math.max(120, height - padTop - padBottom);
            return Math.max(0.2, Math.min(availW / worldWidth, availH / worldHeight));
        }

        function clampZoom(value) {
            return Math.min(maxZoom, Math.max(minZoom, value));
        }

        /**
         * Clamps camera center (x, y) to the world bounds plus a subtle margin.
         * When the visible viewport covers the full world on an axis, centers
         * smoothly on that axis.
         */
        function clampPosition() {
            const halfViewW = vpWidth / (2 * zoom);
            const halfViewH = vpHeight / (2 * zoom);
            const margin = worldTileSize * panMarginTiles;

            const minX = halfViewW - margin;
            const maxX = worldWidth - halfViewW + margin;
            if (minX > maxX) {
                x = worldWidth * 0.5;
            } else {
                x = Math.min(maxX, Math.max(minX, x));
            }

            const minY = halfViewH - margin;
            const maxY = worldHeight - halfViewH + margin;
            if (minY > maxY) {
                y = worldHeight * 0.5;
            } else {
                y = Math.min(maxY, Math.max(minY, y));
            }
        }

        function setViewport(width, height) {
            const wasAtFit = initialized && Math.abs(zoom - fitZoom) < 0.005;
            vpWidth = Math.max(1, width);
            vpHeight = Math.max(1, height);

            fitZoom = computeFitZoom(vpWidth, vpHeight);
            minZoom = Math.max(0.2, Math.min(fitZoom * minZoomFactor, maxZoom));

            if (!initialized || wasAtFit) {
                zoom = clampZoom(fitZoom);
                x = worldWidth * 0.5;
                y = worldHeight * 0.5;
                initialized = true;
            } else {
                zoom = clampZoom(zoom);
            }

            clampPosition();
        }

        function setWorldSize(nextWidth, nextHeight) {
            worldWidth = Math.max(1, nextWidth);
            worldHeight = Math.max(1, nextHeight);
            fitZoom = computeFitZoom(vpWidth, vpHeight);
            minZoom = Math.max(0.2, Math.min(fitZoom * minZoomFactor, maxZoom));
            zoom = clampZoom(zoom);
            clampPosition();
        }

        function reset() {
            zoom = clampZoom(fitZoom);
            x = worldWidth * 0.5;
            y = worldHeight * 0.5;
            clampPosition();
        }

        function panByWorld(dx, dy) {
            x += dx;
            y += dy;
            clampPosition();
        }

        function panByScreen(dxScreen, dyScreen) {
            panByWorld(dxScreen / zoom, dyScreen / zoom);
        }

        /**
         * Updates camera position from normalized directional input (-1..1).
         * Keeps screen-space pan speed consistent regardless of zoom level.
         */
        function updatePanInput(inputX, inputY, dt) {
            if (inputX === 0 && inputY === 0) {
                return;
            }
            const len = Math.hypot(inputX, inputY);
            const nx = inputX / len;
            const ny = inputY / len;
            const worldSpeed = panSpeedPx / zoom;
            panByWorld(nx * worldSpeed * dt, ny * worldSpeed * dt);
        }

        function screenToWorld(screenX, screenY) {
            return {
                x: (screenX - vpWidth * 0.5) / zoom + x,
                y: (screenY - vpHeight * 0.5) / zoom + y,
            };
        }

        function worldToScreen(worldX, worldY) {
            return {
                x: (worldX - x) * zoom + vpWidth * 0.5,
                y: (worldY - y) * zoom + vpHeight * 0.5,
            };
        }

        function worldToTileCoords(worldX, worldY) {
            return {
                col: Math.floor(worldX / worldTileSize),
                row: Math.floor(worldY / worldTileSize),
            };
        }

        function screenToTileCoords(screenX, screenY) {
            const world = screenToWorld(screenX, screenY);
            return worldToTileCoords(world.x, world.y);
        }

        function screenToTile(screenX, screenY, terrain) {
            const coords = screenToTileCoords(screenX, screenY);
            return terrain.getTile(coords.col, coords.row);
        }

        /**
         * Zooms toward a specific screen anchor point so the world coordinate
         * beneath the cursor stays stationary during wheel zooming.
         */
        function zoomAt(screenX, screenY, factor) {
            if (!Number.isFinite(factor) || factor <= 0) {
                return false;
            }
            const before = screenToWorld(screenX, screenY);
            const nextZoom = clampZoom(zoom * factor);
            if (Math.abs(nextZoom - zoom) < 1e-6) {
                return false;
            }

            zoom = nextZoom;
            x = before.x - (screenX - vpWidth * 0.5) / zoom;
            y = before.y - (screenY - vpHeight * 0.5) / zoom;
            clampPosition();
            return true;
        }

        function handleWheel(screenX, screenY, deltaY, deltaMode = 0) {
            // Normalize line/page wheel deltas into pixel-equivalent units
            let normalizedDelta = deltaY;
            if (deltaMode === 1) {
                normalizedDelta *= 24;
            } else if (deltaMode === 2) {
                normalizedDelta *= vpHeight * 0.85;
            }
            const clampedDelta = Math.max(-240, Math.min(240, normalizedDelta));
            const zoomFactor = Math.exp(-clampedDelta * 0.00145);
            return zoomAt(screenX, screenY, zoomFactor);
        }

        function beginDrag(pointerId, screenX, screenY) {
            isDragging = true;
            activePointerId = pointerId;
            lastDragScreenX = screenX;
            lastDragScreenY = screenY;
        }

        function updateDrag(pointerId, screenX, screenY) {
            if (!isDragging || (activePointerId !== null && pointerId !== activePointerId)) {
                return false;
            }
            const dx = screenX - lastDragScreenX;
            const dy = screenY - lastDragScreenY;
            lastDragScreenX = screenX;
            lastDragScreenY = screenY;
            panByScreen(-dx, -dy);
            return true;
        }

        function endDrag(pointerId) {
            if (!isDragging) {
                return false;
            }
            if (pointerId !== undefined && activePointerId !== null && pointerId !== activePointerId) {
                return false;
            }
            isDragging = false;
            activePointerId = null;
            return true;
        }

        /**
         * Applies camera world-to-screen transform onto the active 2D context.
         * Call inside ctx.save() / ctx.restore().
         */
        function applyTransform(ctx) {
            ctx.translate(vpWidth * 0.5, vpHeight * 0.5);
            ctx.scale(zoom, zoom);
            ctx.translate(-x, -y);
        }

        return Object.freeze({
            worldTileSize,
            get x() {
                return x;
            },
            get y() {
                return y;
            },
            get zoom() {
                return zoom;
            },
            get fitZoom() {
                return fitZoom;
            },
            get minZoom() {
                return minZoom;
            },
            get maxZoom() {
                return maxZoom;
            },
            get isDragging() {
                return isDragging;
            },
            setViewport,
            setWorldSize,
            reset,
            panByWorld,
            panByScreen,
            updatePanInput,
            zoomAt,
            handleWheel,
            beginDrag,
            updateDrag,
            endDrag,
            screenToWorld,
            worldToScreen,
            worldToTileCoords,
            screenToTileCoords,
            screenToTile,
            applyTransform,
        });
    }

    window.createCamera = createCamera;
})();
