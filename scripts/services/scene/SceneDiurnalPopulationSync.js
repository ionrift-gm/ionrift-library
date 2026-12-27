import { MODULE_ID } from "../../data/moduleId.js";
import { MAP_ENCLOSURES, MAP_SCALES } from "../../data/mapDefinitionConstants.js";
import { MapDefinitionService } from "./MapDefinitionService.js";
import { SceneDiurnalLightSync } from "./SceneDiurnalLightSync.js";
import { getLiveCombatForScene, isCombatLive } from "../../utils/CombatStateHelper.js";

export const DIURNAL_POPULATION_FLAG = "diurnalPopulation";

export const DIURNAL_SCHEDULE = Object.freeze({
    ALWAYS: "always",
    DAY: "day",
    NIGHT: "night"
});

const VALID_SCHEDULES = new Set(Object.values(DIURNAL_SCHEDULE));

const EXCLUDED_ACTOR_TYPES = new Set([
    "character",
    "pc",
    "player",
    "party",
    "loot",
    "hazard",
    "vehicle",
    "trap",
    "group"
]);

const ALWAYS_ARCHETYPES = new Set(["guard", "soldier"]);
const ALWAYS_ROLE_RE = /\b(guard|watch|watchman|watchmen|constable|bailiff|sheriff|warden|sentinel|sentry|militia|soldier|sergeant|captain|lieutenant|knight|marshal|patrol|bouncer)\b/i;
const BEGGAR_ROLE_RE = /\b(beggar|urchin|vagrant|drunkard|mendicant|waif)\b/i;
const NIGHT_ROLE_RE = /\b(thief|thieves|cutpurse|pickpocket|smuggler|thug|assassin|spy|fence|burglar|footpad|cutthroat|prowler|bandit|poacher|mugger|rogue)\b/i;

function readFlag(doc, scope, key) {
    if (!doc) return undefined;
    try {
        if (typeof doc.getFlag === "function") {
            const val = doc.getFlag(scope, key);
            if (val !== undefined) return val;
        }
    } catch {
        // Ignore unregistered or inactive module scope errors.
    }
    return doc.flags?.[scope]?.[key];
}

function readScopeFlags(doc, scope) {
    if (!doc) return null;
    const raw = doc.flags?.[scope];
    if (raw && typeof raw === "object" && Object.keys(raw).length > 0) {
        return raw;
    }
    return null;
}

function safeGetSetting(scope, key) {
    try {
        return globalThis.game?.settings?.get?.(scope, key);
    } catch {
        return undefined;
    }
}

function getCollectionList(collection) {
    if (!collection) return [];
    if (Array.isArray(collection)) return collection;
    if (Array.isArray(collection.contents)) return collection.contents;
    if (typeof collection.values === "function") return Array.from(collection.values());
    return [];
}

