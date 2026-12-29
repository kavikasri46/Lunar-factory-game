(() => {
    "use strict";

    /**
     * Manages periodic micrometeoroid hazards with telegraphed shrinking
     * shadow rings, incoming meteor streaks, structural/rover damage,
     * persistent fading scorch marks, impact flashes, and brief screen shake.
     *
     * @param {{
     *   minInterval?: number,
     *   maxInterval?: number,
     *   initialDelay?: number,
     *   warningDuration?: number,
     *   blastRadius?: number,
     *   maxScorches?: number,
     *   scorchFadeDuration?: number,
     *   onImpact?: Function,
     * }} [options]
     */
    function createHazardManager(options = {}) {
        const minInterval = options.minInterval || 14;
        const maxInterval = options.maxInterval || 22;
        const initialDelay = options.initialDelay !== undefined ? options.initialDelay : 10;
        const warningDuration = options.warningDuration || 2.2;
        const blastRadius = options.blastRadius || 48;
        const maxScorches = options.maxScorches || 36;
        const scorchFadeDuration = options.scorchFadeDuration || 70;
        const onImpact = typeof options.onImpact === "function" ? options.onImpact : null;

        /** @type {Array<{ id: number, x: number, y: number, radius: number, elapsed: number, duration: number }>} */
        let warnings = [];
        /** @type {Array<{ x: number, y: number, radius: number, age: number, maxAge: number, seed: number }>} */
        let scorches = [];
        /** @type {Array<{ x: number, y: number, radius: number, age: number, maxAge: number }>} */
        let flashes = [];

        let nextId = 1;
        let strikeCount = 0;
        let nextStrikeTimer = initialDelay;
        let shakeTime = 0;
        let shakeDuration = 0.38;
        let shakeMagnitude = 0;
        let elapsedTotal = 0;

        function scheduleNextStrike() {
            nextStrikeTimer = minInterval + Math.random() * (maxInterval - minInterval);
        }

        function pickStrikeTarget(terrain, depot, buildings) {
            // Bias slightly toward active player buildings so strikes feel tense without hitting depot core
            if (buildings && buildings.list.length > 0 && Math.random() < 0.45) {
                const target = buildings.list[Math.floor(Math.random() * buildings.list.length)];
                return {
                    x: target.x + (Math.random() - 0.5) * terrain.worldTileSize * 1.1,
                    y: target.y + (Math.random() - 0.5) * terrain.worldTileSize * 1.1,
                };
            }

            const margin = terrain.worldTileSize * 1.5;
            for (let attempt = 0; attempt < 25; attempt++) {
                const x = margin + Math.random() * (terrain.worldWidth - margin * 2);
                const y = margin + Math.random() * (terrain.worldHeight - margin * 2);
                if (depot && Math.hypot(x - depot.x, y - depot.y) < depot.width * 0.95) {
                    continue;
                }
                return { x, y };
            }
            return { x: terrain.worldWidth * 0.25, y: terrain.worldHeight * 0.25 };
        }

        function triggerStrike(terrain, options = {}) {
            if (!terrain) {
                return null;
            }
            let x = options.x;
            let y = options.y;
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
                const picked = pickStrikeTarget(terrain, options.depot, options.buildings);
                x = picked.x;
                y = picked.y;
            }
            const strike = {
                id: nextId++,
                x,
                y,
                radius: Number.isFinite(options.radius) ? options.radius : blastRadius,
                elapsed: 0,
                duration: Number.isFinite(options.duration) ? options.duration : warningDuration,
            };
            warnings.push(strike);
            return strike;
        }

        function triggerScreenShake(magnitude = 8.5, duration = 0.38) {
            shakeMagnitude = Math.max(shakeMagnitude, magnitude);
            shakeDuration = duration;
            shakeTime = duration;
        }

        function resolveImpact(strike, context = {}) {
            const { robots, buildings, particles, resources, powerGrid, inventory } = context;
            strikeCount++;

            // Persistent charred scorch crater mark
            scorches.push({
                x: strike.x,
                y: strike.y,
                radius: strike.radius * (0.46 + Math.random() * 0.16),
                age: 0,
                maxAge: scorchFadeDuration,
                seed: Math.floor(Math.random() * 100000),
            });
            if (scorches.length > maxScorches) {
                scorches.splice(0, scorches.length - maxScorches);
            }

            // Brief bright impact flash & heavy ejecta sparks
            flashes.push({
                x: strike.x,
                y: strike.y,
                radius: strike.radius * 1.05,
                age: 0,
                maxAge: 0.3,
            });
            if (particles) {
                particles.spawnSparks(strike.x, strike.y, {
                    count: 18,
                    color: "#fde68a",
                    accentColor: "#ef4444",
                    speed: 118,
                    spread: Math.PI * 2,
                });
                particles.spawnSparks(strike.x, strike.y, {
                    count: 10,
                    color: "#cbd5e1",
                    accentColor: "#475569",
                    speed: 72,
                    spread: Math.PI * 2,
                });
            }

            // Brief camera screen shake
            triggerScreenShake(8.5, 0.38);

            let damagedRobots = 0;
            let damagedBuildings = 0;

            // Apply structural damage & dust kick-up to rovers inside blast radius
            if (Array.isArray(robots)) {
                for (let i = 0; i < robots.length; i++) {
                    const r = robots[i];
                    const dist = Math.hypot(r.position.x - strike.x, r.position.y - strike.y);
                    if (dist <= strike.radius + r.radius) {
                        const falloff = Math.max(0.35, 1 - dist / (strike.radius + r.radius + 10));
                        const dmg = Math.round(48 * falloff);
                        r.damage(dmg, "Micrometeoroid strike", resources);
                        r.dust = Math.min(1, (r.dust || 0) + 0.32 * falloff);
                        damagedRobots++;
                    }
                }
            }

            // Apply structural damage & dust kick-up to buildings inside blast radius
            if (buildings && Array.isArray(buildings.list)) {
                // Copy list because destroying a building mutates buildings.list
                const snapshot = buildings.list.slice();
                for (let i = 0; i < snapshot.length; i++) {
                    const b = snapshot[i];
                    const dist = Math.hypot(b.x - strike.x, b.y - strike.y);
                    if (dist <= strike.radius + 18) {
                        const falloff = Math.max(0.35, 1 - dist / (strike.radius + 24));
                        const dmg = Math.round(44 * falloff);
                        if (typeof buildings.damageBuilding === "function") {
                            buildings.damageBuilding(b, dmg, { powerGrid, particles, inventory });
                        }
                        if (b.type === "SOLAR_PANEL") {
                            b.dust = Math.min(1, (b.dust || 0) + 0.35 * falloff);
                        }
                        damagedBuildings++;
                    }
                }
            }

            if (onImpact) {
                onImpact({ strike, damagedRobots, damagedBuildings });
            }
        }

        function update(dt, context = {}) {
            elapsedTotal += dt;

            // Periodic hazard countdown
            if (context.terrain) {
                nextStrikeTimer -= dt;
                if (nextStrikeTimer <= 0) {
                    triggerStrike(context.terrain, {
                        depot: context.depot,
                        buildings: context.buildings,
                    });
                    scheduleNextStrike();
                }
            }

            // Decay existing screen shake before resolving newly triggered impacts
            if (shakeTime > 0) {
                shakeTime = Math.max(0, shakeTime - dt);
                if (shakeTime <= 0) {
                    shakeMagnitude = 0;
                }
            }

            // Update telegraphed shrinking shadow rings -> impact
            for (let i = warnings.length - 1; i >= 0; i--) {
                const w = warnings[i];
                w.elapsed += dt;
                if (w.elapsed >= w.duration) {
                    warnings.splice(i, 1);
                    resolveImpact(w, context);
                }
            }

            // Update persistent scorch marks
            let sw = 0;
            for (let i = 0; i < scorches.length; i++) {
                const s = scorches[i];
                s.age += dt;
                if (s.age < s.maxAge) {
                    scorches[sw++] = s;
                }
            }
            scorches.length = sw;

            // Update impact flashes
            let fw = 0;
            for (let i = 0; i < flashes.length; i++) {
                const f = flashes[i];
                f.age += dt;
                if (f.age < f.maxAge) {
                    flashes[fw++] = f;
                }
            }
            flashes.length = fw;
        }

        function getShakeOffset() {
            if (shakeTime <= 0 || shakeMagnitude <= 0) {
                return { x: 0, y: 0 };
            }
            const damp = shakeTime / shakeDuration;
            const amp = shakeMagnitude * damp * damp;
            return {
                x: (Math.random() * 2 - 1) * amp,
                y: (Math.random() * 2 - 1) * amp,
            };
        }

        function renderGround(ctx) {
            if (scorches.length === 0) {
                return;
            }
            ctx.save();
            for (let i = 0; i < scorches.length; i++) {
                const s = scorches[i];
                const life = 1 - s.age / s.maxAge;
                const alpha = Math.pow(Math.max(0, life), 0.7);
                const r = s.radius;

                // Charred radial ejecta blast mark
                const grad = ctx.createRadialGradient(s.x, s.y, r * 0.12, s.x, s.y, r * 1.45);
                grad.addColorStop(0, `rgba(6, 7, 12, ${(0.82 * alpha).toFixed(3)})`);
                grad.addColorStop(0.45, `rgba(22, 20, 24, ${(0.56 * alpha).toFixed(3)})`);
                grad.addColorStop(0.78, `rgba(42, 36, 34, ${(0.22 * alpha).toFixed(3)})`);
                grad.addColorStop(1, "rgba(0, 0, 0, 0)");
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(s.x, s.y, r * 1.45, 0, Math.PI * 2);
                ctx.fill();

                // Crisp radial scorch rays
                ctx.strokeStyle = `rgba(12, 12, 16, ${(0.45 * alpha).toFixed(3)})`;
                ctx.lineWidth = 1.6;
                for (let k = 0; k < 8; k++) {
                    const a = (Math.PI * 2 * k) / 8 + (s.seed % 100) * 0.01;
                    const len = r * (0.85 + ((s.seed + k * 37) % 10) * 0.065);
                    ctx.beginPath();
                    ctx.moveTo(s.x + Math.cos(a) * r * 0.25, s.y + Math.sin(a) * r * 0.25);
                    ctx.lineTo(s.x + Math.cos(a) * len, s.y + Math.sin(a) * len);
                    ctx.stroke();
                }

                // Residual cooling orange ember glow during first 3.5s
                if (s.age < 3.5) {
                    const ember = (1 - s.age / 3.5) * 0.55;
                    const eg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 0.42);
                    eg.addColorStop(0, `rgba(251, 146, 60, ${ember.toFixed(3)})`);
                    eg.addColorStop(1, "rgba(239, 68, 68, 0)");
                    ctx.fillStyle = eg;
                    ctx.beginPath();
                    ctx.arc(s.x, s.y, r * 0.42, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            ctx.restore();
        }

        function renderTelegraphs(ctx, zoom = 1) {
            ctx.save();

            // Active shrinking shadow rings telegraphing incoming strikes
            for (let i = 0; i < warnings.length; i++) {
                const w = warnings[i];
                const progress = Math.min(1, w.elapsed / w.duration);
                const pulse = 0.5 + 0.5 * Math.sin(elapsedTotal * 14 + w.id);

                // Outer impact danger boundary
                ctx.strokeStyle = `rgba(248, 113, 113, ${(0.45 + 0.4 * pulse).toFixed(3)})`;
                ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                ctx.setLineDash([6, 5]);
                ctx.beginPath();
                ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                // Shrinking dark shadow disc converging as meteor approaches
                const shadowR = Math.max(3, w.radius * (1 - progress * 0.92));
                ctx.fillStyle = `rgba(2, 5, 14, ${(0.22 + progress * 0.48).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(w.x, w.y, shadowR, 0, Math.PI * 2);
                ctx.fill();

                // Crisp shrinking shadow ring outline
                ctx.strokeStyle = progress > 0.72
                    ? "rgba(254, 202, 202, 0.95)"
                    : "rgba(251, 146, 60, 0.85)";
                ctx.lineWidth = Math.max(1.4, 2 / zoom);
                ctx.beginPath();
                ctx.arc(w.x, w.y, shadowR, 0, Math.PI * 2);
                ctx.stroke();

                // Incoming blazing meteor streak in final 0.4s
                if (progress >= 0.76) {
                    const st = (progress - 0.76) / 0.24;
                    const dist = (1 - st) * 210;
                    const mx = w.x - dist * 0.7;
                    const my = w.y - dist * 0.95;

                    const streak = ctx.createLinearGradient(mx - 28, my - 38, mx, my);
                    streak.addColorStop(0, "rgba(239, 68, 68, 0)");
                    streak.addColorStop(0.6, "rgba(251, 146, 60, 0.85)");
                    streak.addColorStop(1, "rgba(254, 249, 195, 1)");
                    ctx.strokeStyle = streak;
                    ctx.lineWidth = Math.max(2.5, 4.2 / zoom);
                    ctx.beginPath();
                    ctx.moveTo(mx - 28, my - 38);
                    ctx.lineTo(mx, my);
                    ctx.stroke();

                    ctx.fillStyle = "#fef9c3";
                    ctx.beginPath();
                    ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Brief bright impact shockwave flash
            for (let i = 0; i < flashes.length; i++) {
                const f = flashes[i];
                const t = f.age / f.maxAge;
                const r = f.radius * (0.28 + t * 0.92);
                const alpha = Math.max(0, 1 - t);

                const fg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
                fg.addColorStop(0, `rgba(255, 251, 235, ${(alpha * 0.92).toFixed(3)})`);
                fg.addColorStop(0.45, `rgba(251, 146, 60, ${(alpha * 0.65).toFixed(3)})`);
                fg.addColorStop(1, "rgba(239, 68, 68, 0)");
                ctx.fillStyle = fg;
                ctx.beginPath();
                ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.8).toFixed(3)})`;
                ctx.lineWidth = Math.max(1.5, 2.5 / zoom);
                ctx.beginPath();
                ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.restore();
        }

        function clear() {
            warnings = [];
            scorches = [];
            flashes = [];
            shakeTime = 0;
            shakeMagnitude = 0;
            strikeCount = 0;
            nextStrikeTimer = initialDelay;
        }

        function getSnapshot() {
            return {
                activeWarnings: warnings.length,
                scorchCount: scorches.length,
                strikeCount,
                nextStrikeIn: Math.max(0, nextStrikeTimer),
                isShaking: shakeTime > 0,
            };
        }

        return Object.freeze({
            get warnings() {
                return warnings;
            },
            get scorches() {
                return scorches;
            },
            get strikeCount() {
                return strikeCount;
            },
            triggerStrike,
            triggerScreenShake,
            getShakeOffset,
            update,
            renderGround,
            renderTelegraphs,
            clear,
            getSnapshot,
        });
    }

    window.createHazardManager = createHazardManager;
})();
