(() => {
    "use strict";

    const UNIT_COSTS = Object.freeze({
        HARVESTER: 18,
        HAULER: 15,
        MAINTENANCE: 16,
    });

    const STATE_SHORT = Object.freeze({
        IDLE: "IDLE",
        MOVING_TO_MINE: "MOVE",
        MINING: "WORK",
        RETURNING: "BACK",
        CHARGING: "CHRG",
        BROKEN: "BRKN",
    });

    /**
     * Controller for the collapsible right-side Fleet Control & Automation Panel.
     * Renders live unit counts, manufacturing buttons, resource priority toggles,
     * automation switches, and per-unit battery + health monitors.
     */
    function createFleetPanel(options = {}) {
        const els = {
            panel: document.getElementById("fleet-panel"),
            toggleBtn: document.getElementById("fleet-toggle-btn"),
            body: document.getElementById("fleet-panel-body"),
            countHarv: document.getElementById("fc-harvesters"),
            countHaul: document.getElementById("fc-haulers"),
            countMaint: document.getElementById("fc-maint"),
            countAlert: document.getElementById("fc-alerts"),
            roster: document.getElementById("fleet-roster"),
            btnHarv: document.getElementById("btn-mfg-harvester"),
            btnHaul: document.getElementById("btn-mfg-hauler"),
            btnMaint: document.getElementById("btn-mfg-maint"),
            priorityBtns: Array.from(document.querySelectorAll("[data-priority]")),
            chkAutoRepair: document.getElementById("rule-auto-repair"),
            chkAutoClean: document.getElementById("rule-auto-clean"),
        };

        let collapsed = false;
        let lastRenderKey = "";

        function setCollapsed(next) {
            collapsed = Boolean(next);
            if (els.panel) {
                els.panel.classList.toggle("is-collapsed", collapsed);
            }
            if (els.body) {
                els.body.classList.toggle("hidden", collapsed);
            }
            if (els.toggleBtn) {
                els.toggleBtn.textContent = collapsed ? "Show" : "Hide";
            }
        }

        function toggleCollapsed() {
            setCollapsed(!collapsed);
        }

        function syncVisibility(isPlaying) {
            if (els.panel) {
                els.panel.classList.toggle("hidden", !isPlaying);
            }
        }

        function syncPriorityUI(activePriority) {
            for (let i = 0; i < els.priorityBtns.length; i++) {
                const btn = els.priorityBtns[i];
                btn.classList.toggle(
                    "is-active",
                    btn.getAttribute("data-priority") === activePriority
                );
            }
        }

        function bindEvents(handlers = {}) {
            if (els.toggleBtn) {
                els.toggleBtn.addEventListener("click", () => {
                    toggleCollapsed();
                    els.toggleBtn.blur();
                });
            }

            if (els.btnHarv && handlers.onBuildHarvester) {
                els.btnHarv.addEventListener("click", () => {
                    handlers.onBuildHarvester();
                    els.btnHarv.blur();
                });
            }
            if (els.btnHaul && handlers.onBuildHauler) {
                els.btnHaul.addEventListener("click", () => {
                    handlers.onBuildHauler();
                    els.btnHaul.blur();
                });
            }
            if (els.btnMaint && handlers.onBuildMaintenance) {
                els.btnMaint.addEventListener("click", () => {
                    handlers.onBuildMaintenance();
                    els.btnMaint.blur();
                });
            }

            els.priorityBtns.forEach((btn) => {
                btn.addEventListener("click", () => {
                    const prio = btn.getAttribute("data-priority");
                    if (handlers.onPriorityChange) {
                        handlers.onPriorityChange(prio);
                    }
                    syncPriorityUI(prio);
                    btn.blur();
                });
            });

            if (els.chkAutoRepair && handlers.onRuleChange) {
                els.chkAutoRepair.addEventListener("change", () => {
                    handlers.onRuleChange("autoRepair", Boolean(els.chkAutoRepair.checked));
                });
            }
            if (els.chkAutoClean && handlers.onRuleChange) {
                els.chkAutoClean.addEventListener("change", () => {
                    handlers.onRuleChange("autoClean", Boolean(els.chkAutoClean.checked));
                });
            }

            if (els.roster && handlers.onSelectRobot) {
                els.roster.addEventListener("click", (event) => {
                    const row = event.target.closest("[data-robot-id]");
                    if (!row) {
                        return;
                    }
                    const id = Number(row.getAttribute("data-robot-id"));
                    if (Number.isFinite(id)) {
                        handlers.onSelectRobot(id);
                    }
                });
            }
        }

        function barColor(pct) {
            if (pct <= 25) return "#ef4444";
            if (pct <= 55) return "#f59e0b";
            return "#34d399";
        }

        function update(robots, inventory, selectedRobotId, rules) {
            if (!els.panel || els.panel.classList.contains("hidden")) {
                return;
            }

            let harv = 0;
            let haul = 0;
            let maint = 0;
            let alerts = 0;

            for (let i = 0; i < robots.length; i++) {
                const r = robots[i];
                if (r.role === "HARVESTER") harv++;
                else if (r.role === "HAULER") haul++;
                else if (r.role === "MAINTENANCE") maint++;
                if (r.state === "BROKEN" || r.isLowBattery || r.healthRatio < 0.6) {
                    alerts++;
                }
            }

            if (els.countHarv) els.countHarv.textContent = String(harv);
            if (els.countHaul) els.countHaul.textContent = String(haul);
            if (els.countMaint) els.countMaint.textContent = String(maint);
            if (els.countAlert) {
                els.countAlert.textContent = String(alerts);
                els.countAlert.classList.toggle("is-alert", alerts > 0);
            }

            const metal = inventory ? inventory.get("metal") : 0;
            if (els.btnHarv) els.btnHarv.disabled = metal < UNIT_COSTS.HARVESTER;
            if (els.btnHaul) els.btnHaul.disabled = metal < UNIT_COSTS.HAULER;
            if (els.btnMaint) els.btnMaint.disabled = metal < UNIT_COSTS.MAINTENANCE;

            if (rules) {
                syncPriorityUI(rules.resourcePriority);
                if (els.chkAutoRepair) els.chkAutoRepair.checked = Boolean(rules.autoRepair);
                if (els.chkAutoClean) els.chkAutoClean.checked = Boolean(rules.autoClean);
            }

            if (collapsed || !els.roster) {
                return;
            }

            // Build lightweight render key so DOM updates stay cheap
            let key = `${selectedRobotId}|`;
            for (let i = 0; i < robots.length; i++) {
                const r = robots[i];
                key += `${r.id}:${r.state}:${Math.round(r.batteryRatio * 100)}:${Math.round(r.healthRatio * 100)}|`;
            }
            if (key === lastRenderKey) {
                return;
            }
            lastRenderKey = key;

            const parts = [];
            for (let i = 0; i < robots.length; i++) {
                const r = robots[i];
                const bat = Math.round(r.batteryRatio * 100);
                const hp = Math.round(r.healthRatio * 100);
                const roleColor = r.roleConfig ? r.roleConfig.color : "#94a3b8";
                const isSelected = r.id === selectedRobotId;
                const isBroken = r.state === "BROKEN";
                const st = STATE_SHORT[r.state] || r.state;

                parts.push(
                    `<button type="button" class="unit-row${isSelected ? " is-selected" : ""}${isBroken ? " is-broken" : ""}" data-robot-id="${r.id}">` +
                        `<span class="unit-top">` +
                            `<span class="unit-name"><span class="unit-dot" style="background:${roleColor}"></span>${r.name}</span>` +
                            `<span class="unit-state">${st}</span>` +
                        `</span>` +
                        `<span class="unit-meters">` +
                            `<span class="unit-meter"><span class="unit-meter-lbl">B</span><span class="unit-track"><span class="unit-fill" style="width:${bat}%;background:${barColor(bat)}"></span></span><span class="unit-pct">${bat}</span></span>` +
                            `<span class="unit-meter"><span class="unit-meter-lbl">H</span><span class="unit-track"><span class="unit-fill" style="width:${hp}%;background:${hp <= 40 ? "#ef4444" : "#38bdf8"}"></span></span><span class="unit-pct">${hp}</span></span>` +
                        `</span>` +
                    `</button>`
                );
            }
            els.roster.innerHTML = parts.join("");
        }

        if (options.startCollapsed) {
            setCollapsed(true);
        }

        return Object.freeze({
            get collapsed() {
                return collapsed;
            },
            setCollapsed,
            toggleCollapsed,
            syncVisibility,
            syncPriorityUI,
            bindEvents,
            update,
        });
    }

    window.FLEET_UNIT_COSTS = UNIT_COSTS;
    window.createFleetPanel = createFleetPanel;
})();