function fnv1aHash(str) {
    let hash = 0x811c9dc5;
    const input = String(str || "token");
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

function isOwnedByNonGMPlayer(actor) {
    if (!actor?.ownership) return false;
    const users = getCollectionList(globalThis.game?.users);
    return users.some((user) => user && !user.isGM && actor.ownership[user.id] === 3);
}

function setDottedProperty(target, path, value) {
    const parts = path.split(".");
    let cursor = target;
    for (let i = 0; i < parts.length - 1; i += 1) {
        const key = parts[i];
        if (!cursor[key] || typeof cursor[key] !== "object") {
            cursor[key] = {};
        }
        cursor = cursor[key];
    }
    cursor[parts[parts.length - 1]] = value;
}

/**
 * Synchronizes visibility of Civics-managed NPC tokens on confirmed sky-exposed
 * `tactical` and `settlement` scenes against the active campaign clock.
 */
export class SceneDiurnalPopulationSync {
    static _boundHooksRef = null;
    static _lastMinuteByScene = new Map();

    static resolveScheduleFromCivicsData(civicsData) {
        if (!civicsData || typeof civicsData !== "object") return DIURNAL_SCHEDULE.DAY;

        const identity = (civicsData.identity && typeof civicsData.identity === "object")
            ? civicsData.identity
            : {};

        const explicit = String(civicsData.schedule ?? identity.schedule ?? "").toLowerCase().trim();
        if (VALID_SCHEDULES.has(explicit)) return explicit;

        const crowdBucket = String(civicsData.crowdBucket ?? identity.crowdBucket ?? "").toLowerCase().trim();
        const archetype = String(
            civicsData.roleArchetype ?? civicsData.archetype ?? identity.roleArchetype ?? identity.archetype ?? ""
        ).toLowerCase().trim();
        const pillar = String(
            civicsData.rolePillar ?? civicsData.pillar ?? identity.rolePillar ?? identity.pillar ?? ""
        ).toLowerCase().trim();
        const occupation = String(civicsData.occupation ?? identity.occupation ?? "").trim();
        const role = String(civicsData.role ?? identity.role ?? "").trim();
        const roleText = `${occupation} ${role}`.trim();

        // 24-hour Town Guard, Watch, and Martial roles
        if (
            crowdBucket === "watch"
            || ALWAYS_ARCHETYPES.has(archetype)
            || pillar === "martial"
            || (roleText && ALWAYS_ROLE_RE.test(roleText))
        ) {
            return DIURNAL_SCHEDULE.ALWAYS;
        }

        // 24-hour Beggars (V1 policy)
        if (archetype === "beggar" || (roleText && BEGGAR_ROLE_RE.test(roleText))) {
            return DIURNAL_SCHEDULE.ALWAYS;
        }

        // Nocturnal Shadow / Thieves
        if (
            archetype === "thief"
            || pillar === "shadow"
            || (roleText && NIGHT_ROLE_RE.test(roleText))
        ) {
            return DIURNAL_SCHEDULE.NIGHT;
        }

        return DIURNAL_SCHEDULE.DAY;
    }

    static resolveTokenSchedule(tokenDoc) {
        if (!tokenDoc) return null;

        const actor = tokenDoc.actor
            ?? (tokenDoc.actorId ? globalThis.game?.actors?.get?.(tokenDoc.actorId) : null)
            ?? null;

        const actorType = String(actor?.type ?? "").toLowerCase().trim();
        if (actorType && EXCLUDED_ACTOR_TYPES.has(actorType)) return null;
        if (isOwnedByNonGMPlayer(actor)) return null;

        const explicitCandidates = [
            readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG)?.schedule,
            readFlag(tokenDoc, "ionrift-civics", "schedule"),
            actor ? readFlag(actor, MODULE_ID, DIURNAL_POPULATION_FLAG)?.schedule : undefined,
            actor ? readFlag(actor, "ionrift-civics", "schedule") : undefined
        ];
        for (const candidate of explicitCandidates) {
            const norm = String(candidate ?? "").toLowerCase().trim();
            if (VALID_SCHEDULES.has(norm)) return norm;
        }

        const actorCivics = actor ? readScopeFlags(actor, "ionrift-civics") : null;
        const tokenCivics = readScopeFlags(tokenDoc, "ionrift-civics");
        if (!tokenCivics && !actorCivics) return null;

        const merged = {
            ...(actorCivics || {}),
            ...(tokenCivics || {}),
            identity: {
                ...(actorCivics?.identity && typeof actorCivics.identity === "object" ? actorCivics.identity : {}),
                ...(tokenCivics?.identity && typeof tokenCivics.identity === "object" ? tokenCivics.identity : {})
            }
        };
        return this.resolveScheduleFromCivicsData(merged);
    }

    static isScheduleOnShift(schedule, dayMinutes, tokenSeed) {
        if (schedule === DIURNAL_SCHEDULE.ALWAYS) return true;

        const mins = ((Number(dayMinutes) % 1440) + 1440) % 1440;
        const hash = fnv1aHash(tokenSeed);

        if (schedule === DIURNAL_SCHEDULE.DAY) {
            const morningOffset = (hash % 61) - 30;
            const eveningOffset = ((hash >>> 8) % 91) - 45;
            const startMin = 390 + morningOffset;
            const endMin = 1185 + eveningOffset;
            return mins >= startMin && mins < endMin;
        }

        if (schedule === DIURNAL_SCHEDULE.NIGHT) {
            const duskOffset = (hash % 61) - 30;
            const dawnOffset = ((hash >>> 8) % 61) - 30;
            const startMin = 1200 + duskOffset;
            const endMin = 300 + dawnOffset;
            return mins >= startMin || mins < endMin;
        }

        return true;
    }

    static isEnabled(scene) {
        if (readFlag(scene, MODULE_ID, "diurnalPopulationEnabled") === false) {
            return false;
        }
        if (globalThis.game?.modules?.get?.("ionrift-civics")?.active) {
            const settingVal = safeGetSetting("ionrift-civics", "diurnalSchedules");
            if (settingVal === false) return false;
        }
        return true;
    }

    static isEligibleDefinition(definition) {
        return Boolean(
            definition?.isConfirmed
            && (definition.scale === MAP_SCALES.TACTICAL || definition.scale === MAP_SCALES.SETTLEMENT)
            && (definition.enclosure === MAP_ENCLOSURES.OUTDOOR || definition.enclosure === MAP_ENCLOSURES.MIXED)
        );
    }

    static async _applyTokenUpdates(scene, updates) {
        if (!scene || !Array.isArray(updates) || updates.length === 0) return 0;

        if (typeof scene.updateEmbeddedDocuments === "function") {
            await scene.updateEmbeddedDocuments("Token", updates, { ionriftDiurnalSync: true });
            return updates.length;
        }

        const tokens = getCollectionList(scene.tokens);
        const byId = new Map();
        for (const tok of tokens) {
            const tid = tok?.id ?? tok?._id;
            if (tid) byId.set(tid, tok);
        }

        for (const entry of updates) {
            const { _id, ...patch } = entry;
            const tok = byId.get(_id);
            if (!tok) continue;
            if (typeof tok.update === "function") {
                await tok.update(patch, { ionriftDiurnalSync: true });
            } else {
                for (const [k, v] of Object.entries(patch)) {
                    setDottedProperty(tok, k, v);
                }
            }
        }
        return updates.length;
    }

    static async restoreAllManagedTokens(scene) {
        if (!scene) return 0;
        const updates = [];
        for (const tokenDoc of getCollectionList(scene.tokens)) {
            const tokenId = tokenDoc?.id ?? tokenDoc?._id;
            if (!tokenId) continue;
            const state = readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG);
            if (state?.hiddenByDiurnal !== true) continue;
            const patch = {
                _id: tokenId,
                [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                    ...state,
                    hiddenByDiurnal: false,
                    manualWake: false
                }
            };
            if (tokenDoc.hidden === true) {
                patch.hidden = false;
            }
            updates.push(patch);
        }
        return this._applyTokenUpdates(scene, updates);
    }

    static async syncScene(scene = globalThis.canvas?.scene, { definition = null, source = "arrival" } = {}) {
        if (!scene) return null;

        if (source === "confirm" || source === "setting") {
            if (!globalThis.game?.user?.isGM) return null;
        } else if (!SceneDiurnalLightSync.isResponsibleGM()) {
            return null;
        }

        const def = definition || MapDefinitionService.resolve(scene);
        const enabled = this.isEnabled(scene);
        const eligible = this.isEligibleDefinition(def);

        if (!enabled || !eligible) {
            this._lastMinuteByScene.delete(scene.id);
            await this.restoreAllManagedTokens(scene);
            return { synced: false, reason: !enabled ? "disabled" : "ineligible-scene" };
        }

        if (!SceneDiurnalLightSync.hasActiveWorldClock()) {
            return { synced: false, reason: "no-clock" };
        }

        const liveCombat = getLiveCombatForScene(scene);
        if (liveCombat && isCombatLive(liveCombat) && liveCombat.started !== false) {
            return { synced: false, reason: "combat-active" };
        }

        const dayMinutes = SceneDiurnalLightSync.resolveDayMinutes();
        const minuteBucket = Math.floor(dayMinutes);
        if (source === "time" && this._lastMinuteByScene.get(scene.id) === minuteBucket) {
            return { synced: true, throttled: true };
        }
        this._lastMinuteByScene.set(scene.id, minuteBucket);

        const updates = [];
        for (const tokenDoc of getCollectionList(scene.tokens)) {
            const tokenId = tokenDoc?.id ?? tokenDoc?._id;
            if (!tokenId) continue;

            const state = readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG) || {};
            const schedule = this.resolveTokenSchedule(tokenDoc);

            if (!schedule || schedule === DIURNAL_SCHEDULE.ALWAYS) {
                if (state.hiddenByDiurnal === true) {
                    const patch = {
                        _id: tokenId,
                        [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                            ...state,
                            hiddenByDiurnal: false,
                            manualWake: false
                        }
                    };
                    if (tokenDoc.hidden === true) {
                        patch.hidden = false;
                    }
                    updates.push(patch);
                }
                continue;
            }

            const seed = tokenDoc.id || tokenDoc._id || tokenDoc.name;
            const onShift = this.isScheduleOnShift(schedule, dayMinutes, seed);

            if (onShift) {
                if (tokenDoc.hidden === true && state.hiddenByDiurnal === true) {
                    updates.push({
                        _id: tokenId,
                        hidden: false,
                        [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                            ...state,
                            hiddenByDiurnal: false,
                            manualWake: false
                        }
                    });
                } else if (state.manualWake === true || state.hiddenByDiurnal === true) {
                    updates.push({
                        _id: tokenId,
                        [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                            ...state,
                            hiddenByDiurnal: false,
                            manualWake: false
                        }
                    });
                }
            } else if (state.manualWake === true) {
                if (tokenDoc.hidden === true) {
                    updates.push({
                        _id: tokenId,
                        [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                            ...state,
                            hiddenByDiurnal: true,
                            manualWake: false
                        }
                    });
                }
            } else if (tokenDoc.hidden === false) {
                updates.push({
                    _id: tokenId,
                    hidden: true,
                    [`flags.${MODULE_ID}.${DIURNAL_POPULATION_FLAG}`]: {
                        ...state,
                        hiddenByDiurnal: true,
                        manualWake: false
                    }
                });
            }
        }

        const updatedCount = await this._applyTokenUpdates(scene, updates);
        return { synced: true, updatedCount, dayMinutes };
    }

    static _onPreUpdateToken(tokenDoc, change, options) {
        if (options?.ionriftDiurnalSync === true) return;
        if (typeof change?.hidden !== "boolean") return;

        const state = readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG);
        if (!state || typeof state !== "object") return;

        if (change.hidden === false && state.hiddenByDiurnal === true) {
            change.flags = change.flags ?? {};
            change.flags[MODULE_ID] = change.flags[MODULE_ID] ?? {};
            change.flags[MODULE_ID][DIURNAL_POPULATION_FLAG] = {
                ...state,
                hiddenByDiurnal: false,
                manualWake: true
            };
        } else if (change.hidden === true && state.manualWake === true) {
            change.flags = change.flags ?? {};
            change.flags[MODULE_ID] = change.flags[MODULE_ID] ?? {};
            change.flags[MODULE_ID][DIURNAL_POPULATION_FLAG] = {
                ...state,
                hiddenByDiurnal: true,
                manualWake: false
            };
        }
    }

    static init() {
        if (!globalThis.Hooks?.on || this._boundHooksRef === globalThis.Hooks) return;
        this._boundHooksRef = globalThis.Hooks;
        this._lastMinuteByScene.clear();

        globalThis.Hooks.on("canvasReady", () => {
            this.syncScene(globalThis.canvas?.scene, { source: "arrival" });
        });
        globalThis.Hooks.on("updateWorldTime", () => {
            this.syncScene(globalThis.canvas?.scene, { source: "time" });
        });
        globalThis.Hooks.on("calendaria.dateTimeChange", () => {
            this.syncScene(globalThis.canvas?.scene, { source: "time" });
        });
        globalThis.Hooks.on("simple-calendar-date-time-change", () => {
            this.syncScene(globalThis.canvas?.scene, { source: "time" });
        });
        globalThis.Hooks.on("deleteCombat", () => {
            this.syncScene(globalThis.canvas?.scene, { source: "combat-end" });
        });
        globalThis.Hooks.on("preUpdateToken", (tokenDoc, change, options) => {
            this._onPreUpdateToken(tokenDoc, change, options);
        });
    }
}
