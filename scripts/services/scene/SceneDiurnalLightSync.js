import { MODULE_ID } from "../../data/moduleId.js";
import { MAP_ENCLOSURES, MAP_SCALES } from "../../data/mapDefinitionConstants.js";
import { MapDefinitionService } from "./MapDefinitionService.js";
import { Logger } from "../platform/Logger.js";

export const DIURNAL_SYNC_FLAG = "diurnalSync";
export const DIURNAL_SYNC_SCHEMA = 1;

const SMALLTIME_PHASE_VALUES = Object.freeze([0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]);

function readFlag(doc, scope, key) {
    if (!doc) return undefined;
    try {
        if (typeof doc.getFlag === "function") {
            const val = doc.getFlag(scope, key);
            if (val !== undefined) return val;
        }
    } catch {
        // Ignore unregistered or inactive module scope errors in Foundry v14.
    }
    return doc.flags?.[scope]?.[key];
}

function safeGetSetting(scope, key) {
    try {
        return globalThis.game?.settings?.get?.(scope, key);
    } catch {
        return undefined;
    }
}

function clamp01(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.min(Math.max(num, 0), 1);
}

function clampInt(value, min, max) {
    const num = Number(value);
    if (!Number.isFinite(num)) return min;
    return Math.min(Math.max(Math.trunc(num), min), max);
}

/**
 * Keeps confirmed sky-exposed scenes (`outdoor` / `mixed`) synchronized with the active
 * campaign clock and time-of-day darkness controller (SmallTime, Calendaria, PF2e World Clock,
 * or standalone fallback). Leaves sheltered and explicitly darkness-locked scenes untouched.
 */
export class SceneDiurnalLightSync {
    static _boundHooksRef = null;

    static isResponsibleGM() {
        const activeGM = globalThis.game?.users?.activeGM;
        if (activeGM) {
            return activeGM.id === globalThis.game?.user?.id;
        }
        return Boolean(globalThis.game?.user?.isGM);
    }

    static isSkyExposedDefinition(definition) {
        return Boolean(
            definition?.isConfirmed
            && definition.scale !== MAP_SCALES.ABSTRACT
            && (definition.enclosure === MAP_ENCLOSURES.OUTDOOR || definition.enclosure === MAP_ENCLOSURES.MIXED)
        );
    }

    static isSceneDarknessLocked(scene) {
        if (!scene) return true;
        if (Boolean(scene.environment?.darknessLock) === true) return true;
        const cartoLighting = readFlag(scene, "ionrift-cartographer", "lighting");
        if (cartoLighting?.darknessAdapting === false) return true;
        return false;
    }

    static isSmallTimeActive() {
        return Boolean(globalThis.game?.modules?.get?.("smalltime")?.active);
    }

    static isCalendariaDarknessSyncActive(scene) {
        if (!globalThis.game?.modules?.get?.("calendaria")?.active || !scene) return false;
        const flag = readFlag(scene, "calendaria", "darknessSync");
        if (flag === true || flag === "enabled") return true;
        if (flag === false || flag === "disabled") return false;
        return Boolean(safeGetSetting("calendaria", "darknessSync"));
    }

    static isSundialDarknessSyncActive(scene) {
        if (!globalThis.game?.modules?.get?.("ionrift-sundial")?.active || !scene) return false;
        if (safeGetSetting("ionrift-sundial", "enabled") === false) return false;
        if (safeGetSetting("ionrift-sundial", "syncDarkness") === false) return false;
        return !this.isSceneDarknessLocked(scene);
    }

    static isPF2eDarknessSyncActive(scene) {
        if (globalThis.game?.system?.id !== "pf2e" || !scene) return false;
        if (typeof scene.darknessSyncedToTime === "boolean") {
            return scene.darknessSyncedToTime;
        }
        const flag = readFlag(scene, "pf2e", "syncDarkness");
        if (flag === true || flag === "enabled") return true;
        if (flag === false || flag === "disabled") return false;
        const wcSetting = safeGetSetting("pf2e", "worldClock");
        if (wcSetting && typeof wcSetting.syncDarkness === "boolean") {
            return wcSetting.syncDarkness;
        }
        return Boolean(globalThis.game?.pf2e?.settings?.worldClock?.syncDarkness);
    }

