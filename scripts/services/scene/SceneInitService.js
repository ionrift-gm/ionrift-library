import { MODULE_ID } from "../../data/moduleId.js";
import {
    DEFAULT_BIOME_CHOICE,
    MAP_ENCLOSURES,
    MAP_SCALES
} from "../../data/mapDefinitionConstants.js";
import { MapDefinitionService } from "./MapDefinitionService.js";
import { terrainRegistry } from "../terrain/TerrainRegistry.js";
import { Logger } from "../platform/Logger.js";

export const SCENE_INIT_FLAG = "sceneInit";
export const SCENE_INIT_HOOKS = Object.freeze({
    CHANGED: "ionrift.sceneInitChanged",
    READY: "ionrift.sceneInitReady"
});

const PULSE_DURATION_MS = 6000;
const BOOT_QUIET_WINDOW_MS = 4500;

const CANONICAL_TERRAIN_TAGS = Object.freeze([
    { id: "tavern", label: "Tavern / Inn" },
    { id: "urban", label: "Urban" },
    { id: "forest", label: "Forest" },
    { id: "wilderness", label: "Wilderness" },
    { id: "dungeon", label: "Dungeon" },
    { id: "catacombs", label: "Catacombs" },
    { id: "ruins", label: "Ruins" },
    { id: "swamp", label: "Swamp" },
    { id: "desert", label: "Desert" },
    { id: "coast", label: "Coast" },
    { id: "mountain", label: "Mountain" },
    { id: "arctic", label: "Arctic" },
    { id: "jungle", label: "Jungle" },
    { id: "underdark", label: "Underdark" }
]);

const SYMPHONY_VIBE_TAGS = Object.freeze([
    { id: "peaceful", label: "Peaceful" },
    { id: "inviting", label: "Inviting" },
    { id: "crowd", label: "Crowd" },
    { id: "mysterious", label: "Mysterious" },
    { id: "tense", label: "Tense" },
    { id: "eerie", label: "Eerie" },
    { id: "dread", label: "Dread" },
    { id: "arcane", label: "Arcane" },
    { id: "melancholy", label: "Melancholy" },
    { id: "heroic", label: "Heroic" }
]);

const TITLE_TAG_SUGGESTIONS = Object.freeze([
    { pattern: /\b(tavern|inn|pub|alehouse|taproom|feast[\s_-]*hall)\b/i, terrains: ["tavern"], vibes: ["peaceful", "inviting"] },
    { pattern: /\b(market|bazaar|plaza|square|festival)\b/i, terrains: ["urban"], vibes: ["crowd", "peaceful"] },
    { pattern: /\b(crypt|tomb|graveyard|catacomb|catacombs|ossuary|barrow|mausoleum)\b/i, terrains: ["catacombs"], vibes: ["eerie"] },
    { pattern: /\b(ruins?|collapsed|shattered[\s_-]*keep)\b/i, terrains: ["ruins"], vibes: ["mysterious"] },
    { pattern: /\b(dungeon|prison|sewer|vault|labyrinth|depths|caverns?|caves?|basement|cellar|mine|pit)\b/i, terrains: ["dungeon"], vibes: ["mysterious"] },
    { pattern: /\b(forest|wood|woods|woodland|grove|glade|thicket|clearing)\b/i, terrains: ["forest"], vibes: [] },
    { pattern: /\b(swamp|marsh|bog|mire|fen)\b/i, terrains: ["swamp"], vibes: [] },
    { pattern: /\b(desert|dunes|oasis|wasteland|arid|badlands)\b/i, terrains: ["desert"], vibes: [] },
    { pattern: /\b(coast|coastal|sea|ocean|ship|dock|docks|beach|island|harbor|bay)\b/i, terrains: ["coast"], vibes: [] },
    { pattern: /\b(mountain|mountains|alpine|crag|cliff|peak|ridge|pass)\b/i, terrains: ["mountain"], vibes: [] },
    { pattern: /\b(arctic|tundra|glacier|frost|ice|frozen|snowy)\b/i, terrains: ["arctic"], vibes: [] },
    { pattern: /\b(jungle|rainforest|tropical)\b/i, terrains: ["jungle"], vibes: [] },
    { pattern: /\b(city|street|town|village|hamlet|settlement|district|ward|castle|palace|citadel|manor|shop|smithy|keep)\b/i, terrains: ["urban"], vibes: [] },
    { pattern: /\b(temple|shrine|altar|sanctum|library|tower|observatory|ritual)\b/i, terrains: [], vibes: ["arcane", "mysterious"] },
    { pattern: /\b(camp|campsite|campfire|encampment|haven|outpost|homestead)\b/i, terrains: ["wilderness"], vibes: ["peaceful"] }
]);

