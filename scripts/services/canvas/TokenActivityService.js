/**
 * Communal canvas token activity / engagement pill service for Ionrift modules.
 *
 * Allows any module (Study & Identify, Economy merchant browsing, Puzzles, Crafting, etc.)
 * to telegraph what a character's player is currently engaged with using a single neutral,
 * unbranded PIXI capsule pill above the token, with multi-module source arbitration,
 * Respite Fireside token-flag stacking, combat suppression, and cross-client socket sync.
 */

import { MODULE_ID } from "../../data/moduleId.js";
import { getLiveCombatForScene } from "../../utils/CombatStateHelper.js";
import { PartyRoster } from "../party/PartyRoster.js";
import { ModuleSocket } from "../sockets/ModuleSocket.js";

const SOCKET_SCOPE = "tokenActivity";
const MSG_SET = "tokenActivity:set";
const MSG_CLEAR = "tokenActivity:clear";
const MSG_REQUEST_SNAPSHOT = "tokenActivity:requestSnapshot";

const MAX_LABEL_LENGTH = 36;
const MAX_SOURCE_LENGTH = 64;
const DEFAULT_BADGE_OFFSET_Y = 9;
const STACKED_ABOVE_FIRESIDE_OFFSET_Y = 31;

// Neutral, unbranded slate-charcoal glass palette so pills stay module-agnostic on any map
const PILL_BG_COLOR = 0x161920;
const PILL_BG_ALPHA = 0.93;
const PILL_BORDER_COLOR = 0xcbd5e1;
const PILL_BORDER_ALPHA = 0.34;
const PILL_TEXT_COLOR = 0xe2e8f0;
const PILL_DOT_CORE_COLOR = 0xe2e8f0;
const PILL_DOT_HALO_COLOR = 0x94a3b8;

