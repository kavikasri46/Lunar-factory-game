(() => {
    "use strict";

    const ROBOT_STATES = Object.freeze({
        IDLE: "IDLE",
        MOVING_TO_MINE: "MOVING_TO_MINE",
        MINING: "MINING",
        RETURNING: "RETURNING",
        CHARGING: "CHARGING",
        BROKEN: "BROKEN",
    });

    const ROBOT_ROLES = Object.freeze({
        HARVESTER: "HARVESTER",
        MINER: "MINER",
        SCOUT: "SCOUT",
        HAULER: "HAULER",
        MAINTENANCE: "MAINTENANCE",
    });

    const ROBOT_ROLE_CONFIG = Object.freeze({
        [ROBOT_ROLES.HARVESTER]: Object.freeze({
            label: "Harvester",
            color: "#facc15",
            colorMid: "#eab308",
            colorDark: "#a16207",
            rgb: "250, 204, 21",
            speed: 88,
            turnRate: 6.2,
            maxBattery: 100,
            cargoCapacity: 36,
            mineRate: 20,
            moveDrainRate: 2.6,
            mineDrainRate: 3.8,
            chargeRate: 30,
        }),
        [ROBOT_ROLES.MINER]: Object.freeze({
            label: "Miner",
            color: "#f59e0b",
            colorMid: "#d97706",
            colorDark: "#92400e",
            rgb: "245, 158, 11",
            speed: 86,
            turnRate: 5.8,
            maxBattery: 100,
            cargoCapacity: 35,
            mineRate: 20,
            moveDrainRate: 2.2,
            mineDrainRate: 3.4,
            chargeRate: 30,
        }),
        [ROBOT_ROLES.SCOUT]: Object.freeze({
            label: "Scout",
            color: "#38bdf8",
            colorMid: "#0ea5e9",
            colorDark: "#0369a1",
            rgb: "56, 189, 248",
            speed: 132,
            turnRate: 8.5,
            maxBattery: 85,
            cargoCapacity: 18,
            mineRate: 13,
            moveDrainRate: 1.9,
            mineDrainRate: 2.5,
            chargeRate: 32,
        }),
        [ROBOT_ROLES.HAULER]: Object.freeze({
            label: "Hauler",
            color: "#a78bfa",
            colorMid: "#8b5cf6",
            colorDark: "#5b21b6",
            rgb: "167, 139, 250",
            speed: 74,
            turnRate: 4.5,
            maxBattery: 120,
            cargoCapacity: 60,
            mineRate: 11,
            moveDrainRate: 2.4,
            mineDrainRate: 2.2,
            chargeRate: 28,
        }),
        [ROBOT_ROLES.MAINTENANCE]: Object.freeze({
            label: "Maintenance",
            color: "#2dd4bf",
            colorMid: "#14b8a6",
            colorDark: "#0f766e",
            rgb: "45, 212, 191",
            speed: 112,
            turnRate: 7.4,
            maxBattery: 110,
            cargoCapacity: 0,
            mineRate: 0,
            moveDrainRate: 1.8,
            mineDrainRate: 1.5,
            chargeRate: 34,
        }),
    });

    const ROBOT_TRANSITIONS = Object.freeze({
        [ROBOT_STATES.IDLE]: Object.freeze([
            ROBOT_STATES.MOVING_TO_MINE,
            ROBOT_STATES.RETURNING,
            ROBOT_STATES.CHARGING,
            ROBOT_STATES.BROKEN,
        ]),
        [ROBOT_STATES.MOVING_TO_MINE]: Object.freeze([
            ROBOT_STATES.MINING,
            ROBOT_STATES.RETURNING,
            ROBOT_STATES.CHARGING,
            ROBOT_STATES.IDLE,
            ROBOT_STATES.BROKEN,
        ]),
        [ROBOT_STATES.MINING]: Object.freeze([
            ROBOT_STATES.RETURNING,
            ROBOT_STATES.CHARGING,
            ROBOT_STATES.IDLE,
            ROBOT_STATES.BROKEN,
        ]),
        [ROBOT_STATES.RETURNING]: Object.freeze([
            ROBOT_STATES.CHARGING,
            ROBOT_STATES.IDLE,
            ROBOT_STATES.MOVING_TO_MINE,
            ROBOT_STATES.BROKEN,
        ]),
        [ROBOT_STATES.CHARGING]: Object.freeze([
            ROBOT_STATES.IDLE,
            ROBOT_STATES.MOVING_TO_MINE,
            ROBOT_STATES.BROKEN,
        ]),
        [ROBOT_STATES.BROKEN]: Object.freeze([
            ROBOT_STATES.IDLE,
            ROBOT_STATES.CHARGING,
        ]),
    });

    const STATE_BADGE_COLORS = Object.freeze({
        [ROBOT_STATES.IDLE]: "#94a3b8",
        [ROBOT_STATES.MOVING_TO_MINE]: "#38bdf8",
        [ROBOT_STATES.MINING]: "#facc15",
        [ROBOT_STATES.RETURNING]: "#34d399",
        [ROBOT_STATES.CHARGING]: "#60a5fa",
        [ROBOT_STATES.BROKEN]: "#f87171",
    });

    function normalizeAngle(angle) {
        let a = angle;
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function rotateToward(current, target, maxStep) {
        const diff = normalizeAngle(target - current);
        if (Math.abs(diff) <= maxStep) {
            return target;
        }
        return normalizeAngle(current + Math.sign(diff) * maxStep);
    }

    /**
     * Lightweight ring-buffered tire track trail renderer leaving subtle,
     * fading dual rover wheel imprints in the lunar regolith dust.
     *
     * @param {{ maxMarks?: number, fadeDuration?: number }} [options]
     */
    function createTireTrackSystem(options = {}) {
        const maxMarks = options.maxMarks || 1000;
        const fadeDuration = options.fadeDuration || 20;
        /** @type {Array<{ lx: number, ly: number, rx: number, ry: number, heading: number, age: number, maxAge: number }>} */
        let marks = [];

        function addTrackPair(cx, cy, heading, wheelHalfSpan = 7.6, maxAge = fadeDuration) {
            const perpX = -Math.sin(heading) * wheelHalfSpan;
            const perpY = Math.cos(heading) * wheelHalfSpan;

            marks.push({
                lx: cx + perpX,
                ly: cy + perpY,
                rx: cx - perpX,
                ry: cy - perpY,
                heading,
                age: 0,
                maxAge,
            });

            if (marks.length > maxMarks) {
                marks.splice(0, marks.length - maxMarks);
            }
        }

        function update(dt) {
            if (marks.length === 0) {
                return;
            }
            let writeIdx = 0;
            for (let i = 0; i < marks.length; i++) {
                const m = marks[i];
                m.age += dt;
                if (m.age < m.maxAge) {
                    marks[writeIdx++] = m;
                }
            }
            marks.length = writeIdx;
        }

        function clear() {
            marks = [];
        }

        function drawImprint(ctx, px, py, heading, alpha) {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(heading);

            // Subtle sunlit displaced dust ridge along bottom-right edge (NW sun)
            ctx.fillStyle = `rgba(216, 224, 236, ${(alpha * 0.24).toFixed(3)})`;
            ctx.fillRect(-2.6, -1.05, 5.2, 2.9);

            // Recessed dark lunar dust groove
            ctx.fillStyle = `rgba(14, 20, 32, ${(alpha * 0.62).toFixed(3)})`;
            ctx.fillRect(-2.6, -1.55, 5.2, 2.35);

            // Faint micro tread rib
            ctx.fillStyle = `rgba(20, 27, 41, ${(alpha * 0.45).toFixed(3)})`;
            ctx.fillRect(-0.5, -1.7, 1.0, 2.65);

            ctx.restore();
        }

        function render(ctx) {
            if (marks.length === 0) {
                return;
            }
            ctx.save();
            for (let i = 0; i < marks.length; i++) {
                const m = marks[i];
                const life = 1 - m.age / m.maxAge;
                const alpha = Math.pow(Math.max(0, life), 1.35) * 0.68;
                if (alpha <= 0.01) {
                    continue;
                }
                drawImprint(ctx, m.lx, m.ly, m.heading, alpha);
                drawImprint(ctx, m.rx, m.ry, m.heading, alpha);
            }
            ctx.restore();
        }

        return Object.freeze({
            get count() {
                return marks.length;
            },
            addTrackPair,
            update,
            clear,
            render,
        });
    }

    let nextRobotId = 1;

    /**
     * Modular autonomous lunar robot with smooth directional rotation, tire
     * track stamping, position/velocity kinematics, battery, cargo capacity,
     * role configuration, and a validated 6-state finite state machine.
     */
    class Robot {
        constructor(options = {}) {
            const role = Object.prototype.hasOwnProperty.call(ROBOT_ROLE_CONFIG, options.role)
                ? options.role
                : ROBOT_ROLES.HARVESTER;
            const roleDefaults = ROBOT_ROLE_CONFIG[role];

            this.id = options.id !== undefined ? options.id : nextRobotId++;
            this.name =
                options.name ||
                `${roleDefaults.label.slice(0, 2).toUpperCase()}-${String(this.id).padStart(2, "0")}`;
            this.role = role;

            // Kinematics
            this.position = {
                x: Number.isFinite(options.x) ? options.x : 0,
                y: Number.isFinite(options.y) ? options.y : 0,
            };
            this.velocity = { x: 0, y: 0 };
            this.heading = Number.isFinite(options.heading) ? normalizeAngle(options.heading) : 0;
            this.turnRate = Number.isFinite(options.turnRate) ? options.turnRate : roleDefaults.turnRate;
            this.radius = options.radius || 11.5;

            // Tire track spacing accumulator, health & lunar dust accumulation
            this.trackDistanceAccum = 0;
            this.trackSpacing = Number.isFinite(options.trackSpacing) ? options.trackSpacing : 6.2;
            this.maxHealth = Number.isFinite(options.maxHealth) ? options.maxHealth : 100;
            this.health = Number.isFinite(options.health)
                ? Math.min(this.maxHealth, Math.max(0, options.health))
                : this.maxHealth;
            this.dust = Number.isFinite(options.dust) ? Math.min(1, Math.max(0, options.dust)) : 0;

            // Power / battery
            this.maxBattery = Number.isFinite(options.maxBattery) ? options.maxBattery : roleDefaults.maxBattery;
            this.battery = Number.isFinite(options.battery)
                ? Math.min(this.maxBattery, Math.max(0, options.battery))
                : this.maxBattery;
            this.lowBatteryThreshold =
                Number.isFinite(options.lowBatteryThreshold) ? options.lowBatteryThreshold : 0.28;
            this.moveDrainRate =
                Number.isFinite(options.moveDrainRate) ? options.moveDrainRate : roleDefaults.moveDrainRate;
            this.mineDrainRate =
                Number.isFinite(options.mineDrainRate) ? options.mineDrainRate : roleDefaults.mineDrainRate;
            this.chargeRate =
                Number.isFinite(options.chargeRate) ? options.chargeRate : roleDefaults.chargeRate;

            // Cargo
            this.cargoCapacity =
                Number.isFinite(options.cargoCapacity) ? options.cargoCapacity : roleDefaults.cargoCapacity;
            this.cargo = {
                type: null,
                amount: 0,
            };

            // Capabilities
            this.speed = Number.isFinite(options.speed) ? options.speed : roleDefaults.speed;
            this.mineRate = Number.isFinite(options.mineRate) ? options.mineRate : roleDefaults.mineRate;
            this.autoDispatch = options.autoDispatch !== undefined ? Boolean(options.autoDispatch) : true;
            this.preferredResource = options.preferredResource || null;

            // State machine
            this.state = ROBOT_STATES.IDLE;
            this.previousState = null;
            this.timeInState = 0;
            this.animTime = Math.random() * Math.PI * 2;
            this.statusReason = "Ready";
            this.onStateChange = typeof options.onStateChange === "function" ? options.onStateChange : null;

            // Task targeting & grid pathfinding
            this.targetNodeId = null;
            this.targetPos = null;
            this.activeMiningNodeId = null;
            this.chargeTarget = null;
            this.activeChargeSource = null;
            this.haulJob = null; // { kind: "PICKUP_OUTPUT"|"SUPPLY_INPUT", buildingId, resourceKey, x, y, col, row }
            this.serviceTarget = null; // { kind: "ROBOT"|"BUILDING", id, mode: "REPAIR"|"CLEAN", x, y, col, row }
            this.serviceTimer = 0;
            this.serviceDuration = 1.4;
            this.serviceSparkTimer = 0;
            this.repairedCount = 0;
            this.cleanedCount = 0;
            this.path = [];
            this.pathIndex = 0;

            // Mining cycle timer & spark cadence
            this.miningCycleDuration =
                Number.isFinite(options.miningCycleDuration) ? options.miningCycleDuration : 0.45;
            this.miningTimer = 0;
            this.sparkTimer = 0;
            this.tripsCompleted = 0;
            this.totalDeposited = 0;
        }

        get roleConfig() {
            return ROBOT_ROLE_CONFIG[this.role];
        }

        get batteryRatio() {
            return this.maxBattery > 0 ? Math.max(0, Math.min(1, this.battery / this.maxBattery)) : 0;
        }

        get cargoRatio() {
            return this.cargoCapacity > 0 ? Math.max(0, Math.min(1, this.cargo.amount / this.cargoCapacity)) : 0;
        }

        get hasCargo() {
            return this.cargo.amount > 0.001;
        }

        get isCargoFull() {
            return this.cargo.amount >= this.cargoCapacity - 0.001;
        }

        get isLowBattery() {
            return this.batteryRatio <= this.lowBatteryThreshold;
        }

        get dustSpeedFactor() {
            return 1 - this.dust * 0.42; // down to 58% movement speed when heavily dusty
        }

        get healthRatio() {
            return this.maxHealth > 0 ? Math.max(0, Math.min(1, this.health / this.maxHealth)) : 0;
        }

        get effectiveSpeed() {
            return this.speed * this.dustSpeedFactor;
        }

        damage(amount, reason = "Hull damaged", resources = null) {
            if (!Number.isFinite(amount) || amount <= 0) {
                return false;
            }
            this.health = Math.max(0, this.health - amount);
            if (this.health <= 0 && this.state !== ROBOT_STATES.BROKEN) {
                this.breakDown(reason, resources);
                return true;
            }
            return false;
        }

        clean(particles = null) {
            if (this.dust <= 0.01) {
                return false;
            }
            this.dust = 0;
            if (particles && typeof particles.spawnSparks === "function") {
                particles.spawnSparks(this.position.x, this.position.y, {
                    count: 6,
                    color: "#e2e8f0",
                    accentColor: "#94a3b8",
                    speed: 38,
                });
            }
            return true;
        }

        get miningProgress() {
            return this.miningCycleDuration > 0
                ? Math.min(1, Math.max(0, this.miningTimer / this.miningCycleDuration))
                : 0;
        }

        canTransition(nextState) {
            if (!Object.prototype.hasOwnProperty.call(ROBOT_TRANSITIONS, nextState)) {
                return false;
            }
            if (nextState === this.state) {
                return false;
            }
            return ROBOT_TRANSITIONS[this.state].includes(nextState);
        }

        setState(nextState, reason = "", resources = null) {
            if (!this.canTransition(nextState)) {
                return false;
            }

            // Clean up active mining visual & timers when leaving MINING state
            if (this.state === ROBOT_STATES.MINING) {
                this.miningTimer = 0;
                this.sparkTimer = 0;
                if (this.activeMiningNodeId !== null) {
                    if (resources && typeof resources.setMiningActive === "function") {
                        resources.setMiningActive(this.activeMiningNodeId, false);
                    }
                    this.activeMiningNodeId = null;
                }
            }

            const prev = this.state;
            this.previousState = prev;
            this.state = nextState;
            this.timeInState = 0;
            this.statusReason = reason || nextState;

            if (nextState !== ROBOT_STATES.CHARGING) {
                this.activeChargeSource = null;
            }
            if (nextState !== ROBOT_STATES.RETURNING) {
                this.chargeTarget = null;
            }
            if (nextState === ROBOT_STATES.IDLE || nextState === ROBOT_STATES.BROKEN) {
                this.haulJob = null;
                this.serviceTarget = null;
                this.serviceTimer = 0;
            }

            if (
                nextState === ROBOT_STATES.IDLE ||
                nextState === ROBOT_STATES.MINING ||
                nextState === ROBOT_STATES.CHARGING ||
                nextState === ROBOT_STATES.BROKEN
            ) {
                this.velocity.x = 0;
                this.velocity.y = 0;
            }

            if (this.onStateChange) {
                this.onStateChange(this, nextState, prev, reason);
            }

            return true;
        }

        setPath(waypoints) {
            this.path = Array.isArray(waypoints) ? waypoints : [];
            this.pathIndex = 0;
        }

        clearPath() {
            this.path = [];
            this.pathIndex = 0;
        }

        getBuildingBlockFn(buildings) {
            if (!buildings) {
                return null;
            }
            if (typeof buildings.isTileBlocking === "function") {
                return (c, r) => buildings.isTileBlocking(c, r);
            }
            return (c, r) => buildings.isTileOccupied(c, r);
        }

        findNearestChargeStation(depot, buildings, terrain) {
            let best = null;
            let bestDist = Infinity;

            if (depot) {
                best = {
                    kind: "DEPOT",
                    id: 0,
                    x: depot.x,
                    y: depot.y,
                    col: Math.floor(depot.x / terrain.worldTileSize),
                    row: Math.floor(depot.y / terrain.worldTileSize),
                    radius: depot.unloadRadius,
                };
                bestDist = Math.hypot(depot.x - this.position.x, depot.y - this.position.y);
            }

            if (buildings && typeof buildings.getChargingPads === "function") {
                const pads = buildings.getChargingPads(terrain);
                for (let i = 0; i < pads.length; i++) {
                    const pad = pads[i];
                    const d = Math.hypot(pad.x - this.position.x, pad.y - this.position.y);
                    if (d < bestDist) {
                        bestDist = d;
                        best = pad;
                    }
                }
            }

            return best;
        }

        commandCharge(depot, buildings, terrain, resources = null, pathfinder = null, reason = "Low battery — seeking charge pad") {
            if (this.state === ROBOT_STATES.BROKEN) {
                return false;
            }
            const station = this.findNearestChargeStation(depot, buildings, terrain);
            if (!station) {
                return false;
            }
            this.targetNodeId = null;
            this.targetPos = { x: station.x, y: station.y };
            this.setState(ROBOT_STATES.RETURNING, reason, resources);
            this.chargeTarget = station;

            if (pathfinder && terrain) {
                const blockFn = this.getBuildingBlockFn(buildings);
                const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                this.setPath(
                    pathfinder.findWorldPath(
                        this.position.x,
                        this.position.y,
                        station.col,
                        station.row,
                        terrain,
                        depot,
                        pfOpts
                    )
                );
            } else {
                this.clearPath();
            }
            return true;
        }

        assignNode(node, terrain, resources = null, pathfinder = null, depot = null, buildings = null) {
            if (!node || node.depleted || this.state === ROBOT_STATES.BROKEN) {
                return false;
            }
            const rect = terrain.tileToWorld(node.col, node.row);
            this.targetNodeId = node.id;
            this.targetPos = {
                x: rect.x + rect.size * 0.5,
                y: rect.y + rect.size * 0.5,
            };
            if (pathfinder) {
                const blockFn = this.getBuildingBlockFn(buildings);
                const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                const waypoints = pathfinder.findWorldPath(
                    this.position.x,
                    this.position.y,
                    node.col,
                    node.row,
                    terrain,
                    depot,
                    pfOpts
                );
                this.setPath(waypoints);
            } else {
                this.clearPath();
            }
            return this.setState(ROBOT_STATES.MOVING_TO_MINE, `En route to ${node.type}`, resources);
        }

        commandReturn(depot, reason = "Returning to depot", resources = null, terrain = null, pathfinder = null, buildings = null) {
            if (this.state === ROBOT_STATES.BROKEN) {
                return false;
            }
            this.targetNodeId = null;
            this.targetPos = depot ? { x: depot.x, y: depot.y } : null;
            if (depot && terrain && pathfinder) {
                const goalCol = Math.floor(depot.x / terrain.worldTileSize);
                const goalRow = Math.floor(depot.y / terrain.worldTileSize);
                const blockFn = this.getBuildingBlockFn(buildings);
                const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                const waypoints = pathfinder.findWorldPath(
                    this.position.x,
                    this.position.y,
                    goalCol,
                    goalRow,
                    terrain,
                    depot,
                    pfOpts
                );
                this.setPath(waypoints);
            } else {
                this.clearPath();
            }
            return this.setState(ROBOT_STATES.RETURNING, reason, resources);
        }

        breakDown(reason = "Mechanical fault", resources = null) {
            this.health = Math.min(this.health, 20);
            return this.setState(ROBOT_STATES.BROKEN, reason, resources);
        }

        repair(batteryRestoreRatio = 0.35, resources = null) {
            this.health = this.maxHealth;
            if (this.state !== ROBOT_STATES.BROKEN) {
                return true;
            }
            if (batteryRestoreRatio > 0) {
                this.battery = Math.max(this.battery, this.maxBattery * Math.min(1, batteryRestoreRatio));
            }
            return this.setState(ROBOT_STATES.IDLE, "Repaired", resources);
        }

        unloadIntoDepot(depot, inventory, particles = null, resources = null) {
            if (!this.hasCargo || !depot || !inventory) {
                return 0;
            }
            const amount = this.cargo.amount;
            const type = this.cargo.type;
            if (depot.deposit(type, amount, inventory)) {
                this.tripsCompleted++;
                this.totalDeposited += amount;
                if (particles && typeof particles.spawnUnloadBurst === "function") {
                    const meta = resources ? resources.getMeta(type) : null;
                    particles.spawnUnloadBurst(
                        this.position.x,
                        this.position.y,
                        meta ? meta.color : "#facc15",
                        10
                    );
                }
                this.cargo.amount = 0;
                this.cargo.type = null;
                return amount;
            }
            return 0;
        }

        drainBattery(amount, resources = null) {
            this.battery = Math.max(0, this.battery - amount);
            if (this.battery <= 0) {
                this.battery = 0;
                this.breakDown("Battery depleted", resources);
                return true;
            }
            return false;
        }

        computeSeparationForce(robots) {
            if (!robots || robots.length <= 1) {
                return { x: 0, y: 0 };
            }
            const desiredSpace = this.radius * 3.3;
            let forceX = 0;
            let forceY = 0;

            for (let i = 0; i < robots.length; i++) {
                const other = robots[i];
                if (other === this || other.id === this.id) {
                    continue;
                }
                const dx = this.position.x - other.position.x;
                const dy = this.position.y - other.position.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0.001 && dist < desiredSpace) {
                    const strength = (desiredSpace - dist) / desiredSpace;
                    forceX += (dx / dist) * strength;
                    forceY += (dy / dist) * strength;
                }
            }

            const mag = Math.hypot(forceX, forceY);
            if (mag > 1) {
                forceX /= mag;
                forceY /= mag;
            }
            return { x: forceX, y: forceY };
        }

        followPath(finalTargetX, finalTargetY, dt, terrain, trackSystem = null, depot = null, robots = null, particles = null) {
            let waypointX = finalTargetX;
            let waypointY = finalTargetY;

            // Advance along grid A* waypoints as rover approaches each node
            while (this.pathIndex < this.path.length) {
                const wp = this.path[this.pathIndex];
                const d = Math.hypot(wp.x - this.position.x, wp.y - this.position.y);
                const reach = this.pathIndex === this.path.length - 1 ? 10 : terrain.worldTileSize * 0.4;
                if (d <= reach) {
                    this.pathIndex++;
                } else {
                    waypointX = wp.x;
                    waypointY = wp.y;
                    break;
                }
            }

            this.steerToward(waypointX, waypointY, dt, terrain, trackSystem, depot, robots, particles);
            return Math.hypot(finalTargetX - this.position.x, finalTargetY - this.position.y);
        }

        steerToward(targetX, targetY, dt, terrain, trackSystem = null, depot = null, robots = null, particles = null) {
            const dx = targetX - this.position.x;
            const dy = targetY - this.position.y;
            const dist = Math.hypot(dx, dy);

            if (dist < 1e-3) {
                this.velocity.x = 0;
                this.velocity.y = 0;
                return 0;
            }

            let dirX = dx / dist;
            let dirY = dy / dist;

            // Blend separation steering so rovers smoothly divert around each other
            if (robots && robots.length > 1) {
                const sep = this.computeSeparationForce(robots);
                const sepWeight = 1.25;
                dirX += sep.x * sepWeight;
                dirY += sep.y * sepWeight;
                const dLen = Math.hypot(dirX, dirY);
                if (dLen > 1e-3) {
                    dirX /= dLen;
                    dirY /= dLen;
                }
            }

            // Smooth directional rotation toward blended steering vector
            const desiredAngle = Math.atan2(dirY, dirX);
            this.heading = rotateToward(this.heading, desiredAngle, this.turnRate * dt);
            const alignment = Math.max(0.28, Math.cos(normalizeAngle(desiredAngle - this.heading)));

            const stepSpeed = this.effectiveSpeed * alignment;
            const moveDist = Math.min(dist, stepSpeed * dt);

            const prevX = this.position.x;
            const prevY = this.position.y;

            this.velocity.x = dirX * stepSpeed;
            this.velocity.y = dirY * stepSpeed;

            this.position.x += dirX * moveDist;
            this.position.y += dirY * moveDist;

            if (terrain) {
                const pad = this.radius + 2;
                this.position.x = Math.min(terrain.worldWidth - pad, Math.max(pad, this.position.x));
                this.position.y = Math.min(terrain.worldHeight - pad, Math.max(pad, this.position.y));
            }

            // Leave subtle dual tire tracks pressed into lunar dust (skip central metallic depot slab)
            const actualStep = Math.hypot(this.position.x - prevX, this.position.y - prevY);
            if (trackSystem && actualStep > 0.001) {
                this.trackDistanceAccum += actualStep;
                const onDepotSlab =
                    depot &&
                    Math.abs(this.position.x - depot.x) < depot.width * 0.45 &&
                    Math.abs(this.position.y - depot.y) < depot.height * 0.45;

                if (this.trackDistanceAccum >= this.trackSpacing) {
                    this.trackDistanceAccum %= this.trackSpacing;
                    if (!onDepotSlab) {
                        trackSystem.addTrackPair(this.position.x, this.position.y, this.heading, 7.6);
                        if (particles && typeof particles.spawnDustPuff === "function" && Math.random() < 0.55) {
                            const backX = this.position.x - Math.cos(this.heading) * 9;
                            const backY = this.position.y - Math.sin(this.heading) * 9;
                            const perpX = -Math.sin(this.heading) * 7.2;
                            const perpY = Math.cos(this.heading) * 7.2;
                            particles.spawnDustPuff(backX + perpX, backY + perpY, this.heading);
                            particles.spawnDustPuff(backX - perpX, backY - perpY, this.heading);
                        }
                    }
                }
            }

            return Math.hypot(targetX - this.position.x, targetY - this.position.y);
        }

        pickNearestNode(resources, terrain) {
            if (!resources || !terrain) {
                return null;
            }
            let bestPreferred = null;
            let bestPreferredDist = Infinity;
            let bestAny = null;
            let bestAnyDist = Infinity;

            for (let i = 0; i < resources.nodes.length; i++) {
                const node = resources.nodes[i];
                if (node.depleted) {
                    continue;
                }
                const rect = terrain.tileToWorld(node.col, node.row);
                const nx = rect.x + rect.size * 0.5;
                const ny = rect.y + rect.size * 0.5;
                const dist = Math.hypot(nx - this.position.x, ny - this.position.y);

                if (dist < bestAnyDist) {
                    bestAnyDist = dist;
                    bestAny = node;
                }
                if (this.preferredResource && node.type === this.preferredResource && dist < bestPreferredDist) {
                    bestPreferredDist = dist;
                    bestPreferred = node;
                }
            }
            return bestPreferred || bestAny;
        }

        pickHaulerJob(buildings, inventory, robots) {
            if (!buildings || typeof buildings.getFactoryJobs !== "function") {
                return null;
            }
            const { pickupJobs, supplyJobs } = buildings.getFactoryJobs(inventory);

            // Track factories already claimed by other haulers to spread workload evenly
            const claimedIds = new Set();
            if (Array.isArray(robots)) {
                for (let i = 0; i < robots.length; i++) {
                    const other = robots[i];
                    if (other !== this && other.haulJob && other.state !== ROBOT_STATES.BROKEN) {
                        claimedIds.add(other.haulJob.buildingId);
                    }
                }
            }

            // Priority 1: Pick up backlogged/accumulated outputs first
            for (let i = 0; i < pickupJobs.length; i++) {
                if (!claimedIds.has(pickupJobs[i].buildingId)) {
                    return pickupJobs[i];
                }
            }
            if (pickupJobs.length > 0) {
                return pickupJobs[0];
            }

            // Priority 2: Supply starved factory input buffers from Command Depot
            for (let i = 0; i < supplyJobs.length; i++) {
                if (!claimedIds.has(supplyJobs[i].buildingId)) {
                    return supplyJobs[i];
                }
            }
            return supplyJobs.length > 0 ? supplyJobs[0] : null;
        }

        assignHaulJob(job, terrain, depot, buildings, pathfinder, resources, inventory) {
            if (!job || this.state === ROBOT_STATES.BROKEN) {
                return false;
            }

            // If supplying input, load raw feedstock straight from depot before departing
            if (job.kind === "SUPPLY_INPUT") {
                if (depot && depot.isInUnloadZone(this.position.x, this.position.y)) {
                    const loadAmt = Math.min(this.cargoCapacity, job.needed, inventory.get(job.resourceKey));
                    if (loadAmt <= 0 || !inventory.spend({ [job.resourceKey]: loadAmt })) {
                        return false;
                    }
                    this.cargo.type = job.resourceKey;
                    this.cargo.amount = loadAmt;
                } else {
                    // Go to depot first, then grab feedstock on arrival
                    this.haulJob = { ...job, stage: "FETCH_FROM_DEPOT" };
                    this.commandReturn(depot, `Fetching ${job.resourceKey.toUpperCase()}`, resources, terrain, pathfinder, buildings);
                    return true;
                }
            }

            this.haulJob = { ...job, stage: job.kind === "PICKUP_OUTPUT" ? "TO_PICKUP" : "TO_DELIVER" };
            this.targetNodeId = null;
            this.targetPos = { x: job.x, y: job.y };
            this.setState(
                ROBOT_STATES.MOVING_TO_MINE,
                job.kind === "PICKUP_OUTPUT"
                    ? `Pickup ${job.resourceKey.toUpperCase()}`
                    : `Supplying ${job.resourceKey.toUpperCase()}`,
                resources
            );

            if (pathfinder && terrain) {
                const blockFn = this.getBuildingBlockFn(buildings);
                const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                this.setPath(
                    pathfinder.findWorldPath(
                        this.position.x,
                        this.position.y,
                        job.col,
                        job.row,
                        terrain,
                        depot,
                        pfOpts
                    )
                );
            } else {
                this.clearPath();
            }
            return true;
        }

        updateHauler(dt, context) {
            const { terrain, resources, depot, inventory, tracks, pathfinder, robots, particles, powerGrid, buildings } = context;

            if (this.state === ROBOT_STATES.BROKEN || this.state === ROBOT_STATES.CHARGING) {
                return false;
            }

            if (this.state === ROBOT_STATES.IDLE) {
                this.velocity.x = 0;
                this.velocity.y = 0;

                if (depot && depot.isInUnloadZone(this.position.x, this.position.y)) {
                    if (this.hasCargo) {
                        this.unloadIntoDepot(depot, inventory, particles, resources);
                    }
                    if (this.batteryRatio < 0.99) {
                        this.setState(ROBOT_STATES.CHARGING, "Recharging at depot", resources);
                        return true;
                    }
                }

                if (this.hasCargo && depot) {
                    this.commandReturn(depot, "Delivering cargo", resources, terrain, pathfinder, buildings);
                    return true;
                }

                if (this.isLowBattery && (depot || buildings)) {
                    this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery");
                    return true;
                }

                const job = this.pickHaulerJob(buildings, inventory, robots);
                if (job) {
                    this.assignHaulJob(job, terrain, depot, buildings, pathfinder, resources, inventory);
                }
                return true;
            }

            if (this.state === ROBOT_STATES.MOVING_TO_MINE && this.haulJob) {
                const job = this.haulJob;
                const b = buildings ? buildings.getBuildingById(job.buildingId) : null;
                if (!b) {
                    this.haulJob = null;
                    if (this.hasCargo && depot) {
                        this.commandReturn(depot, "Factory removed", resources, terrain, pathfinder, buildings);
                    } else {
                        this.setState(ROBOT_STATES.IDLE, "Factory removed", resources);
                    }
                    return true;
                }

                if (this.isLowBattery && (depot || buildings)) {
                    this.haulJob = null;
                    this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery");
                    return true;
                }

                const remainingDist = this.followPath(b.x, b.y, dt, terrain, tracks, depot, robots, particles);
                if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                    return true;
                }

                if (remainingDist <= terrain.worldTileSize * 1.15) {
                    this.clearPath();
                    if (job.stage === "TO_PICKUP") {
                        const taken = buildings.withdrawOutput(b, this.cargoCapacity - this.cargo.amount);
                        if (taken > 0) {
                            this.cargo.type = job.resourceKey;
                            this.cargo.amount += taken;
                            if (particles) {
                                particles.spawnUnloadBurst(b.x, b.y, "#a78bfa", 6);
                            }
                            this.haulJob = null;
                            this.commandReturn(
                                depot,
                                `Hauling ${job.resourceKey.toUpperCase()}`,
                                resources,
                                terrain,
                                pathfinder,
                                buildings
                            );
                        } else {
                            this.haulJob = null;
                            this.setState(ROBOT_STATES.IDLE, "Output empty", resources);
                        }
                    } else if (job.stage === "TO_DELIVER") {
                        const accepted = buildings.depositInput(b, this.cargo.amount, job.resourceKey);
                        if (accepted > 0) {
                            this.cargo.amount = Math.max(0, this.cargo.amount - accepted);
                            if (this.cargo.amount <= 0.001) {
                                this.cargo.amount = 0;
                                this.cargo.type = null;
                            }
                            if (particles) {
                                particles.spawnUnloadBurst(b.x, b.y, "#facc15", 6);
                            }
                        }
                        this.haulJob = null;
                        if (this.hasCargo && depot) {
                            this.commandReturn(depot, "Returning excess", resources, terrain, pathfinder, buildings);
                        } else {
                            this.setState(ROBOT_STATES.IDLE, "Factory supplied", resources);
                        }
                    }
                }
                return true;
            }

            return false;
        }

        pickMaintenanceTarget(robots, buildings, terrain, rules = {}) {
            const allowRepair = rules.autoRepair !== undefined ? Boolean(rules.autoRepair) : true;
            const allowClean = rules.autoClean !== undefined ? Boolean(rules.autoClean) : true;
            if (!allowRepair && !allowClean) {
                return null;
            }
            let best = null;
            let bestScore = -Infinity;

            // Priority 1: Broken or damaged rovers
            if (Array.isArray(robots)) {
                for (let i = 0; i < robots.length; i++) {
                    const other = robots[i];
                    if (other === this || other.id === this.id) {
                        continue;
                    }
                    const needsRepair = allowRepair && (other.state === ROBOT_STATES.BROKEN || other.healthRatio < 0.85);
                    const needsClean = allowClean && other.dust >= 0.35 && other.state !== ROBOT_STATES.BROKEN;
                    if (!needsRepair && !needsClean) {
                        continue;
                    }
                    const dist = Math.hypot(other.position.x - this.position.x, other.position.y - this.position.y);
                    const score = needsRepair
                        ? 220 + (other.state === ROBOT_STATES.BROKEN ? 120 : 40) - dist * 0.08
                        : 70 + other.dust * 50 - dist * 0.06;
                    if (score > bestScore) {
                        bestScore = score;
                        best = {
                            kind: "ROBOT",
                            id: other.id,
                            mode: needsRepair ? "REPAIR" : "CLEAN",
                            x: other.position.x,
                            y: other.position.y,
                            col: Math.floor(other.position.x / terrain.worldTileSize),
                            row: Math.floor(other.position.y / terrain.worldTileSize),
                        };
                    }
                }
            }

            // Priority 2: Damaged or dusty buildings
            if (buildings && Array.isArray(buildings.list)) {
                for (let i = 0; i < buildings.list.length; i++) {
                    const b = buildings.list[i];
                    const needsRepair = allowRepair && b.health < b.maxHealth;
                    const needsClean = allowClean && b.type === "SOLAR_PANEL" && (b.dust || 0) >= 0.22;
                    if (!needsRepair && !needsClean) {
                        continue;
                    }
                    const dist = Math.hypot(b.x - this.position.x, b.y - this.position.y);
                    const score = needsRepair
                        ? 190 + (1 - b.health / b.maxHealth) * 90 - dist * 0.06
                        : 100 + b.dust * 90 - dist * 0.06;
                    if (score > bestScore) {
                        bestScore = score;
                        best = {
                            kind: "BUILDING",
                            id: b.id,
                            mode: needsRepair ? "REPAIR" : "CLEAN",
                            x: b.x,
                            y: b.y,
                            col: b.col,
                            row: b.row,
                        };
                    }
                }
            }

            return best;
        }

        updateMaintenance(dt, context) {
            const { terrain, resources, depot, tracks, pathfinder, robots, particles, powerGrid, buildings, automationRules } = context;

            if (this.state === ROBOT_STATES.BROKEN || this.state === ROBOT_STATES.CHARGING) {
                return false;
            }

            if (this.state === ROBOT_STATES.IDLE) {
                this.velocity.x = 0;
                this.velocity.y = 0;

                if (this.isLowBattery && (depot || buildings)) {
                    this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery");
                    return true;
                }

                if (depot && depot.isInUnloadZone(this.position.x, this.position.y) && this.batteryRatio < 0.99) {
                    this.setState(ROBOT_STATES.CHARGING, "Recharging at depot", resources);
                    return true;
                }

                const target = this.pickMaintenanceTarget(robots, buildings, terrain, automationRules || {});
                if (target) {
                    this.serviceTarget = target;
                    this.serviceTimer = 0;
                    this.targetPos = { x: target.x, y: target.y };
                    this.setState(
                        ROBOT_STATES.MOVING_TO_MINE,
                        target.mode === "REPAIR" ? "Dispatched to repair" : "Dispatched to clean",
                        resources
                    );
                    if (pathfinder && terrain) {
                        const blockFn = this.getBuildingBlockFn(buildings);
                        const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                        this.setPath(
                            pathfinder.findWorldPath(
                                this.position.x,
                                this.position.y,
                                target.col,
                                target.row,
                                terrain,
                                depot,
                                pfOpts
                            )
                        );
                    }
                }
                return true;
            }

            if (this.state === ROBOT_STATES.MOVING_TO_MINE && this.serviceTarget) {
                const t = this.serviceTarget;
                const liveTarget =
                    t.kind === "ROBOT"
                        ? robots && robots.find((r) => r.id === t.id)
                        : buildings && buildings.getBuildingById(t.id);

                if (!liveTarget) {
                    this.serviceTarget = null;
                    this.setState(ROBOT_STATES.IDLE, "Target gone", resources);
                    return true;
                }

                const tx = t.kind === "ROBOT" ? liveTarget.position.x : liveTarget.x;
                const ty = t.kind === "ROBOT" ? liveTarget.position.y : liveTarget.y;
                t.x = tx;
                t.y = ty;
                this.targetPos = { x: tx, y: ty };

                if (this.isLowBattery && (depot || buildings)) {
                    this.serviceTarget = null;
                    this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery");
                    return true;
                }

                const remainingDist = this.followPath(tx, ty, dt, terrain, tracks, depot, robots, particles);
                if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                    return true;
                }

                if (remainingDist <= terrain.worldTileSize * 1.15) {
                    this.clearPath();
                    this.serviceTimer = 0;
                    this.serviceSparkTimer = 0;
                    this.setState(
                        ROBOT_STATES.MINING,
                        t.mode === "REPAIR" ? "Welding & repairing" : "Cleaning dust",
                        resources
                    );
                }
                return true;
            }

            if (this.state === ROBOT_STATES.MINING && this.serviceTarget) {
                this.velocity.x = 0;
                this.velocity.y = 0;

                const t = this.serviceTarget;
                const liveTarget =
                    t.kind === "ROBOT"
                        ? robots && robots.find((r) => r.id === t.id)
                        : buildings && buildings.getBuildingById(t.id);

                if (!liveTarget) {
                    this.serviceTarget = null;
                    this.setState(ROBOT_STATES.IDLE, "Target gone", resources);
                    return true;
                }

                const tx = t.kind === "ROBOT" ? liveTarget.position.x : liveTarget.x;
                const ty = t.kind === "ROBOT" ? liveTarget.position.y : liveTarget.y;
                t.x = tx;
                t.y = ty;
                this.targetPos = { x: tx, y: ty };
                this.heading = rotateToward(
                    this.heading,
                    Math.atan2(ty - this.position.y, tx - this.position.x),
                    this.turnRate * dt
                );

                if (this.drainBattery(this.mineDrainRate * dt, resources)) {
                    return true;
                }

                // Visual welding sparks (repair) or dust-cleaning air bursts (clean)
                if (particles) {
                    this.serviceSparkTimer += dt;
                    if (this.serviceSparkTimer >= 0.08) {
                        this.serviceSparkTimer %= 0.08;
                        if (t.mode === "REPAIR") {
                            particles.spawnSparks(tx, ty, {
                                count: 4,
                                color: "#bae6fd",
                                accentColor: "#38bdf8",
                                speed: 70,
                            });
                        } else {
                            particles.spawnSparks(tx, ty, {
                                count: 3,
                                color: "#f1f5f9",
                                accentColor: "#94a3b8",
                                speed: 46,
                            });
                        }
                    }
                }

                this.serviceTimer += dt;
                if (this.serviceTimer >= this.serviceDuration) {
                    if (t.kind === "ROBOT") {
                        liveTarget.repair(0.55, resources);
                        liveTarget.clean(particles);
                        if (t.mode === "REPAIR") {
                            this.repairedCount++;
                        } else {
                            this.cleanedCount++;
                        }
                    } else if (buildings) {
                        if (t.mode === "REPAIR" && typeof buildings.repairBuilding === "function") {
                            buildings.repairBuilding(liveTarget, particles);
                            this.repairedCount++;
                        }
                        if (buildings.cleanBuilding(liveTarget, { powerGrid, particles })) {
                            this.cleanedCount++;
                        } else if (t.mode === "CLEAN") {
                            this.cleanedCount++;
                        }
                    }
                    if (particles) {
                        particles.spawnUnloadBurst(
                            tx,
                            ty,
                            t.mode === "REPAIR" ? "#2dd4bf" : "#bae6fd",
                            10
                        );
                    }
                    this.serviceTarget = null;
                    this.serviceTimer = 0;
                    this.setState(ROBOT_STATES.IDLE, "Service complete", resources);
                }
                return true;
            }

            return false;
        }

        update(dt, context = {}) {
            const { terrain, resources, depot, inventory, tracks, pathfinder, robots, particles, powerGrid, buildings } = context;
            this.animTime += dt;
            this.timeInState += dt;

            // Accumulate lunar dust on active rovers (moving/mining), wash clean while charging at pads/depot
            if (
                this.state === ROBOT_STATES.MOVING_TO_MINE ||
                this.state === ROBOT_STATES.RETURNING
            ) {
                this.dust = Math.min(1, this.dust + dt * 0.014);
            } else if (this.state === ROBOT_STATES.MINING && this.role !== ROBOT_ROLES.MAINTENANCE) {
                this.dust = Math.min(1, this.dust + dt * 0.022);
            } else if (this.state === ROBOT_STATES.CHARGING && this.dust > 0) {
                this.dust = Math.max(0, this.dust - dt * 0.14);
            }

            // Dedicated maintenance AI for MAINTENANCE archetype
            if (this.role === ROBOT_ROLES.MAINTENANCE) {
                if (this.updateMaintenance(dt, context)) {
                    return;
                }
            }

            // Dedicated logistics AI for HAULER archetype
            if (this.role === ROBOT_ROLES.HAULER) {
                if (this.updateHauler(dt, context)) {
                    return;
                }
            }

            switch (this.state) {
                case ROBOT_STATES.IDLE: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;

                    if (depot && depot.isInUnloadZone(this.position.x, this.position.y)) {
                        if (this.hasCargo) {
                            this.unloadIntoDepot(depot, inventory, particles, resources);
                        }
                        if (this.batteryRatio < 0.99) {
                            this.setState(ROBOT_STATES.CHARGING, "Recharging at depot", resources);
                            break;
                        }
                    }

                    if (this.hasCargo && depot) {
                        this.commandReturn(depot, "Delivering cargo", resources, terrain, pathfinder, buildings);
                        break;
                    }

                    if (this.isLowBattery && (depot || buildings)) {
                        this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery");
                        break;
                    }

                    if (this.autoDispatch && !this.isCargoFull && resources && terrain) {
                        const target = this.pickNearestNode(resources, terrain);
                        if (target) {
                            this.assignNode(target, terrain, resources, pathfinder, depot, buildings);
                        }
                    }
                    break;
                }

                case ROBOT_STATES.MOVING_TO_MINE: {
                    const node = resources && this.targetNodeId !== null
                        ? resources.getNodeById(this.targetNodeId)
                        : null;

                    if (!node || node.depleted) {
                        if (this.hasCargo && depot) {
                            this.commandReturn(depot, "Deposit depleted", resources, terrain, pathfinder);
                        } else {
                            this.targetNodeId = null;
                            this.targetPos = null;
                            this.clearPath();
                            this.setState(ROBOT_STATES.IDLE, "Deposit depleted", resources);
                        }
                        break;
                    }

                    if (this.isLowBattery && (depot || buildings)) {
                        this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery — seeking charge pad");
                        break;
                    }

                    const rect = terrain.tileToWorld(node.col, node.row);
                    const tx = rect.x + rect.size * 0.5;
                    const ty = rect.y + rect.size * 0.5;
                    this.targetPos = { x: tx, y: ty };

                    if (pathfinder && this.path.length === 0) {
                        const blockFn = this.getBuildingBlockFn(buildings);
                        const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                        this.setPath(
                            pathfinder.findWorldPath(
                                this.position.x,
                                this.position.y,
                                node.col,
                                node.row,
                                terrain,
                                depot,
                                pfOpts
                            )
                        );
                    }

                    const remainingDist = this.followPath(tx, ty, dt, terrain, tracks, depot, robots, particles);
                    if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                        break;
                    }

                    if (remainingDist <= terrain.worldTileSize * 0.62) {
                        this.clearPath();
                        this.activeMiningNodeId = node.id;
                        resources.setMiningActive(node.id, true);
                        this.setState(ROBOT_STATES.MINING, `Extracting ${node.type}`, resources);
                    }
                    break;
                }

                case ROBOT_STATES.MINING: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;

                    const node = resources && this.targetNodeId !== null
                        ? resources.getNodeById(this.targetNodeId)
                        : null;

                    if (!node || node.depleted) {
                        if (this.hasCargo && depot) {
                            this.commandReturn(depot, "Deposit empty — returning", resources, terrain, pathfinder);
                        } else {
                            this.setState(ROBOT_STATES.IDLE, "Deposit empty", resources);
                        }
                        break;
                    }

                    const rect = terrain.tileToWorld(node.col, node.row);
                    const nodeX = rect.x + rect.size * 0.5;
                    const nodeY = rect.y + rect.size * 0.5;
                    this.targetPos = { x: nodeX, y: nodeY };

                    const desiredAngle = Math.atan2(nodeY - this.position.y, nodeX - this.position.x);
                    this.heading = rotateToward(this.heading, desiredAngle, this.turnRate * dt);

                    if (this.cargo.type && this.cargo.type !== node.type && this.hasCargo) {
                        this.commandReturn(depot, "Switching cargo type", resources, terrain, pathfinder);
                        break;
                    }

                    if (this.drainBattery(this.mineDrainRate * dt, resources)) {
                        break;
                    }

                    const space = Math.max(0, this.cargoCapacity - this.cargo.amount);
                    if (space <= 0.001) {
                        this.commandReturn(depot, "Cargo full — returning", resources, terrain, pathfinder);
                        break;
                    }

                    resources.setMiningActive(node.id, true);
                    this.activeMiningNodeId = node.id;

                    // Continuous sizzling drill spark particles at the target deposit
                    const nodeMeta = resources.getMeta(node.type);
                    if (particles) {
                        this.sparkTimer += dt;
                        if (this.sparkTimer >= 0.09) {
                            this.sparkTimer %= 0.09;
                            particles.spawnSparks(nodeX, nodeY, {
                                count: 2,
                                color: nodeMeta ? nodeMeta.colorLight : "#fef08a",
                                accentColor: nodeMeta ? nodeMeta.color : "#f59e0b",
                                speed: 46,
                                angle: desiredAngle + Math.PI,
                                spread: Math.PI * 1.15,
                            });
                        }
                    }

                    // Rhythmic extraction mining timer extracting finite chunks per cycle
                    this.miningTimer += dt;
                    if (this.miningTimer >= this.miningCycleDuration) {
                        const cycles = Math.floor(this.miningTimer / this.miningCycleDuration);
                        this.miningTimer -= cycles * this.miningCycleDuration;

                        const batchRequest = Math.min(this.mineRate * this.miningCycleDuration * cycles, space);
                        const result = resources.mineNode(node, batchRequest);
                        if (result.extracted > 0) {
                            this.cargo.type = result.type;
                            this.cargo.amount += result.extracted;
                            if (particles) {
                                particles.spawnSparks(nodeX, nodeY, {
                                    count: 6,
                                    color: nodeMeta ? nodeMeta.colorLight : "#fef08a",
                                    accentColor: nodeMeta ? nodeMeta.color : "#f59e0b",
                                    speed: 68,
                                    spread: Math.PI * 2,
                                });
                            }
                        }

                        if (this.isCargoFull) {
                            this.commandReturn(depot, "Cargo full — returning", resources, terrain, pathfinder, buildings);
                        } else if (result.depleted) {
                            this.commandReturn(depot, "Deposit empty — returning", resources, terrain, pathfinder, buildings);
                        } else if (this.isLowBattery) {
                            this.commandCharge(depot, buildings, terrain, resources, pathfinder, "Low battery — seeking charge pad");
                        }
                    }
                    break;
                }

                case ROBOT_STATES.RETURNING: {
                    const station = this.chargeTarget || (depot
                        ? {
                              kind: "DEPOT",
                              id: 0,
                              x: depot.x,
                              y: depot.y,
                              col: Math.floor(depot.x / terrain.worldTileSize),
                              row: Math.floor(depot.y / terrain.worldTileSize),
                              radius: depot.unloadRadius,
                          }
                        : null);

                    if (!station) {
                        this.setState(ROBOT_STATES.IDLE, "No station", resources);
                        break;
                    }

                    if (pathfinder && this.path.length === 0) {
                        const blockFn = this.getBuildingBlockFn(buildings);
                        const pfOpts = blockFn ? { isBuildingBlocked: blockFn } : {};
                        this.setPath(
                            pathfinder.findWorldPath(
                                this.position.x,
                                this.position.y,
                                station.col,
                                station.row,
                                terrain,
                                depot,
                                pfOpts
                            )
                        );
                    }

                    const remainingDist = this.followPath(station.x, station.y, dt, terrain, tracks, depot, robots, particles);
                    if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                        break;
                    }

                    const inDepotZone = depot && depot.isInUnloadZone(this.position.x, this.position.y);
                    const inStationRange = remainingDist <= station.radius * (station.kind === "PAD" ? 0.8 : 0.88);

                    if (inDepotZone || inStationRange) {
                        this.clearPath();
                        if (inDepotZone) {
                            this.unloadIntoDepot(depot, inventory, particles, resources);
                        }
                        if (this.batteryRatio < 0.99) {
                            const source = inDepotZone
                                ? { x: depot.x, y: depot.y, kind: "DEPOT" }
                                : { x: station.x, y: station.y, kind: "PAD" };
                            this.setState(
                                ROBOT_STATES.CHARGING,
                                source.kind === "PAD" ? "Charging at pad" : "Charging at depot",
                                resources
                            );
                            this.activeChargeSource = source;
                        } else {
                            this.setState(ROBOT_STATES.IDLE, "Unloaded", resources);
                        }
                    }
                    break;
                }

                case ROBOT_STATES.CHARGING: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;
                    if (!this.activeChargeSource && depot) {
                        const nearest = this.findNearestChargeStation(depot, buildings, terrain);
                        this.activeChargeSource = nearest
                            ? { x: nearest.x, y: nearest.y, kind: nearest.kind }
                            : { x: depot.x, y: depot.y, kind: "DEPOT" };
                    }
                    const chargeScale = powerGrid && powerGrid.isBrownout ? 0.15 : 1;
                    this.battery = Math.min(this.maxBattery, this.battery + this.chargeRate * chargeScale * dt);
                    if (this.battery >= this.maxBattery - 0.001) {
                        this.battery = this.maxBattery;
                        this.activeChargeSource = null;
                        this.setState(ROBOT_STATES.IDLE, "Fully charged", resources);
                    }
                    break;
                }

                case ROBOT_STATES.BROKEN: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;
                    break;
                }

                default:
                    break;
            }
        }

        containsPoint(worldX, worldY, hitPadding = 5) {
            return Math.hypot(worldX - this.position.x, worldY - this.position.y) <= this.radius + hitPadding;
        }

        render(ctx, options = {}) {
            const zoom = options.zoom || 1;
            const selected = Boolean(options.selected);
            const hovered = Boolean(options.hovered);
            const resources = options.resources || null;
            const roleMeta = this.roleConfig;
            const isBroken = this.state === ROBOT_STATES.BROKEN;
            const { x, y } = this.position;

            ctx.save();

            // Show planned A* path subtly when selected
            if (selected && this.path && this.pathIndex < this.path.length) {
                ctx.save();
                ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
                ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(x, y);
                for (let i = this.pathIndex; i < this.path.length; i++) {
                    ctx.lineTo(this.path[i].x, this.path[i].y);
                }
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = "rgba(254, 240, 138, 0.75)";
                for (let i = this.pathIndex; i < this.path.length; i++) {
                    ctx.beginPath();
                    ctx.arc(this.path[i].x, this.path[i].y, 2.5, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }

            // Active mining beam linking harvester scoop to deposit
            if (this.state === ROBOT_STATES.MINING && this.targetPos) {
                const flicker = 0.65 + 0.35 * Math.sin(this.animTime * 28);
                ctx.strokeStyle = `rgba(250, 204, 21, ${(0.38 * flicker).toFixed(3)})`;
                ctx.lineWidth = Math.max(3, 5 / zoom);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.targetPos.x, this.targetPos.y);
                ctx.stroke();

                ctx.strokeStyle = `rgba(254, 249, 195, ${(0.9 * flicker).toFixed(3)})`;
                ctx.lineWidth = Math.max(1, 1.4 / zoom);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.targetPos.x, this.targetPos.y);
                ctx.stroke();

                // Crisp circular mining-cycle timer arc around the target deposit
                ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
                ctx.lineWidth = Math.max(1.2, 2 / zoom);
                ctx.beginPath();
                ctx.arc(
                    this.targetPos.x,
                    this.targetPos.y,
                    15,
                    -Math.PI * 0.5,
                    -Math.PI * 0.5 + Math.PI * 2 * this.miningProgress
                );
                ctx.stroke();
            }

            // Selection / hover bracket ring
            if (selected || hovered) {
                ctx.strokeStyle = selected
                    ? "rgba(254, 240, 138, 0.95)"
                    : `rgba(${roleMeta.rgb}, 0.72)`;
                ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, this.radius + 6, 0, Math.PI * 2);
                ctx.stroke();
            }

            // Grounded contact shadow matching NW sun direction (+x, +y)
            ctx.fillStyle = "rgba(4, 8, 16, 0.54)";
            ctx.beginPath();
            ctx.ellipse(x + 3.2, y + 3.8, this.radius * 1.12, this.radius * 0.88, this.heading, 0, Math.PI * 2);
            ctx.fill();

            // Rotated safety-yellow harvester rover chassis
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(this.heading);

            // Directional headlamp beam when driving
            if (this.state === ROBOT_STATES.MOVING_TO_MINE || this.state === ROBOT_STATES.RETURNING) {
                const cone = ctx.createLinearGradient(8, 0, 32, 0);
                cone.addColorStop(0, "rgba(254, 249, 195, 0.28)");
                cone.addColorStop(1, "rgba(254, 249, 195, 0)");
                ctx.fillStyle = cone;
                ctx.beginPath();
                ctx.moveTo(8, -4.5);
                ctx.lineTo(32, -12);
                ctx.lineTo(32, 12);
                ctx.lineTo(8, 4.5);
                ctx.closePath();
                ctx.fill();
            }

            // 6 heavy lugged lunar wheels
            ctx.fillStyle = "#0b1120";
            const wheelXs = [-7.2, 0, 7.2];
            for (let i = 0; i < wheelXs.length; i++) {
                ctx.fillRect(wheelXs[i] - 2.6, -10.4, 5.2, 3.2);
                ctx.fillRect(wheelXs[i] - 2.6, 7.2, 5.2, 3.2);
            }

            // Front articulated harvester drum / scoop
            const spinJitter = this.state === ROBOT_STATES.MINING ? Math.sin(this.animTime * 34) * 0.8 : 0;
            ctx.fillStyle = "#334155";
            ctx.fillRect(9.5, -6.2 + spinJitter * 0.3, 3.2, 12.4);
            ctx.fillStyle = isBroken ? "#7f1d1d" : "#eab308";
            ctx.fillRect(11.4, -5.6, 1.4, 11.2);

            // Main armored chassis (dark underframe + safety yellow shell)
            ctx.fillStyle = isBroken ? "#451a1a" : "#1f2937";
            ctx.strokeStyle = isBroken ? "#f87171" : "#111827";
            ctx.lineWidth = Math.max(1, 1.2 / zoom);
            ctx.beginPath();
            ctx.roundRect
                ? ctx.roundRect(-10.5, -7.8, 21, 15.6, 3.2)
                : ctx.rect(-10.5, -7.8, 21, 15.6);
            ctx.fill();
            ctx.stroke();

            // Safety yellow upper body fairing with directional shading
            const bodyGrad = ctx.createLinearGradient(-4, -7.2, 6, 7.2);
            if (isBroken) {
                bodyGrad.addColorStop(0, "#b91c1c");
                bodyGrad.addColorStop(1, "#7f1d1d");
            } else {
                bodyGrad.addColorStop(0, roleMeta.color);
                bodyGrad.addColorStop(0.55, roleMeta.colorMid);
                bodyGrad.addColorStop(1, roleMeta.colorDark);
            }
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.roundRect
                ? ctx.roundRect(-3.6, -6.8, 12.8, 13.6, 2.2)
                : ctx.rect(-3.6, -6.8, 12.8, 13.6);
            ctx.fill();

            // Industrial black/yellow hazard nose stripe
            ctx.fillStyle = "#111827";
            ctx.fillRect(7.4, -6.2, 1.8, 12.4);
            if (!isBroken) {
                ctx.fillStyle = "#fef08a";
                ctx.fillRect(7.6, -4.6, 1.4, 2.2);
                ctx.fillRect(7.6, 2.4, 1.4, 2.2);
            }

            // Tinted armored cab visor
            ctx.fillStyle = isBroken ? "#ef4444" : "#0f172a";
            ctx.fillRect(2.6, -4.8, 3.5, 9.6);
            ctx.fillStyle = isBroken ? "#fca5a5" : "rgba(186, 230, 253, 0.55)";
            ctx.fillRect(4.8, -4.0, 1.0, 8.0);

            // Rear recessed cargo hopper showing live harvested/hauled resource fill
            ctx.fillStyle = "#090f1d";
            ctx.fillRect(-9.2, -5.2, 4.8, 10.4);
            if (this.hasCargo) {
                const cargoColors = {
                    regolith: "#e2c799",
                    REGOLITH: "#e2c799",
                    ore: "#f59e0b",
                    ILMENITE: "#f59e0b",
                    ice: "#38bdf8",
                    WATER_ICE: "#38bdf8",
                    metal: "#cbd5e1",
                    fuel: "#fb923c",
                };
                const fillH = 9.2 * this.cargoRatio;
                ctx.fillStyle = cargoColors[this.cargo.type] || "#e2e8f0";
                ctx.fillRect(-8.6, 4.6 - fillH, 3.6, fillH);
            } else {
                ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
                ctx.lineWidth = 0.8;
                ctx.strokeRect(-8.6, -4.6, 3.6, 9.2);
            }

            // Subtle matte lunar dust film coating active rover body & visor
            if (!isBroken && this.dust > 0.04) {
                ctx.fillStyle = `rgba(148, 154, 166, ${(this.dust * 0.62).toFixed(3)})`;
                ctx.beginPath();
                ctx.roundRect
                    ? ctx.roundRect(-10, -7.2, 20, 14.4, 3)
                    : ctx.rect(-10, -7.2, 20, 14.4);
                ctx.fill();
            }

            // Top directional status strobe beacon
            const ledBlink = isBroken ? Math.sin(this.animTime * 12) > 0 : true;
            ctx.fillStyle = ledBlink ? STATE_BADGE_COLORS[this.state] : "#450a0a";
            ctx.beginPath();
            ctx.arc(-0.4, 0, 2.1, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();

            // Charging arc ring when docked at Command Depot
            if (this.state === ROBOT_STATES.CHARGING) {
                ctx.strokeStyle = "rgba(96, 165, 250, 0.88)";
                ctx.lineWidth = Math.max(1.2, 2 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, this.radius + 4.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * this.batteryRatio);
                ctx.stroke();
            }

            // Fault exclamation badge when BROKEN
            if (isBroken) {
                const bob = Math.sin(this.animTime * 6) * 1.5;
                ctx.fillStyle = "#f87171";
                ctx.beginPath();
                ctx.arc(x, y - this.radius - 9 + bob, 6, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "#090d16";
                ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("!", x, y - this.radius - 8.5 + bob);
            }

            // Compact battery + state readout when hovered or selected
            if (selected || hovered) {
                const barW = 30;
                const barH = 3.5;
                const bx = x - barW * 0.5;
                const by = y + this.radius + 5.5;
                ctx.fillStyle = "rgba(4, 8, 18, 0.9)";
                ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
                ctx.fillStyle = this.batteryRatio <= 0.25 ? "#f87171" : "#34d399";
                ctx.fillRect(bx, by, barW * this.batteryRatio, barH);

                ctx.font = "600 8.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "top";
                ctx.fillStyle = STATE_BADGE_COLORS[this.state];
                ctx.fillText(`${this.name} ${this.state}`, x, by + barH + 3);
            }

            ctx.restore();
        }

        /**
         * Renders luminous night-time elements (headlamp cones, beacons,
         * visor glows) ABOVE the subtle lunar night shadow wash so robot
         * headings stay crisp and glowing through the dark.
         */
        renderHeadingGlow(ctx, zoom = 1) {
            const isBroken = this.state === ROBOT_STATES.BROKEN;
            const { x, y } = this.position;
            const isMoving =
                this.state === ROBOT_STATES.MOVING_TO_MINE ||
                this.state === ROBOT_STATES.RETURNING;

            // Welding / cleaning arc beam when a Maintenance bot is servicing a target
            if (this.role === ROBOT_ROLES.MAINTENANCE && this.state === ROBOT_STATES.MINING && this.serviceTarget) {
                const isRepair = this.serviceTarget.mode === "REPAIR";
                const flicker = 0.6 + 0.4 * Math.sin(this.animTime * 34);
                ctx.save();
                ctx.strokeStyle = isRepair
                    ? `rgba(56, 189, 248, ${(0.5 * flicker).toFixed(3)})`
                    : `rgba(226, 232, 240, ${(0.42 * flicker).toFixed(3)})`;
                ctx.lineWidth = Math.max(3, 5.5 / zoom);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.serviceTarget.x, this.serviceTarget.y);
                ctx.stroke();

                ctx.strokeStyle = isRepair ? "#e0f2fe" : "#f8fafc";
                ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                ctx.stroke();
                ctx.restore();
            }

            // Crackling GREEN wireless energy arc from Charging Pad / Depot when CHARGING
            if (this.state === ROBOT_STATES.CHARGING && this.activeChargeSource) {
                const sx = this.activeChargeSource.x;
                const sy = this.activeChargeSource.y;
                const dx = x - sx;
                const dy = y - sy;
                const dist = Math.hypot(dx, dy);

                if (dist > 4) {
                    const nx = -dy / dist;
                    const ny = dx / dist;
                    const segments = Math.max(4, Math.min(10, Math.round(dist / 16)));

                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    for (let i = 1; i < segments; i++) {
                        const t = i / segments;
                        const jitter = Math.sin(this.animTime * 34 + i * 2.7 + this.id) * 6;
                        ctx.lineTo(sx + dx * t + nx * jitter, sy + dy * t + ny * jitter);
                    }
                    ctx.lineTo(x, y);
                    ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
                    ctx.lineWidth = Math.max(3, 5.2 / zoom);
                    ctx.stroke();

                    ctx.strokeStyle = "#a7f3d0";
                    ctx.lineWidth = Math.max(1.1, 1.8 / zoom);
                    ctx.stroke();
                    ctx.restore();
                }

                ctx.save();
                ctx.strokeStyle = "rgba(52, 211, 153, 0.92)";
                ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, this.radius + 5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * this.batteryRatio);
                ctx.stroke();
                ctx.restore();
            }

            // Blinking alert badge above frozen depleted/broken bots (visible at night)
            if (isBroken) {
                const flash = Math.sin(this.animTime * 11) > 0;
                ctx.save();
                if (flash) {
                    ctx.fillStyle = "rgba(239, 68, 68, 0.96)";
                    ctx.beginPath();
                    ctx.arc(x, y - this.radius - 10, 6.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillText("!", x, y - this.radius - 9.5);
                }
                if (this.battery <= 0) {
                    ctx.font = "700 8px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "top";
                    ctx.fillStyle = flash ? "#fca5a5" : "#ef4444";
                    ctx.fillText("DEPLETED", x, y + this.radius + 5);
                }
                ctx.restore();
            } else if (this.isLowBattery && this.state !== ROBOT_STATES.CHARGING) {
                const flash = Math.sin(this.animTime * 9) > 0;
                if (flash) {
                    ctx.save();
                    ctx.font = "700 8px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "bottom";
                    ctx.fillStyle = "#fbbf24";
                    ctx.fillText("LOW BAT", x, y - this.radius - 6);
                    ctx.restore();
                }
            }

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(this.heading);

            if (!isBroken) {
                const beamLen = isMoving ? 58 : 34;
                const beamHalfW = isMoving ? 20 : 12;
                const cone = ctx.createLinearGradient(8, 0, beamLen, 0);
                cone.addColorStop(0, "rgba(254, 249, 195, 0.48)");
                cone.addColorStop(0.45, "rgba(250, 204, 21, 0.16)");
                cone.addColorStop(1, "rgba(250, 204, 21, 0)");
                ctx.fillStyle = cone;
                ctx.beginPath();
                ctx.moveTo(8, -4.5);
                ctx.lineTo(beamLen, -beamHalfW);
                ctx.lineTo(beamLen, beamHalfW);
                ctx.lineTo(8, 4.5);
                ctx.closePath();
                ctx.fill();

                ctx.fillStyle = "#fef9c3";
                ctx.beginPath();
                ctx.arc(8.5, -3.5, 1.5, 0, Math.PI * 2);
                ctx.arc(8.5, 3.5, 1.5, 0, Math.PI * 2);
                ctx.fill();
            }

            const ledColor = isBroken
                ? Math.sin(this.animTime * 12) > 0
                    ? "rgba(248, 113, 113, 0.9)"
                    : "rgba(127, 29, 29, 0.25)"
                : STATE_BADGE_COLORS[this.state];
            ctx.fillStyle = ledColor;
            ctx.beginPath();
            ctx.arc(-0.4, 0, 2.3, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        getSnapshot() {
            return {
                id: this.id,
                name: this.name,
                role: this.role,
                state: this.state,
                previousState: this.previousState,
                timeInState: this.timeInState,
                position: { x: this.position.x, y: this.position.y },
                velocity: { x: this.velocity.x, y: this.velocity.y },
                heading: this.heading,
                battery: this.battery,
                maxBattery: this.maxBattery,
                batteryRatio: this.batteryRatio,
                health: this.health,
                maxHealth: this.maxHealth,
                healthRatio: this.healthRatio,
                dust: this.dust,
                effectiveSpeed: this.effectiveSpeed,
                repairedCount: this.repairedCount,
                cleanedCount: this.cleanedCount,
                cargo: { ...this.cargo },
                cargoCapacity: this.cargoCapacity,
                targetNodeId: this.targetNodeId,
                statusReason: this.statusReason,
            };
        }
    }

    window.ROBOT_STATES = ROBOT_STATES;
    window.ROBOT_ROLES = ROBOT_ROLES;
    window.ROBOT_ROLE_CONFIG = ROBOT_ROLE_CONFIG;
    window.ROBOT_TRANSITIONS = ROBOT_TRANSITIONS;
    window.createTireTrackSystem = createTireTrackSystem;
    window.Robot = Robot;
})();