export const CANONICAL_BIOME_CHOICES = Object.freeze([
    { id: DEFAULT_BIOME_CHOICE, label: "Campaign Default" },
    { id: "temperate-woodland", label: "Temperate Woodland" },
    { id: "tropical-jungle", label: "Tropical Jungle" },
    { id: "swamp-marsh", label: "Swamp & Fens" },
    { id: "arid-desert", label: "Arid Desert" },
    { id: "alpine-mountain", label: "Alpine Mountain" },
    { id: "arctic-tundra", label: "Arctic Tundra" },
    { id: "volcanic-wastes", label: "Volcanic Wastes" },
    { id: "subterranean", label: "Subterranean" }
]);

function readFlag(doc, scope, key) {
    if (!doc) return undefined;
    try {
        if (typeof doc.getFlag === "function") {
            const val = doc.getFlag(scope, key);
            if (val !== undefined) return val;
        }
    } catch {
        // Ignore unregistered scope errors.
    }
    return doc.flags?.[scope]?.[key];
}

/**
 * Coordinates unified Scene Initialization across active Ionrift modules without cold-call modals.
 * Exposed at `game.ionrift.library.sceneInit`.
 */
export class SceneInitService {
    static _contributors = new Map();
    static _pulseUntilByScene = new Map();
    static _pulsedSignatures = new Set();
    static _bootQuietUntil = Infinity;
    static _appLauncher = null;

    static markWorldBooted() {
        this._bootQuietUntil = Date.now() + BOOT_QUIET_WINDOW_MS;
    }

    static setAppLauncher(fn) {
        this._appLauncher = typeof fn === "function" ? fn : null;
    }

    static registerContributor(contributor) {
        if (!contributor?.id) return;
        this._contributors.set(String(contributor.id), {
            order: 50,
            ...contributor
        });
        this.notifyChanged();
    }

    static unregisterContributor(id) {
        if (this._contributors.delete(String(id))) {
            this.notifyChanged();
        }
    }

    static getContributors() {
        return Array.from(this._contributors.values()).sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    }

    static isModuleActive(moduleId) {
        return Boolean(globalThis.game?.modules?.get?.(moduleId)?.active);
    }

    static isSymphonyActive() {
        return this.isModuleActive("ionrift-symphony");
    }

    static isAtmosphereActive() {
        return this.isModuleActive("ionrift-atmosphere");
    }

    static isVoiceActive() {
        return this.isModuleActive("ionrift-voice");
    }

    static hasTerrainConsumersActive() {
        return (
            this.isSymphonyActive()
            || this.isModuleActive("ionrift-respite")
            || this.isModuleActive("ionrift-quartermaster")
            || (terrainRegistry.getImported?.()?.length ?? 0) > 0
        );
    }

    static suggestTagsForScene(scene, { scale, enclosure, biome } = {}) {
        const name = String(scene?.name || "");
        const terrains = new Set();
        const vibes = new Set();

        for (const rule of TITLE_TAG_SUGGESTIONS) {
            if (rule.pattern.test(name)) {
                rule.terrains.forEach((t) => terrains.add(t));
                rule.vibes.forEach((v) => vibes.add(v));
            }
        }

        // Only fall back to biome-projected wilderness terrain when the scene title had no venue/terrain match.
        if (terrains.size === 0) {
            const projected = MapDefinitionService.projectTerrains({
                scale: scale || MAP_SCALES.TACTICAL,
                enclosure: enclosure || MAP_ENCLOSURES.OUTDOOR,
                biome: biome || DEFAULT_BIOME_CHOICE,
                biomeIsExplicit: Boolean(biome && biome !== DEFAULT_BIOME_CHOICE)
            });
            projected.forEach((t) => terrains.add(t));
        }

        return {
            terrains: Array.from(terrains),
            vibes: Array.from(vibes)
        };
    }

    static getAvailableTerrainOptions() {
        const map = new Map();
        for (const item of CANONICAL_TERRAIN_TAGS) {
            map.set(item.id, item);
        }
        try {
            for (const custom of terrainRegistry.getAll?.() ?? []) {
                if (custom?.id && !map.has(custom.id)) {
                    map.set(custom.id, { id: custom.id, label: custom.label || custom.id });
                }
            }
        } catch {
            // Ignore when terrain localization is not yet ready.
        }
        return Array.from(map.values());
    }

