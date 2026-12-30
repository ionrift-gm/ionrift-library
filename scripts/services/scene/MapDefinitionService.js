import { MODULE_ID } from "../../data/moduleId.js";
import {
    BIOME_TO_TERRAIN,
    DEFAULT_BIOME_CHOICE,
    FALLBACK_CAMPAIGN_BIOME,
    MAP_DEFINITION_FLAG,
    MAP_DEFINITION_HOOKS,
    MAP_DEFINITION_SCHEMA_VERSION,
    MAP_ENCLOSURE_DEFINITIONS,
    MAP_ENCLOSURES,
    MAP_SCALE_DEFINITIONS,
    MAP_SCALES,
    MAP_STATUS
} from "../../data/mapDefinitionConstants.js";
import { SceneDiurnalLightSync } from "./SceneDiurnalLightSync.js";
import { SceneDiurnalPopulationSync } from "./SceneDiurnalPopulationSync.js";

const VALID_SCALES = new Set(Object.values(MAP_SCALES));
const VALID_ENCLOSURES = new Set(Object.values(MAP_ENCLOSURES));
const CONFIRMED_LEGACY_ATMO_TYPES = new Set([
    MAP_ENCLOSURES.OUTDOOR,
    MAP_ENCLOSURES.MIXED,
    MAP_ENCLOSURES.INDOOR,
    MAP_ENCLOSURES.UNDERGROUND,
    MAP_ENCLOSURES.NONE
]);

const LOBBY_TITLE_RE = /\b(lobby|landing|title|splash|intermission)\b/i;
const OVERLAND_UNITS_RE = /^(mi|mile|miles|km|kilometer|kilometers|kilometres|hex|hexes|league|leagues)$/i;
const OVERLAND_TITLE_RE = /\b(overland|overworld|region|regional|world[\s_-]*map|hex[\s_-]*crawl|realm|frontier|reach)\b/i;
const SETTLEMENT_TITLE_RE = /\b(city|town|village|hamlet|settlement|district|ward|market|plaza|harbor|port|keep|citadel)\b/i;
const UNDERGROUND_TITLE_RE = /\b(dungeon|cavern|caverns|cave|caves|crypt|crypts|catacomb|catacombs|tomb|sewer|sewers|mine|mines|underdark|vault|cellar|depths|labyrinth|ossuary|barrow)\b/i;
const INDOOR_TITLE_RE = /\b(tavern|inn|pub|alehouse|taproom|taphouse|bar|barroom|bistro|saloon|meadhall|interior|indoors|chamber|throne[\s_-]*room|hall|sanctum|library|shop|smithy)\b/i;
const TAVERN_TITLE_RE = /\b(tavern|inn|pub|alehouse|taproom|taphouse|bar|barroom|bistro|saloon|meadhall)\b/i;

function readFlag(doc, scope, key) {
    if (!doc) return undefined;
    try {
        if (typeof doc.getFlag === "function") {
            const val = doc.getFlag(scope, key);
            if (val !== undefined) return val;
        }
    } catch {
        // Ignore unregistered scope errors in headless mocks.
    }
    return doc.flags?.[scope]?.[key];
}

function normalizeToken(raw) {
    return String(raw ?? "")
        .trim()
        .toLowerCase()
        .replace(/^#+/, "")
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[-_]+|[-_]+$/g, "");
}

function normalizeTerrainArray(list) {
    const items = Array.isArray(list)
        ? list
        : (typeof list === "string" ? list.split(/[,\s]+/) : []);
    const seen = new Set();
    for (const raw of items) {
        let clean = normalizeToken(raw);
        if (clean === "city") clean = "urban";
        if (clean === "crypt") clean = "catacombs";
        if (clean === "outdoors") clean = "wilderness";
        if (clean) seen.add(clean);
    }
    return Array.from(seen);
}

function localizeOrFallback(key, fallback) {
    const loc = globalThis.game?.i18n?.localize?.(key);
    return loc && loc !== key ? loc : fallback;
}

function getCollectionList(col) {
    if (!col) return [];
    if (Array.isArray(col)) return col;
    if (Array.isArray(col.contents)) return col.contents;
    if (typeof col.values === "function") return Array.from(col.values());
    return [];
}

