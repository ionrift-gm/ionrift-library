import { MODULE_ID } from "../../data/moduleId.js";
import { MAP_ENCLOSURES, MAP_SCALES } from "../../data/mapDefinitionConstants.js";
import { MapDefinitionService } from "./MapDefinitionService.js";
import { SceneDiurnalLightSync } from "./SceneDiurnalLightSync.js";
import { getLiveCombatForScene, isCombatLive } from "../../utils/CombatStateHelper.js";

export const DIURNAL_POPULATION_FLAG = "diurnalPopulation";

export const DIURNAL_SCHEDULE = Object.freeze({
    ALWAYS: "always",
    DAY: "day",
    LATE: "late",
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
const LATE_ARCHETYPES = new Set(["performer"]);
const ALWAYS_ROLE_RE = /\b(guard|watch|watchman|watchmen|constable|bailiff|sheriff|warden|sentinel|sentry|militia|soldier|sergeant|captain|lieutenant|knight|marshal|patrol|bouncer)\b/i;
const BEGGAR_ROLE_RE = /\b(beggar|urchin|vagrant|drunkard|mendicant|waif)\b/i;
const NIGHT_ROLE_RE = /\b(thief|thieves|cutpurse|pickpocket|smuggler|thug|assassin|spy|fence|burglar|footpad|cutthroat|prowler|bandit|poacher|mugger|rogue)\b/i;
const LATE_ROLE_RE = /\b(innkeeper|barkeep|barkeeper|bartender|barmaid|barman|tapster|publican|tavernkeeper|alewife|hostler|ostler|server|waiter|waitress|serving|taproom|tavern|patron|reveler|barfly|tippler|cook|brewer|bard|minstrel|performer|troubadour|musician|fiddler|piper|singer|entertainer|jester|storyteller|actor|thespian|gambler|cardsharp|courtesan|host|hostess)\b/i;
const TAVERN_VENUE_RE = /\b(tavern|inn|pub|alehouse|taproom|taphouse|bar|barroom|bistro|saloon|meadhall|canteen)\b/i;
const TAVERN_PIN_ICON_RE = /\b(tankard|mug|beer|ale|stein|wine|goblet)\b/i;
const TAVERN_ROOM_ROLE_RE = /\b(innkeeper|barkeep|barkeeper|bartender|barmaid|barman|tapster|publican|tavernkeeper|alewife|taproom|tavern|patron|reveler|barfly|tippler)\b/i;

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

function ccw(ax, ay, bx, by, cx, cy) {
    return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    return (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy))
        && (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
}

function extractSolidWallSegments(scene) {
    const segments = [];
    for (const wall of getCollectionList(scene?.walls)) {
        const coords = wall?.c ?? wall?.document?.c;
        if (!Array.isArray(coords) || coords.length < 4) continue;
        const move = wall?.move ?? wall?.document?.move;
        if (move === 0) continue;
        const door = Number(wall?.door ?? wall?.document?.door ?? 0);
        const ds = Number(wall?.ds ?? wall?.document?.ds ?? 0);
        // Open doors (ds === 1) remain doorways between interior and street unless closed;
        // treat door frames as room boundaries too so open tavern front doors still enclose the taproom.
        if (door > 0 && ds === 1) {
            // Keep door threshold as an architectural room boundary.
        }
        const x1 = Number(coords[0]);
        const y1 = Number(coords[1]);
        const x2 = Number(coords[2]);
        const y2 = Number(coords[3]);
        if (Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
            segments.push([x1, y1, x2, y2]);
        }
    }
    return segments;
}

function rayBlockedBySegments(p1, p2, segments) {
    for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i];
        if (segmentsIntersect(p1.x, p1.y, p2.x, p2.y, seg[0], seg[1], seg[2], seg[3])) {
            return true;
        }
    }
    return false;
}

function isPointEnclosedByWalls(point, gridSize, segments) {
    if (!segments || segments.length < 3) return false;
    const rayLen = gridSize * 14;
    const dirs = 12;
    let hits = 0;
    for (let i = 0; i < dirs; i += 1) {
        const ang = (i / dirs) * Math.PI * 2;
        const dest = {
            x: point.x + Math.cos(ang) * rayLen,
            y: point.y + Math.sin(ang) * rayLen
        };
        if (rayBlockedBySegments(point, dest, segments)) {
            hits += 1;
        }
    }
    return (hits / dirs) >= 0.58;
}