    static getAvailableVibeOptions() {
        return [...SYMPHONY_VIBE_TAGS];
    }

    /**
     * Synchronous status check used by Scene Navigation tab indicators.
     * Computes step readiness pips across active module domains.
     * @param {Scene} scene
     */
    static evaluateSceneSync(scene) {
        if (!scene || !globalThis.game?.user?.isGM) {
            return { needsInit: false, shouldPulse: false, badgeText: "", totalSteps: 0, readySteps: 0, tooltip: "", signature: "" };
        }

        const mapDef = MapDefinitionService.resolve(scene);
        const saved = readFlag(scene, MODULE_ID, SCENE_INIT_FLAG) || {};
        const hasCompletedOnce = Boolean(saved.completedAt);
        const isAbstractConfirmed = mapDef.isConfirmed && mapDef.scale === MAP_SCALES.ABSTRACT;
        if (isAbstractConfirmed) {
            return { needsInit: false, shouldPulse: false, badgeText: "", totalSteps: 1, readySteps: 1, tooltip: "", signature: "abstract" };
        }

        const stepStates = [];
        const sigParts = [`map:${mapDef.isConfirmed ? "1" : "0"}`];

        // Domain 1: Environment & Scale
        const envConfirmed = Boolean(mapDef.isConfirmed && hasCompletedOnce);
        stepStates.push({ id: "environment", label: "Environment", ready: envConfirmed });

        // Domain 2: Sound & Terrain (conditional on active consumers & non-abstract scale)
        if (this.hasTerrainConsumersActive()) {
            const symCfg = readFlag(scene, "ionrift-symphony", "sceneConfig") || {};
            const hasExplicitTags = (Array.isArray(symCfg.terrains) && symCfg.terrains.length > 0)
                || (Array.isArray(symCfg.contextTags) && symCfg.contextTags.length > 0)
                || Boolean(hasCompletedOnce && mapDef.isConfirmed);
            stepStates.push({
                id: "soundscape",
                label: this.isSymphonyActive() ? "Sound & Terrain" : "Terrain",
                ready: Boolean(hasExplicitTags && hasCompletedOnce)
            });
        }

        // Domain 3+: Registered feature-module contributors (e.g. Director Cast & Pins)
        let contributorPendingTotal = 0;
        for (const contributor of this.getContributors()) {
            if (typeof contributor.inspectSync !== "function") continue;
            try {
                const res = contributor.inspectSync(scene) || {};
                const hasContent = Boolean(res.hasContent ?? ((Number(res.pendingCount) || 0) > 0));
                const pendingCount = Math.max(0, Number(res.pendingCount) || 0);
                const part = String(res.signaturePart ?? pendingCount);
                sigParts.push(`${contributor.id}:${part}`);
                if (hasContent) {
                    contributorPendingTotal += pendingCount;
                    stepStates.push({
                        id: contributor.id,
                        label: res.stepTitle || contributor.stepTitle || "Cast & Pins",
                        ready: pendingCount === 0 && hasCompletedOnce
                    });
                }
            } catch (err) {
                Logger.warn("SceneInit", `Contributor ${contributor.id} inspectSync failed:`, err);
            }
        }

        const signature = sigParts.join("|");
        const isDismissed = saved.dismissedSignature === signature;
        const isCompleted = saved.completedSignature === signature;

        const hasUnconfirmedMap = !mapDef.isConfirmed;
        const needsInit = !isDismissed && !isCompleted && (hasUnconfirmedMap || contributorPendingTotal > 0 || !hasCompletedOnce);

        const totalSteps = stepStates.length;
        const readySteps = stepStates.filter((s) => s.ready).length;
        const pendingLabels = stepStates.filter((s) => !s.ready).map((s) => s.label);

        if (!needsInit || readySteps >= totalSteps) {
            return {
                needsInit: false,
                shouldPulse: false,
                badgeText: "",
                totalSteps,
                readySteps,
                stepStates,
                tooltip: "Initialize Scene",
                signature
            };
        }

        return {
            needsInit: true,
            shouldPulse: this.shouldPulseScene(scene),
            badgeText: "Initialize",
            totalSteps,
            readySteps,
            stepStates,
            tooltip: `Initialize Scene (${pendingLabels.join(" · ")})`,
            signature,
            hasUnconfirmedMap,
            totalPendingItems: contributorPendingTotal
        };
    }

