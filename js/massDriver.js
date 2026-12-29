(() => {
    "use strict";

    const LAUNCH_COST = Object.freeze({
        metal: 20,
        fuel: 15,
    });

    const LAUNCH_STATES = Object.freeze({
        NOT_BUILT: "NOT_BUILT",
        IDLE: "IDLE",
        CHARGING_LAUNCH: "CHARGING_LAUNCH",
        LAUNCHING: "LAUNCHING",
        VICTORY: "VICTORY",
    });

    /**
     * Manages the Mass Driver megastructure launch sequence: massive power
     * spikes into the grid, fuel/metal payload deduction, sequential coil
     * charging, streaking orbital cargo pods, and mission victory quota.
     *
     * @param {{
     *   victoryQuota?: number,
     *   chargeDuration?: number,
     *   launchSpikeKw?: number,
     *   launchCost?: { metal: number, fuel: number },
     *   onLaunchComplete?: Function,
     *   onVictory?: Function,
     * }} [options]
     */
    function createMassDriverManager(options = {}) {
        const victoryQuota = options.victoryQuota || 3;
        const chargeDuration = options.chargeDuration || 3.2;
        const launchSpikeKw = options.launchSpikeKw || 48;
        const launchCost = options.launchCost || LAUNCH_COST;
        const onLaunchComplete =
            typeof options.onLaunchComplete === "function" ? options.onLaunchComplete : null;
        const onVictory = typeof options.onVictory === "function" ? options.onVictory : null;

        let state = LAUNCH_STATES.NOT_BUILT;
        let buildingId = null;
        let anchorX = 0;
        let anchorY = 0;
        let chargeTimer = 0;
        let podsLaunched = 0;
        let victoryTriggered = false;
        let launchAnimTime = 0;
        let spikeActive = false;

        /** @type {Array<{ x: number, y: number, vx: number, vy: number, age: number, maxAge: number }>} */
        let flyingPods = [];

        function setPowerSpike(powerGrid, active) {
            if (!powerGrid) {
                spikeActive = false;
                return;
            }
            if (active && !spikeActive) {
                powerGrid.registerConsumer("mass-driver-spike", launchSpikeKw, "Mass Driver Launch Surge");
                spikeActive = true;
            } else if (!active && spikeActive) {
                powerGrid.unregisterConsumer("mass-driver-spike");
                spikeActive = false;
            }
        }

        function attachBuilding(building) {
            if (!building) {
                return;
            }
            buildingId = building.id;
            anchorX = building.x;
            anchorY = building.y;
            if (state === LAUNCH_STATES.NOT_BUILT) {
                state = LAUNCH_STATES.IDLE;
            }
        }

        function detachBuilding(powerGrid) {
            setPowerSpike(powerGrid, false);
            buildingId = null;
            chargeTimer = 0;
            if (!victoryTriggered) {
                state = LAUNCH_STATES.NOT_BUILT;
            }
        }

        function syncWithBuildings(buildings, powerGrid) {
            if (!buildings) {
                return;
            }
            const md = buildings.list.find((b) => b.type === "MASS_DRIVER");
            if (md) {
                attachBuilding(md);
            } else if (buildingId !== null) {
                detachBuilding(powerGrid);
            }
        }

        function canStartLaunch(inventory, powerGrid) {
            if (buildingId === null) {
                return { ok: false, reason: "Build Mass Driver [8] first" };
            }
            if (state === LAUNCH_STATES.CHARGING_LAUNCH) {
                return { ok: false, reason: "Charging launch capacitors" };
            }
            if (state === LAUNCH_STATES.VICTORY) {
                return { ok: false, reason: "Victory quota achieved" };
            }
            if (powerGrid && powerGrid.isBrownout) {
                return { ok: false, reason: "Grid brownout — restore power" };
            }
            if (inventory && !inventory.canAfford(launchCost)) {
                return {
                    ok: false,
                    reason: `Need ${launchCost.metal} MTL + ${launchCost.fuel} FUEL`,
                };
            }
            return { ok: true, reason: "Ready to launch cargo pod" };
        }

        function startLaunch(context = {}) {
            const { inventory, powerGrid, buildings } = context;
            syncWithBuildings(buildings, powerGrid);

            const check = canStartLaunch(inventory, powerGrid);
            if (!check.ok) {
                return { started: false, reason: check.reason };
            }

            if (inventory && !inventory.spend(launchCost)) {
                return {
                    started: false,
                    reason: `Need ${launchCost.metal} MTL + ${launchCost.fuel} FUEL`,
                };
            }

            state = LAUNCH_STATES.CHARGING_LAUNCH;
            chargeTimer = 0;
            setPowerSpike(powerGrid, true);
            return { started: true, reason: "Charging capacitors" };
        }

        function firePod(context = {}) {
            const { powerGrid, particles, hazards } = context;
            setPowerSpike(powerGrid, false);

            podsLaunched++;
            launchAnimTime = 0;

            // Launch cargo pod diagonally NE toward lunar escape velocity
            const angle = -Math.PI * 0.25;
            flyingPods.push({
                x: anchorX + Math.cos(angle) * 20,
                y: anchorY + Math.sin(angle) * 20,
                vx: Math.cos(angle) * 460,
                vy: Math.sin(angle) * 460,
                age: 0,
                maxAge: 2.0,
            });

            if (particles) {
                particles.spawnSparks(anchorX, anchorY, {
                    count: 24,
                    color: "#e0f2fe",
                    accentColor: "#38bdf8",
                    speed: 140,
                    spread: Math.PI * 2,
                });
                particles.spawnSparks(anchorX, anchorY, {
                    count: 14,
                    color: "#fef08a",
                    accentColor: "#f59e0b",
                    speed: 95,
                    angle: angle + Math.PI,
                    spread: 0.9,
                });
            }

            if (hazards && typeof hazards.triggerScreenShake === "function") {
                hazards.triggerScreenShake(7.5, 0.35);
            }

            if (onLaunchComplete) {
                onLaunchComplete({ podsLaunched, victoryQuota });
            }

            if (podsLaunched >= victoryQuota && !victoryTriggered) {
                victoryTriggered = true;
                state = LAUNCH_STATES.VICTORY;
                if (onVictory) {
                    onVictory({ podsLaunched, victoryQuota });
                }
            } else {
                state = LAUNCH_STATES.IDLE;
            }
        }

        function update(dt, context = {}) {
            const { powerGrid, particles, buildings } = context;
            syncWithBuildings(buildings, powerGrid);
            launchAnimTime += dt;

            // Update streaking orbital cargo pods
            let w = 0;
            for (let i = 0; i < flyingPods.length; i++) {
                const pod = flyingPods[i];
                pod.age += dt;
                if (pod.age >= pod.maxAge) {
                    continue;
                }
                pod.x += pod.vx * dt;
                pod.y += pod.vy * dt;
                pod.vx *= 1 + dt * 0.45;
                pod.vy *= 1 + dt * 0.45;

                if (particles && Math.random() < 0.85) {
                    particles.spawnSparks(pod.x, pod.y, {
                        count: 2,
                        color: "#bae6fd",
                        accentColor: "#38bdf8",
                        speed: 28,
                    });
                }
                flyingPods[w++] = pod;
            }
            flyingPods.length = w;

            if (state === LAUNCH_STATES.CHARGING_LAUNCH) {
                const brownout = powerGrid && powerGrid.isBrownout;
                if (brownout) {
                    // Stall capacitor charge when grid collapses during spike
                    chargeTimer = Math.max(0, chargeTimer - dt * 0.25);
                    return;
                }

                chargeTimer += dt;
                if (particles && Math.random() < 0.5) {
                    particles.spawnSparks(anchorX, anchorY, {
                        count: 2,
                        color: "#bae6fd",
                        accentColor: "#38bdf8",
                        speed: 38,
                    });
                }

                if (chargeTimer >= chargeDuration) {
                    chargeTimer = 0;
                    firePod(context);
                }
            }
        }

        function renderGlowAndPods(ctx, powerGrid, zoom = 1) {
            ctx.save();

            // Sequential glowing rail capacitor bar during CHARGING_LAUNCH
            if (buildingId !== null && state === LAUNCH_STATES.CHARGING_LAUNCH) {
                const progress = Math.min(1, chargeTimer / chargeDuration);
                const brownout = powerGrid && powerGrid.isBrownout;

                ctx.save();
                ctx.translate(anchorX, anchorY);
                ctx.rotate(-Math.PI * 0.25);

                const coilColor = brownout
                    ? "rgba(239, 68, 68, 0.85)"
                    : `rgba(56, 189, 248, ${(0.55 + progress * 0.45).toFixed(3)})`;
                const glowR = 26 + progress * 22;
                const g = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
                g.addColorStop(0, brownout ? "rgba(239, 68, 68, 0.55)" : "rgba(186, 230, 253, 0.72)");
                g.addColorStop(1, "rgba(0, 0, 0, 0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(0, 0, glowR, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = coilColor;
                ctx.lineWidth = Math.max(2, 3.2 / zoom);
                const activeLen = 46 * progress;
                ctx.beginPath();
                ctx.moveTo(-22, -6);
                ctx.lineTo(-22 + activeLen, -6);
                ctx.moveTo(-22, 6);
                ctx.lineTo(-22 + activeLen, 6);
                ctx.stroke();
                ctx.restore();

                // Charge surge progress pill above megastructure
                const barW = 54;
                const barH = 6;
                const bx = anchorX - barW * 0.5;
                const by = anchorY - 40;
                ctx.fillStyle = "rgba(4, 8, 18, 0.92)";
                ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
                ctx.strokeStyle = brownout ? "#ef4444" : "#38bdf8";
                ctx.lineWidth = Math.max(1, 1.2 / zoom);
                ctx.strokeRect(bx - 2, by - 2, barW + 4, barH + 4);
                ctx.fillStyle = brownout ? "#ef4444" : "#38bdf8";
                ctx.fillRect(bx, by, barW * progress, barH);

                ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "bottom";
                ctx.fillStyle = brownout ? "#fca5a5" : "#bae6fd";
                ctx.fillText(
                    brownout ? "SURGE STALLED" : `SURGE ${Math.round(progress * 100)}% (+${launchSpikeKw}kW)`,
                    anchorX,
                    by - 4
                );
            }

            // Streaking orbital cargo pods firing into deep space
            for (let i = 0; i < flyingPods.length; i++) {
                const pod = flyingPods[i];
                const alpha = Math.max(0, 1 - pod.age / pod.maxAge);
                const angle = Math.atan2(pod.vy, pod.vx);

                ctx.save();
                ctx.translate(pod.x, pod.y);
                ctx.rotate(angle);

                const plume = ctx.createLinearGradient(-56, 0, 4, 0);
                plume.addColorStop(0, "rgba(56, 189, 248, 0)");
                plume.addColorStop(0.55, `rgba(56, 189, 248, ${(0.75 * alpha).toFixed(3)})`);
                plume.addColorStop(1, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
                ctx.strokeStyle = plume;
                ctx.lineWidth = Math.max(3, 6 / zoom);
                ctx.beginPath();
                ctx.moveTo(-56, 0);
                ctx.lineTo(0, 0);
                ctx.stroke();

                ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
                ctx.beginPath();
                ctx.moveTo(9, 0);
                ctx.lineTo(-4, -3.5);
                ctx.lineTo(-4, 3.5);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }

            ctx.restore();
        }

        function restoreProgress(saved) {
            if (!saved) {
                return false;
            }
            podsLaunched = Math.max(0, Math.floor(Number(saved.podsLaunched) || 0));
            victoryTriggered = Boolean(saved.isVictory) || podsLaunched >= victoryQuota;
            if (victoryTriggered) {
                state = LAUNCH_STATES.VICTORY;
            } else if (buildingId !== null) {
                state = LAUNCH_STATES.IDLE;
            }
            return true;
        }

        function reset(powerGrid) {
            setPowerSpike(powerGrid, false);
            state = LAUNCH_STATES.NOT_BUILT;
            buildingId = null;
            chargeTimer = 0;
            podsLaunched = 0;
            victoryTriggered = false;
            flyingPods = [];
        }

        function getSnapshot() {
            return {
                state,
                isBuilt: buildingId !== null,
                buildingId,
                podsLaunched,
                victoryQuota,
                chargeProgress: chargeDuration > 0 ? Math.min(1, chargeTimer / chargeDuration) : 0,
                launchSpikeKw,
                launchCost: { ...launchCost },
                spikeActive,
                isVictory: victoryTriggered,
                flyingPodCount: flyingPods.length,
            };
        }

        return Object.freeze({
            get state() {
                return state;
            },
            get isBuilt() {
                return buildingId !== null;
            },
            get podsLaunched() {
                return podsLaunched;
            },
            get victoryQuota() {
                return victoryQuota;
            },
            get isVictory() {
                return victoryTriggered;
            },
            get launchCost() {
                return { ...launchCost };
            },
            get launchSpikeKw() {
                return launchSpikeKw;
            },
            get spikeActive() {
                return spikeActive;
            },
            get flyingPods() {
                return flyingPods;
            },
            syncWithBuildings,
            canStartLaunch,
            startLaunch,
            update,
            renderGlowAndPods,
            restoreProgress,
            reset,
            getSnapshot,
        });
    }

    window.MASS_DRIVER_LAUNCH_STATES = LAUNCH_STATES;
    window.createMassDriverManager = createMassDriverManager;
})();
