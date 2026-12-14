import { MODULE_ID } from "../../data/moduleId.js";
import {
    DEFAULT_BIOME_CHOICE,
    MAP_ENCLOSURES,
    MAP_SCALES
} from "../../data/mapDefinitionConstants.js";
import { MapDefinitionService } from "../../services/scene/MapDefinitionService.js";
import {
    CANONICAL_BIOME_CHOICES,
    SCENE_INIT_FLAG,
    SceneInitService
} from "../../services/scene/SceneInitService.js";
import { SCALE_VISUAL_META } from "./scaleIllustrations.js";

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

function cleanDisplaySceneTitle(rawName = "") {
    return String(rawName || "Scene")
        .replace(/\s*\((?:2k|4k|8k|hd|uhd)\)\s*$/i, "")
        .trim() || "Scene";
}

/**
 * Compact, module-conditional Scene Initialization Workflow (`SceneInitApp`).
 *
 * Dynamically builds a clickable horizontal breadcrumb rail for only the active
 * module domains relevant to the scene (Environment, Sound & Terrain, Cast & Pins),
 * turning each section emerald green as confirmed while keeping vertical height
 * compact (~380px to 460px) so the battlemap stays unobstructed for token drag-and-drop.
 */
export class SceneInitApp extends foundry.applications.api.ApplicationV2 {
    static _instances = new Map();

    static DEFAULT_OPTIONS = {
        id: "ionrift-scene-init",
        window: {
            title: "Initialize Scene",
            icon: "fas fa-sliders",
            resizable: false
        },
        position: { width: 540, height: "auto", left: 120, top: 76 },
        classes: ["ionrift-window", "glass-ui", "ionrift-scene-init-window"]
    };

    static open(scene = globalThis.canvas?.scene) {
        if (!globalThis.game?.user?.isGM) return null;
        const target = scene || globalThis.canvas?.scene || globalThis.game?.scenes?.active;
        if (!target) return null;

        const existing = this._instances.get(target.id);
        if (existing) {
            existing.render(true);
            existing.bringToFront?.();
            return existing;
        }

        const app = new this(target);
        this._instances.set(target.id, app);
        app.render(true);
        return app;
    }

    constructor(scene, options = {}) {
        super({
            ...options,
            id: `ionrift-scene-init-${scene.id}`,
            window: {
                ...(options.window || {}),
                title: `Initialize: ${cleanDisplaySceneTitle(scene.name)}`
            }
        });
        this.scene = scene;
        this._draft = null;
        this._activeStepId = null;
        this._verifiedSteps = new Set();
        this._contributorStates = new Map();
    }

    async close(options = {}) {
        SceneInitApp._instances.delete(this.scene?.id);
        return super.close(options);
    }

    _seedDraft() {
        const resolved = MapDefinitionService.resolve(this.scene);
        const suggestion = resolved.suggestion || MapDefinitionService.suggest(this.scene);
        const savedInit = readFlag(this.scene, MODULE_ID, SCENE_INIT_FLAG) || {};
        const hasInitializedBefore = Boolean(savedInit.completedAt);

        // When a scene has never been initialized through this workflow, prefer fresh structural + title suggestions
        // so stale fallback flags (such as Outdoor + Forest on a roofed Tavern scene) never contradict the scene.
        const useStoredMap = Boolean(resolved.isConfirmed && hasInitializedBefore);
        const scale = useStoredMap ? resolved.scale : suggestion.scale;
        const enclosure = useStoredMap ? resolved.enclosure : suggestion.enclosure;
        const biome = (useStoredMap ? resolved.biome : suggestion.biome) || DEFAULT_BIOME_CHOICE;

        const suggestedTags = SceneInitService.suggestTagsForScene(this.scene, { scale, enclosure, biome });
        const terrains = useStoredMap && Array.isArray(resolved.terrains) && resolved.terrains.length > 0
            ? resolved.terrains
            : suggestedTags.terrains;

        const symCfg = readFlag(this.scene, "ionrift-symphony", "sceneConfig") || {};
        const vibes = hasInitializedBefore && Array.isArray(symCfg.contextTags) && symCfg.contextTags.length > 0
            ? symCfg.contextTags
            : suggestedTags.vibes;

        this._draft = {
            scale,
            enclosure,
            biome,
            terrains: new Set(terrains),
            vibes: new Set(vibes)
        };

        if (hasInitializedBefore && resolved.isConfirmed) {
            this._verifiedSteps.add("environment");
            this._verifiedSteps.add("soundscape");
        }
    }

