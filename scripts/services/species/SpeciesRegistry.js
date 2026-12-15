/**
 * SpeciesRegistry.js
 * Central species registry for the Ionrift Suite.
 * Manages system-adaptable species rosters (PF2e, D&D 5e, Daggerheart, Grounded),
 * cross-system shared token art groups, per-world promote/demote/hide overrides,
 * GM-registered custom/homebrew species, fallback chains, and functional castes.
 */
import { Logger } from "../platform/Logger.js";
import { AvatarPersistenceService } from "../avatar/AvatarPersistenceService.js";
import {
    KNOWN_SPECIES_LABELS,
    SHARED_SPECIES_ART_GROUPS,
    SYSTEM_SPECIES_PROFILES,
    getEquivalentSpeciesKeys,
    resolveSystemProfileKey
} from "../../data/systemSpeciesProfiles.js";

export const CORE_SPECIES = Object.freeze([
    "human",
    "elf",
    "dwarf",
    "orc",
    "drow",
    "halfling",
    "gnome",
    "tiefling",
    "dragonborn",
    "generic"
]);

export const CORE_SPECIES_LABELS = KNOWN_SPECIES_LABELS;
export { SYSTEM_SPECIES_PROFILES, SHARED_SPECIES_ART_GROUPS };

export class SpeciesRegistry {
    static SETTING_KEY = "customSpeciesRegistry";
    static ROSTER_SETTING_KEY = "worldSpeciesRoster";
    static MODULE_ID = "ionrift-library";

    static _cache = null;
    static _inMemoryCustom = new Map();
    static _inMemoryRoster = null;

    /**
     * Returns immutable list of legacy core species keys.
     * @returns {string[]}
     */
    static getCoreSpecies() {
        return [...CORE_SPECIES];
    }

    /**
     * Checks if a species key is part of the protected legacy core set.
     * @param {string} id
     * @returns {boolean}
     */
    static isCore(id) {
        if (!id) return false;
        return CORE_SPECIES.includes(id.toLowerCase().trim());
    }

    /**
     * Normalizes a species key.
     * @param {string} id
     * @returns {string}
     */
    static normalizeKey(id) {
        if (!id) return "";
        return id.toLowerCase().trim().replace(/[\s_]+/g, "-");
    }

    /**
     * Returns `[normalizedKey, ...equivalentCrossSystemKeys]` (e.g. `["catfolk", "tabaxi", "katari"]`).
     * @param {string} id
     * @returns {string[]}
     */
    static getEquivalentKeys(id) {
        const key = this.normalizeKey(id);
        if (!key) return [];
        return getEquivalentSpeciesKeys(key);
    }

