/**
 * Canonical constants for Scene Map Definition across the Ionrift suite.
 */

export const MAP_DEFINITION_SCHEMA_VERSION = 1;
export const MAP_DEFINITION_FLAG = "mapDefinition";

export const MAP_DEFINITION_HOOKS = Object.freeze({
    CHANGED: "ionrift.mapDefinitionChanged"
});

export const MAP_STATUS = Object.freeze({
    UNCONFIRMED: "unconfirmed",
    CONFIRMED: "confirmed"
});

export const MAP_SCALES = Object.freeze({
    TACTICAL: "tactical",
    SETTLEMENT: "settlement",
    OVERLAND: "overland",
    ABSTRACT: "abstract"
});

export const MAP_ENCLOSURES = Object.freeze({
    OUTDOOR: "outdoor",
    MIXED: "mixed",
    INDOOR: "indoor",
    UNDERGROUND: "underground",
    NONE: "none"
});

export const DEFAULT_BIOME_CHOICE = "inherit";
export const FALLBACK_CAMPAIGN_BIOME = "temperate-woodland";

export const BIOME_TO_TERRAIN = Object.freeze({
    "temperate-woodland": "forest",
    "swamp-marsh": "swamp",
    "arid-desert": "desert",
    "arctic-tundra": "arctic",
    "alpine-mountain": "mountain",
    "tropical-jungle": "jungle",
    "volcanic-wastes": "mountain",
    subterranean: "dungeon"
});

export const MAP_SCALE_DEFINITIONS = Object.freeze([
    {
        id: MAP_SCALES.TACTICAL,
        labelKey: "ionrift-library.mapDefinition.scales.tactical",
        defaultLabel: "Tactical",
        icon: "fa-chess-board",
        hintKey: "ionrift-library.mapDefinition.scaleHints.tactical",
        defaultHint: "Encounter, dungeon, building interior, or campsite at local token scale."
    },
    {
        id: MAP_SCALES.SETTLEMENT,
        labelKey: "ionrift-library.mapDefinition.scales.settlement",
        defaultLabel: "Settlement",
        icon: "fa-city",
        hintKey: "ionrift-library.mapDefinition.scaleHints.settlement",
        defaultHint: "Town, city, or district hub with street activity and safe-haven services."
    },
    {
        id: MAP_SCALES.OVERLAND,
        labelKey: "ionrift-library.mapDefinition.scales.overland",
        defaultLabel: "Overland",
        icon: "fa-map",
        hintKey: "ionrift-library.mapDefinition.scaleHints.overland",
        defaultHint: "Regional travel or hex map with open-horizon weather and table-wide voice."
    },
    {
        id: MAP_SCALES.ABSTRACT,
        labelKey: "ionrift-library.mapDefinition.scales.abstract",
        defaultLabel: "Abstract / Lobby",
        icon: "fa-image",
        hintKey: "ionrift-library.mapDefinition.scaleHints.abstract",
        defaultHint: "Landing page, lobby, or backdrop with weather, foley, and exposure paused."
    }
]);

export const MAP_ENCLOSURE_DEFINITIONS = Object.freeze([
    {
        id: MAP_ENCLOSURES.OUTDOOR,
        labelKey: "ionrift-library.mapDefinition.enclosures.outdoor",
        defaultLabel: "Outdoor",
        icon: "fa-tree",
        hintKey: "ionrift-library.mapDefinition.enclosureHints.outdoor",
        defaultHint: "Open sky with full wind, precipitation, and diurnal temperature."
    },
    {
        id: MAP_ENCLOSURES.MIXED,
        labelKey: "ionrift-library.mapDefinition.enclosures.mixed",
        defaultLabel: "Mixed",
        icon: "fa-door-open",
        hintKey: "ionrift-library.mapDefinition.enclosureHints.mixed",
        defaultHint: "Outdoor weather outside while roofed buildings and enclosed rooms stay sheltered."
    },
    {
        id: MAP_ENCLOSURES.INDOOR,
        labelKey: "ionrift-library.mapDefinition.enclosures.indoor",
        defaultLabel: "Indoor",
        icon: "fa-house",
        hintKey: "ionrift-library.mapDefinition.enclosureHints.indoor",
        defaultHint: "Enclosed interior sheltered from rain, wind, and outside temperature."
    },
    {
        id: MAP_ENCLOSURES.UNDERGROUND,
        labelKey: "ionrift-library.mapDefinition.enclosures.underground",
        defaultLabel: "Underground",
        icon: "fa-dungeon",
        hintKey: "ionrift-library.mapDefinition.enclosureHints.underground",
        defaultHint: "Subterranean cavern, dungeon, or crypt isolated from surface weather."
    },
    {
        id: MAP_ENCLOSURES.NONE,
        labelKey: "ionrift-library.mapDefinition.enclosures.none",
        defaultLabel: "None",
        icon: "fa-ban",
        hintKey: "ionrift-library.mapDefinition.enclosureHints.none",
        defaultHint: "Weather visuals, foley incidents, and exposure checks disabled."
    }
]);
