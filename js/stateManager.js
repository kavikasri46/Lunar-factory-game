(() => {
    "use strict";

    const GAME_STATES = Object.freeze({
        TITLE: "TITLE",
        PLAYING: "PLAYING",
        PAUSED: "PAUSED",
        GAMEOVER: "GAMEOVER",
    });

    const VALID_TRANSITIONS = Object.freeze({
        [GAME_STATES.TITLE]: Object.freeze([GAME_STATES.PLAYING]),
        [GAME_STATES.PLAYING]: Object.freeze([
            GAME_STATES.PAUSED,
            GAME_STATES.GAMEOVER,
            GAME_STATES.TITLE,
        ]),
        [GAME_STATES.PAUSED]: Object.freeze([
            GAME_STATES.PLAYING,
            GAME_STATES.TITLE,
        ]),
        [GAME_STATES.GAMEOVER]: Object.freeze([
            GAME_STATES.PLAYING,
            GAME_STATES.TITLE,
        ]),
    });

    /**
     * Creates a validated finite state manager for TITLE, PLAYING, PAUSED, and
     * GAMEOVER transitions with per-state lifecycle hooks and subscribers.
     *
     * @param {string} [initialState]
     */
    function createStateManager(initialState = GAME_STATES.TITLE) {
        if (!Object.prototype.hasOwnProperty.call(VALID_TRANSITIONS, initialState)) {
            throw new Error(`Invalid initial state: "${initialState}"`);
        }

        let currentState = initialState;
        let previousState = null;
        let timeInState = 0;

        /** @type {Map<string, { onEnter?: Function, onExit?: Function, update?: Function, render?: Function }>} */
        const handlers = new Map();
        /** @type {Set<Function>} */
        const listeners = new Set();

        function isKnownState(state) {
            return Object.prototype.hasOwnProperty.call(VALID_TRANSITIONS, state);
        }

        function canTransition(nextState) {
            if (!isKnownState(nextState) || nextState === currentState) {
                return false;
            }
            return VALID_TRANSITIONS[currentState].includes(nextState);
        }

        function registerHandler(state, handler) {
            if (!isKnownState(state)) {
                throw new Error(`Cannot register handler for unknown state: "${state}"`);
            }
            handlers.set(state, handler || {});
            return () => handlers.delete(state);
        }

        function subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }

        function notify(next, prev, context) {
            listeners.forEach((listener) => {
                listener(next, prev, context);
            });
        }

        /**
         * Transitions to `nextState` if allowed by VALID_TRANSITIONS.
         * Returns true when a transition occurred, false otherwise.
         *
         * @param {string} nextState
         * @param {Record<string, unknown>} [context]
         */
        function transition(nextState, context = {}) {
            if (!isKnownState(nextState)) {
                console.warn(`StateManager: unknown target state "${nextState}".`);
                return false;
            }

            if (nextState === currentState) {
                return false;
            }

            if (!canTransition(nextState)) {
                console.warn(
                    `StateManager: blocked invalid transition "${currentState}" -> "${nextState}".`
                );
                return false;
            }

            const prev = currentState;
            const prevHandler = handlers.get(prev);
            const nextHandler = handlers.get(nextState);

            if (prevHandler && typeof prevHandler.onExit === "function") {
                prevHandler.onExit(nextState, context);
            }

            previousState = prev;
            currentState = nextState;
            timeInState = 0;

            if (nextHandler && typeof nextHandler.onEnter === "function") {
                nextHandler.onEnter(prev, context);
            }

            notify(currentState, previousState, context);
            return true;
        }

        function update(dt) {
            timeInState += dt;
            const handler = handlers.get(currentState);
            if (handler && typeof handler.update === "function") {
                handler.update(dt, timeInState);
            }
        }

        function render(ctx, viewport) {
            const handler = handlers.get(currentState);
            if (handler && typeof handler.render === "function") {
                handler.render(ctx, viewport, timeInState);
            }
        }

        return Object.freeze({
            get current() {
                return currentState;
            },
            get previous() {
                return previousState;
            },
            get timeInState() {
                return timeInState;
            },
            canTransition,
            transition,
            registerHandler,
            subscribe,
            update,
            render,
        });
    }

    window.GAME_STATES = GAME_STATES;
    window.VALID_TRANSITIONS = VALID_TRANSITIONS;
    window.createStateManager = createStateManager;
})();