/**
 * Canonical Scene Map Definition resolver, structural suggester, and persistence service.
 * Exposed at `game.ionrift.library.mapDefinition`.
 */
export class MapDefinitionService {
    static getActiveScene(scene = null) {
        return scene ?? globalThis.canvas?.scene ?? globalThis.game?.scenes?.active ?? null;
    }

    /**
     * Checks whether a scene uses a hexagonal grid (Foundry CONST.GRID_TYPES 2..5).
     * @param {Scene} [scene]
     * @returns {boolean}
     */
    static isHexScene(scene = this.getActiveScene()) {
        if (!scene) return false;
        if (scene === globalThis.canvas?.scene && globalThis.canvas?.grid?.isHexagonal === true) {
            return true;
        }
        const rawType = scene.grid?.type ?? (typeof scene.grid === "number" ? scene.grid : scene.gridType);
        if (rawType !== undefined && rawType !== null) {
            const numType = Number(rawType);
            if (Number.isFinite(numType) && numType >= 2 && numType <= 5) {
                return true;
            }
            if (typeof rawType === "string" && rawType.toLowerCase().includes("hex")) {
                return true;
            }
        }
        return false;
    }

    /**
     * Checks whether a scene declares overland grid distance units (miles, km, leagues, hexes).
     * @param {Scene} [scene]
     * @returns {boolean}
     */
    static isOverlandUnits(scene = this.getActiveScene()) {
        if (!scene) return false;
        const units = String(scene.grid?.units ?? scene.gridUnits ?? "").trim();
        return Boolean(units && OVERLAND_UNITS_RE.test(units));
    }

    static _hasLandmarkVeil(scene) {
        const veil = readFlag(scene, "ionrift-landmark", "veil");
        return Boolean(veil && typeof veil === "object" && veil.enabled === true);
    }

    static _hasLandmarkDistricts(scene) {
        const regions = getCollectionList(scene?.regions);
        return regions.some((r) => Boolean(readFlag(r, "ionrift-landmark", "district")));
    }

    static _hasOverheadRoofLayers(scene) {
        const roofStack = readFlag(scene, "ionrift-cartographer", "roofStack");
        if (roofStack && Array.isArray(roofStack.segments) && roofStack.segments.length > 0) {
            return true;
        }
        const stack = readFlag(scene, "ionrift-cartographer", "layerStack");
        if (Array.isArray(stack) && stack.some((l) => /roof|canopy|overhead/i.test(String(l?.role ?? l?.type ?? l?.id ?? "")))) {
            return true;
        }
        if (stack && typeof stack === "object" && (stack.roof || stack.canopy || stack.overhead || stack.roofSrc || stack.canopySrc || stack.overheadSrc)) {
            return true;
        }
        const tiles = getCollectionList(scene?.tiles);
        return tiles.some((t) => Boolean(t?.overhead || t?.roof?.enabled));
    }

    static _hasWeatherSuppressionRegions(scene) {
        const regions = getCollectionList(scene?.regions);
        return regions.some((r) => {
            const behaviors = getCollectionList(r?.behaviors);
            return behaviors.some((b) => !b?.disabled && String(b?.type ?? "") === "suppressWeather");
        });
    }