    static hasActiveWorldClock() {
        if (
            globalThis.game?.modules?.get?.("calendaria")?.active
            && typeof globalThis.CALENDARIA?.api?.getCurrentDateTime === "function"
        ) {
            return true;
        }
        if (
            (globalThis.game?.modules?.get?.("foundryvtt-simple-calendar")?.active
                || globalThis.game?.modules?.get?.("foundryvtt-simple-calendar-reborn")?.active)
            && typeof globalThis.SimpleCalendar?.api?.currentDateTime === "function"
        ) {
            return true;
        }
        if (
            globalThis.game?.system?.id === "pf2e"
            && typeof globalThis.game?.pf2e?.worldClock?.worldTime?.hour === "number"
        ) {
            return true;
        }
        if (typeof globalThis.game?.time?.components?.hour === "number") {
            return true;
        }
        if (typeof globalThis.game?.time?.worldTime === "number" && Number.isFinite(globalThis.game.time.worldTime)) {
            return true;
        }
        return false;
    }

    /**
     * Resolves the current in-game time-of-day as floating-point minutes in [0, 1440).
     * Reads structured calendar clocks before raw `game.time.worldTime` so systems like PF2e
     * (whose `worldTime` includes a `worldCreatedOn` epoch offset) report accurate local time.
     * @returns {number}
     */
    static resolveDayMinutes() {
        let minutes = null;

        if (
            globalThis.game?.modules?.get?.("calendaria")?.active
            && typeof globalThis.CALENDARIA?.api?.getCurrentDateTime === "function"
        ) {
            try {
                const dt = globalThis.CALENDARIA.api.getCurrentDateTime();
                if (typeof dt?.hour === "number" && typeof dt?.minute === "number") {
                    minutes = dt.hour * 60 + dt.minute + (Number(dt.second) || 0) / 60;
                }
            } catch {
                // Fall through to next clock provider.
            }
        }

        if (
            minutes === null
            && (globalThis.game?.modules?.get?.("foundryvtt-simple-calendar")?.active
                || globalThis.game?.modules?.get?.("foundryvtt-simple-calendar-reborn")?.active)
            && typeof globalThis.SimpleCalendar?.api?.currentDateTime === "function"
        ) {
            try {
                const dt = globalThis.SimpleCalendar.api.currentDateTime();
                if (typeof dt?.hour === "number" && typeof dt?.minute === "number") {
                    minutes = dt.hour * 60 + dt.minute + (Number(dt.second) || 0) / 60;
                }
            } catch {
                // Fall through to next clock provider.
            }
        }

        if (minutes === null && globalThis.game?.system?.id === "pf2e") {
            const wt = globalThis.game?.pf2e?.worldClock?.worldTime;
            if (typeof wt?.hour === "number" && typeof wt?.minute === "number") {
                minutes = wt.hour * 60 + wt.minute + (Number(wt.second) || 0) / 60;
            }
        }

        if (minutes === null) {
            const comp = globalThis.game?.time?.components;
            if (typeof comp?.hour === "number" && typeof comp?.minute === "number") {
                minutes = comp.hour * 60 + comp.minute + (Number(comp.second) || 0) / 60;
            }
        }

        if (minutes === null) {
            const rawWorldTime = Number(globalThis.game?.time?.worldTime) || 0;
            minutes = ((((rawWorldTime % 86400) + 86400) % 86400)) / 60;
        }

        return ((minutes % 1440) + 1440) % 1440;
    }

