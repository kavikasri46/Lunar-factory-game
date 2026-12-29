(() => {
    "use strict";

    /**
     * Zero-dependency Web Audio API synthesizer for Lunar Factory:
     * continuous drill hum, placement clicks, brownout alarms, mass-driver
     * launch booms, meteor impact thuds, cleaning puffs, and UI hover ticks.
     */
    function createAudioEngine() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext || null;
        /** @type {AudioContext | null} */
        let ctx = null;
        /** @type {GainNode | null} */
        let masterGain = null;
        /** @type {OscillatorNode | null} */
        let drillOsc = null;
        /** @type {GainNode | null} */
        let drillGain = null;
        /** @type {AudioBuffer | null} */
        let noiseBuffer = null;

        let muted = false;
        let unlocked = false;
        let lastHoverTime = 0;

        function ensureContext() {
            if (!AudioCtx) {
                return null;
            }
            if (!ctx) {
                try {
                    ctx = new AudioCtx();
                    masterGain = ctx.createGain();
                    masterGain.gain.value = muted ? 0 : 0.42;
                    masterGain.connect(ctx.destination);

                    // Precompute 1s white noise buffer for booms & dust puffs
                    const sampleRate = ctx.sampleRate;
                    noiseBuffer = ctx.createBuffer(1, sampleRate, sampleRate);
                    const data = noiseBuffer.getChannelData(0);
                    for (let i = 0; i < data.length; i++) {
                        data[i] = Math.random() * 2 - 1;
                    }

                    // Continuous subtle drill hum oscillator (gain modulated smoothly)
                    drillOsc = ctx.createOscillator();
                    drillOsc.type = "sawtooth";
                    drillOsc.frequency.value = 68;

                    const drillFilter = ctx.createBiquadFilter();
                    drillFilter.type = "lowpass";
                    drillFilter.frequency.value = 190;

                    drillGain = ctx.createGain();
                    drillGain.gain.value = 0;

                    drillOsc.connect(drillFilter);
                    drillFilter.connect(drillGain);
                    drillGain.connect(masterGain);
                    drillOsc.start();
                } catch (_) {
                    return null;
                }
            }

            if (ctx.state === "suspended") {
                ctx.resume().catch(() => {});
            }
            unlocked = ctx.state === "running";
            return ctx;
        }

        function unlock() {
            ensureContext();
        }

        function setMuted(nextMuted) {
            muted = Boolean(nextMuted);
            if (masterGain && ctx) {
                const now = ctx.currentTime;
                masterGain.gain.cancelScheduledValues(now);
                masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, now, 0.03);
            }
            return muted;
        }

        function toggleMute() {
            return setMuted(!muted);
        }

        /**
         * Smoothly modulates the continuous mining drill hum based on active
         * mining rovers (or manual click mining).
         */
        function updateDrillHum(activeDrills, isPaused = false) {
            if (!ctx || !drillGain || !drillOsc) {
                return;
            }
            const now = ctx.currentTime;
            const target = !muted && !isPaused && activeDrills > 0
                ? Math.min(0.11, 0.045 + activeDrills * 0.022)
                : 0;
            drillGain.gain.setTargetAtTime(target, now, 0.09);
            drillOsc.frequency.setTargetAtTime(64 + Math.min(3, activeDrills) * 8, now, 0.12);
        }

        /**
         * Crisp mechanical placement confirmation click (or muted reject buzz).
         */
        function playPlaceClick(success = true) {
            const ac = ensureContext();
            if (!ac || !masterGain || muted) {
                return;
            }
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = success ? "triangle" : "square";

            if (success) {
                osc.frequency.setValueAtTime(520, now);
                osc.frequency.exponentialRampToValueAtTime(220, now + 0.075);
                g.gain.setValueAtTime(0.24, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
                osc.connect(g);
                g.connect(masterGain);
                osc.start(now);
                osc.stop(now + 0.1);
            } else {
                osc.frequency.setValueAtTime(160, now);
                osc.frequency.setValueAtTime(120, now + 0.06);
                g.gain.setValueAtTime(0.12, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
                osc.connect(g);
                g.connect(masterGain);
                osc.start(now);
                osc.stop(now + 0.15);
            }
        }

        /**
         * Two-pulse sci-fi klaxon alarm when grid enters brownout.
         */
        function playBrownoutAlarm() {
            const ac = ensureContext();
            if (!ac || !masterGain || muted) {
                return;
            }
            const now = ac.currentTime;
            for (let i = 0; i < 2; i++) {
                const start = now + i * 0.28;
                const osc = ac.createOscillator();
                const g = ac.createGain();
                osc.type = "sawtooth";
                osc.frequency.setValueAtTime(480, start);
                osc.frequency.linearRampToValueAtTime(280, start + 0.22);

                const filter = ac.createBiquadFilter();
                filter.type = "lowpass";
                filter.frequency.value = 950;

                g.gain.setValueAtTime(0.001, start);
                g.gain.linearRampToValueAtTime(0.18, start + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

                osc.connect(filter);
                filter.connect(g);
                g.connect(masterGain);
                osc.start(start);
                osc.stop(start + 0.25);
            }
        }

        /**
         * Heavy electromagnetic mass-driver launch boom + orbital roar.
         */
        function playLaunchBoom() {
            const ac = ensureContext();
            if (!ac || !masterGain || muted) {
                return;
            }
            const now = ac.currentTime;

            // Sub-bass rail discharge thump
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(145, now);
            osc.frequency.exponentialRampToValueAtTime(28, now + 0.62);
            g.gain.setValueAtTime(0.58, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
            osc.connect(g);
            g.connect(masterGain);
            osc.start(now);
            osc.stop(now + 0.72);

            // Filtered exhaust roar
            if (noiseBuffer) {
                const src = ac.createBufferSource();
                src.buffer = noiseBuffer;
                const filter = ac.createBiquadFilter();
                filter.type = "bandpass";
                filter.frequency.setValueAtTime(920, now);
                filter.frequency.exponentialRampToValueAtTime(180, now + 0.75);
                filter.Q.value = 1.4;

                const ng = ac.createGain();
                ng.gain.setValueAtTime(0.32, now);
                ng.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

                src.connect(filter);
                filter.connect(ng);
                ng.connect(masterGain);
                src.start(now);
                src.stop(now + 0.82);
            }
        }

        /**
         * Punchy thud for micrometeoroid surface impacts.
         */
        function playImpactBoom() {
            const ac = ensureContext();
            if (!ac || !masterGain || muted) {
                return;
            }
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(98, now);
            osc.frequency.exponentialRampToValueAtTime(24, now + 0.35);
            g.gain.setValueAtTime(0.38, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
            osc.connect(g);
            g.connect(masterGain);
            osc.start(now);
            osc.stop(now + 0.4);

            if (noiseBuffer) {
                const src = ac.createBufferSource();
                src.buffer = noiseBuffer;
                const filter = ac.createBiquadFilter();
                filter.type = "lowpass";
                filter.frequency.value = 460;
                const ng = ac.createGain();
                ng.gain.setValueAtTime(0.22, now);
                ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
                src.connect(filter);
                filter.connect(ng);
                ng.connect(masterGain);
                src.start(now);
                src.stop(now + 0.3);
            }
        }

        /**
         * Airy dust-cleaning brush puff.
         */
        function playCleanPuff() {
            const ac = ensureContext();
            if (!ac || !masterGain || muted || !noiseBuffer) {
                return;
            }
            const now = ac.currentTime;
            const src = ac.createBufferSource();
            src.buffer = noiseBuffer;
            const filter = ac.createBiquadFilter();
            filter.type = "highpass";
            filter.frequency.value = 1100;
            const ng = ac.createGain();
            ng.gain.setValueAtTime(0.11, now);
            ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
            src.connect(filter);
            filter.connect(ng);
            ng.connect(masterGain);
            src.start(now);
            src.stop(now + 0.16);
        }

        /**
         * Subtle high-tech UI hover tick (throttled to avoid chatter).
         */
        function playUiHover() {
            if (!ctx || !masterGain || muted || ctx.state !== "running") {
                return;
            }
            const nowMs = performance.now();
            if (nowMs - lastHoverTime < 65) {
                return;
            }
            lastHoverTime = nowMs;

            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(860, now);
            osc.frequency.exponentialRampToValueAtTime(1120, now + 0.025);
            g.gain.setValueAtTime(0.045, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
            osc.connect(g);
            g.connect(masterGain);
            osc.start(now);
            osc.stop(now + 0.035);
        }

        return Object.freeze({
            get isMuted() {
                return muted;
            },
            get isUnlocked() {
                return unlocked;
            },
            get supported() {
                return Boolean(AudioCtx);
            },
            unlock,
            setMuted,
            toggleMute,
            updateDrillHum,
            playPlaceClick,
            playBrownoutAlarm,
            playLaunchBoom,
            playImpactBoom,
            playCleanPuff,
            playUiHover,
        });
    }

    window.createAudioEngine = createAudioEngine;
})();
