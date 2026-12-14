import { MAP_SCALES } from "../../data/mapDefinitionConstants.js";

/**
 * Pure hand-authored inline SVG vector diagrams and concrete scale captions
 * illustrating the 4 spatial map scales without AI art or external image requests.
 */
export const SCALE_VISUAL_META = Object.freeze({
    [MAP_SCALES.TACTICAL]: {
        shortLabel: "Tactical",
        scaleTag: "Rooms & Tokens",
        svg: `<svg class="scale-card-svg" viewBox="0 0 104 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <g class="svg-grid" stroke="currentColor" stroke-width="0.75" opacity="0.18">
                <path d="M18 4V42M35 4V42M52 4V42M69 4V42M86 4V42" />
                <path d="M6 12H98M6 25H98M6 38H98" />
            </g>
            <path class="svg-structure" d="M44 37H16V9H88V37H62" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.78" />
            <path class="svg-accent-soft" d="M44 37L54 30" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.65" />
            <rect class="svg-prop" x="22" y="15" width="12" height="9" rx="1.5" stroke="currentColor" stroke-width="1.2" opacity="0.48" />
            <path class="svg-accent-path" d="M47 25C53 25 57 22 62 20" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2.2 2.2" stroke-linecap="round" />
            <circle class="svg-token-primary" cx="38" cy="26" r="6" stroke="currentColor" stroke-width="1.8" />
            <circle class="svg-token-fill" cx="38" cy="26" r="2.6" fill="currentColor" />
            <circle class="svg-token-secondary" cx="71" cy="19" r="5.5" stroke="currentColor" stroke-width="1.5" opacity="0.82" />
            <circle class="svg-token-secondary-fill" cx="71" cy="19" r="2.1" fill="currentColor" opacity="0.72" />
        </svg>`
    },

    [MAP_SCALES.SETTLEMENT]: {
        shortLabel: "Settlement",
        scaleTag: "Streets & Venues",
        svg: `<svg class="scale-card-svg" viewBox="0 0 104 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path class="svg-road" d="M4 33C30 32 62 26 100 20M47 4C49 18 51 30 54 43" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" opacity="0.16" />
            <path class="svg-road-line" d="M4 33C30 32 62 26 100 20M47 4C49 18 51 30 54 43" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2 2.5" opacity="0.34" />
            <g class="svg-roofs" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" opacity="0.76">
                <rect x="13" y="13" width="15" height="10" rx="1" fill="currentColor" fill-opacity="0.12" />
                <path d="M13 18H28" opacity="0.6" />
                <rect x="31" y="10" width="11" height="13" rx="1" fill="currentColor" fill-opacity="0.12" />
                <path d="M36.5 10V23" opacity="0.6" />
                <rect x="56" y="27" width="16" height="10" rx="1" fill="currentColor" fill-opacity="0.12" />
                <path d="M56 32H72" opacity="0.6" />
                <rect x="77" y="25" width="13" height="9" rx="1" fill="currentColor" fill-opacity="0.12" />
                <rect x="20" y="36" width="14" height="7" rx="1" fill="currentColor" fill-opacity="0.12" />
            </g>
            <rect class="svg-venue-roof" x="56" y="10" width="18" height="11" rx="1.2" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" />
            <path class="svg-accent-path" d="M56 15.5H74" stroke="currentColor" stroke-width="1.1" opacity="0.75" />
            <path class="svg-pin" d="M84 19C84 19 89 13.6 89 10.2C89 7.4 86.8 5.2 84 5.2C81.2 5.2 79 7.4 79 10.2C79 13.6 84 19 84 19Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            <circle class="svg-token-fill" cx="84" cy="10.2" r="1.7" fill="currentColor" />
        </svg>`
    },

    [MAP_SCALES.OVERLAND]: {
        shortLabel: "Overland",
        scaleTag: "Miles & Hexes",
        svg: `<svg class="scale-card-svg" viewBox="0 0 104 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <g class="svg-hex" stroke="currentColor" stroke-width="0.85" opacity="0.2">
                <polygon points="20,6 30,6 35,14.5 30,23 20,23 15,14.5" />
                <polygon points="35,14.5 45,14.5 50,23 45,31.5 35,31.5 30,23" />
                <polygon points="50,6 60,6 65,14.5 60,23 50,23 45,14.5" />
                <polygon points="65,14.5 75,14.5 80,23 75,31.5 65,31.5 60,23" />
                <polygon points="80,6 90,6 95,14.5 90,23 80,23 75,14.5" />
                <polygon points="20,23 30,23 35,31.5 30,40 20,40 15,31.5" />
                <polygon points="50,23 60,23 65,31.5 60,40 50,40 45,31.5" />
            </g>
            <path class="svg-river" d="M92 4C79 13 76 26 58 42" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity="0.32" />
            <g class="svg-mountains" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 34L22 16L31 34" opacity="0.68" />
                <path d="M25 35L38 10L51 35" opacity="0.92" />
                <path d="M38 10L42 22L36 26" opacity="0.45" />
                <path d="M45 34L54 18L63 34" opacity="0.72" />
            </g>
            <path class="svg-accent-path" d="M18 39C36 39 50 35 66 29C74 26 80 25 87 26" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.2 2.6" stroke-linecap="round" />
            <circle class="svg-token-fill" cx="18" cy="39" r="2.2" fill="currentColor" opacity="0.8" />
            <circle class="svg-token-primary" cx="87" cy="26" r="3.6" stroke="currentColor" stroke-width="1.5" />
            <circle class="svg-token-fill" cx="87" cy="26" r="1.4" fill="currentColor" />
        </svg>`
    },

    [MAP_SCALES.ABSTRACT]: {
        shortLabel: "Abstract",
        scaleTag: "Lobby & Backdrop",
        svg: `<svg class="scale-card-svg" viewBox="0 0 104 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <g class="svg-frame-corners" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.68">
                <path d="M12 15V8H20" />
                <path d="M84 8H92V15" />
                <path d="M12 31V38H20" />
                <path d="M84 38H92V31" />
            </g>
            <path class="svg-accent-soft" d="M42 25C42 19.5 46.5 15 52 15C57.5 15 62 19.5 62 25" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.4" />
            <path class="svg-structure" d="M22 26C33 22 43 24 52 26C61 28 71 23 82 26" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" opacity="0.78" />
            <line class="svg-token-primary" x1="33" y1="32" x2="71" y2="32" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            <line class="svg-prop" x1="42" y1="36.5" x2="62" y2="36.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity="0.52" />
        </svg>`
    }
});
