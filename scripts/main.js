import { MODULE_ID } from "./data/moduleId.js";
import { createLibraryContext } from "./composition/createLibraryContext.js";
import { ClassifierValidatorApp } from "./apps/diagnostics/ClassifierValidatorApp.js";
import { AvatarManifestApp } from "./apps/diagnostics/AvatarManifestApp.js";
import { AvatarRegistryService } from "./services/AvatarRegistryService.js";
import { SpeciesRegistry } from "./services/species/SpeciesRegistry.js";
import { PartyRosterApp } from "./apps/party/PartyRosterApp.js";
import { TerrainManagerApp } from "./apps/terrain/TerrainManagerApp.js";
import { SettingsLayout } from "./utils/SettingsLayout.js";
import { Logger } from "./services/platform/Logger.js";
import { reclaimOverlaySettings } from "./services/platform/overlaySettings.js";
import { ConsoleCapture } from "./services/diagnostics/ConsoleCapture.js";
import { PartyRoster } from "./services/party/PartyRoster.js";
import { terrainRegistry } from "./services/terrain/TerrainRegistry.js";
import { FORCE_MODE_OPTIONS } from "./services/packs/LegacyAssetSweeper.js";
import { CompendiumConfigGuard } from "./services/packs/CompendiumConfigGuard.js";
import { CompendiumSourceService } from "./services/packs/CompendiumSourceService.js";
import { BaseCompendiumSourceApp } from "./apps/packs/BaseCompendiumSourceApp.js";
import { InstallHealthCheck } from "./services/packs/InstallHealthCheck.js";
import { ItemEnrichmentEngine } from "./services/items/ItemEnrichmentEngine.js";
import { RollRequestService } from "./services/rolls/RollRequestService.js";
import { sanitizeClientRollMode } from "./services/rolls/RollModeResolver.js";
import { ViewportService, CAMERA_COMFORT } from "./services/viewport/ViewportService.js";
import { SensoryGate } from "./services/sensory/SensoryGate.js";
import { TokenFloatTextService, TOKEN_FLOAT_TONES } from "./services/canvas/TokenFloatTextService.js";
import { TokenActivityService } from "./services/canvas/TokenActivityService.js";
import { TokenFacingService, TOKEN_FACING_HOOK } from "./services/canvas/TokenFacingService.js";
import { TokenArtResolver } from "./services/TokenArtResolver.js";
import { SUBSYSTEM_DEFINITIONS, getSubsystemStatus } from "./data/subsystemDefinitions.js";
import { IgnitionService } from "./services/items/IgnitionService.js";
import { OverlayService } from "./services/packs/OverlayService.js";
import { OVERLAY_INDEX_REVISION_KEY } from "./services/packs/OverlayIndexService.js";
import { SCENE_INIT_HOOKS, SceneInitService } from "./services/scene/SceneInitService.js";
import { SceneTabInitBadge } from "./services/scene/SceneTabInitBadge.js";
import {
    COMBAT_LIFECYCLE_HOOKS,
    CombatStateHelper,
    isCombatSuspended,
    isCombatStashedExit,
    isCombatLive,
    getLiveCombatForScene
} from "./utils/CombatStateHelper.js";

export {
    SUBSYSTEM_DEFINITIONS,
    getSubsystemStatus,
    CompendiumSourceService,
    BaseCompendiumSourceApp,
    IgnitionService,
    COMBAT_LIFECYCLE_HOOKS,
    CombatStateHelper,
    isCombatSuspended,
    isCombatStashedExit,
    isCombatLive,
    getLiveCombatForScene,
    TokenFloatTextService,
    TOKEN_FLOAT_TONES,
    TokenActivityService,
    TokenFacingService,
    TOKEN_FACING_HOOK,
    SensoryGate
};

const _onEnrichSheet = (...args) => ItemEnrichmentEngine.onRenderItemSheet(...args);
Hooks.on("renderItemSheet", _onEnrichSheet);
Hooks.on("renderItemSheet5e", _onEnrichSheet);
Hooks.on("renderItemSheet5e2", _onEnrichSheet);

