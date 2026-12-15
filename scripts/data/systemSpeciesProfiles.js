/**
 * systemSpeciesProfiles.js
 *
 * Compact static ancestry / species rosters per tabletop game system plus
 * cross-system visual equivalence groups so curated token pools carry across
 * systems (e.g. Catfolk <-> Tabaxi <-> Katari) without duplicating files.
 */

export const KNOWN_SPECIES_LABELS = Object.freeze({
    human: "Human",
    elf: "Elf",
    dwarf: "Dwarf",
    orc: "Orc",
    drow: "Drow",
    halfling: "Halfling",
    gnome: "Gnome",
    tiefling: "Tiefling",
    dragonborn: "Dragonborn",
    goliath: "Goliath",
    goblin: "Goblin",
    kobold: "Kobold",
    leshy: "Leshy",
    catfolk: "Catfolk",
    tabaxi: "Tabaxi",
    katari: "Katari",
    nephilim: "Nephilim",
    aasimar: "Aasimar",
    infernis: "Infernis",
    drakona: "Drakona",
    lizardfolk: "Lizardfolk",
    iruxi: "Iruxi",
    ratfolk: "Ratfolk",
    ysoki: "Ysoki",
    tengu: "Tengu",
    kenku: "Kenku",
    fetchling: "Fetchling",
    kholo: "Kholo",
    gnoll: "Gnoll",
    faun: "Faun",
    galapa: "Galapa",
    tortle: "Tortle",
    clank: "Clank",
    warforged: "Warforged",
    automaton: "Automaton",
    faerie: "Faerie",
    firbolg: "Firbolg",
    fungril: "Fungril",
    myconid: "Myconid",
    giant: "Giant",
    ribbet: "Ribbet",
    grippli: "Grippli",
    simiah: "Simiah",
    vanara: "Vanara",
    hobgoblin: "Hobgoblin",
    bugbear: "Bugbear",
    duergar: "Duergar",
    svirfneblin: "Svirfneblin",
    generic: "Generic"
});

/**
 * Disjoint equivalence groups of species across game systems that share visual token art.
 */
export const SHARED_SPECIES_ART_GROUPS = Object.freeze([
    Object.freeze(["catfolk", "tabaxi", "katari"]),
    Object.freeze(["dragonborn", "drakona"]),
    Object.freeze(["lizardfolk", "iruxi"]),
    Object.freeze(["ratfolk", "ysoki"]),
    Object.freeze(["tiefling", "infernis"]),
    Object.freeze(["aasimar", "nephilim"]),
    Object.freeze(["tengu", "kenku"]),
    Object.freeze(["gnoll", "kholo"]),
    Object.freeze(["tortle", "galapa"]),
    Object.freeze(["grippli", "ribbet"]),
    Object.freeze(["vanara", "simiah"]),
    Object.freeze(["warforged", "automaton", "clank"]),
    Object.freeze(["myconid", "fungril"]),
    Object.freeze(["goliath", "giant"])
]);

const EQUIVALENCE_LOOKUP = new Map();
for (const group of SHARED_SPECIES_ART_GROUPS) {
    for (const key of group) {
        EQUIVALENCE_LOOKUP.set(key, group);
    }
}

/**
 * Returns `[normalizedId, ...equivalentKeys]` for cross-system token art resolution.
 * @param {string} speciesId
 * @returns {string[]}
 */
export function getEquivalentSpeciesKeys(speciesId) {
    const clean = String(speciesId || "").toLowerCase().trim().replace(/[\s_]+/g, "-");
    if (!clean) return [];
    const group = EQUIVALENCE_LOOKUP.get(clean);
    if (!group) return [clean];
    return [clean, ...group.filter(k => k !== clean)];
}

export const SYSTEM_SPECIES_PROFILES = Object.freeze({
    pf2e: Object.freeze({
        id: "pf2e",
        label: "Pathfinder 2e",
        primary: Object.freeze(["human", "dwarf", "elf", "gnome", "goblin", "halfling", "leshy", "orc"]),
        exotic: Object.freeze(["catfolk", "kobold", "nephilim", "ratfolk", "tengu", "iruxi", "fetchling", "kholo"])
    }),
    dnd5e: Object.freeze({
        id: "dnd5e",
        label: "D&D 5e",
        primary: Object.freeze(["human", "elf", "dwarf", "orc", "drow", "halfling", "gnome", "tiefling", "dragonborn"]),
        exotic: Object.freeze(["goliath", "goblin", "kobold", "tabaxi", "aasimar", "lizardfolk"])
    }),
    daggerheart: Object.freeze({
        id: "daggerheart",
        label: "Daggerheart",
        primary: Object.freeze(["human", "elf", "dwarf", "halfling", "orc", "goblin", "katari", "faun", "galapa", "drakona"]),
        exotic: Object.freeze(["clank", "faerie", "firbolg", "fungril", "giant", "infernis", "ribbet", "simiah"])
    }),
    "low-fantasy": Object.freeze({
        id: "low-fantasy",
        label: "Grounded Folk",
        primary: Object.freeze(["human", "dwarf", "elf", "halfling"]),
        exotic: Object.freeze(["gnome", "orc", "goblin"])
    }),
    "human-centric": Object.freeze({
        id: "human-centric",
        label: "Human-Centric",
        primary: Object.freeze(["human"]),
        exotic: Object.freeze(["dwarf", "elf", "halfling", "gnome"])
    })
});

/**
 * Resolves the effective species profile key from a world setting ("auto" or explicit key)
 * and Foundry's `game.system.id`.
 * @param {string} [requestedProfile="auto"]
 * @param {string} [systemId=""]
 * @returns {string}
 */
export function resolveSystemProfileKey(requestedProfile = "auto", systemId = "") {
    const req = String(requestedProfile || "auto").toLowerCase().trim();
    if (req && req !== "auto" && SYSTEM_SPECIES_PROFILES[req]) {
        return req;
    }
    const sys = String(systemId || "").toLowerCase().trim();
    if (sys === "pf2e" || sys === "sf2e") return "pf2e";
    if (sys.includes("daggerheart")) return "daggerheart";
    return "dnd5e";
}
