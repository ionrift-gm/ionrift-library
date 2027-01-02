/**
 * Rotation-lock-agnostic token body & gaze facing tracker for Ionrift modules.
 *
 * When token artwork rotation is locked (`lockRotation: true`, standard for portrait tokens
 * and `ionrift-qol`), `token.document.rotation` stays at `0` during movement.
 * `TokenFacingService` tracks each token's live screen-space facing angle (in radians:
 * `0` = East, `Math.PI / 2` = South, `Math.PI` = West, `-Math.PI / 2` = North) across
 * Foundry v12/v13/v14 movement waypoints, explicit rotations, and target/action orienting.
 *
 * Separates authoritative character body/mouth facing (used by cold breath condensation,
 * purge spouts, directional vision cones, and default prop hand placement) from per-prop
 * radial drag offsets (such as dragging a tavern mug to a character's off-hand).
 */

export const TOKEN_FACING_HOOK = "ionrift.tokenFacingChanged";
const DEFAULT_FACING_RAD = Math.PI / 2;
const MIN_STEP_DIST_PX = 2;

export function normalizeAngleRad(rad) {
    const n = Number(rad);
    if (!Number.isFinite(n)) return DEFAULT_FACING_RAD;
    return Math.atan2(Math.sin(n), Math.cos(n));
}

export function foundryRotationDegToScreenRad(rotDeg) {
    const normalized = (((Number(rotDeg) || 0) % 360) + 360) % 360;
    return normalizeAngleRad(((normalized + 90) * Math.PI) / 180);
}

export function screenRadToFoundryRotationDeg(rad) {
    const deg = ((Number(rad) || 0) * 180) / Math.PI - 90;
    const normalized = (((deg % 360) + 360) % 360);
    return Math.abs(normalized - 360) < 1e-6 ? 0 : normalized;
}

function extractMovementVector(doc, movement) {
    const passed = Array.isArray(movement?.passed?.waypoints) ? movement.passed.waypoints : [];
    const origin = movement?.origin ?? { x: Number(doc?.x) || 0, y: Number(doc?.y) || 0 };
    if (passed.length >= 2) {
        for (let i = passed.length - 1; i >= 1; i--) {
            const dx = Number(passed[i]?.x ?? 0) - Number(passed[i - 1]?.x ?? 0);
            const dy = Number(passed[i]?.y ?? 0) - Number(passed[i - 1]?.y ?? 0);
            if (Math.hypot(dx, dy) >= MIN_STEP_DIST_PX) return { dx, dy };
        }
    }
    if (passed.length === 1) {
        const dx = Number(passed[0]?.x ?? origin.x) - Number(origin.x ?? 0);
        const dy = Number(passed[0]?.y ?? origin.y) - Number(origin.y ?? 0);
        if (Math.hypot(dx, dy) >= MIN_STEP_DIST_PX) return { dx, dy };
    }
    if (movement?.destination) {
        const dx = Number(movement.destination.x ?? origin.x) - Number(origin.x ?? 0);
        const dy = Number(movement.destination.y ?? origin.y) - Number(origin.y ?? 0);
        if (Math.hypot(dx, dy) >= MIN_STEP_DIST_PX) return { dx, dy };
    }
    return null;
}

function resolveTokenRef(tokenOrId) {
    if (!tokenOrId) return { tokenId: null, tokenObj: null };
    if (typeof tokenOrId === "string") {
        const tokenObj = globalThis.canvas?.tokens?.get?.(tokenOrId)
            ?? globalThis.canvas?.scene?.tokens?.get?.(tokenOrId)
            ?? null;
        return { tokenId: tokenOrId, tokenObj };
    }
    const tokenId = tokenOrId.id ?? tokenOrId.document?.id ?? tokenOrId._id ?? null;
    return { tokenId: tokenId ? String(tokenId) : null, tokenObj: tokenOrId };
}

