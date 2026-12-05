/**
 * JournalSurface: shared markup builders for Ionrift journal content.
 * Paint lives in styles/journal-surface.css. Callers still author or inject
 * journal HTML; this shapes cards, banners, chips, values, and links so they
 * read cleanly on Foundry light, Foundry dark, and Monk's Enhanced Journal.
 *
 *   const { journal } = game.ionrift.library;
 *   journal.banner({ label: "Vanguard Arc", detail: "Active", tone: "gold" });
 *   journal.card({ title: "Municipal Dossier", tone: "arcane", body: "<p>...</p>" });
 */

import { ChatSurface, CHIP_TONES, CARD_TONES } from "../chat/ChatSurface.js";

/** @typedef {"arcane"|"gold"|"info"|"success"|"warning"|"danger"|"neutral"} BannerTone */
/** @typedef {"arcane"|"gold"|"danger"|"success"|"info"|"neutral"} CardTone */
/** @typedef {"neutral"|"die"|"success"|"danger"|"warning"|"info"|"arcane"} ChipTone */

export const BANNER_TONES = Object.freeze(["arcane", "gold", "info", "success", "warning", "danger", "neutral"]);
export { CHIP_TONES, CARD_TONES };
export const JOURNAL_CARD_ROOT_CLASSES = Object.freeze([
    "ionrift-journal-card",
    "ionrift-journal",
    "ionrift-journal-banner",
    "ionrift-journal-milestone-banner"
]);

const JOURNAL_SURFACE_HREF = "modules/ionrift-library/styles/journal-surface.css";

/** @param {string|undefined} icon */
function iconHtml(icon) {
    if (!icon) return "";
    const cls = /(^|\s)(fa[srlbd]?|fa-(solid|regular|light|thin|brands|duotone))(\s|$)/.test(icon) ? icon : `fas ${icon}`;
    return `<i class="${ChatSurface.escape(cls)}"></i>`;
}

/**
 * Ensures journal-surface.css is attached to document.head even during a hot
 * reload after adding the stylesheet to module.json without restarting Foundry.
 */
export function ensureJournalSurfaceStylesheet() {
    if (typeof document === "undefined" || !document.head) return;
    const links = document.querySelectorAll('link[rel="stylesheet"]');
    for (const link of links) {
        const href = link.getAttribute("href") || "";
        if (href.includes(JOURNAL_SURFACE_HREF)) return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = JOURNAL_SURFACE_HREF;
    document.head.appendChild(link);
}

export const JournalSurface = {
    BANNER_TONES,
    CARD_TONES,
    CHIP_TONES,
    JOURNAL_CARD_ROOT_CLASSES,
    escape: ChatSurface.escape,
    ensureStylesheet: ensureJournalSurfaceStylesheet,

    /**
     * Opaque pill reusing ChatSurface's verified palette. Safe inside any journal.
     * @param {string|number} text
     * @param {{ tone?: ChipTone, icon?: string, title?: string, upper?: boolean, className?: string }} [opts]
     */
    chip(text, opts = {}) {
        const className = ["ionrift-journal-chip", opts.className].filter(Boolean).join(" ");
        return ChatSurface.chip(text, { ...opts, className });
    },

    /**
     * Short inline value placed inside prose. Inherits the surrounding journal surface color.
     * @param {string|number} text
     * @param {{ className?: string }} [opts]
     */
    value(text, { className = "" } = {}) {
        const cls = className ? `ionrift-journal-value ${className}` : "ionrift-journal-value";
        return `<span class="${cls}">${ChatSurface.escape(text)}</span>`;
    },

    /**
     * Enrichment-safe action anchor without href so Foundry text enrichment
     * preserves the interactive element inside journal reading views.
     * @param {string} text
     * @param {{ icon?: string, action?: string, className?: string }} [opts]
     */
    actionLink(text, { icon, action, className = "" } = {}) {
        const cls = className ? `ionrift-journal-link ${className}` : "ionrift-journal-link";
        const actionAttr = action ? ` data-action="${ChatSurface.escape(action)}"` : "";
        return `<a class="${cls}"${actionAttr}>${iconHtml(icon)}${icon ? " " : ""}${ChatSurface.escape(text)}</a>`;
    },

    /**
     * Opaque banner injected into third-party or core journal sheets.
     * @param {{ label: string, detail?: string, meta?: string, bodyHtml?: string, icon?: string, tone?: BannerTone, className?: string }} opts
     */
    banner({ label, detail = "", meta = "", bodyHtml = "", icon, tone = "arcane", className = "" } = {}) {
        const t = BANNER_TONES.includes(tone) ? tone : "arcane";
        const cls = className ? `ionrift-journal-banner ${className}` : "ionrift-journal-banner";
        const iconSpan = icon ? `<span class="ionrift-journal-banner__icon">${iconHtml(icon)}</span>` : "";
        const labelHtml = label ? `<strong class="ionrift-journal-banner__label">${ChatSurface.escape(label)}</strong>` : "";
        const detailHtml = detail ? `<span class="ionrift-journal-banner__detail">${ChatSurface.escape(detail)}</span>` : "";
        const metaHtml = meta ? `<span class="ionrift-journal-banner__meta">${ChatSurface.escape(meta)}</span>` : "";
        const body = `<div class="ionrift-journal-banner__body">${labelHtml}${detailHtml}${bodyHtml}</div>`;
        return `<div class="${cls}" data-tone="${t}">${iconSpan}${body}${metaHtml}</div>`;
    },

    /**
     * Opaque dark journal section card immune to host light/dark theme washes.
     * @param {{ title?: string, icon?: string, tone?: CardTone, body?: string, footer?: string, className?: string }} [opts]
     */
    card({ title, icon, tone = "arcane", body = "", footer = "", className = "" } = {}) {
        const t = CARD_TONES.includes(tone) ? tone : "arcane";
        const cls = className ? `ionrift-journal-card ${className}` : "ionrift-journal-card";
        const header = title
            ? `<header class="ionrift-journal-card__header">${iconHtml(icon)}<span>${ChatSurface.escape(title)}</span></header>`
            : "";
        const foot = footer ? `<footer class="ionrift-journal-card__footer">${footer}</footer>` : "";
        return `<div class="${cls}" data-tone="${t}">${header}${body}${foot}</div>`;
    }
};