    _buildSteps(contributors) {
        const steps = [];
        const isAbstract = this._draft.scale === MAP_SCALES.ABSTRACT;
        const liveSummary = MapDefinitionService.formatSummaryLabel({
            scale: this._draft.scale,
            enclosure: isAbstract ? MAP_ENCLOSURES.NONE : this._draft.enclosure
        });

        steps.push({
            id: "environment",
            label: "Environment",
            icon: "fa-cloud-sun-rain",
            summary: liveSummary,
            verified: this._verifiedSteps.has("environment")
        });

        if (!isAbstract && SceneInitService.hasTerrainConsumersActive()) {
            const symphonyActive = SceneInitService.isSymphonyActive();
            const tagCount = this._draft.terrains.size + (symphonyActive ? this._draft.vibes.size : 0);
            steps.push({
                id: "soundscape",
                label: symphonyActive ? "Sound & Terrain" : "Terrain",
                icon: symphonyActive ? "fa-music" : "fa-mountain-sun",
                summary: tagCount > 0 ? `${tagCount} ${tagCount === 1 ? "tag" : "tags"}` : "No tags",
                verified: this._verifiedSteps.has("soundscape")
            });
        }

        if (!isAbstract) {
            for (const c of contributors) {
                const cState = this._contributorStates.get(c.id) || {};
                const hasContent = typeof c.hasStepContent === "function"
                    ? Boolean(c.hasStepContent(cState, this.scene))
                    : false;
                if (!hasContent) continue;

                const autoReady = typeof c.isStepComplete === "function"
                    ? Boolean(c.isStepComplete(cState, this.scene))
                    : false;
                const badgeCount = typeof c.getStepCountLabel === "function"
                    ? c.getStepCountLabel(cState, this.scene)
                    : "";

                steps.push({
                    id: c.id,
                    label: c.stepTitle || "Stage",
                    icon: c.stepIcon || "fa-users-viewfinder",
                    countBadge: badgeCount,
                    contributor: c,
                    verified: this._verifiedSteps.has(c.id) || autoReady
                });
            }
        }

        return steps;
    }

    /** @override */
    async _prepareContext() {
        if (!this._draft) this._seedDraft();

        const contributors = SceneInitService.getContributors();
        for (const contributor of contributors) {
            if (!this._contributorStates.has(contributor.id) && typeof contributor.prepareState === "function") {
                const state = await contributor.prepareState(this.scene);
                this._contributorStates.set(contributor.id, state || {});
            }
        }

        const steps = this._buildSteps(contributors);
        if (!this._activeStepId || !steps.some((s) => s.id === this._activeStepId)) {
            const firstUnverified = steps.find((s) => !s.verified);
            this._activeStepId = (firstUnverified || steps[0])?.id || "environment";
        }

        const evalStatus = SceneInitService.evaluateSceneSync(this.scene);
        return {
            scene: this.scene,
            draft: this._draft,
            steps,
            activeStepId: this._activeStepId,
            scales: MapDefinitionService.getScaleDefinitions(),
            enclosures: MapDefinitionService.getEnclosureDefinitions(),
            biomes: CANONICAL_BIOME_CHOICES,
            terrainOptions: SceneInitService.getAvailableTerrainOptions(),
            vibeOptions: SceneInitService.getAvailableVibeOptions(),
            symphonyActive: SceneInitService.isSymphonyActive(),
            atmosphereActive: SceneInitService.isAtmosphereActive(),
            needsInit: evalStatus.needsInit
        };
    }