    static armArrivalPulse(scene = globalThis.canvas?.scene) {
        if (!scene?.id || !globalThis.game?.user?.isGM) return;
        if (Date.now() < this._bootQuietUntil) return;

        const status = this.evaluateSceneSync(scene);
        if (!status.needsInit) return;

        const pulseKey = `${scene.id}::${status.signature}`;
        if (this._pulsedSignatures.has(pulseKey)) return;
        this._pulsedSignatures.add(pulseKey);

        const until = Date.now() + PULSE_DURATION_MS;
        this._pulseUntilByScene.set(scene.id, until);
        setTimeout(() => {
            if (this._pulseUntilByScene.get(scene.id) === until) {
                this._pulseUntilByScene.delete(scene.id);
                this.notifyChanged(scene);
            }
        }, PULSE_DURATION_MS + 120);
    }

    static shouldPulseScene(scene = globalThis.canvas?.scene) {
        if (!scene?.id) return false;
        const until = this._pulseUntilByScene.get(scene.id) || 0;
        return Date.now() < until;
    }

    static async dismiss(scene = globalThis.canvas?.scene) {
        if (!scene || !globalThis.game?.user?.isGM) return;
        const status = this.evaluateSceneSync(scene);
        const existing = readFlag(scene, MODULE_ID, SCENE_INIT_FLAG) || {};
        await scene.setFlag(MODULE_ID, SCENE_INIT_FLAG, {
            ...existing,
            dismissedSignature: status.signature,
            dismissedAt: Date.now()
        });
        this._pulseUntilByScene.delete(scene.id);
        this.notifyChanged(scene);
    }

    static async applySetup(scene, { scale, enclosure, biome, terrains, vibes, applyContributorsFn } = {}) {
        if (!scene || !globalThis.game?.user?.isGM) return null;

        const isAbstract = scale === MAP_SCALES.ABSTRACT;
        const effectiveEnclosure = isAbstract ? MAP_ENCLOSURES.NONE : enclosure;
        const cleanTerrains = isAbstract ? [] : (Array.isArray(terrains) ? terrains : []);
        const cleanVibes = isAbstract ? [] : (Array.isArray(vibes) ? vibes : []);

        const confirmedDef = await MapDefinitionService.confirm(scene, {
            scale,
            enclosure: effectiveEnclosure,
            biome: biome || DEFAULT_BIOME_CHOICE,
            terrains: cleanTerrains
        });

        if (this.isSymphonyActive()) {
            try {
                const existingSym = readFlag(scene, "ionrift-symphony", "sceneConfig") || {};
                const nextSym = {
                    ...existingSym,
                    isLobbyScene: isAbstract,
                    mapScale: isAbstract ? "tactical" : scale,
                    terrains: cleanTerrains,
                    contextTags: cleanVibes
                };
                await scene.setFlag("ionrift-symphony", "sceneConfig", nextSym);
            } catch (err) {
                Logger.warn("SceneInit", "Could not sync Symphony sceneConfig flag:", err);
            }
        }

        let contributorResults = {};
        if (typeof applyContributorsFn === "function") {
            contributorResults = (await applyContributorsFn()) || {};
        }

        // Write completedAt first, then compute canonical post-apply signature so evaluateSceneSync settles cleanly.
        const interimInit = {
            ...(readFlag(scene, MODULE_ID, SCENE_INIT_FLAG) || {}),
            completedAt: Date.now()
        };
        await scene.setFlag(MODULE_ID, SCENE_INIT_FLAG, interimInit);

        const postStatus = this.evaluateSceneSync(scene);
        await scene.setFlag(MODULE_ID, SCENE_INIT_FLAG, {
            ...interimInit,
            completedSignature: postStatus.signature,
            dismissedSignature: postStatus.signature
        });

        this._pulseUntilByScene.delete(scene.id);
        this.notifyChanged(scene);
        return { definition: confirmedDef, contributors: contributorResults };
    }

    static open(scene = globalThis.canvas?.scene) {
        const target = scene || globalThis.canvas?.scene || globalThis.game?.scenes?.active;
        if (!target || !globalThis.game?.user?.isGM) return null;
        if (this._appLauncher) {
            return this._appLauncher(target);
        }
        return null;
    }

    static notifyChanged(scene = null) {
        try {
            globalThis.Hooks?.callAll?.(SCENE_INIT_HOOKS.CHANGED, { scene });
        } catch {
            // Ignore hook errors.
        }
    }
}
