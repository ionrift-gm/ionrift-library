/**
 * Kernel canvas floating text & micro-mote service for Ionrift modules.
 *
 * Centralizes rising character/token callouts (`canvas.interface.createScrollingText`
 * + optional lightweight PIXI motes) and multi-client socket broadcasts with
 * sender-ownership validation and automatic `canvasTearDown` cleanup.
 */

import { MODULE_ID } from "../../data/moduleId.js";
import { ModuleSocket } from "../sockets/ModuleSocket.js";
import { ViewportService, CAMERA_COMFORT } from "../viewport/ViewportService.js";

const SOCKET_SCOPE = "tokenFloat";
const MSG_SHOW = "tokenFloat:show";
const MAX_TEXT_LENGTH = 72;

export const TOKEN_FLOAT_TONES = Object.freeze({
    neutral: Object.freeze({ fill: "#f1f5f9", colors: Object.freeze([0xe2e8f0, 0x94a3b8, 0xf8fafc]) }),
    gold: Object.freeze({ fill: "#fde047", colors: Object.freeze([0xfacc15, 0xfef08a, 0xf59e0b]) }),
    study: Object.freeze({ fill: "#d8b4fe", colors: Object.freeze([0xc084fc, 0xe9d5ff, 0xa855f7]) }),
    arcane: Object.freeze({ fill: "#c4b5fd", colors: Object.freeze([0x818cf8, 0xc084fc, 0xe0e7ff]) }),
    aid: Object.freeze({ fill: "#7dd3fc", colors: Object.freeze([0x38bdf8, 0xbae6fd, 0x2dd4bf]) }),
    aura: Object.freeze({ fill: "#e9d5ff", colors: Object.freeze([0xc084fc, 0xe879f9, 0x818cf8]) }),
    success: Object.freeze({ fill: "#86efac", colors: Object.freeze([0x4ade80, 0xa7f3d0, 0xfde047]) }),
    emerald: Object.freeze({ fill: "#6ee7b7", colors: Object.freeze([0x10b981, 0x6ee7b7, 0xa7f3d0]) }),
    warning: Object.freeze({ fill: "#fcd34d", colors: Object.freeze([0xf59e0b, 0xfbbf24, 0xfef3c7]) }),
    danger: Object.freeze({ fill: "#fca5a5", colors: Object.freeze([0xef4444, 0xf87171, 0xfca5a5]) }),
    ember: Object.freeze({ fill: "#ffb347", colors: Object.freeze([0xff6b1a, 0xffb347, 0xff3b1f]) }),
    frost: Object.freeze({ fill: "#bae6fd", colors: Object.freeze([0x7dd3fc, 0xe0f2fe, 0x38bdf8]) })
});

function prefersReducedMotion() {
    try {
        return Boolean(globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
        return false;
    }
}

function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
}

export class TokenFloatTextService {
    static TONES = TOKEN_FLOAT_TONES;

    static _initialized = false;
    static _socket = null;
    static _socketBound = false;
    static _recentFloats = new Map();
    static _activeContainers = new Set();

    static init() {
        if (this._initialized) return;
        this._initialized = true;

        if (typeof Hooks !== "undefined" && typeof Hooks.on === "function") {
            Hooks.on("canvasTearDown", () => {
                this.clearAll();
            });
        }
    }

    /**
     * Configure a custom socket transport (primarily for isolated unit testing).
     * @param {object|null} transport
     */
    static configureSocket(transport) {
        if (this._socket && this._socket !== transport) {
            this._socket.destroy?.();
        }
        this._socket = transport || null;
        this._socketBound = false;
    }

    static _getSocket() {
        if (!this._socket) {
            this._socket = new ModuleSocket(MODULE_ID, { scope: SOCKET_SCOPE });
        }
        return this._socket;
    }

    static initSocket() {
        const socket = this._getSocket();
        const ok = socket.init?.() ?? false;
        if (!this._socketBound) {
            this._socketBound = true;
            socket.on?.(MSG_SHOW, (data) => this._onSocketMessage(data));
        }
        return Boolean(ok);
    }

    static sanitizeText(rawText, maxLength = MAX_TEXT_LENGTH) {
        if (typeof rawText !== "string" && typeof rawText !== "number") return "";
        return String(rawText)
            .replace(/[<>]/g, "")
            .replace(/[\u0000-\u001F\u007F]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, Math.max(1, Number(maxLength) || MAX_TEXT_LENGTH));
    }