Hooks.once("init", () => {
    Logger.log("Library", "Initializing Shared Library");

    foundry.applications.handlebars.loadTemplates({
        rollRequest: `modules/${MODULE_ID}/templates/partials/_roll-request.hbs`
    }).catch((err) => Logger.warn("Library", "Failed to load roll-request partial:", err));

    createLibraryContext();

    game.settings.register(MODULE_ID, "debug", {
        name: "ionrift-library.settings.debug.name",
        hint: "ionrift-library.settings.debug.hint",
        scope: "client",
        config: false,
        type: Boolean,
        default: false
    });

    // Wrapping console re-attributes every world error to this file in DevTools.
    if (Logger.debugEnabled) ConsoleCapture.install();

    game.settings.register(MODULE_ID, "indexSetupVersion", {
        scope: "world",
        config: false,
        type: String,
        default: "0.0.0"
    });

    game.settings.register(MODULE_ID, "customCreatureIndex", {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, "classificationOverrides", {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, "entityManifestPacks", {
        scope: "world",
        config: false,
        type: Array,
        default: []
    });

    game.settings.register(MODULE_ID, "installedPacks", {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, "registryLastCheck", {
        scope: "world",
        config: false,
        type: Object,
        default: { timestamp: 0, data: null }
    });

    game.settings.register(MODULE_ID, "customSpeciesRegistry", {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, "worldSpeciesRoster", {
        scope: "world",
        config: false,
        type: Object,
        default: { profile: "auto", tierOverrides: {} }
    });

    game.settings.register(MODULE_ID, "manifestScopeActiveTown", {
        scope: "client",
        config: false,
        type: Boolean,
        default: false
    });

    game.settings.register(MODULE_ID, "sigil", {
        name: "ionrift-library.settings.sigil.name",
        scope: "world",
        config: false,
        type: String,
        default: "",
        restricted: true
    });

    game.settings.register(MODULE_ID, "expiryWarnings", {
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        restricted: true
    });

    game.settings.register(MODULE_ID, "expiryWarningSnooze", {
        scope: "world",
        config: false,
        type: Number,
        default: 0,
        restricted: true
    });

    game.settings.register(MODULE_ID, "resonanceAdvisory222Shown", {
        scope: "world",
        config: false,
        type: Boolean,
        default: true
    });

    game.settings.register(MODULE_ID, "partyRoster", {
        scope: "world",
        config: false,
        type: Array,
        default: []
    });

    game.settings.register(MODULE_ID, "partyRosterMigrated", {
        scope: "world",
        config: false,
        type: Boolean,
        default: false
    });

    game.settings.register(MODULE_ID, "overlayDistributionEnabled", {
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        restricted: true
    });

    game.settings.register(MODULE_ID, "materialisedOverlayPacks", {
        scope: "world",
        config: false,
        type: Object,
        default: {}
    });

    game.settings.register(MODULE_ID, "overlayWorldState", {
        scope: "world",
        config: false,
        type: Object,
        default: {},
        restricted: true
    });

    game.settings.register(MODULE_ID, OVERLAY_INDEX_REVISION_KEY, {
        scope: "world",
        config: false,
        type: String,
        default: "",
        onChange: (revision) => {
            OverlayService.refresh();
            Hooks.callAll("ionrift.overlayIndexChanged", { revision });
        }
    });

    game.settings.register(MODULE_ID, "showPreviewContent", {
        scope: "client",
        config: false,
        type: Boolean,
        default: false
    });

    game.settings.register(MODULE_ID, "cameraMotionComfort", {
        name: "ionrift-library.settings.cameraMotionComfort.name",
        hint: "ionrift-library.settings.cameraMotionComfort.hint",
        scope: "client",
        config: true,
        type: String,
        choices: {
            [CAMERA_COMFORT.FULL]: "ionrift-library.settings.cameraMotionComfort.choices.full",
            [CAMERA_COMFORT.REDUCED]: "ionrift-library.settings.cameraMotionComfort.choices.reduced",
            [CAMERA_COMFORT.STATIC]: "ionrift-library.settings.cameraMotionComfort.choices.static"
        },
        default: CAMERA_COMFORT.FULL,
        onChange: (mode) => {
            if (mode !== CAMERA_COMFORT.FULL) {
                ViewportService.resetTransform();
            }
            globalThis.game?.ionrift?.tokenLife?.AmbientCameraWander?.evaluateCombatState?.();
            Hooks.callAll("ionrift.cameraMotionComfortChanged", mode);
        }
    });

    game.settings.register(MODULE_ID, "cameraFlashComfort", {
        name: "ionrift-library.settings.cameraFlashComfort.name",
        hint: "ionrift-library.settings.cameraFlashComfort.hint",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: (allowed) => {
            if (!allowed) {
                ViewportService.resetVignette();
            }
            Hooks.callAll("ionrift.cameraFlashComfortChanged", Boolean(allowed));
        }
    });

    game.settings.register(MODULE_ID, "devOverlayRegistry", {
        scope: "world",
        config: false,
        type: Object,
        default: {},
        restricted: true
    });

    game.settings.register(MODULE_ID, "annexWorldSettingsReclaimed", {
        scope: "world",
        config: false,
        type: Boolean,
        default: false,
        restricted: true
    });

    game.settings.register(MODULE_ID, "annexClientSettingsReclaimed", {
        scope: "client",
        config: false,
        type: Boolean,
        default: false
    });

    game.settings.register(MODULE_ID, "importedTerrains", {
        scope: "world",
        config: false,
        type: Object,
        default: {},
        restricted: true
    });

    game.settings.register(MODULE_ID, "legacyCleanupForceMode", {
        scope: "client",
        config: false,
        type: String,
        choices: Object.fromEntries(FORCE_MODE_OPTIONS.map(m => [m, m])),
        default: "auto"
    });

    game.settings.register(MODULE_ID, "legacyCleanupHistory", {
        scope: "world",
        config: false,
        type: Object,
        default: {},
        restricted: true
    });


    game.settings.register(MODULE_ID, "enableTokenManifest", {
        name: "ionrift-library.settings.enableTokenManifest.name",
        hint: "ionrift-library.settings.enableTokenManifest.hint",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        restricted: true
    });

    game.settings.register(MODULE_ID, "manifestDiscountNonCurated", {
        name: "ionrift-library.settings.manifestDiscountNonCurated.name",
        hint: "ionrift-library.settings.manifestDiscountNonCurated.hint",
        scope: "client",
        config: false,
        type: Boolean,
        default: false
    });

    const isTokenManifestEnabled = () => {
        try {
            return Boolean(game.settings.get(MODULE_ID, "enableTokenManifest"));
        } catch {
            return true;
        }
    };

    game.settings.register(MODULE_ID, "tokenReachDefaultSquares", {
        name: "ionrift-library.settings.tokenReachDefaultSquares.name",
        scope: "world",
        config: false,
        type: Number,
        default: 1,
        restricted: true
    });

    game.settings.register(MODULE_ID, "tokenReachUseGrid", {
        name: "ionrift-library.settings.tokenReachUseGrid.name",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        restricted: true
    });

    game.settings.register(MODULE_ID, "tokenReachBypassGM", {
        name: "ionrift-library.settings.tokenReachBypassGM.name",
        scope: "world",
        config: false,
        type: Boolean,
        default: true,
        restricted: true
    });

    game.settings.register(MODULE_ID, "tokenArtRoot", {
        name: "ionrift-library.settings.tokenArtRoot.name",
        hint: "ionrift-library.settings.tokenArtRoot.hint",
        scope: "world",
        config: false,
        type: String,
        default: "tokens/ionrift",
        restricted: true,
        onChange: () => {
            TokenArtResolver.refreshCache().catch(e =>
                Logger.warn("Library", "Failed to refresh token art cache on root change:", e)
            );
        }
    });

    const partyRosterStatus = getSubsystemStatus("partyRoster");
    if (partyRosterStatus.visible) {
        game.settings.registerMenu(MODULE_ID, "partyRosterMenu", {
            name: "ionrift-library.settings.partyRosterMenu.name",
            label: "ionrift-library.settings.partyRosterMenu.label",
            hint: "ionrift-library.settings.partyRosterMenu.hint",
            icon: "fas fa-users",
            type: PartyRosterApp,
            restricted: true
        });
    }

    game.settings.register(MODULE_ID, "avatarRegistry", {
        name: "ionrift-library.settings.avatarRegistry.name",
        hint: "ionrift-library.settings.avatarRegistry.hint",
        scope: "world",
        config: false,
        type: Object,
        default: AvatarRegistryService.getDefaultState()
    });

    const tokenManifestVisible = isTokenManifestEnabled() && getSubsystemStatus("tokenManifest").visible;
    if (tokenManifestVisible) {
        game.settings.registerMenu(MODULE_ID, "avatarManifest", {
            name: "ionrift-library.settings.avatarManifest.name",
            label: "ionrift-library.settings.avatarManifest.label",
            hint: "ionrift-library.settings.avatarManifest.hint",
            icon: "fas fa-circle-user",
            type: AvatarManifestApp,
            restricted: true
        });
    }

    const entityManifestStatus = getSubsystemStatus("entityManifest");
    if (entityManifestStatus.visible) {
        game.settings.registerMenu(MODULE_ID, "validatorMenu", {
            name: "ionrift-library.settings.validatorMenu.name",
            label: "ionrift-library.settings.validatorMenu.label",
            hint: "ionrift-library.settings.validatorMenu.hint",
            icon: "fas fa-list-check",
            type: ClassifierValidatorApp,
            restricted: true
        });
    }

    const terrainStatus = getSubsystemStatus("customTerrains");
    if (terrainStatus.visible) {
        game.settings.registerMenu(MODULE_ID, "terrainManager", {
            name: "ionrift-library.settings.terrainManager.name",
            label: "ionrift-library.settings.terrainManager.label",
            hint: "ionrift-library.settings.terrainManager.hint",
            icon: "fas fa-mountain-sun",
            type: TerrainManagerApp,
            restricted: true
        });
    }

    SettingsLayout.registerFooter(MODULE_ID);
});

Hooks.once("ready", async () => {
    await sanitizeClientRollMode().catch(e =>
        Logger.warn("Library", "Client rollMode self-heal failed:", e)
    );
    await reclaimOverlaySettings();

    RollRequestService.init();
    ViewportService.initSocket();
    TokenFloatTextService.initSocket();
    TokenActivityService.initSocket();

    terrainRegistry.loadImported();
    Hooks.callAll("ionrift.terrainsReady", terrainRegistry);

    SceneInitService.markWorldBooted();
    Hooks.callAll(SCENE_INIT_HOOKS.READY, SceneInitService);
    SceneTabInitBadge.scheduleRefresh();

    PartyRoster.migrateFromRespite().catch(e =>
        Logger.warn("Library", "PartyRoster migration check failed:", e)
    );

    PartyRoster.installNativePartyBridge();

    const tokenManifestActive = Boolean(
        game.settings.get(MODULE_ID, "enableTokenManifest")
    ) && getSubsystemStatus("tokenManifest").visible;

    if (tokenManifestActive) {
        if (game.user.isGM) {
            // Hydrate cross-world token curation and species registry from ionrift-data
            AvatarRegistryService.initPersistence?.().catch(e =>
                Logger.warn("Library", "Token curation persistence hydration failed:", e)
            );
            SpeciesRegistry.initPersistence?.().catch(e =>
                Logger.warn("Library", "Species registry persistence hydration failed:", e)
            );
        }

        // Asynchronous background token art cache warming
        TokenArtResolver.warmCache().catch(e =>
            Logger.warn("Library", "Token art cache warming failed:", e)
        );

        if (game.user.isGM) {
            TokenArtResolver.scaffoldFolders().catch(e =>
                Logger.warn("Library", "Token art folder scaffolding failed:", e)
            );
        }
    }

    if (game.user.isGM) {
        CompendiumConfigGuard.repairWorld().catch(e =>
            Logger.warn("Library", "Compendium config self-heal failed:", e)
        );

        InstallHealthCheck.run().catch(e => Logger.warn("Library", "Install health check failed:", e));

        OverlayService.publishIndex().catch(e =>
            Logger.warn("Library", "Overlay index publish failed:", e)
        );
    }
});