function resolveTokenCenter(tokenDoc, gridSize) {
    const x = Number(tokenDoc?.x);
    const y = Number(tokenDoc?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const w = Math.max(0.5, Number(tokenDoc?.width) || 1) * gridSize;
    const h = Math.max(0.5, Number(tokenDoc?.height) || 1) * gridSize;
    return { x: x + w / 2, y: y + h / 2, elevation: Number(tokenDoc?.elevation) || 0 };
}

function testRegionContainsPoint(region, center) {
    if (!region || !center) return false;
    if (typeof region.testPoint === "function") {
        try {
            return Boolean(region.testPoint(center));
        } catch {
            // Fall through to shape bounds fallback.
        }
    }
    for (const shape of getCollectionList(region.shapes)) {
        const type = String(shape?.type ?? "").toLowerCase();
        if (type === "rectangle" || (!type && Number.isFinite(Number(shape?.width)))) {
            const sx = Number(shape.x) || 0;
            const sy = Number(shape.y) || 0;
            const sw = Number(shape.width) || 0;
            const sh = Number(shape.height) || 0;
            if (center.x >= sx && center.x <= sx + sw && center.y >= sy && center.y <= sy + sh) {
                return true;
            }
        }
    }
    return false;
}

function hasDirectTavernRoomSignal(tokenDoc) {
    const actor = tokenDoc?.actor
        ?? (tokenDoc?.actorId ? globalThis.game?.actors?.get?.(tokenDoc.actorId) : null)
        ?? null;
    const tokenCivics = readScopeFlags(tokenDoc, "ionrift-civics");
    const actorCivics = actor ? readScopeFlags(actor, "ionrift-civics") : null;
    const ident = {
        ...(actorCivics?.identity && typeof actorCivics.identity === "object" ? actorCivics.identity : {}),
        ...(tokenCivics?.identity && typeof tokenCivics.identity === "object" ? tokenCivics.identity : {})
    };
    const bucket = String(tokenCivics?.crowdBucket ?? actorCivics?.crowdBucket ?? ident.crowdBucket ?? "").toLowerCase().trim();
    if (bucket === "tavern") return true;
    const combined = `${tokenDoc?.name ?? ""} ${actor?.name ?? ""} ${tokenCivics?.occupation ?? ""} ${actorCivics?.occupation ?? ""} ${ident.occupation ?? ""} ${ident.role ?? ""}`.trim();
    return Boolean(combined && TAVERN_ROOM_ROLE_RE.test(combined));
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
        if (VALID_SCHEDULES.has(explicit) && explicit !== DIURNAL_SCHEDULE.DAY) {
            return explicit;
        }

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

        // Evening & Hospitality / Tavern roles (open through the evening until late-night last call)
        if (
            crowdBucket === "tavern"
            || LATE_ARCHETYPES.has(archetype)
            || (roleText && LATE_ROLE_RE.test(roleText))
        ) {
            return DIURNAL_SCHEDULE.LATE;
        }

        if (VALID_SCHEDULES.has(explicit)) return explicit;
        return DIURNAL_SCHEDULE.DAY;
    }

    static isTavernScene(scene, definition = null) {
        if (!scene) return false;
        const rawName = String(scene.name ?? "").replace(/[_/\\.-]+/g, " ").trim();
        if (rawName && TAVERN_VENUE_RE.test(rawName)) return true;

        const terrains = Array.isArray(definition?.terrains) ? definition.terrains : [];
        if (terrains.some((t) => String(t).toLowerCase().trim() === "tavern")) return true;

        const symphonyCfg = readFlag(scene, "ionrift-symphony", "sceneConfig")
            ?? readFlag(scene, "ionrift-symphony", "sceneMoods");
        const symTerrains = Array.isArray(symphonyCfg?.terrains) ? symphonyCfg.terrains : [];
        if (symTerrains.some((t) => String(t).toLowerCase().trim() === "tavern")) return true;

        return false;
    }

    static buildTavernTokenSet(scene, definition = null) {
        const tokens = getCollectionList(scene?.tokens);
        const result = new Set();
        if (!scene || tokens.length === 0) return result;

        if (this.isTavernScene(scene, definition)) {
            for (const tok of tokens) {
                const tid = tok?.id ?? tok?._id;
                if (tid) result.add(tid);
            }
            return result;
        }

        const gridSize = Math.max(40, Number(scene?.grid?.size ?? scene?.grid ?? 100));
        const tavernRegions = getCollectionList(scene?.regions).filter((r) =>
            TAVERN_VENUE_RE.test(String(r?.name ?? "").replace(/[_/\\.-]+/g, " "))
        );

        const wallSegments = extractSolidWallSegments(scene);
        const indoorEntries = [];

        for (const tok of tokens) {
            const tid = tok?.id ?? tok?._id;
            if (!tid) continue;
            const center = resolveTokenCenter(tok, gridSize);
            if (!center) continue;

            if (tavernRegions.some((r) => testRegionContainsPoint(r, center))) {
                result.add(tid);
            }

            if (wallSegments.length >= 3 && isPointEnclosedByWalls(center, gridSize, wallSegments)) {
                indoorEntries.push({
                    id: tid,
                    center,
                    hasTavernSignal: hasDirectTavernRoomSignal(tok),
                    roomId: -1
                });
            }
        }

        if (indoorEntries.length === 0) return result;

        let nextRoomId = 0;
        const maxRoomLinkPx = gridSize * 18;
        for (let i = 0; i < indoorEntries.length; i += 1) {
            const seed = indoorEntries[i];
            if (seed.roomId !== -1) continue;
            const rid = nextRoomId;
            nextRoomId += 1;
            seed.roomId = rid;
            const queue = [seed];
            while (queue.length > 0) {
                const cur = queue.shift();
                for (let j = 0; j < indoorEntries.length; j += 1) {
                    const other = indoorEntries[j];
                    if (other.roomId !== -1) continue;
                    const dist = Math.hypot(other.center.x - cur.center.x, other.center.y - cur.center.y);
                    if (dist <= maxRoomLinkPx && !rayBlockedBySegments(cur.center, other.center, wallSegments)) {
                        other.roomId = rid;
                        queue.push(other);
                    }
                }
            }
        }

        const tavernNotes = getCollectionList(scene?.notes).filter((note) => {
            const label = String(note?.text ?? note?.label ?? "").replace(/[_/\\.-]+/g, " ");
            const icon = String(note?.texture?.src ?? "");
            return TAVERN_VENUE_RE.test(label) || TAVERN_PIN_ICON_RE.test(icon);
        });

        for (let rid = 0; rid < nextRoomId; rid += 1) {
            const members = indoorEntries.filter((e) => e.roomId === rid);
            let isTavernRoom = members.some((m) => m.hasTavernSignal || result.has(m.id));
            if (!isTavernRoom && tavernNotes.length > 0) {
                isTavernRoom = tavernNotes.some((note) => {
                    const pt = { x: Number(note?.x) || 0, y: Number(note?.y) || 0 };
                    return members.some((m) =>
                        Math.hypot(m.center.x - pt.x, m.center.y - pt.y) <= gridSize * 16
                        && !rayBlockedBySegments(m.center, pt, wallSegments)
                    );
                });
            }
            if (isTavernRoom) {
                for (const m of members) {
                    result.add(m.id);
                }
            }
        }

        return result;
    }

    static resolveTokenSchedule(tokenDoc, { inTavern = false } = {}) {
        if (!tokenDoc) return null;

        const actor = tokenDoc.actor
            ?? (tokenDoc.actorId ? globalThis.game?.actors?.get?.(tokenDoc.actorId) : null)
            ?? null;

        const actorType = String(actor?.type ?? "").toLowerCase().trim();
        if (actorType && EXCLUDED_ACTOR_TYPES.has(actorType)) return null;
        if (isOwnedByNonGMPlayer(actor)) return null;

        // 1. Explicit diurnal population override on Token or Actor always wins unconditionally.
        const libraryOverrides = [
            readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG)?.schedule,
            actor ? readFlag(actor, MODULE_ID, DIURNAL_POPULATION_FLAG)?.schedule : undefined
        ];
        for (const candidate of libraryOverrides) {
            const norm = String(candidate ?? "").toLowerCase().trim();
            if (VALID_SCHEDULES.has(norm)) return norm;
        }

        // 2. Non-default explicit Civics schedule ("always", "late", "night") wins directly;
        //    "day" falls through to role/bucket & tavern-context evaluation so V1 auto-stamped
        //    tokens upgrade seamlessly when placed in or working at a tavern.
        const civicsCandidates = [
            readFlag(tokenDoc, "ionrift-civics", "schedule"),
            actor ? readFlag(actor, "ionrift-civics", "schedule") : undefined
        ];
        for (const candidate of civicsCandidates) {
            const norm = String(candidate ?? "").toLowerCase().trim();
            if (VALID_SCHEDULES.has(norm) && norm !== DIURNAL_SCHEDULE.DAY) {
                return norm;
            }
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
        const resolved = this.resolveScheduleFromCivicsData(merged);
        if (resolved === DIURNAL_SCHEDULE.DAY && inTavern) {
            return DIURNAL_SCHEDULE.LATE;
        }
        return resolved;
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

        if (schedule === DIURNAL_SCHEDULE.LATE) {
            // Morning opening (07:00 ± 30m) through late-night last call (01:15 ± 45m, i.e. 00:30–02:00).
            const morningOffset = (hash % 61) - 30;
            const closingOffset = ((hash >>> 8) % 91) - 45;
            const startMin = 420 + morningOffset;
            const endMin = 75 + closingOffset;
            return mins >= startMin || mins < endMin;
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

        const tavernTokenIds = this.buildTavernTokenSet(scene, def);
        const updates = [];
        for (const tokenDoc of getCollectionList(scene.tokens)) {
            const tokenId = tokenDoc?.id ?? tokenDoc?._id;
            if (!tokenId) continue;

            const state = readFlag(tokenDoc, MODULE_ID, DIURNAL_POPULATION_FLAG) || {};
            const schedule = this.resolveTokenSchedule(tokenDoc, {
                inTavern: tavernTokenIds.has(tokenId)
            });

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
