/**
 * Client-side readiness gate for transient audio one-shots and transient canvas effects.
 *
 * Prevents two buildup hazards in Foundry VTT / Chromium:
 * 1. Audio buildup while `game.audio.locked` is true (Foundry `Sound#load` suspends every
 *    one-shot indefinitely until first gesture, and suspended `AudioContext` instances stack
 *    scheduled source nodes at `currentTime === 0`).
 * 2. Visual buildup while `document.hidden` is true (`requestAnimationFrame` and `PIXI.Ticker`
 *    pause in background tabs while socket events keep arriving).
 */
export class SensoryGate {
    /**
     * True when Foundry's Web Audio contexts are awaiting the user's first gesture.
     * @param {object} [gameObj=globalThis.game]
     * @returns {boolean}
     */
    static isAudioLocked(gameObj = globalThis.game) {
        return Boolean(gameObj?.audio?.locked);
    }

    /**
     * True when the browser tab or Electron window is hidden/minimized (`requestAnimationFrame` paused).
     * @param {Document} [docObj=globalThis.document]
     * @returns {boolean}
     */
    static isDocumentHidden(docObj = globalThis.document) {
        return Boolean(docObj && docObj.hidden === true);
    }

    /**
     * True when a transient, non-looping sound effect should play locally right now.
     * Audio remains allowed while alt-tabbed by default (players often view external sheets while listening),
     * unless the client has not unlocked Web Audio yet or globalMute is active.
     *
     * @param {object} [options]
     * @param {object} [options.gameObj=globalThis.game]
     * @param {boolean} [options.allowWhileHidden=true]
     * @param {Document} [options.docObj=globalThis.document]
     * @returns {boolean}
     */
    static canPlayTransientAudio({
        gameObj = globalThis.game,
        allowWhileHidden = true,
        docObj = globalThis.document
    } = {}) {
        if (this.isAudioLocked(gameObj)) return false;
        if (Boolean(gameObj?.audio?.globalMute)) return false;
        if (!allowWhileHidden && this.isDocumentHidden(docObj)) return false;
        return true;
    }

    /**
     * Returns an active, running `AudioContext` without ever instantiating a suspended fallback
     * context while `game.audio.locked` is true.
     *
     * If a context exists in `"suspended"` state, triggers a non-blocking `.resume()` and returns `null`
     * so callers never stack one-shot `AudioScheduledSourceNode` voices at `currentTime === 0`.
     *
     * @param {"music"|"environment"|"interface"|"context"} [channel="environment"]
     * @param {object} [options]
     * @param {object} [options.gameObj=globalThis.game]
     * @param {AudioContext|null} [options.fallbackContext=null]
     * @returns {AudioContext|null}
     */
    static getRunningAudioContext(channel = "environment", {
        gameObj = globalThis.game,
        fallbackContext = null
    } = {}) {
        if (this.isAudioLocked(gameObj)) return null;

        const audio = gameObj?.audio;
        const candidate = audio?.[channel]
            ?? audio?.context
            ?? fallbackContext
            ?? null;

        if (!candidate) return null;
        if (candidate.state === "closed") return null;
        if (candidate.state === "suspended") {
            try {
                candidate.resume?.().catch?.(() => {});
            } catch {
                // Ignore gesture-gated resume rejections.
            }
            return null;
        }
        if (candidate.state && candidate.state !== "running") return null;
        return candidate;
    }

    /**
     * True when a transient canvas/DOM visual effect should allocate and animate on this client.
     *
     * @param {object} [options]
     * @param {string|null} [options.sceneId=null]
     * @param {object} [options.canvasObj=globalThis.canvas]
     * @param {Document} [options.docObj=globalThis.document]
     * @returns {boolean}
     */
    static canRenderTransientFx({
        sceneId = null,
        canvasObj = globalThis.canvas,
        docObj = globalThis.document
    } = {}) {
        if (this.isDocumentHidden(docObj)) return false;
        if (!canvasObj || canvasObj.ready === false) return false;
        if (sceneId && canvasObj.scene?.id && canvasObj.scene.id !== sceneId) return false;
        return true;
    }

    /**
     * Play a sound through Foundry's `AudioHelper.play`, dropping local playback of transient
     * one-shots (`loop !== true`) when `game.audio.locked` is true so they never queue in `Sound#load`.
     *
     * Preserves socket broadcasts to other unlocked clients when `socketOptions` is truthy, avoiding
     * Foundry core's `autoplay: false` trap (which would otherwise suppress playback on recipients too).
     *
     * @param {object} data
     * @param {boolean|{recipients?: string[]}} [socketOptions=false]
     * @param {object} [env]
     * @param {object} [env.gameObj=globalThis.game]
     * @param {object} [env.foundryNs=globalThis.foundry]
     * @returns {Promise<object|null>}
     */
    static async playOneShotAudio(data, socketOptions = false, {
        gameObj = globalThis.game,
        foundryNs = globalThis.foundry
    } = {}) {
        if (!data?.src) return null;
        const helper = foundryNs?.audio?.AudioHelper ?? globalThis.AudioHelper;
        const isLoop = Boolean(data.loop);

        // Persistent loops may legitimately wait on `game.audio.unlock`.
        if (isLoop) {
            if (!helper?.play) return null;
            return (await helper.play(data, socketOptions)) ?? null;
        }

        const push = Boolean(socketOptions && socketOptions !== false);
        if (this.isAudioLocked(gameObj)) {
            if (push && typeof gameObj?.socket?.emit === "function") {
                const audioData = {
                    src: data.src,
                    volume: data.volume ?? 1.0,
                    loop: false,
                    channel: data.channel ?? "interface"
                };
                const normalizedOpts = (typeof socketOptions === "object" && socketOptions !== null)
                    ? socketOptions
                    : {};
                gameObj.socket.emit("playAudio", audioData, normalizedOpts);
            }
            return null;
        }

        if (!helper?.play) return null;
        return (await helper.play(data, socketOptions)) ?? null;
    }
}
