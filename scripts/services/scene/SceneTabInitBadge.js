import { MAP_DEFINITION_HOOKS } from "../../data/mapDefinitionConstants.js";
import { SCENE_INIT_HOOKS, SceneInitService } from "./SceneInitService.js";

/**
 * Renders the non-intrusive "Initialize" trigger beside Foundry's Scene Navigation
 * and registers the "Initialize Scene" context menu entry on scene tabs and directory items.
 */
export class SceneTabInitBadge {
    static _initialized = false;
    static _rafId = null;

    static ensureStylesheet() {
        if (typeof document === "undefined" || !document.head) return;
        if (document.querySelector('link[href*="modules/ionrift-library/styles/scene-init.css"]')) return;
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "modules/ionrift-library/styles/scene-init.css";
        document.head.appendChild(link);
    }

    static init() {
        if (this._initialized) return;
        this._initialized = true;
        this.ensureStylesheet();

        const scheduleRefresh = () => this.scheduleRefresh();

        Hooks.on("renderSceneNavigation", (_app, html) => {
            const root = html?.jquery ? html[0] : html;
            this.refreshDom(root);
        });

        Hooks.on("canvasReady", () => {
            SceneInitService.armArrivalPulse(globalThis.canvas?.scene);
            scheduleRefresh();
        });

        Hooks.on(MAP_DEFINITION_HOOKS.CHANGED, scheduleRefresh);
        Hooks.on(SCENE_INIT_HOOKS.CHANGED, scheduleRefresh);

        Hooks.on("updateScene", scheduleRefresh);
        Hooks.on("createNote", scheduleRefresh);
        Hooks.on("updateNote", scheduleRefresh);
        Hooks.on("deleteNote", scheduleRefresh);
        Hooks.on("createToken", scheduleRefresh);
        Hooks.on("deleteToken", scheduleRefresh);

        const attachContextOption = (_appOrHtml, options) => {
            if (!globalThis.game?.user?.isGM || !Array.isArray(options)) return;
            if (options.some((opt) => opt?._ionriftSceneInit)) return;

            const resolveSceneFromLi = (li) => {
                const el = li?.jquery ? li[0] : li;
                const id = el?.dataset?.sceneId || el?.dataset?.entryId || el?.dataset?.documentId
                    || el?.closest?.("[data-scene-id],[data-entry-id],[data-document-id]")?.dataset?.sceneId
                    || el?.closest?.("[data-entry-id]")?.dataset?.entryId
                    || el?.closest?.("[data-document-id]")?.dataset?.documentId;
                return id ? globalThis.game?.scenes?.get?.(id) : null;
            };

            options.push({
                _ionriftSceneInit: true,
                name: "Initialize Scene",
                icon: '<i class="fas fa-sliders"></i>',
                condition: (li) => Boolean(globalThis.game?.user?.isGM && resolveSceneFromLi(li)),
                callback: (li) => {
                    const scene = resolveSceneFromLi(li);
                    if (scene) SceneInitService.open(scene);
                }
            });
        };

        Hooks.on("getSceneNavigationContext", attachContextOption);
        Hooks.on("getSceneContextOptions", attachContextOption);
        Hooks.on("getSceneDirectoryEntryContext", attachContextOption);
    }

    static scheduleRefresh() {
        if (typeof requestAnimationFrame !== "function") {
            this.refreshDom();
            return;
        }
        if (this._rafId) cancelAnimationFrame(this._rafId);
        this._rafId = requestAnimationFrame(() => {
            this._rafId = null;
            this.refreshDom();
        });
    }

    static getNavRoot(explicitRoot = null) {
        if (explicitRoot instanceof HTMLElement) return explicitRoot;
        const navEl = globalThis.ui?.nav?.element;
        if (navEl?.jquery) return navEl[0];
        if (navEl instanceof HTMLElement) return navEl;
        return document.getElementById("scene-navigation") || document.getElementById("navigation");
    }

    static _renderStepPipsHtml(status, scene = null) {
        const steps = Array.isArray(status?.stepStates) ? status.stepStates : [];
        if (steps.length === 0) return "";
        const openDraftVerified = globalThis.game?.ionrift?.library?.SceneInitApp?._instances?.get?.(scene?.id)?._verifiedSteps;
        const pips = steps.map((s) => {
            const isReady = Boolean(s.ready || openDraftVerified?.has?.(s.id));
            return `<span class="ionrift-scene-tab-pip ${isReady ? "is-ready" : ""}"></span>`;
        }).join("");
        return `<span class="ionrift-scene-tab-pips" inert>${pips}</span>`;
    }