function resolveTokenCenter(tokenObj) {
    if (!tokenObj) return null;
    if (tokenObj.center && Number.isFinite(tokenObj.center.x) && Number.isFinite(tokenObj.center.y)) {
        return { x: tokenObj.center.x, y: tokenObj.center.y };
    }
    const doc = tokenObj.document ?? tokenObj;
    const gridSize = Number(globalThis.canvas?.grid?.size) || 100;
    const w = Number(tokenObj.w) || ((Number(doc?.width) || 1) * gridSize);
    const h = Number(tokenObj.h) || ((Number(doc?.height) || 1) * gridSize);
    const x = Number.isFinite(tokenObj.x) ? tokenObj.x : Number(doc?.x);
    const y = Number.isFinite(tokenObj.y) ? tokenObj.y : Number(doc?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: x + w * 0.5, y: y + h * 0.5 };
}

export class TokenFacingService {
    static _initialized = false;
    static _activeSceneId = null;
    static _facingByTokenId = new Map();
    static _hookIds = [];

    static normalizeAngleRad = normalizeAngleRad;
    static foundryRotationDegToScreenRad = foundryRotationDegToScreenRad;
    static screenRadToFoundryRotationDeg = screenRadToFoundryRotationDeg;

    static init() {
        if (this._initialized) return;
        this._initialized = true;

        const HooksObj = globalThis.Hooks;
        if (HooksObj && typeof HooksObj.on === "function") {
            const onHook = (name, fn) => {
                const id = HooksObj.on(name, fn);
                this._hookIds.push([name, id]);
            };

            onHook("canvasReady", (canvasArg) => {
                const nextSceneId = canvasArg?.scene?.id ?? globalThis.canvas?.scene?.id ?? null;
                if (this._activeSceneId && nextSceneId && this._activeSceneId !== nextSceneId) {
                    this.reset();
                }
                this._activeSceneId = nextSceneId;
            });

            onHook("canvasTearDown", () => {
                this.reset();
            });

            onHook("preUpdateToken", (doc, change, options) => {
                if (!doc?.id) return;
                if (change?.rotation !== undefined) {
                    this.recordTokenRotationDeg(doc.id, Number(change.rotation));
                    return;
                }
                const hasDirectX = change?.x !== undefined;
                const hasDirectY = change?.y !== undefined;
                const waypoints = Array.isArray(options?.movement?.[doc.id]?.waypoints)
                    ? options.movement[doc.id].waypoints
                    : null;
                const lastWp = waypoints && waypoints.length > 0 ? waypoints[waypoints.length - 1] : null;
                const hasWp = Boolean(lastWp && (lastWp.x !== undefined || lastWp.y !== undefined));
                if (!hasDirectX && !hasDirectY && !hasWp) return;

                const prevX = Number(doc.x) || 0;
                const prevY = Number(doc.y) || 0;
                const nextX = hasDirectX
                    ? Number(change.x)
                    : (lastWp?.x !== undefined ? Number(lastWp.x) : prevX);
                const nextY = hasDirectY
                    ? Number(change.y)
                    : (lastWp?.y !== undefined ? Number(lastWp.y) : prevY);
                this.recordTokenStepAngle(doc.id, nextX - prevX, nextY - prevY);
            });

            onHook("moveToken", (doc, movement) => {
                if (!doc?.id) return;
                const vec = extractMovementVector(doc, movement);
                if (vec) {
                    this.recordTokenStepAngle(doc.id, vec.dx, vec.dy);
                }
            });

            onHook("updateToken", (doc, change) => {
                if (!doc?.id) return;
                if (change?.rotation !== undefined) {
                    this.recordTokenRotationDeg(doc.id, Number(change.rotation));
                }
            });

            onHook("deleteToken", (doc) => {
                if (doc?.id) {
                    this.clearToken(doc.id);
                }
            });
        }

        if (globalThis.canvas?.ready) {
            this._activeSceneId = globalThis.canvas.scene?.id ?? null;
        }
    }

    static destroy() {
        const HooksObj = globalThis.Hooks;
        if (HooksObj && typeof HooksObj.off === "function") {
            for (const [name, id] of this._hookIds) {
                HooksObj.off(name, id);
            }
        }
        this._hookIds = [];
        this.reset();
        this._activeSceneId = null;
        this._initialized = false;
    }

    static reset() {
        this._facingByTokenId.clear();
    }

    static clearToken(tokenOrId) {
        const { tokenId } = resolveTokenRef(tokenOrId);
        if (!tokenId) return false;
        return this._facingByTokenId.delete(tokenId);
    }

