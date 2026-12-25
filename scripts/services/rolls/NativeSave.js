/**
 * NativeSave
 * Rolls a saving throw through the dnd5e actor API so proficiency, item and
 * effect bonuses, exhaustion, and advantage all apply.
 */
import { settleAfter } from "./DiceSettle.js";
import { messageOptionsForMode, resolveRollMode } from "./RollModeResolver.js";

/**
 * @param {Actor} actor
 * @param {string} ability  Ability id, for example "con".
 * @param {object} [options]
 * @param {number|null} [options.dc]
 * @param {string} [options.flavor]
 * @param {"normal"|"advantage"|"disadvantage"} [options.rollMode="normal"]
 * @param {string} [options.chatMode="client"]
 * @param {boolean} [options.treatHalfBlindAsBlind=false]
 * @returns {Promise<{ total: number, natD20: number|null, roll: Roll }|null>}
 *   Null when the system has no native save, or another module cancelled the roll.
 */
export async function rollNativeSave(actor, ability, {
    dc = null,
    flavor = "",
    rollMode = "normal",
    chatMode = "client",
    treatHalfBlindAsBlind = false
} = {}) {
    if (globalThis.game?.system?.id !== "dnd5e") return null;

    const modeOptions = { treatHalfBlindAsBlind };
    const target = Number.isFinite(dc) ? dc : undefined;
    let work = null;

    if (typeof actor?.rollSavingThrow === "function") {
        const config = { ability };
        if (target !== undefined) config.target = target;
        if (rollMode === "advantage") config.advantage = true;
        if (rollMode === "disadvantage") config.disadvantage = true;

        const visibility = messageOptionsForMode(chatMode, modeOptions);
        const message = { rollMode: visibility.messageMode ?? visibility.rollMode };
        if (flavor) message.data = { flavor };

        work = () => actor.rollSavingThrow(config, { configure: false }, message);
    } else if (typeof actor?.rollAbilitySave === "function") {
        const legacy = {
            chatMessage: true,
            fastForward: true,
            rollMode: resolveRollMode(chatMode, modeOptions).rollMode,
            advantage: rollMode === "advantage",
            disadvantage: rollMode === "disadvantage"
        };
        if (target !== undefined) legacy.targetValue = target;
        if (flavor) legacy.flavor = flavor;

        work = () => actor.rollAbilitySave(ability, legacy);
    }

    if (!work) return null;

    const rolled = await settleAfter(work);
    const roll = Array.isArray(rolled) ? rolled[0] : rolled;
    if (!roll) return null;
    return { total: roll.total ?? 0, natD20: keptD20(roll), roll };
}

/**
 * The d20 that counted, which is not always the first one rolled.
 * @param {Roll} roll
 * @returns {number|null}
 */
function keptD20(roll) {
    const results = roll.dice?.[0]?.results ?? roll.terms?.[0]?.results ?? [];
    const kept = results.find((entry) => entry.active !== false) ?? results[0];
    return kept?.result ?? null;
}