function prefersReducedMotion() {
    try {
        return Boolean(globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
        return false;
    }
}

function isFiresideTokenFlagsMounted() {
    const groups = [
        globalThis.canvas?.tokens,
        globalThis.canvas?.interface,
        globalThis.canvas?.stage
    ];
    for (const grp of groups) {
        const children = grp?.children;
        if (!Array.isArray(children)) continue;
        const hit = children.find((c) => c?.name === "ionrift-fireside-token-flags" && c.visible !== false && !c.destroyed);
        if (hit) return true;
    }
    return false;
}

function isSceneInLiveCombat() {
    const live = getLiveCombatForScene();
    if (!live) return false;
    if (live.started === false && !(Number(live.round) > 0)) return false;
    return true;
}

function userOwnsActor(user, actor) {
    if (!user || !actor) return false;
    if (user.isGM) return true;
    if (typeof actor.testUserPermission === "function") {
        return Boolean(actor.testUserPermission(user, "OWNER"));
    }
    const level = Number(actor.ownership?.[user.id] ?? actor.ownership?.default ?? 0);
    return level >= 3;
}

export class TokenActivityService {
    static _initialized = false;
    static _socket = null;
    static _socketBound = false;
    static _entries = new Map(); // key: `${actorId}::${source}` -> entry
    static _seq = 0;

    static _container = null;
    static _badgesByTokenKey = new Map();
    static _rafId = null;
    static _hookIds = [];

    static init() {
        if (this._initialized) return;
        this._initialized = true;

        if (typeof Hooks !== "undefined" && typeof Hooks.on === "function") {
            const onHook = (name, fn) => {
                const id = Hooks.on(name, fn);
                this._hookIds.push([name, id]);
            };

            onHook("canvasReady", () => {
                this._setupLayer();
                this.refreshCanvas();
            });
            onHook("canvasTearDown", () => {
                this._teardownLayer();
            });
            onHook("updateUser", (user, changed) => {
                if (changed?.active === false && user?.id) {
                    this._pruneEntriesForUser(user.id);
                }
            });
            onHook("createToken", () => this._redrawIfStatic());
            onHook("updateToken", () => this._redrawIfStatic());
            onHook("deleteToken", () => this.refreshCanvas());
            onHook("refreshToken", () => this._redrawIfStatic());
            onHook("combatStart", () => this.refreshCanvas());
            onHook("updateCombat", () => this.refreshCanvas());
            onHook("deleteCombat", () => this.refreshCanvas());
            onHook("ionrift.combat.suspended", () => this.refreshCanvas());
            onHook("ionrift.combat.resumed", () => this.refreshCanvas());
        }

        if (globalThis.canvas?.ready) {
            this._setupLayer();
            this.refreshCanvas();
        }
    }

    static destroy() {
        this._teardownLayer();
        if (typeof Hooks !== "undefined" && typeof Hooks.off === "function") {
            for (const [name, id] of this._hookIds) {
                Hooks.off(name, id);
            }
        }
        this._hookIds = [];
        if (this._socket) {
            this._socket.destroy?.();
            this._socket = null;
        }
        this._socketBound = false;
        this._entries.clear();
        this._initialized = false;
    }

    /**
     * Configure a custom socket transport (for unit testing).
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
            socket.on?.(MSG_SET, (data) => this._onSocketSet(data));
            socket.on?.(MSG_CLEAR, (data) => this._onSocketClear(data));
            socket.on?.(MSG_REQUEST_SNAPSHOT, (data) => this._onSocketRequestSnapshot(data));
        }
        if (ok) {
            socket.emit?.(MSG_REQUEST_SNAPSHOT, {});
        }
        return Boolean(ok);
    }

    static sanitizeLabel(rawLabel, maxLength = MAX_LABEL_LENGTH) {
        if (typeof rawLabel !== "string" && typeof rawLabel !== "number") return "";
        return String(rawLabel)
            .replace(/[<>]/g, "")
            .replace(/[\u0000-\u001F\u007F]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, Math.max(1, Number(maxLength) || MAX_LABEL_LENGTH));
    }

    static sanitizeSource(rawSource) {
        const clean = String(rawSource || "default")
            .replace(/[\u0000-\u001F\u007F]/g, "")
            .trim()
            .slice(0, MAX_SOURCE_LENGTH);
        return clean || "default";
    }

    static isAuthorizedSender(senderId, actorId) {
        if (typeof senderId !== "string" || senderId.trim().length === 0) return false;
        if (typeof actorId !== "string" || actorId.trim().length === 0) return false;

        const users = globalThis.game?.users;
        const sender = users?.get?.(senderId)
            ?? (globalThis.game?.user?.id === senderId ? globalThis.game.user : null);
        if (!sender) return false;
        if (sender.isGM) return true;

        const actor = globalThis.game?.actors?.get?.(actorId)
            ?? globalThis.canvas?.tokens?.placeables?.find?.((t) => t?.actor?.id === actorId)?.actor
            ?? null;
        if (!actor) return false;
        return userOwnsActor(sender, actor);
    }

    /**
     * Resolves the active character ID for the current client (driving focus from controlled
     * party tokens first, falling back to `game.user.character` and owned `PartyRoster` members).
     * Returns null for GM clients unless `allowGM` is explicitly true so passive GM window
     * inspection never paints player engagement pills onto PC tokens.
     */
    static resolveLocalActorId({ actor = null, actorId = null, allowGM = false } = {}) {
        const user = globalThis.game?.user;
        if (user?.isGM && !allowGM) return null;

        const explicitId = actor?.id ?? actorId ?? null;
        if (explicitId) return String(explicitId);
        if (!user) return null;

        let partyMembers = [];
        try {
            partyMembers = PartyRoster.getMembers?.() ?? [];
        } catch {
            partyMembers = [];
        }
        const partyById = new Map(partyMembers.filter((a) => a?.id).map((a) => [a.id, a]));

        const controlled = globalThis.canvas?.tokens?.controlled ?? [];
        for (const tok of controlled) {
            const cand = tok?.actor ?? null;
            if (!cand?.id) continue;
            if ((partyById.size === 0 || partyById.has(cand.id)) && userOwnsActor(user, cand)) {
                return cand.id;
            }
        }

        const assigned = user.character ?? null;
        if (assigned?.id && (partyById.size === 0 || partyById.has(assigned.id))) {
            return assigned.id;
        }

        for (const member of partyMembers) {
            if (member?.id && (member.isOwner || userOwnsActor(user, member))) {
                return member.id;
            }
        }

        return assigned?.id ?? null;
    }

    /**
     * Sets or updates an active engagement pill for a character from a given module `source`.
     * @param {object} options
     * @param {Actor|null} [options.actor=null]
     * @param {string|null} [options.actorId=null]
     * @param {string} [options.source="default"] - Namespace such as `"ionrift-economy:merchant"`
     * @param {string} options.label - Short human-readable activity text, e.g. `"Browsing wares..."`
     * @param {number} [options.priority=0] - Higher priority wins when multiple sources are active
     * @param {boolean} [options.showInCombat=false] - Whether to remain visible during live combat
     * @param {boolean} [options.allowGM=false] - Allow setting when current client is a GM
     * @param {boolean} [options.broadcast=true] - Broadcast to other connected clients via ModuleSocket
     * @param {string|null} [options.userId=null] - Owning user ID (defaults to `game.user.id`)
     * @returns {boolean}
     */
    static set({
        actor = null,
        actorId = null,
        source = "default",
        label = "",
        priority = 0,
        showInCombat = false,
        allowGM = false,
        broadcast = true,
        userId = null
    } = {}) {
        const targetActorId = this.resolveLocalActorId({ actor, actorId, allowGM });
        const cleanLabel = this.sanitizeLabel(label);
        if (!targetActorId || !cleanLabel) return false;

        const cleanSource = this.sanitizeSource(source);
        const resolvedUserId = userId ?? globalThis.game?.user?.id ?? null;
        const numPriority = Number.isFinite(Number(priority)) ? Number(priority) : 0;
        const combatFlag = Boolean(showInCombat);

        const key = `${targetActorId}::${cleanSource}`;
        const existing = this._entries.get(key);
        if (
            existing
            && existing.label === cleanLabel
            && existing.priority === numPriority
            && existing.showInCombat === combatFlag
            && existing.userId === resolvedUserId
        ) {
            return true;
        }

        this._seq += 1;
        const entry = {
            actorId: targetActorId,
            source: cleanSource,
            label: cleanLabel,
            priority: numPriority,
            showInCombat: combatFlag,
            userId: resolvedUserId,
            seq: this._seq
        };
        this._entries.set(key, entry);

        this.refreshCanvas();
        this._emitHook({ action: "set", actorId: targetActorId, source: cleanSource, label: cleanLabel });

        if (broadcast && this._socketBound) {
            this._getSocket().emit?.(MSG_SET, {
                actorId: targetActorId,
                source: cleanSource,
                label: cleanLabel,
                priority: numPriority,
                showInCombat: combatFlag
            });
        }
        return true;
    }

    /**
     * Clears engagement state for an actor and/or source.
     * When `actorId` is omitted and `source` is provided, clears entries from `source`
     * belonging to the local user (or all entries for `source` when `allActors: true`).
     */
    static clear({
        actor = null,
        actorId = null,
        source = null,
        allActors = false,
        broadcast = true
    } = {}) {
        const explicitActorId = actor?.id ?? actorId ?? null;
        const cleanSource = source ? this.sanitizeSource(source) : null;
        const localUserId = globalThis.game?.user?.id ?? null;
        const removed = [];

        for (const [key, entry] of Array.from(this._entries.entries())) {
            if (explicitActorId && entry.actorId !== String(explicitActorId)) continue;
            if (cleanSource && entry.source !== cleanSource) continue;
            if (!explicitActorId && !allActors && localUserId && entry.userId && entry.userId !== localUserId) {
                continue;
            }
            this._entries.delete(key);
            removed.push(entry);
        }

        if (removed.length === 0) return false;

        this.refreshCanvas();
        for (const entry of removed) {
            this._emitHook({ action: "clear", actorId: entry.actorId, source: entry.source, label: null });
            if (broadcast && this._socketBound) {
                this._getSocket().emit?.(MSG_CLEAR, {
                    actorId: entry.actorId,
                    source: entry.source
                });
            }
        }
        return true;
    }

    static clearSource(source, { broadcast = false } = {}) {
        if (!source) return false;
        return this.clear({ source, allActors: true, broadcast });
    }

    static clearAll() {
        const hadEntries = this._entries.size > 0;
        this._entries.clear();
        this._stopLoop();
        this._clearAllBadges();
        if (hadEntries) {
            this._emitHook({ action: "clearAll", actorId: null, source: null, label: null });
        }
    }

    static _pruneInactiveUsers() {
        const users = globalThis.game?.users;
        if (!users || typeof users.get !== "function") return;
        for (const [key, entry] of Array.from(this._entries.entries())) {
            if (!entry.userId) continue;
            const u = users.get(entry.userId);
            if (u && u.active === false) {
                this._entries.delete(key);
            }
        }
    }

    static _pruneEntriesForUser(userId) {
        let changed = false;
        for (const [key, entry] of Array.from(this._entries.entries())) {
            if (entry.userId === userId) {
                this._entries.delete(key);
                changed = true;
            }
        }
        if (changed) this.refreshCanvas();
    }

    /**
     * Resolves the winning activity entry for an actor (highest `priority`, then latest `seq`).
     * @param {string} actorId
     * @param {{ ignoreCombat?: boolean }} [options]
     * @returns {{ actorId: string, source: string, label: string, priority: number, userId: string|null }|null}
     */
    static getForActor(actorId, { ignoreCombat = false } = {}) {
        if (!actorId) return null;
        this._pruneInactiveUsers();
        const combatBlocked = !ignoreCombat && isSceneInLiveCombat();

        let best = null;
        for (const entry of this._entries.values()) {
            if (entry.actorId !== actorId) continue;
            if (combatBlocked && !entry.showInCombat) continue;
            if (
                !best
                || entry.priority > best.priority
                || (entry.priority === best.priority && entry.seq > best.seq)
            ) {
                best = entry;
            }
        }
        return best ? { ...best } : null;
    }

    static getActiveByActor({ ignoreCombat = false } = {}) {
        this._pruneInactiveUsers();
        const combatBlocked = !ignoreCombat && isSceneInLiveCombat();
        const byActor = new Map();

        for (const entry of this._entries.values()) {
            if (combatBlocked && !entry.showInCombat) continue;
            const prev = byActor.get(entry.actorId);
            if (
                !prev
                || entry.priority > prev.priority
                || (entry.priority === prev.priority && entry.seq > prev.seq)
            ) {
                byActor.set(entry.actorId, entry);
            }
        }
        return byActor;
    }

    static _emitHook(detail) {
        if (typeof globalThis.Hooks?.callAll === "function") {
            globalThis.Hooks.callAll("ionrift.tokenActivityChanged", detail);
        }
    }

    static _onSocketSet(data) {
        if (!data || typeof data !== "object") return;
        const localUserId = globalThis.game?.user?.id;
        if (localUserId && data.senderId && data.senderId === localUserId) return;
        if (!this.isAuthorizedSender(data.senderId, data.actorId)) return;

        this.set({
            actorId: data.actorId,
            source: data.source,
            label: data.label,
            priority: data.priority ?? 0,
            showInCombat: Boolean(data.showInCombat),
            allowGM: true,
            broadcast: false,
            userId: data.senderId
        });
    }

    static _onSocketClear(data) {
        if (!data || typeof data !== "object") return;
        const localUserId = globalThis.game?.user?.id;
        if (localUserId && data.senderId && data.senderId === localUserId) return;
        if (!this.isAuthorizedSender(data.senderId, data.actorId)) return;

        this.clear({
            actorId: data.actorId,
            source: data.source ?? null,
            broadcast: false
        });
    }

    static _onSocketRequestSnapshot(data) {
        const requesterId = data?.senderId;
        const localUserId = globalThis.game?.user?.id;
        if (!requesterId || !localUserId || requesterId === localUserId) return;

        const socket = this._getSocket();
        for (const entry of this._entries.values()) {
            if (entry.userId !== localUserId) continue;
            socket.emitToUser?.(requesterId, MSG_SET, {
                actorId: entry.actorId,
                source: entry.source,
                label: entry.label,
                priority: entry.priority,
                showInCombat: entry.showInCombat
            });
        }
    }

    // --- PIXI Canvas Pill Renderer -------------------------------------------

    static refreshCanvas() {
        const activeByActor = this.getActiveByActor();
        if (!globalThis.canvas?.ready || typeof PIXI === "undefined" || activeByActor.size === 0) {
            this._stopLoop();
            this._clearAllBadges();
            return;
        }

        if (!this._container || this._container.destroyed) {
            this._setupLayer();
        }

        if (prefersReducedMotion()) {
            this._stopLoop();
            this._drawFrame(0, true, activeByActor);
            return;
        }

        this._drawFrame(typeof performance !== "undefined" ? performance.now() : 0, false, activeByActor);
        this._ensureLoop();
    }

    static _redrawIfStatic() {
        if (prefersReducedMotion()) {
            const activeByActor = this.getActiveByActor();
            if (activeByActor.size > 0) {
                this._drawFrame(0, true, activeByActor);
            }
        }
    }

    static _setupLayer() {
        this._teardownLayer();
        if (!globalThis.canvas?.ready || typeof PIXI === "undefined") return;
        const parentGroup = globalThis.canvas.tokens?.addChild
            ? globalThis.canvas.tokens
            : (globalThis.canvas.interface || globalThis.canvas.stage);
        if (!parentGroup) return;
        if ("sortableChildren" in parentGroup) parentGroup.sortableChildren = true;

        this._container = new PIXI.Container();
        this._container.name = "ionrift-library-token-activity";
        this._container.zIndex = 1_000_065;
        if ("eventMode" in this._container) this._container.eventMode = "none";
        this._container.interactiveChildren = false;

        parentGroup.addChild(this._container);
    }

    static _clearAllBadges() {
        for (const entry of this._badgesByTokenKey.values()) {
            try {
                entry.root?.parent?.removeChild?.(entry.root);
                entry.root?.destroy?.({ children: true });
            } catch { /* ignore */ }
        }
        this._badgesByTokenKey.clear();
    }

    static _removeBadge(tokenKey) {
        const entry = this._badgesByTokenKey.get(tokenKey);
        if (!entry) return;
        this._badgesByTokenKey.delete(tokenKey);
        try {
            entry.root?.parent?.removeChild?.(entry.root);
            entry.root?.destroy?.({ children: true });
        } catch { /* ignore */ }
    }

    static _teardownLayer() {
        this._stopLoop();
        this._clearAllBadges();
        if (this._container && !this._container.destroyed) {
            this._container.parent?.removeChild?.(this._container);
            this._container.destroy?.({ children: true });
        }
        this._container = null;
    }

    static _ensureLoop() {
        if (this._rafId !== null || typeof requestAnimationFrame !== "function") return;
        const tick = (now) => {
            const activeByActor = this.getActiveByActor();
            if (activeByActor.size === 0 || !globalThis.canvas?.ready) {
                this._rafId = null;
                this._clearAllBadges();
                return;
            }
            this._drawFrame(now, false, activeByActor);
            this._rafId = requestAnimationFrame(tick);
        };
        this._rafId = requestAnimationFrame(tick);
    }

    static _stopLoop() {
        if (this._rafId !== null && typeof cancelAnimationFrame === "function") {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }

    static _ensureTokenBadge(tokenKey, labelText) {
        if (!this._container || typeof PIXI?.Text !== "function") return null;
        let entry = this._badgesByTokenKey.get(tokenKey);
        if (!entry) {
            const root = new PIXI.Container();
            if ("eventMode" in root) root.eventMode = "none";
            root.interactiveChildren = false;

            const bg = new PIXI.Graphics();
            const dot = new PIXI.Graphics();
            const text = new PIXI.Text("", {
                fontFamily: "Signika, Segoe UI, sans-serif",
                fontSize: 11,
                fontWeight: "600",
                fill: PILL_TEXT_COLOR,
                dropShadow: true,
                dropShadowColor: 0x000000,
                dropShadowAlpha: 0.72,
                dropShadowBlur: 2,
                dropShadowDistance: 1
            });
            text.anchor?.set?.(0, 0.5);
            text.resolution = Math.max(2, globalThis.window?.devicePixelRatio ?? 2);

            root.addChild(bg);
            root.addChild(dot);
            root.addChild(text);
            this._container.addChild(root);

            entry = { root, bg, dot, text, lastLabel: "" };
            this._badgesByTokenKey.set(tokenKey, entry);
        }

        if (entry.lastLabel !== labelText) {
            entry.lastLabel = labelText;
            entry.text.text = labelText;

            const padX = 8;
            const dotLeadW = 11;
            const rawWidth = Number(entry.text.width);
            const textW = Number.isFinite(rawWidth) && rawWidth > 0
                ? Math.ceil(rawWidth)
                : Math.ceil(labelText.length * 5.7);
            const pillW = padX * 2 + dotLeadW + textW;
            const pillH = 19;

            const dotX = -pillW / 2 + padX + 2.8;
            entry.dot.clear();
            entry.dot.beginFill(PILL_DOT_HALO_COLOR, 0.24);
            entry.dot.drawCircle(dotX, 0, 4.6);
            entry.dot.endFill();
            entry.dot.beginFill(PILL_DOT_CORE_COLOR, 0.92);
            entry.dot.drawCircle(dotX, 0, 2.3);
            entry.dot.endFill();

            entry.text.position?.set?.(-pillW / 2 + padX + dotLeadW, 0);

            entry.bg.clear();
            if (typeof entry.bg.drawRoundedRect === "function") {
                entry.bg.beginFill(0x000000, 0.38);
                entry.bg.drawRoundedRect(-pillW / 2 + 1, -pillH / 2 + 1.5, pillW, pillH, 9.5);
                entry.bg.endFill();

                entry.bg.beginFill(PILL_BG_COLOR, PILL_BG_ALPHA);
                entry.bg.lineStyle(1.2, PILL_BORDER_COLOR, PILL_BORDER_ALPHA);
                entry.bg.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 9.5);
                entry.bg.endFill();
            }
        }

        return entry;
    }

    static _drawFrame(now, staticMode = false, precomputedByActor = null) {
        if (!globalThis.canvas?.ready || !this._container || this._container.destroyed) return;
        const activeByActor = precomputedByActor ?? this.getActiveByActor();
        if (activeByActor.size === 0) {
            this._clearAllBadges();
            return;
        }

        const isGM = Boolean(globalThis.game?.user?.isGM);
        const gridSize = Number(globalThis.canvas.scene?.grid?.size ?? globalThis.canvas.grid?.size) || 100;
        const t = staticMode ? 0 : (now * 0.001);
        const badgeVerticalOffset = isFiresideTokenFlagsMounted()
            ? STACKED_ABOVE_FIRESIDE_OFFSET_Y
            : DEFAULT_BADGE_OFFSET_Y;
        const activeTokenKeys = new Set();

        const placeables = globalThis.canvas.tokens?.placeables ?? [];
        for (let idx = 0; idx < placeables.length; idx += 1) {
            const token = placeables[idx];
            const actorId = token?.actor?.id ?? token?.document?.actorId ?? null;
            if (!actorId) continue;
            const activity = activeByActor.get(actorId);
            if (!activity) continue;
            if (!token.document) continue;
            if (token.document.hidden && !isGM) continue;
            if (token.visible === false || token.mesh?.alpha === 0) continue;

            const doc = token.document;
            const tokW = Number(token.w) || ((Number(doc.width) || 1) * gridSize);
            const tokX = Number.isFinite(token.x) ? token.x : (Number(doc.x) || 0);
            const tokY = Number.isFinite(token.y) ? token.y : (Number(doc.y) || 0);
            const cx = tokX + tokW * 0.5;

            const tokenKey = String(token.id ?? doc.id ?? `${actorId}:${idx}`);
            activeTokenKeys.add(tokenKey);

            const badge = this._ensureTokenBadge(tokenKey, activity.label);
            if (badge?.root) {
                badge.root.position?.set?.(cx, tokY - badgeVerticalOffset);
                if (!staticMode && badge.dot) {
                    badge.dot.alpha = 0.65 + 0.35 * Math.sin(t * 2.4);
                } else if (badge.dot) {
                    badge.dot.alpha = 0.92;
                }
            }
        }

        for (const existingKey of Array.from(this._badgesByTokenKey.keys())) {
            if (!activeTokenKeys.has(existingKey)) {
                this._removeBadge(existingKey);
            }
        }
    }
}