    static _hasExteriorPerimeterAroundWalls(scene) {
        const walls = getCollectionList(scene?.walls);
        if (walls.length < 4) return false;

        const dims = scene?.dimensions;
        const sceneW = Number(dims?.sceneWidth ?? scene?.width ?? 0);
        const sceneH = Number(dims?.sceneHeight ?? scene?.height ?? 0);
        if (sceneW <= 0 || sceneH <= 0) return false;

        let sceneX = Number(dims?.sceneX ?? NaN);
        let sceneY = Number(dims?.sceneY ?? NaN);
        if (!Number.isFinite(sceneX) || !Number.isFinite(sceneY)) {
            const padding = Number(scene?.padding ?? 0);
            const gridSize = Math.max(1, Number(scene?.grid?.size ?? scene?.grid ?? 100));
            sceneX = Math.ceil((sceneW * padding) / gridSize) * gridSize;
            sceneY = Math.ceil((sceneH * padding) / gridSize) * gridSize;
        }

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let solidCount = 0;

        for (const w of walls) {
            const coords = w?.c ?? w?.document?.c;
            if (!Array.isArray(coords) || coords.length < 4) continue;
            const move = w?.move ?? w?.document?.move;
            if (move === 0) continue;
            solidCount += 1;
            minX = Math.min(minX, Number(coords[0]), Number(coords[2]));
            minY = Math.min(minY, Number(coords[1]), Number(coords[3]));
            maxX = Math.max(maxX, Number(coords[0]), Number(coords[2]));
            maxY = Math.max(maxY, Number(coords[1]), Number(coords[3]));
        }

        if (solidCount < 4 || !Number.isFinite(minX) || !Number.isFinite(maxX)) return false;

        const clampedMinX = Math.max(sceneX, minX);
        const clampedMinY = Math.max(sceneY, minY);
        const clampedMaxX = Math.min(sceneX + sceneW, maxX);
        const clampedMaxY = Math.min(sceneY + sceneH, maxY);
        const boxW = Math.max(0, clampedMaxX - clampedMinX);
        const boxH = Math.max(0, clampedMaxY - clampedMinY);
        const areaRatio = (boxW * boxH) / (sceneW * sceneH);

        return areaRatio >= 0.03 && areaRatio <= 0.72;
    }

    static _isNominatedLobby(scene) {
        if (!scene?.id) return false;
        try {
            const nominated = String(globalThis.game?.settings?.get?.("ionrift-symphony", "lobbySceneId") ?? "").trim();
            if (nominated && nominated === scene.id) return true;
        } catch {
            // Setting not registered when Symphony is absent.
        }
        return false;
    }

    static _getCampaignDefaultBiome() {
        try {
            const configured = String(globalThis.game?.settings?.get?.("ionrift-atmosphere", "defaultBiome") ?? "").trim();
            if (configured) return configured;
        } catch {
            // Setting not registered when Atmosphere is absent.
        }
        return FALLBACK_CAMPAIGN_BIOME;
    }

    /**
     * Projects default canonical terrain tags from scale, enclosure, and biome.
     * @param {object} [params]
     * @param {string} [params.scale]
     * @param {string} [params.enclosure]
     * @param {string} [params.biome]
     * @param {boolean} [params.biomeIsExplicit]
     * @returns {string[]}
     */
    static projectTerrains({
        scale = MAP_SCALES.TACTICAL,
        enclosure = MAP_ENCLOSURES.OUTDOOR,
        biome = DEFAULT_BIOME_CHOICE,
        biomeIsExplicit = false
    } = {}) {
        if (scale === MAP_SCALES.ABSTRACT || enclosure === MAP_ENCLOSURES.NONE) {
            return [];
        }
        if (enclosure === MAP_ENCLOSURES.UNDERGROUND) {
            return ["dungeon"];
        }
        if (scale === MAP_SCALES.SETTLEMENT) {
            return ["urban"];
        }
        const effectiveBiome = biome && biome !== DEFAULT_BIOME_CHOICE
            ? biome
            : this._getCampaignDefaultBiome();
        const mapped = BIOME_TO_TERRAIN[effectiveBiome] ?? "";

        if (scale === MAP_SCALES.OVERLAND) {
            if (biomeIsExplicit && mapped && mapped !== "wilderness") {
                return [mapped, "wilderness"];
            }
            return ["wilderness"];
        }

        return mapped ? [mapped] : ["wilderness"];
    }

    static formatSummaryLabel({ scale, enclosure } = {}) {
        const scaleDef = MAP_SCALE_DEFINITIONS.find((d) => d.id === scale);
        const scaleLabel = scaleDef
            ? localizeOrFallback(scaleDef.labelKey, scaleDef.defaultLabel)
            : String(scale || "Tactical");

        if (scale === MAP_SCALES.ABSTRACT || scale === MAP_SCALES.OVERLAND) {
            return scaleLabel;
        }

        const encDef = MAP_ENCLOSURE_DEFINITIONS.find((d) => d.id === enclosure);
        const encLabel = encDef
            ? localizeOrFallback(encDef.labelKey, encDef.defaultLabel)
            : String(enclosure || "Outdoor");
        return `${scaleLabel} · ${encLabel}`;
    }

