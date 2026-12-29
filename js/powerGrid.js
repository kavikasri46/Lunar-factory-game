(() => {
    "use strict";

    /**
     * Manages lunar factory power generation (solar output), demand (buildings
     * + active robot charging), net energy flow, grid battery storage, and
     * brownout state with hysteresis.
     *
     * @param {{
     *   batteryCapacity?: number,
     *   initialBattery?: number,
     *   cycleDuration?: number,
     *   minSunlight?: number,
     *   recoveryThreshold?: number,
     *   onBrownoutChange?: Function,
     * }} [options]
     */
    function createPowerGrid(options = {}) {
        const baseBatteryCapacity = options.batteryCapacity || 120;
        let extraCapacity = 0;
        let batteryCapacity = baseBatteryCapacity;
        let storedEnergy =
            options.initialBattery !== undefined
                ? Math.min(batteryCapacity, Math.max(0, options.initialBattery))
                : batteryCapacity * 0.72;

        const cycleDuration = options.cycleDuration || 96; // seconds per full lunar day/night cycle
        const minSunlight = options.minSunlight !== undefined ? options.minSunlight : 0;
        const recoveryThreshold = options.recoveryThreshold || 0.1;

        /** @type {Map<string, { label: string, output: number, isSolar: boolean }>} */
        const sources = new Map();
        /** @type {Map<string, { label: string, demand: number }>} */
        const consumers = new Map();

        let chargingDemand = 0;
        let cycleTime = 0;
        let totalCycleTime = 0;
        let dayCount = 1;
        let sunlight = 1;
        let terminatorState = { mode: "DAY", edge: 0, darkness: 0 };
        let solarOverride = null; // optional manual override [0..1] for eclipse/night testing
        let forcedLoad = 0; // optional manual spike load for testing

        let solarOutput = 0;
        let buildingDemand = 0;
        let totalDemand = 0;
        let netFlow = 0;
        let isBrownout = false;
        let warningPulse = 0;

        const onBrownoutChange =
            typeof options.onBrownoutChange === "function" ? options.onBrownoutChange : null;

        function registerSource(id, outputKw, label = id, isSolar = true) {
            sources.set(id, {
                label,
                output: Math.max(0, Number(outputKw) || 0),
                isSolar: Boolean(isSolar),
                efficiency: 1,
            });
            recalculate();
        }

        function setSourceEfficiency(id, efficiency) {
            const src = sources.get(id);
            if (!src) {
                return false;
            }
            const next = Math.min(1, Math.max(0, Number(efficiency) || 0));
            if (Math.abs(src.efficiency - next) > 0.001) {
                src.efficiency = next;
                recalculate();
            }
            return true;
        }

        function unregisterSource(id) {
            sources.delete(id);
            recalculate();
        }

        function registerConsumer(id, demandKw, label = id) {
            consumers.set(id, {
                label,
                demand: Math.max(0, Number(demandKw) || 0),
            });
            recalculate();
        }

        function unregisterConsumer(id) {
            consumers.delete(id);
            recalculate();
        }

        function setChargingDemand(demandKw) {
            chargingDemand = Math.max(0, Number(demandKw) || 0);
            recalculate();
        }

        function setSunlightOverride(value) {
            if (value === null || value === undefined) {
                solarOverride = null;
            } else {
                solarOverride = Math.min(1, Math.max(0, Number(value)));
            }
            recalculate();
        }

        function setForcedLoad(demandKw) {
            forcedLoad = Math.max(0, Number(demandKw) || 0);
            recalculate();
        }

        function setExtraCapacity(extraKw) {
            extraCapacity = Math.max(0, Number(extraKw) || 0);
            batteryCapacity = baseBatteryCapacity + extraCapacity;
            storedEnergy = Math.min(batteryCapacity, storedEnergy);
            recalculate();
        }

        function smoothstep(t) {
            const c = Math.min(1, Math.max(0, t));
            return c * c * (3 - 2 * c);
        }

        function computeCycleState() {
            if (solarOverride !== null) {
                const d = Math.max(0, 1 - solarOverride);
                terminatorState = {
                    mode: solarOverride <= 0.02 ? "NIGHT" : solarOverride < 0.98 ? "OVERRIDE" : "DAY",
                    edge: solarOverride <= 0.02 ? 1.25 : -0.25,
                    darkness: d,
                };
                return solarOverride;
            }

            const p = (cycleTime % cycleDuration) / cycleDuration;

            // 0.00 - 0.36: Full lunar DAY
            if (p < 0.36) {
                terminatorState = { mode: "DAY", edge: -0.25, darkness: 0 };
                return 1;
            }
            // 0.36 - 0.56: Dusk terminator sweeps left -> right across the sector
            if (p < 0.56) {
                const t = (p - 0.36) / 0.2;
                terminatorState = { mode: "DUSK", edge: -0.18 + t * 1.36, darkness: smoothstep(t) };
                const sun = minSunlight + (1 - minSunlight) * (1 - smoothstep(t));
                return sun;
            }
            // 0.56 - 0.80: True lunar NIGHT (solar output completely disabled)
            if (p < 0.8) {
                terminatorState = { mode: "NIGHT", edge: 1.25, darkness: 1 };
                return minSunlight;
            }
            // 0.80 - 1.00: Dawn terminator sweeps left -> right clearing the night shadow
            const t = (p - 0.8) / 0.2;
            terminatorState = { mode: "DAWN", edge: -0.18 + t * 1.36, darkness: 1 - smoothstep(t) };
            return minSunlight + (1 - minSunlight) * smoothstep(t);
        }

        function computeSunlight() {
            return computeCycleState();
        }

        function getDayPhase() {
            if (terminatorState.mode === "DUSK" || terminatorState.mode === "DAWN") {
                return terminatorState.mode;
            }
            if (sunlight <= 0.02) {
                return "NIGHT";
            }
            if (sunlight < 0.75) {
                return "DUSK";
            }
            return "DAY";
        }

        function skipToNextPhase() {
            solarOverride = null;
            forcedLoad = 0;
            const p = (cycleTime % cycleDuration) / cycleDuration;
            let nextP = 0.05;
            if (p < 0.36) nextP = 0.42; // jump into dusk terminator sweep
            else if (p < 0.56) nextP = 0.62; // jump into full night
            else if (p < 0.8) nextP = 0.86; // jump into dawn terminator sweep
            cycleTime = nextP * cycleDuration;
            recalculate();
        }

        function recalculate() {
            sunlight = computeSunlight();

            let nextSolar = 0;
            sources.forEach((src) => {
                const eff = src.efficiency !== undefined ? src.efficiency : 1;
                nextSolar += src.isSolar ? src.output * sunlight * eff : src.output * eff;
            });

            let nextBuildingDemand = 0;
            consumers.forEach((consumer) => {
                nextBuildingDemand += consumer.demand;
            });

            solarOutput = nextSolar;
            buildingDemand = nextBuildingDemand + forcedLoad;
            totalDemand = buildingDemand + chargingDemand;
            netFlow = solarOutput - totalDemand;
        }

        function update(dt) {
            cycleTime += dt;
            totalCycleTime += dt;
            if (cycleTime >= cycleDuration) {
                cycleTime %= cycleDuration;
                dayCount++;
            }
            recalculate();

            // Integrate net energy flow into battery bank (kW * s scaled cleanly for gameplay feel)
            const flowScale = 1.0;
            storedEnergy = Math.min(
                batteryCapacity,
                Math.max(0, storedEnergy + netFlow * flowScale * dt)
            );

            const prevBrownout = isBrownout;
            const ratio = batteryCapacity > 0 ? storedEnergy / batteryCapacity : 0;

            if (!isBrownout && storedEnergy <= 0 && netFlow < 0) {
                isBrownout = true;
            } else if (isBrownout && (ratio >= recoveryThreshold || (netFlow > 0 && ratio > 0.02))) {
                isBrownout = false;
            }

            if (isBrownout !== prevBrownout && onBrownoutChange) {
                onBrownoutChange(isBrownout);
            }

            if (isBrownout) {
                warningPulse = 0.5 + 0.5 * Math.sin(totalCycleTime * 8.5);
            } else {
                warningPulse = 0;
            }
        }

        function restoreState(saved) {
            if (!saved) {
                return false;
            }
            if (Number.isFinite(saved.cycleTime)) {
                cycleTime = Math.max(0, saved.cycleTime % cycleDuration);
            }
            if (Number.isFinite(saved.dayCount)) {
                dayCount = Math.max(1, Math.floor(saved.dayCount));
            }
            if (Number.isFinite(saved.storedEnergy)) {
                storedEnergy = Math.min(batteryCapacity, Math.max(0, saved.storedEnergy));
            }
            solarOverride = null;
            forcedLoad = 0;
            recalculate();
            isBrownout = storedEnergy <= 0 && netFlow < 0;
            return true;
        }

        function reset(nextInitialBattery) {
            cycleTime = 0;
            totalCycleTime = 0;
            dayCount = 1;
            solarOverride = null;
            forcedLoad = 0;
            chargingDemand = 0;
            storedEnergy =
                nextInitialBattery !== undefined
                    ? Math.min(batteryCapacity, Math.max(0, nextInitialBattery))
                    : batteryCapacity * 0.72;
            isBrownout = false;
            warningPulse = 0;
            recalculate();
        }

        function getSnapshot() {
            const batteryRatio = batteryCapacity > 0 ? storedEnergy / batteryCapacity : 0;
            return {
                solarOutput,
                buildingDemand,
                chargingDemand,
                totalDemand,
                netFlow,
                storedEnergy,
                batteryCapacity,
                batteryRatio,
                sunlight,
                cycleTime,
                cycleDuration,
                cycleProgress: (cycleTime % cycleDuration) / cycleDuration,
                dayCount,
                terminator: { ...terminatorState },
                dayPhase: getDayPhase(),
                isNight: sunlight <= 0.02,
                isBrownout,
                isLowPower: !isBrownout && batteryRatio < 0.25 && netFlow < 0,
                warningPulse,
                isEclipseOverride: solarOverride !== null,
            };
        }

        recalculate();

        return Object.freeze({
            get solarOutput() {
                return solarOutput;
            },
            get buildingDemand() {
                return buildingDemand;
            },
            get chargingDemand() {
                return chargingDemand;
            },
            get totalDemand() {
                return totalDemand;
            },
            get netFlow() {
                return netFlow;
            },
            get storedEnergy() {
                return storedEnergy;
            },
            get batteryCapacity() {
                return batteryCapacity;
            },
            get batteryRatio() {
                return batteryCapacity > 0 ? storedEnergy / batteryCapacity : 0;
            },
            get sunlight() {
                return sunlight;
            },
            get cycleTime() {
                return cycleTime;
            },
            get cycleDuration() {
                return cycleDuration;
            },
            get cycleProgress() {
                return (cycleTime % cycleDuration) / cycleDuration;
            },
            get dayCount() {
                return dayCount;
            },
            get terminator() {
                return { ...terminatorState };
            },
            get dayPhase() {
                return getDayPhase();
            },
            get isNight() {
                return sunlight <= 0.02;
            },
            get isBrownout() {
                return isBrownout;
            },
            get warningPulse() {
                return warningPulse;
            },
            get isEclipseOverride() {
                return solarOverride !== null;
            },
            registerSource,
            setSourceEfficiency,
            unregisterSource,
            registerConsumer,
            unregisterConsumer,
            setExtraCapacity,
            setChargingDemand,
            setSunlightOverride,
            setForcedLoad,
            skipToNextPhase,
            update,
            restoreState,
            reset,
            getSnapshot,
        });
    }

    window.createPowerGrid = createPowerGrid;
})();