    /**
     * Computes target scene darkness [0..1] for the given minute-of-day.
     * When SmallTime is active, mirrors `SmallTimeApp.timeTransition` 1:1.
     * @param {number} dayMinutes
     * @returns {number}
     */
    static computeTargetDarkness(dayMinutes) {
        if (this.isSmallTimeActive()) {
            const timeNow = Math.trunc(dayMinutes);
            const sunriseStart = Number(safeGetSetting("smalltime", "sunrise-start") ?? 180);
            const sunriseEnd = Number(safeGetSetting("smalltime", "sunrise-end") ?? 420);
            const sunsetStart = Number(safeGetSetting("smalltime", "sunset-start") ?? 1050);
            const sunsetEnd = Number(safeGetSetting("smalltime", "sunset-end") ?? 1320);
            let maxDarkness = clamp01(safeGetSetting("smalltime", "max-darkness") ?? 1);
            const minDarkness = clamp01(safeGetSetting("smalltime", "min-darkness") ?? 0);

            if (Boolean(safeGetSetting("smalltime", "moon-darkness"))) {
                const phaseIdx = clampInt(safeGetSetting("smalltime", "moon-phase") ?? 4, 0, 7);
                const factor = clamp01(safeGetSetting("smalltime", "phase-impact") ?? 0.4);
                maxDarkness = Math.round((1 - maxDarkness * (factor * SMALLTIME_PHASE_VALUES[phaseIdx])) * 100) / 100;
            }

            let multiplier = maxDarkness - minDarkness;
            if (multiplier < 0) multiplier = minDarkness - maxDarkness;

            let darknessValue = minDarkness;
            if (timeNow > sunriseEnd && timeNow < sunsetStart) {
                darknessValue = minDarkness;
            } else if (timeNow < sunriseStart || timeNow > sunsetEnd) {
                darknessValue = maxDarkness;
            } else if (minDarkness > maxDarkness) {
                if (timeNow >= sunriseStart && timeNow <= sunriseEnd) {
                    const span = Math.max(1, sunriseEnd - sunriseStart);
                    darknessValue = maxDarkness + ((timeNow - sunriseStart) / span) * multiplier;
                } else if (timeNow >= sunsetStart && timeNow <= sunsetEnd) {
                    const span = Math.max(1, sunsetEnd - sunsetStart);
                    darknessValue = maxDarkness + (1 - (timeNow - sunsetStart) / span) * multiplier;
                }
            } else if (timeNow >= sunriseStart && timeNow <= sunriseEnd) {
                const span = Math.max(1, sunriseEnd - sunriseStart);
                darknessValue = minDarkness + (1 - (timeNow - sunriseStart) / span) * multiplier;
            } else if (timeNow >= sunsetStart && timeNow <= sunsetEnd) {
                const span = Math.max(1, sunsetEnd - sunsetStart);
                darknessValue = minDarkness + ((timeNow - sunsetStart) / span) * multiplier;
            }

            return Math.round(clamp01(darknessValue) * 10) / 10;
        }

        // Standalone fallback curve when SmallTime is not installed.
        let sunriseStart = 300;
        let sunriseEnd = 420;
        const sunsetStart = 1080;
        const sunsetEnd = 1260;
        const minDarkness = 0;
        const maxDarkness = 0.85;

        const pf2eDawn = globalThis.game?.pf2e?.settings?.worldClock?.dawnTime;
        if (
            globalThis.game?.system?.id === "pf2e"
            && typeof pf2eDawn?.hour === "number"
            && typeof pf2eDawn?.minute === "number"
        ) {
            const dawnCenter = pf2eDawn.hour * 60 + pf2eDawn.minute;
            sunriseStart = Math.max(0, dawnCenter - 60);
            sunriseEnd = Math.min(1440, dawnCenter + 60);
        }

        let darknessValue = minDarkness;
        if (dayMinutes <= sunriseStart || dayMinutes >= sunsetEnd) {
            darknessValue = maxDarkness;
        } else if (dayMinutes >= sunriseEnd && dayMinutes <= sunsetStart) {
            darknessValue = minDarkness;
        } else if (dayMinutes > sunriseStart && dayMinutes < sunriseEnd) {
            const span = Math.max(1, sunriseEnd - sunriseStart);
            darknessValue = minDarkness + (1 - (dayMinutes - sunriseStart) / span) * (maxDarkness - minDarkness);
        } else if (dayMinutes > sunsetStart && dayMinutes < sunsetEnd) {
            const span = Math.max(1, sunsetEnd - sunsetStart);
            darknessValue = minDarkness + ((dayMinutes - sunsetStart) / span) * (maxDarkness - minDarkness);
        }

        return Math.round(clamp01(darknessValue) * 100) / 100;
    }