    static formatConfirmLabel(summaryLabel = "") {
        const template = localizeOrFallback("ionrift-library.mapDefinition.confirmAction", "Confirm {label}");
        return template.replace("{label}", String(summaryLabel || "Tactical · Outdoor"));
    }

    /**
     * Enforces scale-to-enclosure invariants and normalizes field values.
     * @param {object} [raw]
     * @param {Scene} [scene]
     * @returns {object}
     */
    static normalize(raw = {}, scene = null) {
        let scale = VALID_SCALES.has(raw?.scale) ? raw.scale : "";
        let enclosure = VALID_ENCLOSURES.has(raw?.enclosure) ? raw.enclosure : "";

        if (!scale) {
            if (enclosure === MAP_ENCLOSURES.NONE) {
                scale = MAP_SCALES.ABSTRACT;
            } else if (this.isHexScene(scene) || this.isOverlandUnits(scene) || this._hasLandmarkVeil(scene)) {
                scale = MAP_SCALES.OVERLAND;
            } else if (this._hasLandmarkDistricts(scene)) {
                scale = MAP_SCALES.SETTLEMENT;
            } else {
                scale = MAP_SCALES.TACTICAL;
            }
        }

        if (scale === MAP_SCALES.OVERLAND) {
            enclosure = MAP_ENCLOSURES.OUTDOOR;
        } else if (scale === MAP_SCALES.ABSTRACT) {
            enclosure = MAP_ENCLOSURES.NONE;
        } else if (!enclosure || enclosure === MAP_ENCLOSURES.NONE) {
            enclosure = scale === MAP_SCALES.SETTLEMENT ? MAP_ENCLOSURES.MIXED : MAP_ENCLOSURES.OUTDOOR;
        }

        const rawBiome = String(raw?.biome ?? "").trim();
        const biome = rawBiome || DEFAULT_BIOME_CHOICE;
        const biomeIsExplicit = Boolean(biome && biome !== DEFAULT_BIOME_CHOICE);

        const explicitTerrains = normalizeTerrainArray(raw?.terrains);
        const terrains = explicitTerrains.length > 0
            ? explicitTerrains
            : this.projectTerrains({ scale, enclosure, biome, biomeIsExplicit });

        const status = raw?.status === MAP_STATUS.CONFIRMED
            ? MAP_STATUS.CONFIRMED
            : MAP_STATUS.UNCONFIRMED;

        return {
            schema: MAP_DEFINITION_SCHEMA_VERSION,
            status,
            scale,
            enclosure,
            biome,
            terrains,
            updatedAt: Number.isFinite(Number(raw?.updatedAt)) ? Number(raw.updatedAt) : 0
        };
    }

