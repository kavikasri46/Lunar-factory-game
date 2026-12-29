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
        let sunlight = 1;
        let solarOverride = null; // optional manual override [0..1] for eclipse/brownout testing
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
            });
            recalculate();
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

        function computeSunlight() {
            if (solarOverride !== null) {
                return solarOverride;
            }
            // Lunar day plateau -> dusk transition -> true night (0 solar) -> dawn
            const phase = (cycleTime / cycleDuration) * Math.PI * 2;
            const raw = Math.cos(phase);
            if (raw <= -0.22) {
                return minSunlight; // True lunar night: solar output disabled
            }
            if (raw >= 0.35) {
                return 1; // Full lunar sunlight
            }
            const t = (raw + 0.22) / 0.57;
            const smooth = t * t * (3 - 2 * t);
            return minSunlight + (1 - minSunlight) * smooth;
        }

        function getDayPhase() {
            if (sunlight <= 0.02) {
                return "NIGHT";
            }
            if (sunlight < 0.75) {
                return "DUSK";
            }
            return "DAY";
        }

        function recalculate() {
            sunlight = computeSunlight();

            let nextSolar = 0;
            sources.forEach((src) => {
                nextSolar += src.isSolar ? src.output * sunlight : src.output;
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
                warningPulse = 0.5 + 0.5 * Math.sin(cycleTime * 8.5);
            } else {
                warningPulse = 0;
            }
        }

        function reset(nextInitialBattery) {
            cycleTime = 0;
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
            unregisterSource,
            registerConsumer,
            unregisterConsumer,
            setExtraCapacity,
            setChargingDemand,
            setSunlightOverride,
            setForcedLoad,
            update,
            reset,
            getSnapshot,
        });
    }

    window.createPowerGrid = createPowerGrid;
})();
