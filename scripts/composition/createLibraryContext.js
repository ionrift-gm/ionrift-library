import { MODULE_ID, MODULE_LABEL } from "../data/moduleId.js";
import { classifyCreature, hasActorFlySpeed, isFlyingCreature, listClassifierOptions, runSelfTests, setActorClassification } from "../utils/creatureClassifier.js";
import { Cascade } from "../utils/Cascade.js";
import { normalizeSpellSchool, SPELL_SCHOOL_MAP } from "../data/spellSchools.js";
import { SidebarHelper } from "../utils/SidebarHelper.js";
import { HudHelper } from "../utils/HudHelper.js";
import { SettingsStatusHelper } from "../utils/SettingsStatusHelper.js";
import { SettingsLayout } from "../utils/SettingsLayout.js";
import { ModuleConfigProfiles } from "../utils/ModuleConfigProfiles.js";
import * as SettingsVisibility from "../utils/SettingsVisibility.js";
import { DialogHelper } from "../utils/DialogHelper.js";
import { AbstractWelcomeApp } from "../apps/packs/AbstractWelcomeApp.js";
import { AbstractPackRegistryApp } from "../apps/packs/AbstractPackRegistryApp.js";
import { ClassifierValidatorApp } from "../apps/diagnostics/ClassifierValidatorApp.js";
import { AvatarManifestApp } from "../apps/diagnostics/AvatarManifestApp.js";
import { AvatarRegistryService } from "../services/AvatarRegistryService.js";
import { PartyRosterApp } from "../apps/party/PartyRosterApp.js";
import { StoryMomentApp } from "../apps/rolls/StoryMomentApp.js";
import { DiagnosticService } from "../services/diagnostics/DiagnosticService.js";
import { IntegrationStatus } from "../services/diagnostics/IntegrationStatus.js";
import { RuntimeValidator } from "../services/diagnostics/RuntimeValidator.js";
import { BugReportService } from "../services/diagnostics/BugReportService.js";
import { WorldSchema } from "../data/WorldSchema.js";
import { Logger } from "../services/platform/Logger.js";
import { CloudRelayService } from "../services/platform/CloudRelayService.js";
import { PlatformHelper } from "../services/platform/PlatformHelper.js";
import {
    getWorldSetting,
    setWorldSetting
} from "../services/platform/overlaySettings.js";
import { JsonPackService } from "../services/packs/JsonPackService.js";
import { OverlayService } from "../services/packs/OverlayService.js";
import { OverlayItemMaterialiser } from "../services/packs/OverlayItemMaterialiser.js";
import { LegacyAssetSweeper } from "../services/packs/LegacyAssetSweeper.js";
import { CompendiumConfigGuard } from "../services/packs/CompendiumConfigGuard.js";
import { CompendiumSourceService } from "../services/packs/CompendiumSourceService.js";
import { BaseCompendiumSourceApp } from "../apps/packs/BaseCompendiumSourceApp.js";
import { ItemEnrichmentEngine } from "../services/items/ItemEnrichmentEngine.js";
import { ItemMintingService } from "../services/items/ItemMintingService.js";
import { IgnitionService } from "../services/items/IgnitionService.js";
import { adapterRegistry } from "../services/systems/SystemAdapterRegistry.js";
import { IonriftSystemAdapter } from "../services/systems/IonriftSystemAdapter.js";
import { PartyRoster } from "../services/party/PartyRoster.js";
import { TerrainRegistry, terrainRegistry, normalizeTerrainCategory } from "../services/terrain/TerrainRegistry.js";
import { MapDefinitionService } from "../services/scene/MapDefinitionService.js";
import { DIURNAL_SYNC_FLAG, SceneDiurnalLightSync } from "../services/scene/SceneDiurnalLightSync.js";
import {
    DIURNAL_POPULATION_FLAG,
    DIURNAL_SCHEDULE,
    SceneDiurnalPopulationSync
} from "../services/scene/SceneDiurnalPopulationSync.js";
import { SCENE_INIT_HOOKS, SceneInitService } from "../services/scene/SceneInitService.js";
import { SceneTabInitBadge } from "../services/scene/SceneTabInitBadge.js";
import { SceneInitApp } from "../apps/scene/SceneInitApp.js";
import {
    MAP_DEFINITION_FLAG,
    MAP_DEFINITION_HOOKS,
    MAP_ENCLOSURE_DEFINITIONS,
    MAP_ENCLOSURES,
    MAP_SCALE_DEFINITIONS,
    MAP_SCALES,
    MAP_STATUS
} from "../data/mapDefinitionConstants.js";
import { RollRequestService } from "../services/rolls/RollRequestService.js";
import { RollService } from "../services/rolls/RollService.js";
import { SystemChecks } from "../services/rolls/checks/SystemChecks.js";
import {
    armDiceSoNiceSettle,
    diceSoNiceActive,
    observeDiceSoNice,
    postRollAndSettle,
    presentRoll,
    settleAfter,
    waitForDiceSoNice,
    waitForInFlightDice
} from "../services/rolls/DiceSettle.js";
import {
    buildRollRequestContext,
    buildEventPlayerRollContext,
    buildEventGmRollContext,
    buildTreePlayerRollContext,
    buildCampActivityRollContext,
    buildTravelActivityRollContext,
    buildCopySpellRollContext,
    buildMockRollRequestContext,
    buildRollParticipants,
    buildRollTargetLabel,
    sortRollParticipants,
    layoutRollParticipants,
    findPreviewPlayerActor,
    centerRollRequestRoster,
    ROLL_REQUEST_PREVIEW_VARIANTS
} from "../services/rolls/RollRequestView.js";
import {
    ensureDcPulseAnimation,
    inspectDcAnimation,
    watchDcAnimation,
    forceDcPulseTest
} from "../services/rolls/RollRequestDcPulse.js";
import { TokenArtResolver } from "../services/TokenArtResolver.js";
import { SpeciesRegistry } from "../services/species/SpeciesRegistry.js";
import { ModuleSocket } from "../services/sockets/ModuleSocket.js";
import { SUBSYSTEM_DEFINITIONS, getSubsystemStatus } from "../data/subsystemDefinitions.js";
import { ChatSurface } from "../services/chat/ChatSurface.js";
import { ManagedConditions } from "../services/items/ManagedConditions.mjs";
import { JournalSurface, ensureJournalSurfaceStylesheet } from "../services/journal/JournalSurface.js";
import { ViewportService, CAMERA_PRIORITY, CAMERA_COMFORT } from "../services/viewport/ViewportService.js";
import { SensoryGate } from "../services/sensory/SensoryGate.js";
import { TokenFloatTextService, TOKEN_FLOAT_TONES } from "../services/canvas/TokenFloatTextService.js";
import { TokenActivityService } from "../services/canvas/TokenActivityService.js";
import { TokenFacingService, TOKEN_FACING_HOOK } from "../services/canvas/TokenFacingService.js";
import {
    TokenReach,
    canReachToken,
    canReachTarget,
    resolveUserToken,
    watchTokenReach,
    reachFailureMessage,
    shouldBypassReach
} from "../services/tokenReach/index.js";
import {
    COMBAT_LIFECYCLE_HOOKS,
    CombatStateHelper,
    isCombatSuspended,
    isCombatStashedExit,
    isCombatLive,
    getLiveCombatForScene
} from "../utils/CombatStateHelper.js";