    static resolveTone(toneKey = "neutral") {
        const key = String(toneKey || "neutral").trim().toLowerCase();
        return TOKEN_FLOAT_TONES[key] ?? TOKEN_FLOAT_TONES.neutral;
    }

    static isAuthorizedSender(senderId, payload = {}) {
        if (typeof senderId !== "string" || senderId.trim().length === 0) return false;
        const users = globalThis.game?.users;
        const sender = users?.get?.(senderId)
            ?? (globalThis.game?.user?.id === senderId ? globalThis.game.user : null);
        if (!sender) return false;
        if (sender.isGM) return true;

        const actorId = payload?.actorId ?? null;
        const tokenId = payload?.tokenId ?? null;
        if (!actorId && !tokenId) return false;

        let actor = actorId ? (globalThis.game?.actors?.get?.(actorId) ?? null) : null;
        if (!actor && tokenId) {
            const tok = globalThis.canvas?.tokens?.placeables?.find?.((t) => t?.id === tokenId);
            actor = tok?.actor ?? null;
        }
        if (!actor) return false;
        if (typeof actor.testUserPermission === "function") {
            return Boolean(actor.testUserPermission(sender, "OWNER"));
        }
        const level = Number(actor.ownership?.[sender.id] ?? actor.ownership?.default ?? 0);
        return level >= 3;
    }

    static _onSocketMessage(data) {
        if (!data || typeof data !== "object") return;
        const localUserId = globalThis.game?.user?.id;
        if (localUserId && data.senderId && data.senderId === localUserId) return;

        const currentSceneId = globalThis.canvas?.scene?.id;
        if (data.sceneId && currentSceneId && data.sceneId !== currentSceneId) return;

        if (!this.isAuthorizedSender(data.senderId, data)) return;

        const sender = globalThis.game?.users?.get?.(data.senderId);
        const allowPoint = Boolean(sender?.isGM);

        this.show({
            actorId: data.actorId ?? null,
            tokenId: data.tokenId ?? null,
            point: allowPoint ? (data.point ?? null) : null,
            text: data.text,
            tone: data.tone,
            fontSize: data.fontSize,
            distance: data.distance,
            duration: data.duration,
            direction: data.direction,
            jitter: data.jitter,
            motes: data.motes,
            moteStyle: data.moteStyle,
            dedupeKey: data.dedupeKey ?? null
        });
    }

