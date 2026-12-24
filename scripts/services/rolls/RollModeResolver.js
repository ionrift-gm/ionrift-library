/**
 * RollModeResolver
 * Resolves the active client roll/message mode across Foundry v13 (rollMode) and v14 (messageMode),
 * including Ionrift QOL's Half-Blind mode ("halfblind").
 */

const V14_TO_V13 = {
    public: "publicroll",
    gm: "gmroll",
    blind: "blindroll",
    self: "selfroll",
    halfblind: "halfblind"
};

const V13_TO_V14 = {
    publicroll: "public",
    gmroll: "gm",
    blindroll: "blind",
    selfroll: "self",
    halfblind: "halfblind"
};

const CORE_V14_MODES = new Set(["public", "gm", "blind", "self", "ic"]);

/**
 * Checks whether a canonical message mode is currently registered in Foundry's active mode maps.
 * Built-in core modes are always valid; custom module modes (such as "halfblind") are valid only
 * while their provider module has registered them on `CONFIG.ChatMessage.modes` (v14+) or
 * `CONFIG.Dice.rollModes` (v13).
 *
 * @param {string} canonicalMode
 * @returns {boolean}
 */
export function isMessageModeRegistered(canonicalMode) {
    if (CORE_V14_MODES.has(canonicalMode)) return true;

    const v14Modes = globalThis.CONFIG?.ChatMessage?.modes;
    if (v14Modes && typeof v14Modes === "object") {
        return Object.prototype.hasOwnProperty.call(v14Modes, canonicalMode) && Boolean(v14Modes[canonicalMode]);
    }

    const v13Modes = globalThis.CONFIG?.Dice?.rollModes;
    if (v13Modes && typeof v13Modes === "object") {
        const legacyKey = V14_TO_V13[canonicalMode] ?? canonicalMode;
        return Object.prototype.hasOwnProperty.call(v13Modes, legacyKey) && Boolean(v13Modes[legacyKey]);
    }

    return true;
}

/**
 * Self-heals orphaned custom client `core.messageMode` and `core.rollMode` values stored in browser
 * `localStorage` when switching to a world where the mode's provider module (e.g. `ionrift-qol`
 * Half-Blind Rolls) is inactive. Prevents Foundry v14's `ChatMessage.applyMode` from throwing when
 * accessing `CONFIG.ChatMessage.modes[mode].handler`.
 *
 * @returns {Promise<{ healedMessageMode: boolean, healedRollMode: boolean }>}
 */
export async function sanitizeClientRollMode() {
    const result = { healedMessageMode: false, healedRollMode: false };
    const settings = globalThis.game?.settings;
    if (!settings || typeof settings.get !== "function" || typeof settings.set !== "function") {
        return result;
    }

    // Important: In Foundry v14, `CONFIG.Dice.rollModes` is a deprecated Proxy around `CONFIG.ChatMessage.modes`
    // whose `get` trap spreads `{ ...Reflect.get(target, prop) }`, returning a truthy `{}` for ANY nonexistent key.
    // Always prefer `CONFIG.ChatMessage.modes` when present and only touch `CONFIG.Dice.rollModes` on v13.
    const v14Modes = globalThis.CONFIG?.ChatMessage?.modes;
    const v13Modes = (!v14Modes || typeof v14Modes !== "object")
        ? globalThis.CONFIG?.Dice?.rollModes
        : null;

    try {
        if (v14Modes && typeof v14Modes === "object" && settings.settings?.has?.("core.messageMode")) {
            const curMsgMode = settings.get("core", "messageMode");
            if (curMsgMode && !Object.prototype.hasOwnProperty.call(v14Modes, curMsgMode)) {
                await settings.set("core", "messageMode", "public");
                result.healedMessageMode = true;
            }
        }
    } catch {
        /* ignore client storage errors */
    }

    try {
        const hasRollModeSetting = settings.settings?.has
            ? settings.settings.has("core.rollMode")
            : true;
        if ((v14Modes || v13Modes) && hasRollModeSetting) {
            const curRollMode = settings.get("core", "rollMode");
            if (curRollMode) {
                let isValid = true;
                if (v14Modes && typeof v14Modes === "object") {
                    const mappedV14 = V13_TO_V14[curRollMode] ?? curRollMode;
                    isValid = CORE_V14_MODES.has(mappedV14)
                        || (Object.prototype.hasOwnProperty.call(v14Modes, mappedV14) && Boolean(v14Modes[mappedV14]));
                } else if (v13Modes && typeof v13Modes === "object") {
                    isValid = Object.prototype.hasOwnProperty.call(v13Modes, curRollMode) && Boolean(v13Modes[curRollMode]);
                }
                if (!isValid) {
                    const fallback = globalThis.CONST?.DICE_ROLL_MODES?.PUBLIC ?? "publicroll";
                    await settings.set("core", "rollMode", fallback);
                    result.healedRollMode = true;
                }
            }
        }
    } catch {
        /* ignore client storage errors */
    }

    return result;
}