    /**
     * Computes a non-binding structural suggestion for an unconfirmed scene.
     * Uses grid geometry, distance units, and generic tabletop nouns (zero campaign proper nouns).
     * @param {Scene} [scene]
     * @returns {object}
     */
    static suggest(scene = this.getActiveScene()) {
        if (!scene) {
            return {
                scale: MAP_SCALES.TACTICAL,
                enclosure: MAP_ENCLOSURES.OUTDOOR,
                biome: DEFAULT_BIOME_CHOICE,
                terrains: ["wilderness"],
                reason: "default",
                summaryLabel: this.formatSummaryLabel({
                    scale: MAP_SCALES.TACTICAL,
                    enclosure: MAP_ENCLOSURES.OUTDOOR
                })
            };
        }

        const rawName = String(scene.name ?? "").replace(/[_/\\.-]+/g, " ").trim();
        const atmoBiome = String(readFlag(scene, "ionrift-atmosphere", "biome") ?? "").trim();
        const biome = atmoBiome || DEFAULT_BIOME_CHOICE;
        const biomeIsExplicit = Boolean(atmoBiome);

        if (this._isNominatedLobby(scene) || LOBBY_TITLE_RE.test(rawName)) {
            return {
                scale: MAP_SCALES.ABSTRACT,
                enclosure: MAP_ENCLOSURES.NONE,
                biome: DEFAULT_BIOME_CHOICE,
                terrains: [],
                reason: "lobby",
                summaryLabel: this.formatSummaryLabel({
                    scale: MAP_SCALES.ABSTRACT,
                    enclosure: MAP_ENCLOSURES.NONE
                })
            };
        }

        const isHex = this.isHexScene(scene);
        const isOverlandDist = this.isOverlandUnits(scene);
        const hasVeil = this._hasLandmarkVeil(scene);
        if (isHex || isOverlandDist || hasVeil || OVERLAND_TITLE_RE.test(rawName)) {
            const scale = MAP_SCALES.OVERLAND;
            const enclosure = MAP_ENCLOSURES.OUTDOOR;
            return {
                scale,
                enclosure,
                biome,
                terrains: this.projectTerrains({ scale, enclosure, biome, biomeIsExplicit }),
                reason: isHex ? "hex-grid" : (isOverlandDist ? "overland-units" : (hasVeil ? "veil" : "title")),
                summaryLabel: this.formatSummaryLabel({ scale, enclosure })
            };
        }

        if (this._hasLandmarkDistricts(scene) || SETTLEMENT_TITLE_RE.test(rawName)) {
            const scale = MAP_SCALES.SETTLEMENT;
            const enclosure = MAP_ENCLOSURES.MIXED;
            return {
                scale,
                enclosure,
                biome,
                terrains: ["urban"],
                reason: this._hasLandmarkDistricts(scene) ? "districts" : "title",
                summaryLabel: this.formatSummaryLabel({ scale, enclosure })
            };
        }

        if (UNDERGROUND_TITLE_RE.test(rawName)) {
            const scale = MAP_SCALES.TACTICAL;
            const enclosure = MAP_ENCLOSURES.UNDERGROUND;
            return {
                scale,
                enclosure,
                biome: atmoBiome || "subterranean",
                terrains: ["dungeon"],
                reason: "title",
                summaryLabel: this.formatSummaryLabel({ scale, enclosure })
            };
        }

        if (INDOOR_TITLE_RE.test(rawName)) {
            const scale = MAP_SCALES.TACTICAL;
            const hasRoofs = this._hasOverheadRoofLayers(scene);
            const hasMixedFootprint = hasRoofs
                || this._hasWeatherSuppressionRegions(scene)
                || this._hasExteriorPerimeterAroundWalls(scene);
            const enclosure = hasMixedFootprint ? MAP_ENCLOSURES.MIXED : MAP_ENCLOSURES.INDOOR;
            const terrains = TAVERN_TITLE_RE.test(rawName) ? ["tavern"] : [];
            return {
                scale,
                enclosure,
                biome,
                terrains,
                reason: hasRoofs ? "overhead-roofs" : (hasMixedFootprint ? "mixed-footprint" : "title"),
                summaryLabel: this.formatSummaryLabel({ scale, enclosure })
            };
        }

        if (this._hasOverheadRoofLayers(scene) || this._hasWeatherSuppressionRegions(scene)) {
            const scale = MAP_SCALES.TACTICAL;
            const enclosure = MAP_ENCLOSURES.MIXED;
            return {
                scale,
                enclosure,
                biome,
                terrains: this.projectTerrains({ scale, enclosure, biome, biomeIsExplicit }),
                reason: this._hasOverheadRoofLayers(scene) ? "overhead-roofs" : "suppress-weather-region",
                summaryLabel: this.formatSummaryLabel({ scale, enclosure })
            };
        }

        const scale = MAP_SCALES.TACTICAL;
        const enclosure = MAP_ENCLOSURES.OUTDOOR;
        return {
            scale,
            enclosure,
            biome,
            terrains: this.projectTerrains({ scale, enclosure, biome, biomeIsExplicit }),
            reason: "default",
            summaryLabel: this.formatSummaryLabel({ scale, enclosure })
        };
    }