    static resolveTarget({ token = null, tokenId = null, actor = null, actorId = null, point = null } = {}) {
        const canvas = globalThis.canvas;
        if (!canvas?.ready) return null;

        let resolvedToken = token ?? null;
        const placeables = Array.isArray(canvas.tokens?.placeables) ? canvas.tokens.placeables : [];

        if (!resolvedToken && tokenId) {
            resolvedToken = placeables.find((t) => t?.id === tokenId && t.visible !== false && !t.document?.hidden) ?? null;
        }

        const targetActorId = actor?.id ?? actorId ?? null;
        if (!resolvedToken && targetActorId) {
            resolvedToken = placeables.find((t) => (
                t?.actor?.id === targetActorId
                && t.visible !== false
                && !t.document?.hidden
            )) ?? null;
        }

        if (resolvedToken) {
            if (resolvedToken.visible === false || resolvedToken.document?.hidden) return null;
            const width = Number(resolvedToken.w ?? resolvedToken.width) || Number(canvas.grid?.size) || 60;
            const height = Number(resolvedToken.h ?? resolvedToken.height) || Number(canvas.grid?.size) || 60;
            const fallbackCenter = resolvedToken.center ?? {
                x: (Number(resolvedToken.x) || 0) + width / 2,
                y: (Number(resolvedToken.y) || 0) + height / 2
            };
            const x = Number.isFinite(resolvedToken.mesh?.position?.x)
                ? resolvedToken.mesh.position.x
                : Number(fallbackCenter.x) || 0;
            const y = Number.isFinite(resolvedToken.mesh?.position?.y)
                ? resolvedToken.mesh.position.y
                : Number(fallbackCenter.y) || 0;
            return {
                token: resolvedToken,
                point: { x, y },
                width,
                height
            };
        }

        if (point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y))) {
            const grid = Number(canvas.grid?.size) || 60;
            return {
                token: null,
                point: { x: Number(point.x), y: Number(point.y) },
                width: grid,
                height: grid
            };
        }

        return null;
    }

    /**
     * Render rising floating text (and optional subtle PIXI motes) above a token or point on this client.
     *
     * @param {object} [options]
     * @returns {boolean} True if rendered on the active canvas
     */
    static show(options = {}) {
        if (typeof document !== "undefined" && document.hidden) return false;

        const cleanText = this.sanitizeText(options.text);
        if (!cleanText) return false;

        const target = this.resolveTarget(options);
        if (!target) return false;

        const toneKey = String(options.tone || "neutral").trim().toLowerCase();
        const palette = this.resolveTone(toneKey);
        const dedupeMs = clampNumber(options.dedupeMs, 0, 5000, 120);
        const targetRef = target.token?.id
            || options.actor?.id
            || options.actorId
            || `${Math.round(target.point.x)},${Math.round(target.point.y)}`;
        const key = options.dedupeKey || `${targetRef}:${toneKey}:${cleanText}`;
        const now = Date.now();
        if (dedupeMs > 0) {
            const prevAt = this._recentFloats.get(key) ?? 0;
            if (now - prevAt < dedupeMs) return false;
            this._recentFloats.set(key, now);
            if (this._recentFloats.size > 120) {
                for (const [k, ts] of this._recentFloats) {
                    if (now - ts > 10_000) this._recentFloats.delete(k);
                }
            }
        }

        const isDown = options.direction === "down";
        const anchorConst = isDown
            ? (globalThis.CONST?.TEXT_ANCHOR_POINTS?.BOTTOM ?? 2)
            : (globalThis.CONST?.TEXT_ANCHOR_POINTS?.TOP ?? 1);
        const origin = target.token
            ? {
                x: target.point.x,
                y: target.point.y + (isDown ? target.height * 0.18 : -target.height * 0.24)
            }
            : target.point;

        const distance = clampNumber(
            options.distance,
            18,
            220,
            Math.max(42, Math.round(target.height * 0.78))
        );
        const fontSize = clampNumber(options.fontSize, 14, 38, 22);
        const jitter = clampNumber(options.jitter, 0, 1, 0.2);
        const scrollOpts = {
            anchor: anchorConst,
            direction: anchorConst,
            distance,
            fontSize,
            fill: typeof options.fill === "string" && options.fill.trim() ? options.fill.trim() : palette.fill,
            stroke: options.stroke ?? 0x120b1e,
            strokeThickness: clampNumber(options.strokeThickness, 0, 10, 4),
            jitter
        };
        if (Number.isFinite(Number(options.duration)) && Number(options.duration) > 0) {
            scrollOpts.duration = clampNumber(options.duration, 350, 6000, 1600);
        }

        let renderedText = false;
        const createScrollingText = globalThis.canvas?.interface?.createScrollingText;
        if (typeof createScrollingText === "function") {
            try {
                createScrollingText.call(globalThis.canvas.interface, origin, cleanText, scrollOpts);
                renderedText = true;
            } catch {
                // Safe fallback on headless canvas mocks
            }
        }

        let renderedMotes = false;
        if (options.motes) {
            renderedMotes = this._spawnMotes(origin, target, palette, options);
        }

        return renderedText || renderedMotes;
    }

    /**
     * Render floating text locally AND broadcast across `module.ionrift-library` to connected peers.
     *
     * @param {object} [options]
     * @returns {{ shown: boolean, broadcasted: boolean }}
     */
    static broadcast(options = {}) {
        const cleanText = this.sanitizeText(options.text);
        if (!cleanText) return { shown: false, broadcasted: false };

        if (!this._socketBound) {
            this.initSocket();
        }

        const actorId = options.actor?.id ?? options.actorId ?? options.token?.actor?.id ?? null;
        const tokenId = options.token?.id ?? options.tokenId ?? null;
        const isGM = Boolean(globalThis.game?.user?.isGM);
        const payload = {
            actorId,
            tokenId,
            sceneId: options.sceneId ?? globalThis.canvas?.scene?.id ?? null,
            text: cleanText,
            tone: String(options.tone || "neutral").trim().toLowerCase(),
            fontSize: clampNumber(options.fontSize, 14, 38, 22),
            direction: options.direction === "down" ? "down" : "up",
            motes: Boolean(options.motes),
            moteStyle: options.moteStyle === "ring" ? "ring" : "rise"
        };
        if (Number.isFinite(Number(options.distance))) payload.distance = Number(options.distance);
        if (Number.isFinite(Number(options.duration))) payload.duration = Number(options.duration);
        if (Number.isFinite(Number(options.jitter))) payload.jitter = Number(options.jitter);
        if (options.dedupeKey) payload.dedupeKey = String(options.dedupeKey).slice(0, 96);
        if (isGM && !actorId && !tokenId && options.point && Number.isFinite(Number(options.point.x)) && Number.isFinite(Number(options.point.y))) {
            payload.point = { x: Number(options.point.x), y: Number(options.point.y) };
        }

        const emitted = this._getSocket().emit?.(MSG_SHOW, payload) ?? null;
        const shown = this.show({ ...options, text: cleanText });
        return { shown, broadcasted: Boolean(emitted) };
    }

    static _spawnMotes(origin, target, palette, options = {}) {
        if (prefersReducedMotion()) return false;
        const comfort = ViewportService?.getMotionComfort?.() ?? CAMERA_COMFORT.FULL;
        if (comfort !== CAMERA_COMFORT.FULL) return false;

        const PIXI = globalThis.PIXI;
        const canvas = globalThis.canvas;
        const parentLayer = [
            canvas?.controls,
            canvas?.interface,
            canvas?.primary,
            canvas?.effects,
            canvas?.PrimaryCanvasGroup,
            canvas?.stage
        ].find((layer) => typeof layer?.addChild === "function");
        if (!PIXI?.Container || !PIXI?.Graphics || !parentLayer) return false;

        const count = typeof options.motes === "number"
            ? clampNumber(Math.round(options.motes), 4, 24, 10)
            : 10;
        const ringMode = options.moteStyle === "ring";

        const container = new PIXI.Container();
        container.x = origin.x;
        container.y = origin.y;
        container.eventMode = "none";
        container.zIndex = 9580;

        if (parentLayer === canvas.primary) {
            container.elevation = Number(target.token?.document?.elevation) || 0;
            container.sortLayer = 950;
            container.sort = 999995;
            parentLayer.addChild(container);
            parentLayer.sortDirty = true;
            parentLayer.sortChildren?.();
        } else {
            if ("sortableChildren" in parentLayer) parentLayer.sortableChildren = true;
            parentLayer.addChild(container);
        }

        this._activeContainers.add(container);

        const particles = [];
        for (let i = 0; i < count; i += 1) {
            const g = new PIXI.Graphics();
            const color = palette.colors[i % palette.colors.length];
            const radius = 2 + Math.random() * 2.8;
            if (typeof g.circle === "function" && typeof g.fill === "function") {
                g.circle(0, 0, radius).fill({ color, alpha: 0.9 });
            } else {
                g.beginFill?.(color, 0.9);
                g.drawCircle?.(0, 0, radius);
                g.endFill?.();
            }
            const spread = ringMode ? Math.PI * 2 : 1.35;
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
            const speed = 0.75 + Math.random() * 1.65;
            particles.push({
                node: g,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - (ringMode ? 0.15 : 0.45),
                life: 0,
                maxLife: 24 + Math.floor(Math.random() * 14)
            });
            container.addChild(g);
        }

        const destroyContainer = () => {
            if (!this._activeContainers.has(container)) return;
            this._activeContainers.delete(container);
            try {
                container.parent?.removeChild?.(container);
                container.destroy?.({ children: true });
            } catch {
                // Safe cleanup across headless mocks
            }
        };

        if (typeof requestAnimationFrame !== "function") {
            destroyContainer();
            return true;
        }

        let frame = 0;
        const tick = () => {
            if (!this._activeContainers.has(container)) return;
            frame += 1;
            let alive = 0;
            for (const p of particles) {
                p.life += 1;
                if (p.life >= p.maxLife) {
                    p.node.visible = false;
                    continue;
                }
                alive += 1;
                p.node.x += p.vx;
                p.node.y += p.vy;
                p.node.alpha = Math.max(0, 1 - p.life / p.maxLife);
                p.node.scale?.set?.(Math.max(0.25, 1 - (p.life / p.maxLife) * 0.5));
            }
            if (alive > 0 && frame < 48) {
                requestAnimationFrame(tick);
            } else {
                destroyContainer();
            }
        };
        requestAnimationFrame(tick);
        return true;
    }

    static clearAll() {
        this._recentFloats.clear();
        for (const container of Array.from(this._activeContainers)) {
            this._activeContainers.delete(container);
            try {
                container.parent?.removeChild?.(container);
                container.destroy?.({ children: true });
            } catch {
                // Ignore mock cleanup errors
            }
        }
    }
}