    /** @override */
    async _renderHTML(context) {
        const {
            draft,
            steps,
            activeStepId,
            scales,
            enclosures,
            biomes,
            terrainOptions,
            vibeOptions,
            symphonyActive,
            atmosphereActive,
            needsInit
        } = context;

        const activeIndex = Math.max(0, steps.findIndex((s) => s.id === activeStepId));
        const activeStep = steps[activeIndex] || steps[0];
        const isFirstStep = activeIndex === 0;
        const isLastStep = activeIndex >= steps.length - 1;
        const allVerified = steps.every((s) => s.verified);

        const isAbstract = draft.scale === MAP_SCALES.ABSTRACT;
        const isOverland = draft.scale === MAP_SCALES.OVERLAND;
        const showShelter = !isAbstract && !isOverland;
        const showBiome = atmosphereActive
            && !isAbstract
            && (isOverland || draft.enclosure === MAP_ENCLOSURES.OUTDOOR || draft.enclosure === MAP_ENCLOSURES.MIXED);

        const liveSummaryLabel = MapDefinitionService.formatSummaryLabel({
            scale: draft.scale,
            enclosure: isAbstract ? MAP_ENCLOSURES.NONE : draft.enclosure
        });

        const root = document.createElement("div");
        root.className = "ionrift-scene-init";

        // 1. Horizontal Module-Conditional Step Breadcrumb Rail
        const breadcrumbHtml = steps.map((step, idx) => {
            const isCurrent = step.id === activeStep.id;
            const stateCls = step.verified ? "is-verified" : (isCurrent ? "is-current" : "is-pending");
            const indicatorHtml = step.verified
                ? `<span class="step-node-badge is-green"><i class="fas fa-check"></i></span>`
                : `<span class="step-node-badge">${idx + 1}</span>`;
            const countHtml = step.countBadge
                ? `<span class="step-node-count">${foundry.utils.escapeHTML(step.countBadge)}</span>`
                : "";
            const connectorHtml = idx < steps.length - 1
                ? `<i class="fas fa-chevron-right step-rail-sep" inert></i>`
                : "";
            return `
                <button type="button"
                        class="scene-init-step-tab ${stateCls} ${isCurrent ? "is-selected" : ""}"
                        data-step-target="${foundry.utils.escapeHTML(step.id)}"
                        title="${foundry.utils.escapeHTML(step.label)}">
                    ${indicatorHtml}
                    <span class="step-node-label">${foundry.utils.escapeHTML(step.label)}</span>
                    ${countHtml}
                </button>
                ${connectorHtml}
            `;
        }).join("");

        // 2. Active Step Body (single focused surface, <= 320px tall)
        let stepBodyHtml = "";
        if (activeStep.id === "environment") {
            const scaleCardsHtml = scales.map((s) => {
                const vis = SCALE_VISUAL_META[s.id] || {};
                const shortLabel = vis.shortLabel || s.label;
                const scaleTag = vis.scaleTag || "";
                const svgGraphic = vis.svg || "";
                return `
                    <button type="button"
                            class="scene-init-scale-card ${s.id === draft.scale ? "is-active" : ""}"
                            data-role="scale"
                            data-value="${foundry.utils.escapeHTML(s.id)}"
                            title="${foundry.utils.escapeHTML(s.hint)}">
                        <span class="scale-card-art">${svgGraphic}</span>
                        <span class="scale-card-title">${foundry.utils.escapeHTML(shortLabel)}</span>
                        <span class="scale-card-sub">${foundry.utils.escapeHTML(scaleTag)}</span>
                    </button>
                `;
            }).join("");

            const enclosurePillsHtml = enclosures.map((e) => `
                <button type="button"
                        class="scene-init-choice-pill ${e.id === draft.enclosure ? "is-active" : ""}"
                        data-role="enclosure"
                        data-value="${foundry.utils.escapeHTML(e.id)}"
                        title="${foundry.utils.escapeHTML(e.hint)}">
                    <i class="fas ${foundry.utils.escapeHTML(e.icon)}"></i>
                    <span>${foundry.utils.escapeHTML(e.label)}</span>
                </button>
            `).join("");

            const biomeOptionsHtml = biomes.map((b) => `
                <option value="${foundry.utils.escapeHTML(b.id)}" ${b.id === draft.biome ? "selected" : ""}>${foundry.utils.escapeHTML(b.label)}</option>
            `).join("");

            stepBodyHtml = `
                <div class="scene-init-stage-surface">
                    <div class="scene-init-stage-head">
                        <span class="scene-init-stage-title"><i class="fas fa-cloud-sun-rain"></i> Scale &amp; Shelter</span>
                        <span class="scene-init-live-readout ${activeStep.verified ? "is-green" : ""}">
                            ${activeStep.verified ? '<i class="fas fa-check"></i> ' : ""}${foundry.utils.escapeHTML(liveSummaryLabel)}
                        </span>
                    </div>

                    <div class="scene-init-field-block">
                        <div class="scene-init-subhead">Map Scale</div>
                        <div class="scene-init-scale-grid">${scaleCardsHtml}</div>
                    </div>

                    ${showShelter ? `
                    <div class="scene-init-field-block">
                        <div class="scene-init-subhead">Shelter &amp; Sky</div>
                        <div class="scene-init-pill-grid">${enclosurePillsHtml}</div>
                    </div>
                    ` : ""}

                    ${showBiome ? `
                    <div class="scene-init-biome-bar">
                        <label class="scene-init-subhead" for="scene-init-biome-select">Climate Biome</label>
                        <div class="scene-init-select-wrap">
                            <select id="scene-init-biome-select" class="scene-init-glass-select" data-role="biome">
                                ${biomeOptionsHtml}
                            </select>
                            <i class="fas fa-chevron-down scene-init-select-chevron" inert></i>
                        </div>
                    </div>
                    ` : ""}
                </div>
            `;
        } else if (activeStep.id === "soundscape") {
            const terrainPillsHtml = terrainOptions.map((t) => `
                <button type="button"
                        class="scene-init-tag-pill ${draft.terrains.has(t.id) ? "is-active" : ""}"
                        data-role="terrain"
                        data-value="${foundry.utils.escapeHTML(t.id)}">
                    <span>${foundry.utils.escapeHTML(t.label)}</span>
                </button>
            `).join("");

            const vibePillsHtml = symphonyActive ? vibeOptions.map((v) => `
                <button type="button"
                        class="scene-init-tag-pill is-vibe ${draft.vibes.has(v.id) ? "is-active" : ""}"
                        data-role="vibe"
                        data-value="${foundry.utils.escapeHTML(v.id)}">
                    <span>${foundry.utils.escapeHTML(v.label)}</span>
                </button>
            `).join("") : "";

            const selectedSummary = [
                ...Array.from(draft.terrains),
                ...(symphonyActive ? Array.from(draft.vibes) : [])
            ];
            const summaryBadge = selectedSummary.length > 0
                ? `${selectedSummary.length} active`
                : "None selected";

            stepBodyHtml = `
                <div class="scene-init-stage-surface">
                    <div class="scene-init-stage-head">
                        <span class="scene-init-stage-title"><i class="fas fa-music"></i> ${symphonyActive ? "Terrain &amp; Soundscape" : "Scene Terrain"}</span>
                        <span class="scene-init-live-readout ${activeStep.verified ? "is-green" : ""}">
                            ${activeStep.verified ? '<i class="fas fa-check"></i> ' : ""}${foundry.utils.escapeHTML(summaryBadge)}
                        </span>
                    </div>

                    <div class="scene-init-field-block">
                        <div class="scene-init-subhead">Terrain</div>
                        <div class="scene-init-tag-cloud">${terrainPillsHtml}</div>
                    </div>

                    ${symphonyActive ? `
                    <div class="scene-init-field-block">
                        <div class="scene-init-subhead">Mood &amp; Ambience</div>
                        <div class="scene-init-tag-cloud">${vibePillsHtml}</div>
                    </div>
                    ` : ""}
                </div>
            `;
        } else if (activeStep.contributor) {
            const cState = this._contributorStates.get(activeStep.contributor.id) || {};
            stepBodyHtml = activeStep.contributor.renderHTML?.(cState, this.scene, {
                verified: activeStep.verified
            }) || "";
        }

        // 3. Footer Navigation & Confirmation Controls
        const verifiedCount = steps.filter((s) => s.verified).length;
        root.innerHTML = `
            <div class="scene-init-rail-bar">
                <div class="scene-init-rail-steps">${breadcrumbHtml}</div>
                <span class="scene-init-rail-tally ${allVerified ? "is-all-green" : ""}">${verifiedCount}/${steps.length}</span>
            </div>

            <div class="scene-init-stage-body">
                ${stepBodyHtml}
            </div>

            <div class="ionrift-footer scene-init-footer">
                <div class="scene-init-footer-left">
                    ${needsInit && !allVerified ? `
                    <button type="button" class="scene-init-ghost-link" data-init-action="skip" title="Hide the initialization prompt for this scene">
                        Skip Scene
                    </button>
                    ` : ""}
                </div>
                <div class="scene-init-footer-right">
                    ${!isFirstStep ? `
                    <button type="button" class="scene-init-btn is-secondary" data-init-action="prev">
                        <i class="fas fa-arrow-left"></i>
                        <span>Back</span>
                    </button>
                    ` : ""}

                    ${!isLastStep ? `
                    <button type="button" class="scene-init-btn is-secondary" data-init-action="apply-all" title="Confirm all steps with their current selections and finish immediately">
                        <span>Apply All</span>
                    </button>
                    <button type="button" class="scene-init-btn is-primary-step" data-init-action="confirm-next">
                        <i class="fas fa-check"></i>
                        <span>Confirm &amp; Next</span>
                        <i class="fas fa-arrow-right"></i>
                    </button>
                    ` : `
                    <button type="button" class="scene-init-btn is-emerald-cta" data-init-action="finish">
                        <i class="fas fa-circle-check"></i>
                        <span>Finish Scene Setup</span>
                    </button>
                    `}
                </div>
            </div>
        `;

        this._bindLocalEvents(root, steps, activeIndex);
        return root;
    }