    /**
     * Resolves the effective Map Definition for a scene, migrating legacy confirmed flags in-memory
     * and returning `status: "unconfirmed"` with a `suggestion` when no explicit confirmation exists.
     * @param {Scene} [scene]
     * @returns {object}
     */
    static resolve(scene = this.getActiveScene()) {
        const suggestion = this.suggest(scene);

        if (!scene) {
            return {
                schema: MAP_DEFINITION_SCHEMA_VERSION,
                status: MAP_STATUS.UNCONFIRMED,
                isConfirmed: false,
                source: "none",
                scale: suggestion.scale,
                enclosure: MAP_ENCLOSURES.NONE,
                biome: DEFAULT_BIOME_CHOICE,
                terrains: [],
                updatedAt: 0,
                summaryLabel: localizeOrFallback("ionrift-library.mapDefinition.unconfirmed", "Unset"),
                suggestion
            };
        }

        const stored = readFlag(scene, MODULE_ID, MAP_DEFINITION_FLAG);
        if (stored && typeof stored === "object" && stored.status === MAP_STATUS.CONFIRMED) {
            const normalized = this.normalize({ ...stored, status: MAP_STATUS.CONFIRMED }, scene);
            return {
                ...normalized,
                isConfirmed: true,
                source: "kernel",
                summaryLabel: this.formatSummaryLabel(normalized),
                suggestion
            };
        }

        // Legacy hydration: honor scenes already explicitly confirmed in Atmosphere or nominated as Lobby.
        const legacyEnv = readFlag(scene, "ionrift-atmosphere", "environmentType");
        const legacySheltered = Boolean(readFlag(scene, "ionrift-atmosphere", "isSheltered"));
        const legacyBiome = String(readFlag(scene, "ionrift-atmosphere", "biome") ?? "").trim();
        const legacySymCfg = readFlag(scene, "ionrift-symphony", "sceneConfig");
        const legacyIsLobby = Boolean(legacySymCfg?.isLobbyScene === true) || this._isNominatedLobby(scene);
        const legacyTerrains = normalizeTerrainArray(legacySymCfg?.terrains);

        if (CONFIRMED_LEGACY_ATMO_TYPES.has(legacyEnv) || legacySheltered) {
            const enclosure = CONFIRMED_LEGACY_ATMO_TYPES.has(legacyEnv)
                ? legacyEnv
                : MAP_ENCLOSURES.INDOOR;
            let scale = MAP_SCALES.TACTICAL;
            if (enclosure === MAP_ENCLOSURES.NONE || legacyIsLobby) {
                scale = MAP_SCALES.ABSTRACT;
            } else if (
                enclosure === MAP_ENCLOSURES.OUTDOOR &&
                (this.isHexScene(scene) || this.isOverlandUnits(scene) || this._hasLandmarkVeil(scene))
            ) {
                scale = MAP_SCALES.OVERLAND;
            } else if (this._hasLandmarkDistricts(scene)) {
                scale = MAP_SCALES.SETTLEMENT;
            }

            const normalized = this.normalize(
                {
                    status: MAP_STATUS.CONFIRMED,
                    scale,
                    enclosure,
                    biome: legacyBiome || DEFAULT_BIOME_CHOICE,
                    terrains: legacyTerrains
                },
                scene
            );
            return {
                ...normalized,
                isConfirmed: true,
                source: "legacy",
                summaryLabel: this.formatSummaryLabel(normalized),
                suggestion
            };
        }

        if (legacyIsLobby) {
            const normalized = this.normalize(
                {
                    status: MAP_STATUS.CONFIRMED,
                    scale: MAP_SCALES.ABSTRACT,
                    enclosure: MAP_ENCLOSURES.NONE,
                    biome: DEFAULT_BIOME_CHOICE,
                    terrains: []
                },
                scene
            );
            return {
                ...normalized,
                isConfirmed: true,
                source: "legacy",
                summaryLabel: this.formatSummaryLabel(normalized),
                suggestion
            };
        }

        return {
            schema: MAP_DEFINITION_SCHEMA_VERSION,
            status: MAP_STATUS.UNCONFIRMED,
            isConfirmed: false,
            source: "unconfirmed",
            scale: suggestion.scale,
            enclosure: MAP_ENCLOSURES.NONE,
            biome: legacyBiome || DEFAULT_BIOME_CHOICE,
            terrains: legacyTerrains,
            updatedAt: 0,
            summaryLabel: localizeOrFallback("ionrift-library.mapDefinition.unconfirmed", "Unset"),
            suggestion
        };
    }