export function createLibraryContext() {
    observeDiceSoNice();
    ViewportService.init();
    TokenFloatTextService.init();
    TokenActivityService.init();
    TokenFacingService.init();
    ensureJournalSurfaceStylesheet();
    SceneInitService.setAppLauncher((scene) => SceneInitApp.open(scene));
    SceneTabInitBadge.init();
    SceneDiurnalLightSync.init();
    SceneDiurnalPopulationSync.init();
    const ctx = {
        MODULE_ID,
        MODULE_LABEL,
        speciesRegistry: SpeciesRegistry,
        tokenArt: TokenArtResolver,
        getTokenPath: (species, role, options) => TokenArtResolver.getTokenPath(species, role, options),
        warmArtCache: (options) => TokenArtResolver.warmCache(options),
        refreshArtCache: () => TokenArtResolver.refreshCache(),
        scaffoldTokenArtFolders: () => TokenArtResolver.scaffoldFolders(),
        SidebarHelper,
        HudHelper,
        hud: HudHelper,
        classifyCreature,
        isFlyingCreature,
        hasActorFlySpeed,
        listClassifierOptions,
        setActorClassification,
        runSelfTests,
        SettingsStatusHelper,
        WorldSchema,
        RuntimeValidator,
        AbstractWelcomeApp,
        DiagnosticService,
        Logger,
        SettingsLayout,
        ModuleConfigProfiles,
        SettingsVisibility,
        confirm: DialogHelper.confirm,
        storyMoment: {
            open: (opts) => StoryMomentApp.open(opts)
        },
        rolls: RollService,
        checks: SystemChecks,
        rollRequest: {
            request: (opts) => RollRequestService.request(opts),
            requestDetached: (opts, callback) => RollRequestService.requestDetached(opts, callback),
            dismiss: (requestId) => RollRequestService.dismiss(requestId),
            onSocketRelay: (data) => RollRequestService.onSocketRelay(data),
            buildContext: buildRollRequestContext,
            buildEventPlayerContext: buildEventPlayerRollContext,
            buildEventGmContext: buildEventGmRollContext,
            buildTreePlayerContext: buildTreePlayerRollContext,
            buildCampActivityContext: buildCampActivityRollContext,
            buildTravelActivityContext: buildTravelActivityRollContext,
            buildCopySpellContext: buildCopySpellRollContext,
            buildParticipants: buildRollParticipants,
            sortParticipants: sortRollParticipants,
            layoutParticipants: layoutRollParticipants,
            centerRoster: centerRollRequestRoster,
            findPreviewPlayerActor,
            buildTargetLabel: buildRollTargetLabel,
            buildMockContext: buildMockRollRequestContext,
            variants: ROLL_REQUEST_PREVIEW_VARIANTS,
            partial: "rollRequest",
            ensureDcPulse: ensureDcPulseAnimation,
            debugAnimation: inspectDcAnimation,
            watchAnimation: watchDcAnimation,
            forceDcPulseTest,
            armDiceSoNiceSettle,
            diceSoNiceActive,
            waitForDiceSoNice,
            waitForInFlightDice,
            postRollAndSettle,
            presentRoll,
            settleAfter
        },
        importJsonPack: (opts) => JsonPackService.importJsonPack(opts),
        importJsonFromFile: (file, opts) => JsonPackService.importFromFile(file, opts),
        getInstalledPack: (packId) => {
            const packs = getWorldSetting("installedPacks") ?? {};
            return packs[packId] ?? null;
        },
        getInstalledPacks: () => getWorldSetting("installedPacks") ?? {},
        getWorldSetting,
        setWorldSetting,
        log: (module, ...args) => Logger.log(module, ...args),
        openValidator: () => new ClassifierValidatorApp().render(true),
        openEntityManifest: () => new ClassifierValidatorApp().render(true),
        EntityManifestApp: ClassifierValidatorApp,
        ClassifierValidatorApp,
        openTokenManifest: (opts = {}) => {
            const existing = Object.values(ui?.windows || {}).find(w => w instanceof AvatarManifestApp);
            if (existing) {
                if (opts.initialTab) existing.activeTab = opts.initialTab;
                if (opts.initialSpecies) existing.filterSpecies = opts.initialSpecies;
                if (opts.initialArchetype) existing.filterArchetype = opts.initialArchetype;
                if (opts.selectedDeficitSlot !== undefined) existing.selectedDeficitSlot = opts.selectedDeficitSlot;
                existing.currentPage = 1;
                existing.bringToTop?.();
                return existing.render(true);
            }
            return new AvatarManifestApp(opts).render(true);
        },
        openAvatarManifest: (opts) => new AvatarManifestApp(opts).render(true),
        tokenRegistry: AvatarRegistryService,
        avatarRegistry: AvatarRegistryService,
        TokenManifestApp: AvatarManifestApp,
        AvatarManifestApp,
        runDiagnostics: () => DiagnosticService.instance.showResults(),
        system: adapterRegistry,
        adapterRegistry,
        IonriftSystemAdapter,
        Cascade,
        normalizeSpellSchool,
        SPELL_SCHOOL_MAP,
        terrains: terrainRegistry,
        TerrainRegistry,
        normalizeTerrainCategory,
        mapDefinition: MapDefinitionService,
        MapDefinitionService,
        MAP_DEFINITION_FLAG,
        MAP_DEFINITION_HOOKS,
        MAP_SCALES,
        MAP_ENCLOSURES,
        MAP_STATUS,
        MAP_SCALE_DEFINITIONS,
        MAP_ENCLOSURE_DEFINITIONS,
        sceneInit: SceneInitService,
        SceneInitService,
        SceneInitApp,
        SCENE_INIT_HOOKS,
        sceneDiurnalSync: SceneDiurnalLightSync,
        SceneDiurnalLightSync,
        DIURNAL_SYNC_FLAG,
        sceneDiurnalPopulationSync: SceneDiurnalPopulationSync,
        SceneDiurnalPopulationSync,
        DIURNAL_POPULATION_FLAG,
        DIURNAL_SCHEDULE,
        openSceneInit: (scene) => SceneInitApp.open(scene),
        enrichment: ItemEnrichmentEngine,
        cloud: CloudRelayService,
        bugReport: BugReportService,
        minting: ItemMintingService,
        ignition: IgnitionService,
        IgnitionService,
        AbstractPackRegistryApp,
        platform: PlatformHelper,
        createLogger: (label) => Logger.createModuleProxy(label),
        createSocket: (moduleId, options) => new ModuleSocket(moduleId, options),
        ModuleSocket,
        party: PartyRoster,
        PartyRosterApp,
        overlay: OverlayService,
        materialiser: OverlayItemMaterialiser,
        isOverlayDistributionActive: () => OverlayService.isDistributionActive(),
        setOverlayActive: (overlayId, active, meta) => OverlayService.setOverlayActive(overlayId, active, meta),
        getOverlayState: (overlayId, moduleId, sublayer) => OverlayService.getOverlayState(overlayId, moduleId, sublayer),
        compendiumGuard: CompendiumConfigGuard,
        compendiumSources: CompendiumSourceService,
        CompendiumSourceService,
        BaseCompendiumSourceApp,
        diagnoseCompendiumConfig: () => CompendiumConfigGuard.diagnose(),
        repairCompendiumConfig: (options) => CompendiumConfigGuard.repairWorld(options),
        cleanup: LegacyAssetSweeper,
        subsystems: SUBSYSTEM_DEFINITIONS,
        getSubsystemStatus,
        conditions: ManagedConditions,
        chat: ChatSurface,
        ChatSurface,
        journal: JournalSurface,
        JournalSurface,
        viewport: ViewportService,
        ViewportService,
        sensory: SensoryGate,
        SensoryGate,
        CAMERA_PRIORITY,
        CAMERA_COMFORT,
        floatText: TokenFloatTextService,
        TokenFloatTextService,
        TOKEN_FLOAT_TONES,
        tokenActivity: TokenActivityService,
        TokenActivityService,
        tokenFacing: TokenFacingService,
        TokenFacingService,
        TOKEN_FACING_HOOK,
        reach: TokenReach,
        tokenReach: TokenReach,
        canReachToken,
        canReachTarget,
        resolveUserToken,
        watchTokenReach,
        reachFailureMessage,
        shouldBypassReach,
        COMBAT_LIFECYCLE_HOOKS,
        CombatStateHelper,
        isCombatSuspended,
        isCombatStashedExit,
        isCombatLive,
        getLiveCombatForScene
    };

    exposeLibraryApi(ctx);
    return ctx;
}

export function exposeLibraryApi(ctx) {
    game.ionrift = game.ionrift ?? {};
    game.ionrift.library = {
        ...(game.ionrift.library || {}),
        ...ctx
    };
    game.ionrift.hud = HudHelper;
    game.ionrift.integration = IntegrationStatus.instance;
}

export function getLibrary() {
    return game.ionrift?.library ?? null;
}