    /** @override */
    _replaceHTML(result, content) {
        content.replaceChildren(result);
    }

    _bindLocalEvents(root, steps, activeIndex) {
        const activeStep = steps[activeIndex] || steps[0];

        // Non-linear breadcrumb step clicking (preserves all draft choices)
        root.querySelectorAll("[data-step-target]").forEach((tab) => {
            tab.addEventListener("click", () => {
                const targetId = tab.dataset.stepTarget;
                if (!targetId || targetId === this._activeStepId) return;
                this._activeStepId = targetId;
                this.render();
            });
        });

        root.querySelectorAll('[data-role="scale"]').forEach((btn) => {
            btn.addEventListener("click", () => {
                const val = btn.dataset.value;
                if (!val) return;
                this._draft.scale = val;
                if (val === MAP_SCALES.OVERLAND) {
                    this._draft.enclosure = MAP_ENCLOSURES.OUTDOOR;
                } else if (this._draft.enclosure === MAP_ENCLOSURES.NONE && val !== MAP_SCALES.ABSTRACT) {
                    this._draft.enclosure = val === MAP_SCALES.SETTLEMENT ? MAP_ENCLOSURES.MIXED : MAP_ENCLOSURES.OUTDOOR;
                }
                const suggested = SceneInitService.suggestTagsForScene(this.scene, this._draft);
                if (this._draft.terrains.size === 0) {
                    suggested.terrains.forEach((t) => this._draft.terrains.add(t));
                }
                this._verifiedSteps.add("environment");
                this.render();
            });
        });

        root.querySelectorAll('[data-role="enclosure"]').forEach((btn) => {
            btn.addEventListener("click", () => {
                const val = btn.dataset.value;
                if (!val) return;
                this._draft.enclosure = val;
                this._verifiedSteps.add("environment");
                this.render();
            });
        });

        root.querySelector('[data-role="biome"]')?.addEventListener("change", (ev) => {
            this._draft.biome = ev.currentTarget.value || DEFAULT_BIOME_CHOICE;
            this._verifiedSteps.add("environment");
            this.render();
        });

        root.querySelectorAll('[data-role="terrain"]').forEach((btn) => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.value;
                if (!id) return;
                if (this._draft.terrains.has(id)) {
                    this._draft.terrains.delete(id);
                } else {
                    this._draft.terrains.add(id);
                }
                this._verifiedSteps.add("soundscape");
                this.render();
            });
        });

        root.querySelectorAll('[data-role="vibe"]').forEach((btn) => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.value;
                if (!id) return;
                if (this._draft.vibes.has(id)) {
                    this._draft.vibes.delete(id);
                } else {
                    this._draft.vibes.add(id);
                }
                this._verifiedSteps.add("soundscape");
                this.render();
            });
        });

        if (activeStep?.contributor && typeof activeStep.contributor.bindEvents === "function") {
            const cState = this._contributorStates.get(activeStep.contributor.id) || {};
            activeStep.contributor.bindEvents(root, cState, this.scene, this);
        }

        root.querySelector('[data-init-action="prev"]')?.addEventListener("click", () => {
            if (activeIndex > 0) {
                this._activeStepId = steps[activeIndex - 1].id;
                this.render();
            }
        });

        root.querySelector('[data-init-action="confirm-next"]')?.addEventListener("click", () => {
            if (activeStep) this._verifiedSteps.add(activeStep.id);
            if (activeIndex + 1 < steps.length) {
                this._activeStepId = steps[activeIndex + 1].id;
            }
            this._notifyDraftStepProgress();
            this.render();
        });

        root.querySelector('[data-init-action="skip"]')?.addEventListener("click", async () => {
            await SceneInitService.dismiss(this.scene);
            await this.close();
        });

        const commitAll = async (btnEl) => {
            if (btnEl) btnEl.disabled = true;
            try {
                steps.forEach((s) => this._verifiedSteps.add(s.id));
                const contributors = SceneInitService.getContributors();
                await SceneInitService.applySetup(this.scene, {
                    scale: this._draft.scale,
                    enclosure: this._draft.enclosure,
                    biome: this._draft.biome,
                    terrains: Array.from(this._draft.terrains),
                    vibes: Array.from(this._draft.vibes),
                    applyContributorsFn: async () => {
                        const out = {};
                        for (const contributor of contributors) {
                            if (typeof contributor.apply === "function") {
                                const cState = this._contributorStates.get(contributor.id) || {};
                                out[contributor.id] = await contributor.apply(root, cState, this.scene);
                            }
                        }
                        return out;
                    }
                });
                ui.notifications?.info(`Initialized ${cleanDisplaySceneTitle(this.scene.name)}.`);
                await this.close();
            } finally {
                if (btnEl) btnEl.disabled = false;
            }
        };

        root.querySelector('[data-init-action="apply-all"]')?.addEventListener("click", (ev) => commitAll(ev.currentTarget));
        root.querySelector('[data-init-action="finish"]')?.addEventListener("click", (ev) => commitAll(ev.currentTarget));
    }

    _notifyDraftStepProgress() {
        SceneInitService.notifyChanged(this.scene);
    }

    markStepVerified(stepId) {
        if (stepId) {
            this._verifiedSteps.add(stepId);
            this._notifyDraftStepProgress();
        }
    }

    async refreshContributor(contributorId) {
        const contributor = SceneInitService.getContributors().find((c) => c.id === contributorId);
        if (contributor && typeof contributor.prepareState === "function") {
            const fresh = await contributor.prepareState(this.scene);
            this._contributorStates.set(contributorId, fresh || {});
            if (typeof contributor.isStepComplete === "function" && contributor.isStepComplete(fresh, this.scene)) {
                this._verifiedSteps.add(contributorId);
            }
        }
        SceneInitService.notifyChanged(this.scene);
        if (this.rendered) this.render();
    }
}
