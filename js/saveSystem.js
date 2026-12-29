(() => {
    "use strict";

    const SAVE_KEY = "lunar_factory_save_v1";
    const SAVE_VERSION = 1;

    /**
     * Defensive localStorage save/load manager for Lunar Factory.
     * Safely handles disabled storage, private mode quotas, and corrupt JSON
     * without throwing console errors.
     */
    function createSaveSystem(storageKey = SAVE_KEY) {
        function getStorage() {
            try {
                if (typeof window !== "undefined" && window.localStorage) {
                    return window.localStorage;
                }
            } catch (_) {
                return null;
            }
            return null;
        }

        function hasSave() {
            const store = getStorage();
            if (!store) {
                return false;
            }
            try {
                const raw = store.getItem(storageKey);
                if (!raw) {
                    return false;
                }
                const parsed = JSON.parse(raw);
                return Boolean(parsed && parsed.version === SAVE_VERSION && parsed.terrain);
            } catch (_) {
                return false;
            }
        }

        function buildPayload(state) {
            const {
                terrain,
                resources,
                buildings,
                inventory,
                powerGrid,
                robots,
                massDriver,
                hazards,
                automationRules,
                sessionTime,
            } = state;

            return {
                version: SAVE_VERSION,
                savedAt: Date.now(),
                sessionTime: Number(sessionTime) || 0,
                terrain: {
                    cols: terrain.cols,
                    rows: terrain.rows,
                    seed: terrain.seed,
                },
                resources: resources.nodes.map((n) => ({
                    id: n.id,
                    type: n.type,
                    col: n.col,
                    row: n.row,
                    amount: n.amount,
                    maxAmount: n.maxAmount,
                    depleted: n.depleted,
                })),
                buildings: buildings.list.map((b) => ({
                    id: b.id,
                    type: b.type,
                    col: b.col,
                    row: b.row,
                    health: b.health,
                    dust: b.dust || 0,
                    efficiency: b.efficiency !== undefined ? b.efficiency : 1,
                    inputBuffer: b.inputBuffer || 0,
                    altInputBuffer: b.altInputBuffer || 0,
                    outputBuffer: b.outputBuffer || 0,
                    cycleTimer: b.cycleTimer || 0,
                    activeRecipe: b.activeRecipe || null,
                })),
                inventory: inventory.getSnapshot(),
                powerGrid: {
                    storedEnergy: powerGrid.storedEnergy,
                    cycleTime: powerGrid.cycleTime,
                    dayCount: powerGrid.dayCount,
                },
                robots: robots.map((r) => ({
                    id: r.id,
                    name: r.name,
                    role: r.role,
                    x: r.position.x,
                    y: r.position.y,
                    heading: r.heading,
                    battery: r.battery,
                    maxBattery: r.maxBattery,
                    health: r.health,
                    maxHealth: r.maxHealth,
                    dust: r.dust || 0,
                    state: r.state === "BROKEN" ? "BROKEN" : "IDLE",
                    cargo: { ...r.cargo },
                    preferredResource: r.preferredResource || null,
                    tripsCompleted: r.tripsCompleted || 0,
                    totalDeposited: r.totalDeposited || 0,
                    repairedCount: r.repairedCount || 0,
                    cleanedCount: r.cleanedCount || 0,
                })),
                massDriver: {
                    podsLaunched: massDriver ? massDriver.podsLaunched : 0,
                    isVictory: massDriver ? massDriver.isVictory : false,
                },
                strikeCount: hazards ? hazards.strikeCount : 0,
                automationRules: automationRules ? { ...automationRules } : null,
            };
        }

        function save(state) {
            const store = getStorage();
            if (!store) {
                return false;
            }
            try {
                const payload = buildPayload(state);
                store.setItem(storageKey, JSON.stringify(payload));
                return true;
            } catch (_) {
                return false;
            }
        }

        function load() {
            const store = getStorage();
            if (!store) {
                return null;
            }
            try {
                const raw = store.getItem(storageKey);
                if (!raw) {
                    return null;
                }
                const parsed = JSON.parse(raw);
                if (!parsed || parsed.version !== SAVE_VERSION || !parsed.terrain) {
                    return null;
                }
                return parsed;
            } catch (_) {
                return null;
            }
        }

        function clear() {
            const store = getStorage();
            if (!store) {
                return false;
            }
            try {
                store.removeItem(storageKey);
                return true;
            } catch (_) {
                return false;
            }
        }

        return Object.freeze({
            saveKey: storageKey,
            version: SAVE_VERSION,
            hasSave,
            save,
            load,
            clear,
        });
    }

    window.createSaveSystem = createSaveSystem;
})();