/**
 * Reads the current client's active roll mode setting from Foundry core settings.
 * @returns {string} Raw setting value (e.g. "public", "publicroll", "blind", "blindroll", "halfblind")
 */
export function getClientRollMode() {
    const settings = globalThis.game?.settings;
    if (!settings || typeof settings.get !== "function") return "public";

    try {
        if (settings.settings?.has?.("core.messageMode")) {
            const msgMode = settings.get("core", "messageMode");
            if (msgMode) return String(msgMode);
        }
    } catch {
        /* ignore */
    }

    try {
        const rollMode = settings.get("core", "rollMode");
        if (rollMode) return String(rollMode);
    } catch {
        /* ignore */
    }

    return "public";
}

/**
 * Resolves a requested roll mode (where "client" or null/undefined reads the active client's setting)
 * into normalized v13 (`rollMode`) and v14 (`messageMode`) strings plus visibility flags.
 *
 * @param {string|null|undefined} [requestedMode="client"]
 * @param {{ treatHalfBlindAsBlind?: boolean }} [options]
 * @returns {{ mode: string, rollMode: string, messageMode: string, isBlind: boolean, isGmWhisper: boolean, isSelf: boolean }}
 */
export function resolveRollMode(requestedMode = "client", { treatHalfBlindAsBlind = false } = {}) {
    let raw = (!requestedMode || requestedMode === "client")
        ? getClientRollMode()
        : String(requestedMode);

    raw = raw.toLowerCase().trim();

    let canonical = V13_TO_V14[raw] ?? (V14_TO_V13[raw] ? raw : "public");

    if (treatHalfBlindAsBlind && canonical === "halfblind") {
        canonical = "blind";
    } else if (!isMessageModeRegistered(canonical)) {
        canonical = "public";
    }

    const rollMode = V14_TO_V13[canonical] ?? "publicroll";
    const messageMode = canonical;

    return {
        mode: canonical,
        rollMode,
        messageMode,
        isBlind: canonical === "blind",
        isGmWhisper: canonical === "gm" || canonical === "blind",
        isSelf: canonical === "self"
    };
}

/**
 * Builds the `roll.toMessage(messageData, createOptions)` second argument (`createOptions`)
 * compatible with Foundry v13 (`rollMode`) and v14 (`messageMode`).
 *
 * @param {string|null|undefined} [requestedMode="client"]
 * @param {{ treatHalfBlindAsBlind?: boolean }} [options]
 * @returns {{ rollMode?: string, messageMode?: string }}
 */
export function messageOptionsForMode(requestedMode = "client", options = {}) {
    const resolved = resolveRollMode(requestedMode, options);
    const generation = Number(globalThis.game?.release?.generation ?? 13);
    if (generation >= 14) {
        return { messageMode: resolved.messageMode };
    }
    return { rollMode: resolved.rollMode };
}

/**
 * Applies resolved roll mode (`whisper`, `blind`, `rollMode`) onto a `ChatMessage.create` data payload.
 * Used when posting custom HTML cards (`ChatMessage.create({ content, rolls })`) so that visibility
 * and Dice So Nice animations honor the rolling client's roll mode.
 *
 * @param {object} chatData
 * @param {string|null|undefined} [requestedMode="client"]
 * @param {{ treatHalfBlindAsBlind?: boolean }} [options]
 * @returns {object} New chatData object with visibility fields populated
 */
export function applyRollModeToChatData(chatData = {}, requestedMode = "client", options = {}) {
    const resolved = resolveRollMode(requestedMode, options);
    const out = { ...chatData };

    const gmIds = () => {
        const users = globalThis.game?.users;
        if (!users) return [];
        const gms = typeof users.filter === "function"
            ? users.filter((u) => u.isGM).map((u) => u.id)
            : [];
        if (gms.length === 0 && globalThis.game?.user?.isGM && globalThis.game?.user?.id) {
            return [globalThis.game.user.id];
        }
        return gms;
    };

    if (resolved.isBlind) {
        out.whisper = out.whisper ?? gmIds();
        out.blind = true;
    } else if (resolved.mode === "gm") {
        out.whisper = out.whisper ?? gmIds();
        if (out.blind === undefined) out.blind = false;
    } else if (resolved.isSelf) {
        const selfId = globalThis.game?.user?.id;
        out.whisper = out.whisper ?? (selfId ? [selfId] : []);
        if (out.blind === undefined) out.blind = false;
    }

    if (out.rollMode === undefined) {
        out.rollMode = resolved.rollMode;
    }

    if (typeof globalThis.ChatMessage?.applyRollMode === "function" && !out.whisper && !out.blind) {
        try {
            globalThis.ChatMessage.applyRollMode(out, resolved.rollMode);
        } catch {
            /* ignore if custom mode like halfblind is not recognized by applyRollMode */
        }
    }

    return out;
}