    static refreshDom(explicitRoot = null) {
        if (typeof document === "undefined" || !globalThis.game?.user?.isGM) return;
        const navRoot = this.getNavRoot(explicitRoot);
        if (!navRoot) return;

        navRoot.querySelectorAll(".ionrift-scene-tab-pill").forEach((n) => n.remove());

        const isV14VerticalNav = navRoot.id === "scene-navigation";
        const viewedScene = globalThis.canvas?.scene || null;
        const viewedId = viewedScene?.id || "";
        const items = navRoot.querySelectorAll("[data-scene-id]");

        const wireOpenHandlers = (el, scene) => {
            const swallow = (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                ev.stopImmediatePropagation?.();
            };
            el.addEventListener("pointerdown", swallow);
            el.addEventListener("mousedown", swallow);
            el.addEventListener("dragstart", swallow);
            el.addEventListener("click", (ev) => {
                swallow(ev);
                SceneInitService.open(scene);
            });
            el.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                    swallow(ev);
                    SceneInitService.open(scene);
                }
            });
        };

        if (viewedScene) {
            const viewedStatus = SceneInitService.evaluateSceneSync(viewedScene);
            if (viewedStatus.needsInit && isV14VerticalNav) {
                const dockedPill = document.createElement("span");
                dockedPill.className = [
                    "ionrift-scene-tab-pill",
                    "is-viewed-pill",
                    "is-docked-beside-nav",
                    viewedStatus.shouldPulse ? "is-pulsing" : ""
                ].filter(Boolean).join(" ");
                dockedPill.setAttribute("role", "button");
                dockedPill.setAttribute("tabindex", "0");
                dockedPill.setAttribute("draggable", "false");
                dockedPill.dataset.tooltip = viewedStatus.tooltip;
                dockedPill.title = viewedStatus.tooltip;

                dockedPill.innerHTML = `
                    <i class="fas fa-sliders" inert></i>
                    <span class="ionrift-scene-tab-pill-label">${foundry.utils.escapeHTML(viewedStatus.badgeText)}</span>
                    ${this._renderStepPipsHtml(viewedStatus, viewedScene)}
                `;
                wireOpenHandlers(dockedPill, viewedScene);
                navRoot.appendChild(dockedPill);
            }
        }

        items.forEach((itemEl) => {
            const sceneId = itemEl.dataset?.sceneId;
            if (!sceneId) return;
            const isViewedTab = sceneId === viewedId || itemEl.classList.contains("view");
            if (isViewedTab && isV14VerticalNav) return;

            const scene = globalThis.game?.scenes?.get?.(sceneId);
            if (!scene) return;
            const status = SceneInitService.evaluateSceneSync(scene);
            if (!status.needsInit) return;

            const pill = document.createElement("span");
            const showFullInline = isViewedTab && !isV14VerticalNav;
            pill.className = [
                "ionrift-scene-tab-pill",
                showFullInline ? "is-viewed-pill" : "is-compact-dot",
                status.shouldPulse && showFullInline ? "is-pulsing" : ""
            ].filter(Boolean).join(" ");
            pill.setAttribute("role", "button");
            pill.setAttribute("tabindex", "0");
            pill.setAttribute("draggable", "false");
            pill.dataset.tooltip = status.tooltip;
            pill.title = status.tooltip;

            if (showFullInline) {
                pill.innerHTML = `
                    <i class="fas fa-sliders" inert></i>
                    <span class="ionrift-scene-tab-pill-label">${foundry.utils.escapeHTML(status.badgeText)}</span>
                    ${this._renderStepPipsHtml(status)}
                `;
            } else {
                pill.innerHTML = `<span class="ionrift-scene-tab-dot" inert></span>`;
            }

            wireOpenHandlers(pill, scene);

            const iconsEl = itemEl.querySelector(":scope > .icons");
            if (iconsEl) {
                itemEl.insertBefore(pill, iconsEl);
            } else {
                itemEl.appendChild(pill);
            }
        });
    }
}
