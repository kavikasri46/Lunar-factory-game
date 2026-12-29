
    /**
     * Lightweight ring-buffered particle manager for crisp mining sparks,
     * dust puffs, and depot unload transfer sparkles in world space.
     *
     * @param {{ maxParticles?: number }} [options]
     */
    function createParticleSystem(options = {}) {
        const maxParticles = options.maxParticles || 420;
        /** @type {Array<{
         *   x: number, y: number, vx: number, vy: number,
         *   life: number, maxLife: number, size: number,
         *   color: string, glowColor: string, drag: number,
         *   gravity: number, kind: string
         * }>} */
        let particles = [];

        function pushParticle(p) {
            particles.push(p);
            if (particles.length > maxParticles) {
                particles.splice(0, particles.length - maxParticles);
            }
        }

        /**
         * Emits crisp directional hot spark streaks radiating from a mined node.
         */
        function spawnSparks(x, y, options = {}) {
            const count = options.count || 6;
            const color = options.color || "#fef08a";
            const accentColor = options.accentColor || "#f59e0b";
            const baseSpeed = options.speed || 52;
            const spread = options.spread !== undefined ? options.spread : Math.PI * 2;
            const baseAngle = options.angle || 0;

            for (let i = 0; i < count; i++) {
                const angle = baseAngle + (Math.random() - 0.5) * spread;
                const speed = baseSpeed * (0.45 + Math.random() * 0.95);
                const maxLife = 0.22 + Math.random() * 0.34;
                const hot = Math.random() > 0.38;

                pushParticle({
                    x: x + (Math.random() - 0.5) * 6,
                    y: y + (Math.random() - 0.5) * 6,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    life: 0,
                    maxLife,
                    size: hot ? 1.4 + Math.random() * 1.1 : 1.1 + Math.random() * 0.9,
                    color: hot ? "#fef9c3" : color,
                    glowColor: accentColor,
                    drag: 3.1,
                    gravity: 22, // subtle low-gravity lunar arc
                    kind: "spark",
                });
            }
        }

        /**
         * Emits a clean rising burst of resource-colored transfer dots when a
         * rover unloads cargo into the Command Depot.
         */
        function spawnUnloadBurst(x, y, color = "#facc15", count = 8) {
            for (let i = 0; i < count; i++) {
                const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.9;
                const speed = 20 + Math.random() * 34;
                pushParticle({
                    x: x + (Math.random() - 0.5) * 12,
                    y: y + (Math.random() - 0.5) * 10,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    life: 0,
                    maxLife: 0.45 + Math.random() * 0.35,
                    size: 1.8 + Math.random() * 1.4,
                    color,
                    glowColor: color,
                    drag: 1.8,
                    gravity: -10,
                    kind: "glow",
                });
            }
        }

        /**
         * Emits soft settling lunar regolith dust puffs kicked up behind
         * moving rover wheels.
         */
        function spawnDustPuff(x, y, heading = 0) {
            const backAngle = heading + Math.PI + (Math.random() - 0.5) * 0.8;
            const speed = 6 + Math.random() * 14;
            pushParticle({
                x: x + (Math.random() - 0.5) * 4,
                y: y + (Math.random() - 0.5) * 4,
                vx: Math.cos(backAngle) * speed,
                vy: Math.sin(backAngle) * speed,
                life: 0,
                maxLife: 0.45 + Math.random() * 0.35,
                size: 2.2 + Math.random() * 2.2,
                color: "rgba(182, 190, 204, 0.34)",
                glowColor: "rgba(148, 156, 170, 0.2)",
                drag: 2.4,
                gravity: -4,
                kind: "dust",
            });
        }

        function update(dt) {
            if (particles.length === 0) {
                return;
            }
            let writeIdx = 0;
            for (let i = 0; i < particles.length; i++) {
                const p = particles[i];
                p.life += dt;
                if (p.life >= p.maxLife) {
                    continue;
                }
                const damping = Math.exp(-p.drag * dt);
                p.vx *= damping;
                p.vy = p.vy * damping + p.gravity * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                particles[writeIdx++] = p;
            }
            particles.length = writeIdx;
        }

        function clear() {
            particles = [];
        }

        function render(ctx, zoom = 1) {
            if (particles.length === 0) {
                return;
            }

            ctx.save();
            ctx.lineCap = "round";

            for (let i = 0; i < particles.length; i++) {
                const p = particles[i];
                const t = p.life / p.maxLife;
                const alpha = Math.max(0, 1 - t * t);

                if (p.kind === "spark") {
                    const tailX = p.x - p.vx * 0.055;
                    const tailY = p.y - p.vy * 0.055;

                    ctx.globalAlpha = alpha * 0.55;
                    ctx.strokeStyle = p.glowColor;
                    ctx.lineWidth = Math.max(1.5, (p.size * 1.9) / Math.max(0.8, zoom * 0.9));
                    ctx.beginPath();
                    ctx.moveTo(tailX, tailY);
                    ctx.lineTo(p.x, p.y);
                    ctx.stroke();

                    ctx.globalAlpha = alpha;
                    ctx.strokeStyle = p.color;
                    ctx.lineWidth = Math.max(0.9, p.size / Math.max(0.8, zoom * 0.9));
                    ctx.beginPath();
                    ctx.moveTo(tailX, tailY);
                    ctx.lineTo(p.x, p.y);
                    ctx.stroke();
                } else if (p.kind === "dust") {
                    ctx.globalAlpha = alpha * 0.65;
                    ctx.fillStyle = p.color;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.size * (1 + t * 1.15), 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    ctx.globalAlpha = alpha * 0.9;
                    ctx.fillStyle = p.color;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.size * (1 - t * 0.35), 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            ctx.restore();
        }

        return Object.freeze({
            get count() {
                return particles.length;
            },
            spawnSparks,
            spawnUnloadBurst,
            spawnDustPuff,
            update,
            clear,
            render,
        });
    }

    window.createParticleSystem = createParticleSystem;
})();
