/**
 * ViewportArbitrator: Priority pan arbitration, expiring camera locks, named
 * transform channels, multi-client shake broadcast, and client comfort gates.
 *
 * Mixed onto `ViewportService` so `game.ionrift.library.viewport` remains a single
 * stateless Kernel bus while keeping each source file focused and compact.
 */

const LIBRARY_MODULE_ID = "ionrift-library";
const SOCKET_CHANNEL = `module.${LIBRARY_MODULE_ID}`;
const MSG_SHAKE = "viewport:shake";
const MSG_AOE_SHAKE = "viewport:aoeShake";

export const CAMERA_PRIORITY = Object.freeze({
    AMBIENT: 10,
    ARRIVAL: 20,
    COMBAT_TURN: 40,
    ATTENTION: 60,
    HAZARD: 80,
    CUTSCENE: 100
});

export const CAMERA_COMFORT = Object.freeze({
    FULL: "full",
    REDUCED: "reduced",
    STATIC: "static"
});

let _lockSeq = 0;
let _panSeq = 0;

function nowMs() {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export const viewportArbitratorMethods = {
    PRIORITY: CAMERA_PRIORITY,
    COMFORT: CAMERA_COMFORT,

    _activeLock: null,
    _inFlightPan: null,
    _socketBound: null,

    // ── Client Motion & Flash Comfort Gate ──────────────────────

    /**
     * Return the active client motion comfort tier ("full" | "reduced" | "static").
     * @returns {"full"|"reduced"|"static"}
     */
    getMotionComfort() {
        try {
            const raw = globalThis.game?.settings?.get?.(LIBRARY_MODULE_ID, "cameraMotionComfort");
            if (raw === CAMERA_COMFORT.REDUCED || raw === CAMERA_COMFORT.STATIC) {
                return raw;
            }
        } catch {
            // Setting not registered yet during early boot or isolated unit tests
        }
        return CAMERA_COMFORT.FULL;
    },

    /**
     * Persist the client motion comfort tier and clear active drift/shake if restricted.
     * @param {"full"|"reduced"|"static"} mode
     */
    async setMotionComfort(mode) {
        const normalized = (mode === CAMERA_COMFORT.REDUCED || mode === CAMERA_COMFORT.STATIC)
            ? mode
            : CAMERA_COMFORT.FULL;
        if (globalThis.game?.settings?.set) {
            await globalThis.game.settings.set(LIBRARY_MODULE_ID, "cameraMotionComfort", normalized);
        }
        if (normalized !== CAMERA_COMFORT.FULL) {
            this.resetTransform();
        }
        return normalized;
    },

    /**
     * Return whether peripheral vignette flashes are permitted on this client.
     * @returns {boolean}
     */
    isFlashAllowed() {
        try {
            const raw = globalThis.game?.settings?.get?.(LIBRARY_MODULE_ID, "cameraFlashComfort");
            if (typeof raw === "boolean") return raw;
        } catch {
            // Default to true when setting is unregistered
        }
        return true;
    },

    /**
     * Persist client flash comfort preference and clear active vignette if disabled.
     * @param {boolean} allowed
     */
    async setFlashAllowed(allowed) {
        const next = Boolean(allowed);
        if (globalThis.game?.settings?.set) {
            await globalThis.game.settings.set(LIBRARY_MODULE_ID, "cameraFlashComfort", next);
        }
        if (!next) {
            this.resetVignette();
        }
        return next;
    },

    isDriftAllowed() {
        return this.getMotionComfort() === CAMERA_COMFORT.FULL;
    },

    isShakeAllowed() {
        return this.getMotionComfort() === CAMERA_COMFORT.FULL;
    },

    isAutoPanAllowed(priority = CAMERA_PRIORITY.COMBAT_TURN) {
        if (Number(priority) >= CAMERA_PRIORITY.ATTENTION) return true;
        return this.getMotionComfort() !== CAMERA_COMFORT.STATIC;
    },

    // ── Named Additive Transform Channels ───────────────────────

    /**
     * Set or update a named `#board` transform channel so multiple modules can layer
     * continuous camera motion without overwriting `drift` or `sway`.
     *
     * @param {string} channelId
     * @param {{ x?: number, y?: number, rotation?: number, scale?: number }} [offsets]
     * @returns {boolean}
     */
    setChannel(channelId, { x = 0, y = 0, rotation = 0, scale = 1 } = {}) {
        if (!channelId || typeof channelId !== "string") return false;
        if (!this.isDriftAllowed()) {
            this.clearChannel(channelId);
            return false;
        }

        const nx = Number.isFinite(x) ? x : 0;
        const ny = Number.isFinite(y) ? y : 0;
        const nr = Number.isFinite(rotation) ? rotation : 0;
        const ns = Number.isFinite(scale) && scale > 0.5 ? scale : 1;
        const active = Math.abs(nx) >= 0.001
            || Math.abs(ny) >= 0.001
            || Math.abs(nr) >= 0.0001
            || Math.abs(ns - 1) >= 0.0005;

        if (!active) {
            this._channels.delete(channelId);
        } else {
            this._channels.set(channelId, { x: nx, y: ny, rotation: nr, scale: ns });
        }
        this._applyComposedTransform();
        return active;
    },

    /**
     * Clear a single named transform channel.
     * @param {string} channelId
     */
    clearChannel(channelId) {
        if (!channelId || !this._channels.has(channelId)) return;
        this._channels.delete(channelId);
        this._applyComposedTransform();
    },

    /**
     * Clear all named transform channels.
     */
    clearAllChannels() {
        if (!this._channels.size) return;
        this._channels.clear();
        this._applyComposedTransform();
    },

    // ── Expiring Priority Locks & Pan Arbitration ───────────────

    /**
     * Return the active unexpired camera lock, pruning stale locks automatically.
     * @returns {{ token: string, owner: string, priority: number, expiresAt: number }|null}
     */
    getActiveLock() {
        const lock = this._activeLock;
        if (!lock) return null;
        if (nowMs() >= lock.expiresAt) {
            this._activeLock = null;
            return null;
        }
        return lock;
    },

    /**
     * Acquire a temporary priority camera lock (e.g. during a Director cutscene).
     * Lower-priority pan requests yield automatically until released or `ttlMs` expires.
     *
     * @param {string} [owner="unknown"]
     * @param {{ priority?: number, ttlMs?: number }} [options]
     */
    acquireLock(owner = "unknown", { priority = CAMERA_PRIORITY.CUTSCENE, ttlMs = 8000 } = {}) {
        const existing = this.getActiveLock();
        const reqPriority = Number.isFinite(Number(priority)) ? Number(priority) : CAMERA_PRIORITY.CUTSCENE;
        if (existing && existing.priority > reqPriority && existing.owner !== owner) {
            return {
                acquired: false,
                token: null,
                heldBy: existing.owner,
                priority: existing.priority,
                release: () => false
            };
        }

        const safeTtl = Math.max(250, Math.min(60000, Number(ttlMs) || 8000));
        const token = `lock-${++_lockSeq}`;
        this._activeLock = {
            token,
            owner: String(owner || "unknown"),
            priority: reqPriority,
            expiresAt: nowMs() + safeTtl
        };

        return {
            acquired: true,
            token,
            owner: this._activeLock.owner,
            priority: reqPriority,
            release: () => this.releaseLock(token)
        };
    },

    /**
     * Release an active camera lock by lock token or owner id.
     * @param {string} tokenOrOwner
     * @returns {boolean}
     */
    releaseLock(tokenOrOwner) {
        const lock = this.getActiveLock();
        if (!lock || !tokenOrOwner) return false;
        if (lock.token === tokenOrOwner || lock.owner === tokenOrOwner) {
            this._activeLock = null;
            return true;
        }
        return false;
    },

    /**
     * Clear any active camera lock and in-flight pan tracking.
     */
    clearLocks() {
        this._activeLock = null;
        this._inFlightPan = null;
    },

    /**
     * Check whether a pan request at `priority` is currently preempted by a strictly
     * higher-priority camera lock or in-flight pan.
     *
     * @param {number} [priority=CAMERA_PRIORITY.COMBAT_TURN]
     * @param {string|null} [callerOwner=null]
     * @returns {boolean}
     */
    isLockedAgainst(priority = CAMERA_PRIORITY.COMBAT_TURN, callerOwner = null) {
        const reqPriority = Number.isFinite(Number(priority)) ? Number(priority) : CAMERA_PRIORITY.COMBAT_TURN;
        const now = nowMs();

        const lock = this.getActiveLock();
        if (lock && lock.priority > reqPriority && (!callerOwner || lock.owner !== callerOwner)) {
            return true;
        }

        const flight = this._inFlightPan;
        if (flight) {
            if (now >= flight.expiresAt) {
                this._inFlightPan = null;
            } else if (flight.priority > reqPriority && (!callerOwner || flight.source !== callerOwner)) {
                return true;
            }
        }
        return false;
    },

    /**
     * Arbitrated camera pan & zoom funnel across all Ionrift modules.
     * Enforces priority preemption, active locks, client comfort settings, and micro-pan deduplication.
     *
     * @param {object} [options]
     * @param {number} options.x
     * @param {number} options.y
     * @param {number} [options.scale]
     * @param {number} [options.duration=1000]
     * @param {string} [options.easing="easeInOutCosine"]
     * @param {number} [options.priority=CAMERA_PRIORITY.COMBAT_TURN]
     * @param {string} [options.source="unknown"]
     * @param {number} [options.minDistance=24]
     * @param {number} [options.minScaleDiff=0.03]
     * @param {boolean} [options.force=false]
     * @returns {Promise<{ panned: boolean, reason?: string, heldBy?: string }>}
     */
    async requestPan({
        x,
        y,
        scale,
        duration = 1000,
        easing = "easeInOutCosine",
        priority = CAMERA_PRIORITY.COMBAT_TURN,
        source = "unknown",
        minDistance = 24,
        minScaleDiff = 0.03,
        force = false
    } = {}) {
        const cv = globalThis.canvas;
        if (!cv?.ready && typeof cv?.animatePan !== "function" && typeof cv?.pan !== "function") {
            return { panned: false, reason: "canvas-not-ready" };
        }

        const tx = Number(x);
        const ty = Number(y);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
            return { panned: false, reason: "invalid-target" };
        }

        const reqPriority = Number.isFinite(Number(priority)) ? Number(priority) : CAMERA_PRIORITY.COMBAT_TURN;
        if (!force && !this.isAutoPanAllowed(reqPriority)) {
            return { panned: false, reason: "comfort-static" };
        }

        if (!force && this.isLockedAgainst(reqPriority, source)) {
            const heldBy = this.getActiveLock()?.owner ?? this._inFlightPan?.source ?? "higher-priority";
            return { panned: false, reason: "preempted", heldBy };
        }

        const hasScale = Number.isFinite(Number(scale)) && Number(scale) > 0;
        const targetScale = hasScale ? Number(scale) : undefined;
        const currentScale = Number(cv?.stage?.scale?.x) || 1;
        const pivot = cv?.stage?.pivot;

        if (!force && pivot && Number.isFinite(pivot.x) && Number.isFinite(pivot.y)) {
            const dist = Math.hypot(pivot.x - tx, pivot.y - ty);
            const scaleDiff = targetScale !== undefined ? Math.abs(currentScale - targetScale) : 0;
            if (dist < Math.max(0, Number(minDistance) || 0) && scaleDiff < Math.max(0, Number(minScaleDiff) || 0)) {
                return { panned: false, reason: "already-framed" };
            }
        }

        const safeDuration = Math.max(0, Number(duration) ?? 1000);
        const panOpts = { x: tx, y: ty, duration: safeDuration, easing };
        if (targetScale !== undefined) {
            panOpts.scale = targetScale;
        }

        const panId = ++_panSeq;
        this._inFlightPan = {
            id: panId,
            source: String(source || "unknown"),
            priority: reqPriority,
            expiresAt: nowMs() + Math.max(200, safeDuration) + 200
        };

        try {
            if (safeDuration <= 0 && typeof cv.pan === "function") {
                cv.pan({ x: tx, y: ty, ...(targetScale !== undefined ? { scale: targetScale } : {}) });
                return { panned: true };
            }
            if (typeof cv.animatePan === "function") {
                await cv.animatePan(panOpts);
                return { panned: true };
            }
            if (typeof cv.pan === "function") {
                cv.pan({ x: tx, y: ty, ...(targetScale !== undefined ? { scale: targetScale } : {}) });
                return { panned: true };
            }
            return { panned: false, reason: "canvas-not-ready" };
        } catch {
            return { panned: false, reason: "interrupted" };
        } finally {
            if (this._inFlightPan?.id === panId) {
                this._inFlightPan = null;
            }
        }
    },

    // ── Multi-Client Socket Shake Relay ─────────────────────────

    /**
     * Bind socket listener on `module.ionrift-library` so modules (Puzzles, Tripwire,
     * Stagecraft, Bloodshed) can broadcast room shakes without depending on `ionrift-qol`.
     */
    initSocket() {
        const sock = globalThis.game?.socket;
        if (!sock?.on) return false;
        if (this._socketBound && typeof sock.off === "function") {
            sock.off(SOCKET_CHANNEL, this._socketBound);
        }
        this._socketBound = (data) => this._onSocketMessage(data);
        sock.on(SOCKET_CHANNEL, this._socketBound);
        return true;
    },

    _onSocketMessage(data) {
        if (!data || typeof data !== "object") return;
        if (data.type !== MSG_SHAKE && data.type !== MSG_AOE_SHAKE) return;

        const localUserId = globalThis.game?.user?.id;
        if (localUserId && data.senderId && data.senderId === localUserId) return;

        const currentSceneId = globalThis.canvas?.scene?.id;
        if (data.sceneId && currentSceneId && data.sceneId !== currentSceneId) return;

        if (data.type === MSG_AOE_SHAKE) {
            this.shakeForAoe(data);
            return;
        }

        const origin = (Number.isFinite(data.x) && Number.isFinite(data.y))
            ? { x: data.x, y: data.y }
            : (data.origin ?? null);
        const shook = this.shake({
            strength: data.strength,
            duration: data.duration,
            rotation: data.rotation,
            origin
        });
        if (shook && data.flashVignette && Number.isFinite(data.severity) && data.severity > 0) {
            this.flashVignette({
                severity: data.severity,
                duration: data.vignetteDuration ?? data.duration,
                color: data.color ?? null
            });
        }
    },

    /**
     * Trigger a screen shake locally and broadcast to all connected clients on the scene.
     * @param {object} [payload]
     */
    broadcastShake(payload = {}) {
        const envelope = {
            ...payload,
            type: MSG_SHAKE,
            sceneId: payload.sceneId ?? globalThis.canvas?.scene?.id ?? null,
            senderId: globalThis.game?.user?.id ?? null
        };
        if (globalThis.game?.socket?.emit) {
            globalThis.game.socket.emit(SOCKET_CHANNEL, envelope);
        }
        const origin = (Number.isFinite(payload.x) && Number.isFinite(payload.y))
            ? { x: payload.x, y: payload.y }
            : (payload.origin ?? null);
        const shook = this.shake({
            strength: payload.strength,
            duration: payload.duration,
            rotation: payload.rotation,
            origin
        });
        if (shook && payload.flashVignette && Number.isFinite(payload.severity) && payload.severity > 0) {
            this.flashVignette({
                severity: payload.severity,
                duration: payload.vignetteDuration ?? payload.duration,
                color: payload.color ?? null
            });
        }
        return shook;
    },

    /**
     * Trigger an AoE shockwave shake locally and broadcast to all connected clients on the scene.
     * @param {object} [payload]
     */
    broadcastAoeShake(payload = {}) {
        const envelope = {
            ...payload,
            type: MSG_AOE_SHAKE,
            sceneId: payload.sceneId ?? globalThis.canvas?.scene?.id ?? null,
            senderId: globalThis.game?.user?.id ?? null
        };
        if (globalThis.game?.socket?.emit) {
            globalThis.game.socket.emit(SOCKET_CHANNEL, envelope);
        }
        return this.shakeForAoe(payload);
    }
};