    /**
     * Confirms and persists a Scene's Map Definition (GM only) and broadcasts `ionrift.mapDefinitionChanged`.
     * Accepts a partial patch or confirms the structural suggestion when patch is omitted.
     * @param {Scene} [scene]
     * @param {object} [patch]
     * @returns {Promise<object|null>}
     */
    static async confirm(scene = this.getActiveScene(), patch = null) {
        if (!globalThis.game?.user?.isGM) return null;
        const target = this.getActiveScene(scene);
        if (!target || typeof target.setFlag !== "function") return null;

        const existing = readFlag(target, MODULE_ID, MAP_DEFINITION_FLAG);
        const suggestion = this.suggest(target);
        const base = existing && existing.status === MAP_STATUS.CONFIRMED
            ? existing
            : {
                scale: suggestion.scale,
                enclosure: suggestion.enclosure,
                biome: suggestion.biome,
                terrains: suggestion.terrains
            };

        const mergedInput = {
            ...base,
            ...(patch && typeof patch === "object" ? patch : {}),
            status: MAP_STATUS.CONFIRMED,
            updatedAt: Date.now()
        };

        // If scale or enclosure changed without explicit terrains in patch, re-project terrains so stale biome tags do not linger.
        if (
            patch &&
            patch.terrains === undefined &&
            (patch.scale !== undefined || patch.enclosure !== undefined || patch.biome !== undefined)
        ) {
            mergedInput.terrains = [];
        }

        const normalized = this.normalize(mergedInput, target);
        await target.setFlag(MODULE_ID, MAP_DEFINITION_FLAG, normalized);

        // Keep legacy Atmosphere environmentType flag mirrored for direct flag consumers.
        try {
            const currentAtmoEnv = readFlag(target, "ionrift-atmosphere", "environmentType");
            if (currentAtmoEnv !== normalized.enclosure) {
                await target.setFlag("ionrift-atmosphere", "environmentType", normalized.enclosure);
            }
            if (patch?.biome !== undefined) {
                if (!normalized.biome || normalized.biome === DEFAULT_BIOME_CHOICE) {
                    await target.unsetFlag?.("ionrift-atmosphere", "biome");
                } else {
                    await target.setFlag("ionrift-atmosphere", "biome", normalized.biome);
                }
            }
        } catch {
            // Atmosphere scope may not be active in minimal setups.
        }

        const resolved = this.resolve(target);
        await SceneDiurnalLightSync.syncScene(target, {
            definition: resolved,
            source: "confirm"
        });
        await SceneDiurnalPopulationSync.syncScene(target, {
            definition: resolved,
            source: "confirm"
        });
        globalThis.Hooks?.callAll?.(MAP_DEFINITION_HOOKS.CHANGED, {
            scene: target,
            definition: resolved
        });
        return resolved;
    }

    /**
     * Resets a Scene back to unconfirmed state (GM only).
     * @param {Scene} [scene]
     * @returns {Promise<object|null>}
     */
    static async reset(scene = this.getActiveScene()) {
        if (!globalThis.game?.user?.isGM) return null;
        const target = this.getActiveScene(scene);
        if (!target) return null;

        if (typeof target.unsetFlag === "function") {
            await target.unsetFlag(MODULE_ID, MAP_DEFINITION_FLAG);
            try {
                await target.unsetFlag("ionrift-atmosphere", "environmentType");
            } catch {
                // Ignore when Atmosphere is absent.
            }
        } else if (typeof target.setFlag === "function") {
            await target.setFlag(MODULE_ID, MAP_DEFINITION_FLAG, {
                schema: MAP_DEFINITION_SCHEMA_VERSION,
                status: MAP_STATUS.UNCONFIRMED,
                updatedAt: Date.now()
            });
        }
        await SceneDiurnalLightSync.clearSyncState(target);
        await SceneDiurnalPopulationSync.restoreAllManagedTokens(target);

        const resolved = this.resolve(target);
        globalThis.Hooks?.callAll?.(MAP_DEFINITION_HOOKS.CHANGED, {
            scene: target,
            definition: resolved
        });
        return resolved;
    }

    static getScaleDefinitions() {
        return MAP_SCALE_DEFINITIONS.map((def) => ({
            ...def,
            label: localizeOrFallback(def.labelKey, def.defaultLabel),
            hint: localizeOrFallback(def.hintKey, def.defaultHint)
        }));
    }

    static getEnclosureDefinitions() {
        return MAP_ENCLOSURE_DEFINITIONS.map((def) => ({
            ...def,
            label: localizeOrFallback(def.labelKey, def.defaultLabel),
            hint: localizeOrFallback(def.hintKey, def.defaultHint)
        }));
    }
}
