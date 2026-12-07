/**
 * Passive contract for querying non-destructive encounter suspension state across Ionrift modules.
 * Safe for both Foundry runtime documents and lightweight test mocks.
 */

export const COMBAT_LIFECYCLE_HOOKS = Object.freeze({
    SUSPENDED: "ionrift.combat.suspended",
    RESUMED: "ionrift.combat.resumed"
});

/**
 * Returns true if the given combat is currently suspended (Session Intermission).
 * @param {object|null|undefined} combat
 * @returns {boolean}
 */
export function isCombatSuspended(combat) {
    return Boolean(
        combat?.flags?.ionrift?.suspended?.active ||
        combat?.flags?.["ionrift-world"]?.intermission?.suspended
    );
}

/**
 * Returns true if a combat deletion / exit is part of a non-destructive Session Intermission stash.
 * @param {object|null|undefined} combat
 * @param {object|null|undefined} [options]
 * @returns {boolean}
 */
export function isCombatStashedExit(combat, options = null) {
    return Boolean(
        options?.ionriftStashedExit ||
        combat?.flags?.ionrift?.stashedExit
    );
}

/**
 * Returns true if the given combat is live (active !== false and not suspended).
 * Note: Foundry v14 CombatTracker may bind game.combat to an inactive scene combat,
 * so consumers must verify active !== false rather than relying solely on Boolean(game.combat).
 * @param {object|null|undefined} combat
 * @returns {boolean}
 */
export function isCombatLive(combat) {
    return Boolean(combat && combat.active !== false && !isCombatSuspended(combat));
}

/**
 * Resolves the live, non-suspended Combat applicable to the provided scene (or global combat).
 * @param {object|null|undefined} [scene]
 * @returns {object|null}
 */
export function getLiveCombatForScene(scene = globalThis.canvas?.scene) {
    const matchesScene = (combat) => {
        if (!isCombatLive(combat)) return false;
        if (!scene || !combat.scene) return true;
        return combat.scene.id === scene.id;
    };

    const combats = globalThis.game?.combats;
    if (combats) {
        const list = Array.isArray(combats)
            ? combats
            : Array.from(combats.contents ?? combats);
        const match = list.find(matchesScene);
        if (match) return match;
    }

    const current = globalThis.game?.combat;
    return matchesScene(current) ? current : null;
}

export const CombatStateHelper = Object.freeze({
    COMBAT_LIFECYCLE_HOOKS,
    isCombatSuspended,
    isCombatStashedExit,
    isCombatLive,
    getLiveCombatForScene
});