    /**
     * Returns human-readable display label for any species key.
     * @param {string} id
     * @returns {string}
     */
    static getLabel(id) {
        const key = this.normalizeKey(id);
        if (!key) return "";
        const custom = this.getCustomSpecies();
        if (custom[key]?.label) return custom[key].label;
        if (KNOWN_SPECIES_LABELS[key]) return KNOWN_SPECIES_LABELS[key];
        return key.split("-").map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : "").join(" ");
    }

    /**
     * Clears internal caches.
     */
    static clearCache() {
        this._cache = null;
        this._inMemoryCustom.clear();
        this._inMemoryRoster = null;
    }

    /**
     * Retrieves per-world roster profile & tier overrides (`major` | `exotic` | `hidden`).
     * @returns {{ profile: string, tierOverrides: Record<string, string> }}
     */
    static getRosterState() {
        try {
            if (typeof game !== "undefined" && game.settings?.get) {
                const raw = game.settings.get(this.MODULE_ID, this.ROSTER_SETTING_KEY);
                if (raw && typeof raw === "object") {
                    return {
                        profile: String(raw.profile || "auto").toLowerCase().trim() || "auto",
                        tierOverrides: (raw.tierOverrides && typeof raw.tierOverrides === "object")
                            ? { ...raw.tierOverrides }
                            : {}
                    };
                }
            }
        } catch {
            // Setting not registered in headless environment
        }
        if (this._inMemoryRoster) {
            return {
                profile: this._inMemoryRoster.profile || "auto",
                tierOverrides: { ...(this._inMemoryRoster.tierOverrides || {}) }
            };
        }
        return { profile: "auto", tierOverrides: {} };
    }

    static async _saveRosterState(nextState) {
        const clean = {
            profile: String(nextState?.profile || "auto").toLowerCase().trim() || "auto",
            tierOverrides: (nextState?.tierOverrides && typeof nextState.tierOverrides === "object")
                ? { ...nextState.tierOverrides }
                : {}
        };
        this._inMemoryRoster = clean;
        if (typeof game !== "undefined" && game.settings?.set) {
            try {
                await game.settings.set(this.MODULE_ID, this.ROSTER_SETTING_KEY, clean);
            } catch {}
        }
        if (typeof Hooks !== "undefined" && Hooks.callAll) {
            Hooks.callAll("ionrift.speciesRosterChanged", clean);
        }
        return clean;
    }

    /**
     * Returns the effective active system profile key (`"pf2e"`, `"dnd5e"`, `"daggerheart"`, `"low-fantasy"`, `"human-centric"`).
     * @returns {string}
     */
    static getActiveProfileKey() {
        const roster = this.getRosterState();
        const sysId = (typeof game !== "undefined" && game.system?.id) ? game.system.id : "";
        return resolveSystemProfileKey(roster.profile, sysId);
    }

    /**
     * Returns choices suitable for a `<select>` dropdown in Token Manifest.
     */
    static getProfileChoices() {
        const roster = this.getRosterState();
        const sysId = (typeof game !== "undefined" && game.system?.id) ? game.system.id : "";
        const autoResolvedKey = resolveSystemProfileKey("auto", sysId);
        const autoLabel = SYSTEM_SPECIES_PROFILES[autoResolvedKey]?.label || "D&D 5e";
        const selectedKey = roster.profile || "auto";

        const choices = [
            { key: "auto", label: `Auto (${autoLabel})`, selected: selectedKey === "auto" }
        ];
        for (const prof of Object.values(SYSTEM_SPECIES_PROFILES)) {
            choices.push({
                key: prof.id,
                label: prof.label,
                selected: selectedKey === prof.id
            });
        }
        return choices;
    }

    /**
     * Switches the world's species roster profile (`"auto"`, `"pf2e"`, `"dnd5e"`, `"daggerheart"`, `"low-fantasy"`, `"human-centric"`).
     */
    static async setRosterProfile(profileKey = "auto", { clearOverrides = false } = {}) {
        const current = this.getRosterState();
        const nextProfile = (profileKey === "auto" || SYSTEM_SPECIES_PROFILES[profileKey]) ? profileKey : "auto";
        return this._saveRosterState({
            profile: nextProfile,
            tierOverrides: clearOverrides ? {} : current.tierOverrides
        });
    }

    static async resetRosterOverrides() {
        const current = this.getRosterState();
        return this._saveRosterState({
            profile: current.profile,
            tierOverrides: {}
        });
    }

    /**
     * Retrieves all custom species definitions from world settings.
     * @returns {Record<string, object>}
     */
    static getCustomSpecies() {
        if (this._cache) {
            return Object.fromEntries(this._cache);
        }

        try {
            if (typeof game !== "undefined" && game.settings?.get) {
                const raw = game.settings.get(this.MODULE_ID, this.SETTING_KEY);
                const obj = raw && typeof raw === "object" ? foundry.utils.deepClone(raw) : {};
                this._cache = new Map(Object.entries(obj));
                return obj;
            }
        } catch {
            // Settings unavailable
        }

        if (this._inMemoryCustom.size > 0) {
            return Object.fromEntries(this._inMemoryCustom);
        }

        return {};
    }

    static _buildBuiltinRecord(key, defaultTier = "major", tierOverride = null) {
        const equiv = this.getEquivalentKeys(key).filter(k => k !== key);
        const effectiveTier = tierOverride || defaultTier;
        return {
            id: key,
            label: KNOWN_SPECIES_LABELS[key] || this.getLabel(key),
            tokenFolder: key,
            tokenFallbacks: [...equiv, "generic"],
            artEquivalents: equiv,
            castes: [],
            isCivilianSpecies: key !== "generic",
            isCustom: false,
            tier: effectiveTier
        };
    }

    /**
     * Returns all active species definitions for the current world profile + custom species
     * (excluding hidden species unless `{ includeHidden: true }` is passed).
     * @param {{ includeHidden?: boolean }} [options]
     * @returns {Array<object>}
     */
    static getAll(options = {}) {
        const includeHidden = Boolean(options?.includeHidden);
        const result = [];
        const seen = new Set();
        const custom = this.getCustomSpecies();
        const roster = this.getRosterState();
        const overrides = roster.tierOverrides || {};
        const profileKey = this.getActiveProfileKey();
        const profile = SYSTEM_SPECIES_PROFILES[profileKey] || SYSTEM_SPECIES_PROFILES.dnd5e;

        const pushBuiltIn = (rawKey, defaultTier) => {
            const key = this.normalizeKey(rawKey);
            if (!key || seen.has(key)) return;
            // Allow non-core custom registrations (e.g. custom castes/lexicons on "aasimar") to take precedence
            if (custom[key] && !this.isCore(key)) return;
            seen.add(key);
            const overrideTier = overrides[key] || null;
            if (!includeHidden && overrideTier === "hidden") return;
            result.push(this._buildBuiltinRecord(key, defaultTier, overrideTier));
        };

        for (const key of profile.primary) {
            pushBuiltIn(key, "major");
        }
        for (const key of profile.exotic) {
            pushBuiltIn(key, "exotic");
        }

        // Also surface any override-promoted species from other system profiles (e.g. a GM added Dragonborn in PF2e)
        for (const [ovrKey, ovrTier] of Object.entries(overrides)) {
            const norm = this.normalizeKey(ovrKey);
            if (!norm || seen.has(norm) || (custom[norm] && !this.isCore(norm))) continue;
            if (!includeHidden && ovrTier === "hidden") continue;
            if (KNOWN_SPECIES_LABELS[norm]) {
                seen.add(norm);
                result.push(this._buildBuiltinRecord(norm, ovrTier, ovrTier));
            }
        }

        pushBuiltIn("generic", "reservoir");

        for (const [rawKey, def] of Object.entries(custom)) {
            const key = this.normalizeKey(rawKey);
            if (!key || seen.has(key) || this.isCore(key)) continue;
            seen.add(key);
            const overrideTier = overrides[key] || null;
            if (!includeHidden && overrideTier === "hidden") continue;
            const equiv = this.getEquivalentKeys(key).filter(k => k !== key);
            const baseFallbacks = Array.isArray(def.tokenFallbacks) && def.tokenFallbacks.length > 0
                ? def.tokenFallbacks
                : [...equiv, "generic"];
            const effectiveTier = overrideTier || (def.tier === "major" ? "major" : "exotic");
            result.push({
                ...def,
                id: key,
                label: def.label || this.getLabel(key),
                tokenFolder: def.tokenFolder || key,
                tokenFallbacks: baseFallbacks,
                artEquivalents: equiv,
                castes: Array.isArray(def.castes) ? def.castes : [],
                isCivilianSpecies: def.isCivilianSpecies !== false,
                isCustom: true,
                tier: effectiveTier
            });
        }

        return result;
    }

    /**
     * Returns all active species keys (lowercase strings) for the current world.
     * @returns {string[]}
     */
    static getAllSpeciesKeys() {
        return this.getAll().map(s => s.id).filter(Boolean);
    }

    /**
     * Retrieves a species definition by key.
     * @param {string} id
     * @returns {object|null}
     */
    static get(id) {
        const key = this.normalizeKey(id);
        if (!key) return null;

        const roster = this.getRosterState();
        const overrideTier = roster.tierOverrides?.[key] || null;
        const custom = this.getCustomSpecies();

        if (!this.isCore(key) && custom[key]) {
            const def = custom[key];
            const equiv = this.getEquivalentKeys(key).filter(k => k !== key);
            const baseFallbacks = Array.isArray(def.tokenFallbacks) && def.tokenFallbacks.length > 0
                ? def.tokenFallbacks
                : ["generic"];
            return {
                ...def,
                id: key,
                label: def.label || this.getLabel(key),
                tokenFolder: def.tokenFolder || key,
                tokenFallbacks: baseFallbacks,
                artEquivalents: equiv,
                castes: Array.isArray(def.castes) ? def.castes : [],
                isCivilianSpecies: def.isCivilianSpecies !== false,
                isCustom: true,
                tier: overrideTier || (def.tier === "major" ? "major" : "exotic")
            };
        }

        const profileKey = this.getActiveProfileKey();
        const profile = SYSTEM_SPECIES_PROFILES[profileKey] || SYSTEM_SPECIES_PROFILES.dnd5e;
        if (profile.primary.includes(key)) {
            return this._buildBuiltinRecord(key, "major", overrideTier);
        }
        if (profile.exotic.includes(key)) {
            return this._buildBuiltinRecord(key, "exotic", overrideTier);
        }
        if (this.isCore(key) || overrideTier) {
            return this._buildBuiltinRecord(key, "major", overrideTier);
        }

        return null;
    }

    /**
     * Promotes ANY species (built-in or custom) to a Primary Matrix row (`major` tier) in this world.
     * @param {string} id
     * @returns {Promise<object|null>}
     */
    static async promoteSpecies(id) {
        const key = this.normalizeKey(id);
        if (!key || key === "generic") return null;

        const custom = this.getCustomSpecies();
        if (custom[key] && !this.isCore(key)) {
            custom[key].tier = "major";
            this._inMemoryCustom.set(key, custom[key]);
            this._cache = new Map(Object.entries(custom));
            if (typeof game !== "undefined" && game.settings?.set) {
                try { await game.settings.set(this.MODULE_ID, this.SETTING_KEY, custom); } catch {}
            }
        }

        const roster = this.getRosterState();
        roster.tierOverrides[key] = "major";
        await this._saveRosterState(roster);
        return this.get(key);
    }

    /**
     * Demotes ANY species (built-in or custom) to the Exotic / Minor pool (`exotic` tier) in this world.
     * @param {string} id
     * @returns {Promise<object|null>}
     */
    static async demoteSpecies(id) {
        const key = this.normalizeKey(id);
        if (!key || key === "generic") return null;

        const custom = this.getCustomSpecies();
        if (custom[key] && !this.isCore(key)) {
            custom[key].tier = "exotic";
            this._inMemoryCustom.set(key, custom[key]);
            this._cache = new Map(Object.entries(custom));
            if (typeof game !== "undefined" && game.settings?.set) {
                try { await game.settings.set(this.MODULE_ID, this.SETTING_KEY, custom); } catch {}
            }
        }

        const roster = this.getRosterState();
        roster.tierOverrides[key] = "exotic";
        await this._saveRosterState(roster);
        return this.get(key);
    }

    /**
     * Hides a species from this world's Matrix, Coverage %, and Civics random rolls
     * without deleting or untagging any cross-world token art.
     * @param {string} id
     * @returns {Promise<boolean>}
     */
    static async hideSpecies(id) {
        const key = this.normalizeKey(id);
        if (!key || key === "generic") return false;
        const roster = this.getRosterState();
        roster.tierOverrides[key] = "hidden";
        await this._saveRosterState(roster);
        return true;
    }

    /**
     * Restores a previously hidden species back to its default profile tier (or `"exotic"`).
     * @param {string} id
     * @returns {Promise<object|null>}
     */
    static async restoreSpecies(id) {
        const key = this.normalizeKey(id);
        if (!key) return null;
        const roster = this.getRosterState();
        delete roster.tierOverrides[key];
        await this._saveRosterState(roster);
        return this.get(key);
    }

    /**
     * Returns all species currently hidden in this world.
     * @returns {object[]}
     */
    static getHiddenSpecies() {
        return this.getAll({ includeHidden: true }).filter(s => s.id !== "generic" && s.tier === "hidden");
    }

    /**
     * Returns all active Primary Matrix species (`major` tier) in this world.
     * @returns {object[]}
     */
    static getPrimarySpecies() {
        const list = this.getAll().filter(s => s.id !== "generic" && s.tier === "major");
        // Safety floor: never leave a world with 0 primary rows if everything was hidden
        if (list.length === 0) {
            return [this._buildBuiltinRecord("human", "major")];
        }
        return list;
    }

    /**
     * Returns all active Exotic / Minor pool species (`exotic` tier) in this world.
     * @returns {object[]}
     */
    static getExoticSpecies() {
        return this.getAll().filter(s => s.id !== "generic" && s.tier === "exotic");
    }

    /**
     * Registers or updates a custom species definition.
     * @param {object} definition
     * @returns {Promise<object>}
     */
    static async register(definition) {
        if (!definition || !definition.id) {
            throw new Error("SpeciesRegistry: Definition must include a valid 'id'.");
        }

        const key = this.normalizeKey(definition.id);
        if (this.isCore(key)) {
            Logger.warn("SpeciesRegistry", `Cannot register '${key}': built-in core species are protected.`);
            return this.get(key);
        }

        const custom = this.getCustomSpecies();
        const record = {
            id: key,
            label: definition.label || this.getLabel(key),
            tokenFolder: definition.tokenFolder ? this.normalizeKey(definition.tokenFolder) : key,
            tokenFallbacks: Array.isArray(definition.tokenFallbacks) ? definition.tokenFallbacks.map(f => this.normalizeKey(f)) : ["generic"],
            castes: Array.isArray(definition.castes) ? definition.castes.map(c => ({
                id: this.normalizeKey(c.id || c.title || c.label),
                label: c.label || c.title || c.id,
                title: c.title || c.label || c.id,
                pillar: c.pillar || "Civic",
                tier: c.tier || "Common",
                artBridge: c.artBridge ? this.normalizeKey(c.artBridge) : "commoner"
            })) : [],
            isCivilianSpecies: definition.isCivilianSpecies !== false,
            naming: definition.naming || null,
            traits: definition.traits || null,
            roles: definition.roles || null,
            isCustom: true,
            tier: definition.tier === "major" ? "major" : "exotic"
        };

        custom[key] = record;
        this._inMemoryCustom.set(key, record);
        this._cache = new Map(Object.entries(custom));

        if (typeof game !== "undefined" && game.settings?.set) {
            try {
                await game.settings.set(this.MODULE_ID, this.SETTING_KEY, custom);
            } catch {}
        }

        if (typeof AvatarPersistenceService !== "undefined" && AvatarPersistenceService.persistSpeciesRegistryDebounced) {
            AvatarPersistenceService.persistSpeciesRegistryDebounced(custom);
        }

        try {
            Logger.log("SpeciesRegistry", `Registered custom species: ${key} (${record.label})`);
        } catch {}

        if (typeof Hooks !== "undefined" && Hooks.callAll) {
            Hooks.callAll("ionrift.speciesRegistered", record);
        }
        return record;
    }

    /**
     * Unregisters a custom species by key.
     * @param {string} id
     * @returns {Promise<boolean>}
     */
    static async unregister(id) {
        const key = this.normalizeKey(id);
        if (this.isCore(key)) {
            try {
                Logger.warn("SpeciesRegistry", `Cannot unregister '${key}': core species cannot be removed.`);
            } catch {}
            return false;
        }

        const custom = this.getCustomSpecies();
        if (custom[key] || this._inMemoryCustom.has(key)) {
            delete custom[key];
            this._inMemoryCustom.delete(key);
            this._cache = new Map(Object.entries(custom));

            if (typeof game !== "undefined" && game.settings?.set) {
                try {
                    await game.settings.set(this.MODULE_ID, this.SETTING_KEY, custom);
                } catch {}
            }

            if (typeof AvatarPersistenceService !== "undefined" && AvatarPersistenceService.persistSpeciesRegistryDebounced) {
                AvatarPersistenceService.persistSpeciesRegistryDebounced(custom);
            }

            try {
                Logger.log("SpeciesRegistry", `Unregistered custom species: ${key}`);
            } catch {}

            if (typeof Hooks !== "undefined" && Hooks.callAll) {
                Hooks.callAll("ionrift.speciesUnregistered", key);
            }
            return true;
        }

        return false;
    }

    /**
     * Hydrates custom species from ionrift-data/library/species-registry.json.
     */
    static async initPersistence() {
        if (typeof AvatarPersistenceService === "undefined" || !AvatarPersistenceService.loadSpeciesRegistry) return;
        const currentCustom = this.getCustomSpecies();
        const globalSpecies = await AvatarPersistenceService.loadSpeciesRegistry(currentCustom);
        if (globalSpecies && typeof globalSpecies === "object") {
            const merged = { ...currentCustom, ...globalSpecies };
            this._cache = new Map(Object.entries(merged));
            for (const [k, v] of Object.entries(merged)) {
                this._inMemoryCustom.set(k, v);
            }
            if (typeof game !== "undefined" && game.settings?.set) {
                try {
                    await game.settings.set(this.MODULE_ID, this.SETTING_KEY, merged);
                } catch {}
            }
        }
    }

    /**
     * Returns fallback search chain for a species (includes cross-system visual equivalents before "generic").
     * @param {string} id
     * @returns {string[]}
     */
    static getFallbackChain(id) {
        const key = this.normalizeKey(id);
        if (!key) return ["generic"];

        const def = this.get(key);
        const equiv = this.getEquivalentKeys(key);
        if (!def) {
            return equiv.length > 1 ? [...equiv, "generic"] : ["generic"];
        }

        const chain = [key];
        if (Array.isArray(def.tokenFallbacks)) {
            for (const fb of def.tokenFallbacks) {
                const norm = this.normalizeKey(fb);
                if (norm && !chain.includes(norm)) chain.push(norm);
            }
        }

        if (!chain.includes("generic")) {
            chain.push("generic");
        }

        return chain;
    }

    /**
     * Checks if a species is recognized as a civilian sentient resident.
     * @param {string} id
     * @returns {boolean}
     */
    static isCivilianSpecies(id) {
        const key = this.normalizeKey(id);
        if (!key || key === "generic") return false;
        if (this.isCore(key) || KNOWN_SPECIES_LABELS[key]) return true;
        const def = this.get(key);
        return def ? def.isCivilianSpecies !== false : false;
    }

    /**
     * Retrieves defined functional castes for a species.
     * @param {string} id
     * @returns {Array<object>}
     */
    static getCastes(id) {
        const def = this.get(id);
        return def && Array.isArray(def.castes) ? [...def.castes] : [];
    }

    /**
     * Registers or updates a caste definition for a custom species.
     */
    static async registerCaste(speciesId, caste) {
        const key = this.normalizeKey(speciesId);
        const def = this.get(key);
        if (!def || !def.isCustom) return null;

        const castes = Array.isArray(def.castes) ? [...def.castes] : [];
        const casteId = this.normalizeKey(caste.id || caste.title || caste.label);
        const existingIdx = castes.findIndex(c => this.normalizeKey(c.id || c.title || c.label) === casteId);

        const record = {
            id: casteId,
            label: caste.label || caste.title || casteId,
            title: caste.title || caste.label || casteId,
            pillar: caste.pillar || "Civic",
            tier: caste.tier || "Common",
            artBridge: caste.artBridge ? this.normalizeKey(caste.artBridge) : "commoner"
        };

        if (existingIdx >= 0) {
            castes[existingIdx] = record;
        } else {
            castes.push(record);
        }

        return this.register({
            ...def,
            castes
        });
    }
}