    static recordTokenStepAngle(tokenId, dx, dy) {
        if (!tokenId || Math.hypot(dx, dy) < MIN_STEP_DIST_PX) return null;
        return this.setFacingRad(tokenId, Math.atan2(dy, dx), "move");
    }

    static recordTokenRotationDeg(tokenId, rotDeg) {
        if (!tokenId || !Number.isFinite(rotDeg)) return null;
        return this.setFacingRad(tokenId, foundryRotationDegToScreenRad(rotDeg), "rotate");
    }

    static setFacingRad(tokenOrId, angleRad, source = "manual") {
        const { tokenId } = resolveTokenRef(tokenOrId);
        if (!tokenId || !Number.isFinite(Number(angleRad))) return null;

        const normalized = normalizeAngleRad(Number(angleRad));
        const prev = this._facingByTokenId.get(tokenId);
        const now = Date.now();
        const updatedAt = prev && now <= prev.updatedAt ? prev.updatedAt + 1 : now;
        const entry = {
            angleRad: normalized,
            updatedAt,
            source: String(source || "manual")
        };
        this._facingByTokenId.set(tokenId, entry);

        const changed = !prev || Math.abs(normalizeAngleRad(normalized - prev.angleRad)) > 0.005 || prev.source !== entry.source;
        if (changed && typeof globalThis.Hooks?.callAll === "function") {
            globalThis.Hooks.callAll(TOKEN_FACING_HOOK, {
                tokenId,
                angleRad: normalized,
                updatedAt,
                source: entry.source
            });
        }
        return entry;
    }

    static setFacingToward(tokenOrId, targetPoint, source = "target") {
        const { tokenId, tokenObj } = resolveTokenRef(tokenOrId);
        if (!tokenId || !targetPoint) return null;
        const tx = Number(targetPoint.x);
        const ty = Number(targetPoint.y);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;

        const center = resolveTokenCenter(tokenObj);
        if (!center) return null;
        const dx = tx - center.x;
        const dy = ty - center.y;
        if (Math.hypot(dx, dy) < MIN_STEP_DIST_PX) return null;
        return this.setFacingRad(tokenId, Math.atan2(dy, dx), source);
    }

    static getEntry(tokenOrId) {
        const { tokenId } = resolveTokenRef(tokenOrId);
        if (!tokenId) return null;
        const entry = this._facingByTokenId.get(tokenId);
        return entry ? { ...entry } : null;
    }

    static getFacingRad(tokenOrId, { fallbackRad = DEFAULT_FACING_RAD } = {}) {
        const { tokenId, tokenObj } = resolveTokenRef(tokenOrId);
        if (tokenId) {
            const live = this._facingByTokenId.get(tokenId);
            if (live && Number.isFinite(live.angleRad)) {
                return live.angleRad;
            }
        }

        const doc = tokenObj?.document ?? tokenObj;
        if (doc && typeof doc === "object") {
            const isRotationLocked = Boolean(doc.lockRotation);
            const sightAngle = Number(doc.sight?.angle ?? 360);
            const hasDirectionalCone = Boolean(doc.sight?.enabled && Number.isFinite(sightAngle) && sightAngle < 360);

            if (!isRotationLocked || hasDirectionalCone) {
                const rotDeg = Number(doc.rotation ?? tokenObj?.rotation ?? 0) || 0;
                const normalizedDeg = (((rotDeg % 360) + 360) % 360);
                if (hasDirectionalCone || (normalizedDeg > 0.5 && normalizedDeg < 359.5)) {
                    return foundryRotationDegToScreenRad(normalizedDeg);
                }
            }
        }

        return Number.isFinite(Number(fallbackRad))
            ? normalizeAngleRad(Number(fallbackRad))
            : DEFAULT_FACING_RAD;
    }

    static getFacingDeg(tokenOrId, options = {}) {
        return screenRadToFoundryRotationDeg(this.getFacingRad(tokenOrId, options));
    }

    static getFacingVector(tokenOrId, options = {}) {
        const angleRad = this.getFacingRad(tokenOrId, options);
        return {
            x: Math.cos(angleRad),
            y: Math.sin(angleRad),
            angleRad
        };
    }
}
