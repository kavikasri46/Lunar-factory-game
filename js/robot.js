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
        MINER: "MINER",
        SCOUT: "SCOUT",
        HAULER: "HAULER",
    });

    const ROBOT_ROLE_CONFIG = Object.freeze({
        [ROBOT_ROLES.MINER]: Object.freeze({
            label: "Miner",
            color: "#f59e0b",
            rgb: "245, 158, 11",
            speed: 86,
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
            rgb: "56, 189, 248",
            speed: 132,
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
            rgb: "167, 139, 250",
            speed: 74,
            maxBattery: 120,
            cargoCapacity: 60,
            mineRate: 11,
            moveDrainRate: 2.4,
            mineDrainRate: 2.2,
            chargeRate: 28,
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
        [ROBOT_STATES.MINING]: "#f59e0b",
        [ROBOT_STATES.RETURNING]: "#34d399",
        [ROBOT_STATES.CHARGING]: "#60a5fa",
        [ROBOT_STATES.BROKEN]: "#f87171",
    });

    let nextRobotId = 1;

    /**
     * Modular autonomous lunar robot with physics state (position, velocity,
     * heading), battery, cargo capacity, role configuration, and a validated
     * 6-state finite state machine.
     */
    class Robot {
        /**
         * @param {{
         *   id?: number,
         *   name?: string,
         *   role?: string,
         *   x?: number,
         *   y?: number,
         *   heading?: number,
         *   battery?: number,
         *   maxBattery?: number,
         *   cargoCapacity?: number,
         *   speed?: number,
         *   mineRate?: number,
         *   lowBatteryThreshold?: number,
         *   autoDispatch?: boolean,
         *   preferredResource?: string | null,
         *   onStateChange?: Function,
         * }} [options]
         */
        constructor(options = {}) {
            const role = Object.prototype.hasOwnProperty.call(ROBOT_ROLE_CONFIG, options.role)
                ? options.role
                : ROBOT_ROLES.MINER;
            const roleDefaults = ROBOT_ROLE_CONFIG[role];

            this.id = options.id !== undefined ? options.id : nextRobotId++;
            this.name = options.name || `${roleDefaults.label.slice(0, 2).toUpperCase()}-${String(this.id).padStart(2, "0")}`;
            this.role = role;

            // Kinematics
            this.position = {
                x: Number.isFinite(options.x) ? options.x : 0,
                y: Number.isFinite(options.y) ? options.y : 0,
            };
            this.velocity = { x: 0, y: 0 };
            this.heading = Number.isFinite(options.heading) ? options.heading : 0;
            this.radius = options.radius || 11;

            // Power / battery
            this.maxBattery = Number.isFinite(options.maxBattery) ? options.maxBattery : roleDefaults.maxBattery;
            this.battery = Number.isFinite(options.battery)
                ? Math.min(this.maxBattery, Math.max(0, options.battery))
                : this.maxBattery;
            this.lowBatteryThreshold =
                Number.isFinite(options.lowBatteryThreshold) ? options.lowBatteryThreshold : 0.22;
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

            // Task targeting
            this.targetNodeId = null;
            this.targetPos = null;
            this.activeMiningNodeId = null;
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

            // Clean up active mining visual when leaving MINING state
            if (this.state === ROBOT_STATES.MINING && this.activeMiningNodeId !== null) {
                if (resources && typeof resources.setMiningActive === "function") {
                    resources.setMiningActive(this.activeMiningNodeId, false);
                }
                this.activeMiningNodeId = null;
            }

            const prev = this.state;
            this.previousState = prev;
            this.state = nextState;
            this.timeInState = 0;
            this.statusReason = reason || nextState;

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

        assignNode(node, terrain, resources = null) {
            if (!node || node.depleted || this.state === ROBOT_STATES.BROKEN) {
                return false;
            }
            const rect = terrain.tileToWorld(node.col, node.row);
            this.targetNodeId = node.id;
            this.targetPos = {
                x: rect.x + rect.size * 0.5,
                y: rect.y + rect.size * 0.5,
            };
            return this.setState(ROBOT_STATES.MOVING_TO_MINE, `En route to ${node.type}`, resources);
        }

        commandReturn(depot, reason = "Returning to depot", resources = null) {
            if (this.state === ROBOT_STATES.BROKEN) {
                return false;
            }
            this.targetNodeId = null;
            this.targetPos = depot ? { x: depot.x, y: depot.y } : null;
            return this.setState(ROBOT_STATES.RETURNING, reason, resources);
        }

        breakDown(reason = "Mechanical fault", resources = null) {
            return this.setState(ROBOT_STATES.BROKEN, reason, resources);
        }

        repair(batteryRestoreRatio = 0.35, resources = null) {
            if (this.state !== ROBOT_STATES.BROKEN) {
                return false;
            }
            if (batteryRestoreRatio > 0) {
                this.battery = Math.max(this.battery, this.maxBattery * Math.min(1, batteryRestoreRatio));
            }
            return this.setState(ROBOT_STATES.IDLE, "Repaired", resources);
        }

        unloadIntoDepot(depot, inventory) {
            if (!this.hasCargo || !depot || !inventory) {
                return 0;
            }
            const amount = this.cargo.amount;
            const type = this.cargo.type;
            if (depot.deposit(type, amount, inventory)) {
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

        steerToward(targetX, targetY, dt, terrain) {
            const dx = targetX - this.position.x;
            const dy = targetY - this.position.y;
            const dist = Math.hypot(dx, dy);

            if (dist < 1e-3) {
                this.velocity.x = 0;
                this.velocity.y = 0;
                return 0;
            }

            const moveDist = Math.min(dist, this.speed * dt);
            const nx = dx / dist;
            const ny = dy / dist;

            this.velocity.x = nx * this.speed;
            this.velocity.y = ny * this.speed;
            this.heading = Math.atan2(ny, nx);

            this.position.x += nx * moveDist;
            this.position.y += ny * moveDist;

            // Keep robot safely within world bounds
            if (terrain) {
                const pad = this.radius + 2;
                this.position.x = Math.min(terrain.worldWidth - pad, Math.max(pad, this.position.x));
                this.position.y = Math.min(terrain.worldHeight - pad, Math.max(pad, this.position.y));
            }

            return dist - moveDist;
        }

        pickNearestNode(resources, terrain) {
            if (!resources || !terrain) {
                return null;
            }
            let bestNode = null;
            let bestScore = Infinity;

            for (let i = 0; i < resources.nodes.length; i++) {
                const node = resources.nodes[i];
                if (node.depleted) {
                    continue;
                }
                const rect = terrain.tileToWorld(node.col, node.row);
                const nx = rect.x + rect.size * 0.5;
                const ny = rect.y + rect.size * 0.5;
                let score = Math.hypot(nx - this.position.x, ny - this.position.y);

                // Prefer assigned resource specialization when available
                if (this.preferredResource && node.type === this.preferredResource) {
                    score *= 0.52;
                }
                if (score < bestScore) {
                    bestScore = score;
                    bestNode = node;
                }
            }
            return bestNode;
        }

        update(dt, context = {}) {
            const { terrain, resources, depot, inventory } = context;
            this.animTime += dt;
            this.timeInState += dt;

            switch (this.state) {
                case ROBOT_STATES.IDLE: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;

                    if (depot && depot.isInUnloadZone(this.position.x, this.position.y)) {
                        if (this.hasCargo) {
                            this.unloadIntoDepot(depot, inventory);
                        }
                        if (this.batteryRatio < 0.99) {
                            this.setState(ROBOT_STATES.CHARGING, "Recharging at depot", resources);
                            break;
                        }
                    }

                    if (this.hasCargo && depot) {
                        this.commandReturn(depot, "Delivering cargo", resources);
                        break;
                    }

                    if (this.isLowBattery && depot) {
                        this.commandReturn(depot, "Low battery", resources);
                        break;
                    }

                    if (this.autoDispatch && !this.isCargoFull && resources && terrain) {
                        const target = this.pickNearestNode(resources, terrain);
                        if (target) {
                            this.assignNode(target, terrain, resources);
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
                            this.commandReturn(depot, "Deposit depleted", resources);
                        } else {
                            this.targetNodeId = null;
                            this.targetPos = null;
                            this.setState(ROBOT_STATES.IDLE, "Deposit depleted", resources);
                        }
                        break;
                    }

                    if (this.isLowBattery && depot) {
                        this.commandReturn(depot, "Low battery", resources);
                        break;
                    }

                    const rect = terrain.tileToWorld(node.col, node.row);
                    const tx = rect.x + rect.size * 0.5;
                    const ty = rect.y + rect.size * 0.5;
                    this.targetPos = { x: tx, y: ty };

                    const remainingDist = this.steerToward(tx, ty, dt, terrain);
                    if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                        break;
                    }

                    if (remainingDist <= terrain.worldTileSize * 0.38) {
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
                            this.commandReturn(depot, "Deposit depleted", resources);
                        } else {
                            this.setState(ROBOT_STATES.IDLE, "Deposit depleted", resources);
                        }
                        break;
                    }

                    // Keep robot oriented toward node while mining
                    const rect = terrain.tileToWorld(node.col, node.row);
                    this.heading = Math.atan2(
                        rect.y + rect.size * 0.5 - this.position.y,
                        rect.x + rect.size * 0.5 - this.position.x
                    );

                    // Prevent mixing incompatible cargo types mid-run
                    if (this.cargo.type && this.cargo.type !== node.type && this.hasCargo) {
                        this.commandReturn(depot, "Switching cargo type", resources);
                        break;
                    }

                    if (this.drainBattery(this.mineDrainRate * dt, resources)) {
                        break;
                    }

                    const space = Math.max(0, this.cargoCapacity - this.cargo.amount);
                    if (space <= 0.001) {
                        this.commandReturn(depot, "Cargo full", resources);
                        break;
                    }

                    resources.setMiningActive(node.id, true);
                    this.activeMiningNodeId = node.id;
                    const result = resources.mineNode(node, Math.min(this.mineRate * dt, space));
                    if (result.extracted > 0) {
                        this.cargo.type = result.type;
                        this.cargo.amount += result.extracted;
                    }

                    if (this.isCargoFull) {
                        this.commandReturn(depot, "Cargo full", resources);
                    } else if (result.depleted) {
                        this.commandReturn(depot, "Deposit depleted", resources);
                    } else if (this.isLowBattery) {
                        this.commandReturn(depot, "Low battery", resources);
                    }
                    break;
                }

                case ROBOT_STATES.RETURNING: {
                    if (!depot) {
                        this.setState(ROBOT_STATES.IDLE, "No depot", resources);
                        break;
                    }

                    const remainingDist = this.steerToward(depot.x, depot.y, dt, terrain);
                    if (this.drainBattery(this.moveDrainRate * dt, resources)) {
                        break;
                    }

                    if (depot.isInUnloadZone(this.position.x, this.position.y) || remainingDist <= depot.unloadRadius * 0.88) {
                        this.unloadIntoDepot(depot, inventory);
                        if (this.batteryRatio < 0.99) {
                            this.setState(ROBOT_STATES.CHARGING, "Charging at depot", resources);
                        } else {
                            this.setState(ROBOT_STATES.IDLE, "Unloaded", resources);
                        }
                    }
                    break;
                }

                case ROBOT_STATES.CHARGING: {
                    this.velocity.x = 0;
                    this.velocity.y = 0;
                    this.battery = Math.min(this.maxBattery, this.battery + this.chargeRate * dt);
                    if (this.battery >= this.maxBattery - 0.001) {
                        this.battery = this.maxBattery;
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

        containsPoint(worldX, worldY, hitPadding = 4) {
            return Math.hypot(worldX - this.position.x, worldY - this.position.y) <= this.radius + hitPadding;
        }

        render(ctx, options = {}) {
            const zoom = options.zoom || 1;
            const selected = Boolean(options.selected);
            const hovered = Boolean(options.hovered);
            const resources = options.resources || null;
            const roleMeta = this.roleConfig;
            const { x, y } = this.position;

            ctx.save();

            // Active mining laser beam to target resource node
            if (this.state === ROBOT_STATES.MINING && this.targetPos) {
                const flicker = 0.6 + 0.4 * Math.sin(this.animTime * 28);
                ctx.strokeStyle = `rgba(245, 158, 11, ${(0.35 * flicker).toFixed(3)})`;
                ctx.lineWidth = Math.max(3, 5 / zoom);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.targetPos.x, this.targetPos.y);
                ctx.stroke();

                ctx.strokeStyle = `rgba(254, 243, 199, ${(0.85 * flicker).toFixed(3)})`;
                ctx.lineWidth = Math.max(1, 1.4 / zoom);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(this.targetPos.x, this.targetPos.y);
                ctx.stroke();
            }

            // Selection / hover ring
            if (selected || hovered) {
                ctx.strokeStyle = selected
                    ? "rgba(253, 230, 138, 0.92)"
                    : `rgba(${roleMeta.rgb}, 0.72)`;
                ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, this.radius + 6, 0, Math.PI * 2);
                ctx.stroke();
            }

            // Contact shadow matching NW sun direction
            ctx.fillStyle = "rgba(4, 8, 16, 0.52)";
            ctx.beginPath();
            ctx.ellipse(x + 3, y + 3.5, this.radius * 1.05, this.radius * 0.85, this.heading, 0, Math.PI * 2);
            ctx.fill();

            // Draw rotated rover body
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(this.heading);

            // Subtle headlamp cone while moving
            if (this.state === ROBOT_STATES.MOVING_TO_MINE || this.state === ROBOT_STATES.RETURNING) {
                const cone = ctx.createLinearGradient(6, 0, 28, 0);
                cone.addColorStop(0, "rgba(224, 242, 254, 0.28)");
                cone.addColorStop(1, "rgba(224, 242, 254, 0)");
                ctx.fillStyle = cone;
                ctx.beginPath();
                ctx.moveTo(6, -3);
                ctx.lineTo(28, -10);
                ctx.lineTo(28, 10);
                ctx.lineTo(6, 3);
                ctx.closePath();
                ctx.fill();
            }

            // 6 rugged lunar wheels
            ctx.fillStyle = "#0f172a";
            const wheelPositions = [-6.5, 0, 6.5];
            for (let i = 0; i < wheelPositions.length; i++) {
                ctx.fillRect(wheelPositions[i] - 2.3, -9.8, 4.6, 3);
                ctx.fillRect(wheelPositions[i] - 2.3, 6.8, 4.6, 3);
            }

            // Chassis body
            ctx.fillStyle = this.state === ROBOT_STATES.BROKEN ? "#451a1a" : "#1e293b";
            ctx.strokeStyle = this.state === ROBOT_STATES.BROKEN ? "#f87171" : roleMeta.color;
            ctx.lineWidth = Math.max(1, 1.4 / zoom);
            ctx.beginPath();
            ctx.roundRect
                ? ctx.roundRect(-9.5, -7.2, 19, 14.4, 3.5)
                : ctx.rect(-9.5, -7.2, 19, 14.4);
            ctx.fill();
            ctx.stroke();

            // Front visor cockpit strip
            ctx.fillStyle = this.state === ROBOT_STATES.BROKEN ? "#ef4444" : "#bae6fd";
            ctx.fillRect(5, -4.5, 3, 9);

            // Role-colored shoulder armor
            ctx.fillStyle = this.state === ROBOT_STATES.BROKEN ? "#7f1d1d" : roleMeta.color;
            ctx.fillRect(-2, -5.5, 5, 11);

            // Cargo bay fill indicator on rear deck
            ctx.fillStyle = "#0b1120";
            ctx.fillRect(-8, -4.6, 4.5, 9.2);
            if (this.hasCargo && resources) {
                const cargoMeta = resources.getMeta(this.cargo.type);
                const fillH = 8.4 * this.cargoRatio;
                ctx.fillStyle = cargoMeta ? cargoMeta.color : "#e2e8f0";
                ctx.fillRect(-7.6, 4.2 - fillH, 3.7, fillH);
            }

            // Micro state LED
            const ledBlink = this.state === ROBOT_STATES.BROKEN
                ? Math.sin(this.animTime * 12) > 0
                : true;
            ctx.fillStyle = ledBlink ? STATE_BADGE_COLORS[this.state] : "#450a0a";
            ctx.beginPath();
            ctx.arc(1, 0, 1.8, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();

            // Charging arc ring
            if (this.state === ROBOT_STATES.CHARGING) {
                ctx.strokeStyle = "rgba(96, 165, 250, 0.85)";
                ctx.lineWidth = Math.max(1.2, 2 / zoom);
                ctx.beginPath();
                ctx.arc(x, y, this.radius + 4, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * this.batteryRatio);
                ctx.stroke();
            }

            // Broken fault exclamation badge
            if (this.state === ROBOT_STATES.BROKEN) {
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

            // Compact battery + state bar when selected or hovered
            if (selected || hovered) {
                const barW = 28;
                const barH = 3.5;
                const bx = x - barW * 0.5;
                const by = y + this.radius + 5;
                ctx.fillStyle = "rgba(4, 8, 18, 0.88)";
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
    window.Robot = Robot;
})();