    static async _patchGlobalLightMax(scene, needsGlobalMaxPatch, targetGlobalMax) {
        if (!needsGlobalMaxPatch || typeof scene.update !== "function") return;
        await scene.update({ "environment.globalLight.darkness.max": targetGlobalMax });
    }

    static async syncScene(scene = globalThis.canvas?.scene, { definition = null, source = "arrival" } = {}) {
        if (!scene) return null;
        if (source === "confirm") {
            if (!globalThis.game?.user?.isGM) return null;
        } else if (!this.isResponsibleGM()) {
            return null;
        }

        const def = definition || MapDefinitionService.resolve(scene);
        if (!def?.isConfirmed) return null;

        const storedSync = readFlag(scene, MODULE_ID, DIURNAL_SYNC_FLAG);
        const needsReconcile = source === "confirm"
            || !storedSync
            || storedSync.schema !== DIURNAL_SYNC_SCHEMA
            || storedSync.enclosure !== def.enclosure;

        const skyExposed = this.isSkyExposedDefinition(def);
        const locked = this.isSceneDarknessLocked(scene);

        if (!skyExposed || locked) {
            if (needsReconcile) {
                if (this.isSmallTimeActive() && readFlag(scene, "smalltime", "darkness-link") === true) {
                    try {
                        await scene.setFlag("smalltime", "darkness-link", false);
                    } catch {
                        // Ignore inactive/readonly flag errors.
                    }
                }
                if (!skyExposed && this.isPF2eDarknessSyncActive(scene)) {
                    try {
                        await scene.setFlag("pf2e", "syncDarkness", "disabled");
                    } catch {
                        // Ignore inactive/readonly flag errors.
                    }
                }
                if (typeof scene.setFlag === "function") {
                    await scene.setFlag(MODULE_ID, DIURNAL_SYNC_FLAG, {
                        schema: DIURNAL_SYNC_SCHEMA,
                        enclosure: def.enclosure,
                        linked: false,
                        updatedAt: Date.now()
                    });
                }
            }
            return { linked: false, reason: locked ? "locked" : "sheltered" };
        }

        if (needsReconcile) {
            if (this.isSmallTimeActive() && readFlag(scene, "smalltime", "darkness-link") !== true) {
                try {
                    await scene.setFlag("smalltime", "darkness-link", true);
                } catch {
                    // Ignore inactive/readonly flag errors.
                }
            }
            if (
                globalThis.game?.system?.id === "pf2e"
                && storedSync?.linked === false
                && readFlag(scene, "pf2e", "syncDarkness") === "disabled"
            ) {
                try {
                    await scene.setFlag("pf2e", "syncDarkness", "default");
                } catch {
                    // Ignore inactive/readonly flag errors.
                }
            }
            if (typeof scene.setFlag === "function") {
                await scene.setFlag(MODULE_ID, DIURNAL_SYNC_FLAG, {
                    schema: DIURNAL_SYNC_SCHEMA,
                    enclosure: def.enclosure,
                    linked: true,
                    updatedAt: Date.now()
                });
            }
        } else if (this.isSmallTimeActive() && readFlag(scene, "smalltime", "darkness-link") === false) {
            // Respect manual GM unchecking of SmallTime's link in Scene Config after initialization.
            return { linked: false, reason: "manual-smalltime-unlinked" };
        }

        const gl = scene.environment?.globalLight;
        const curMax = Number(gl?.darkness?.max ?? 1);
        const hasCartoLayers = Boolean(
            readFlag(scene, "ionrift-cartographer", "layerStack")
            || readFlag(scene, "ionrift-cartographer", "roofStack")
        );
        const needsGlobalMaxPatch = Boolean(gl?.enabled === true && curMax > 0.75);
        const targetGlobalMax = hasCartoLayers ? 0.65 : 0.74;

        if (!this.hasActiveWorldClock()) {
            await this._patchGlobalLightMax(scene, needsGlobalMaxPatch, targetGlobalMax);
            return { linked: true, darknessUpdated: false };
        }

        if (this.isSundialDarknessSyncActive(scene)) {
            await this._patchGlobalLightMax(scene, needsGlobalMaxPatch, targetGlobalMax);
            return { linked: true, driver: "sundial" };
        }

        if (this.isCalendariaDarknessSyncActive(scene)) {
            await this._patchGlobalLightMax(scene, needsGlobalMaxPatch, targetGlobalMax);
            return { linked: true, driver: "calendaria" };
        }

        if (this.isPF2eDarknessSyncActive(scene)) {
            await this._patchGlobalLightMax(scene, needsGlobalMaxPatch, targetGlobalMax);
            if (source === "confirm" || source === "arrival") {
                try {
                    await globalThis.game?.pf2e?.worldClock?.syncDarkness?.(scene, { animate: false });
                } catch {
                    // Ignore PF2e worldClock sync failures.
                }
            }
            return { linked: true, driver: "pf2e" };
        }

        if (
            this.isSmallTimeActive()
            && source === "time"
            && scene === globalThis.canvas?.scene
            && readFlag(scene, "smalltime", "darkness-link") === true
        ) {
            // SmallTime's own updateWorldTime hook handles live time-step updates on the viewed scene.
            return { linked: true, driver: "smalltime-live" };
        }

        const dayMinutes = this.resolveDayMinutes();
        const targetDarkness = this.computeTargetDarkness(dayMinutes);
        const currentDarkness = Number(scene.environment?.darknessLevel ?? scene.darkness ?? 0);
        const epsilon = this.isSmallTimeActive() ? 0.01 : 0.02;
        const needsDarknessPatch = !Number.isFinite(currentDarkness) || Math.abs(currentDarkness - targetDarkness) >= epsilon;

        const updatePatch = {};
        if (needsDarknessPatch) {
            updatePatch["environment.darknessLevel"] = targetDarkness;
        }
        if (needsGlobalMaxPatch) {
            updatePatch["environment.globalLight.darkness.max"] = targetGlobalMax;
        }

        if (Object.keys(updatePatch).length > 0) {
            if (typeof scene.update === "function") {
                await scene.update(updatePatch);
            }
            // Only apply plain-object fallback mutation when a mock update spy did not apply dotted paths.
            const DocumentClass = globalThis.foundry?.abstract?.Document;
            const isFoundryDoc = Boolean(DocumentClass && scene instanceof DocumentClass);
            if (
                needsDarknessPatch
                && scene.environment
                && !isFoundryDoc
                && Number(scene.environment.darknessLevel) !== targetDarkness
            ) {
                scene.environment.darknessLevel = targetDarkness;
            }
        }

        if (
            this.isSmallTimeActive()
            && scene === globalThis.canvas?.scene
            && typeof globalThis.SmallTimeApp?.timeTransition === "function"
        ) {
            try {
                await globalThis.SmallTimeApp.timeTransition(Math.trunc(dayMinutes), { persistDarkness: false });
            } catch {
                // Ignore SmallTime UI transition errors.
            }
        }

        return { linked: true, darknessLevel: targetDarkness, darknessUpdated: needsDarknessPatch };
    }

    static async clearSyncState(scene) {
        if (!scene || typeof scene.unsetFlag !== "function") return;
        try {
            await scene.unsetFlag(MODULE_ID, DIURNAL_SYNC_FLAG);
        } catch (err) {
            Logger.warn("SceneDiurnalLightSync", "Could not clear diurnalSync flag:", err);
        }
    }

    static init() {
        if (!globalThis.Hooks?.on || this._boundHooksRef === globalThis.Hooks) return;
        this._boundHooksRef = globalThis.Hooks;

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
    }
}
