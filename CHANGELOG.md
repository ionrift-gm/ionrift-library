# Changelog

## [3.5.1] - 2026-12-29

### Added
- Ending a module condition no longer clears matching conditions from other sources.

## [3.5.0] - 2026-12-27

### Added
- Shared feature support for upcoming companion modules.
- Optional wall-blocking line-of-sight checks for shared token reach rules.

### Fixed
- D&D 5e saving throw requests now roll through the actor's native save so proficiencies, active effects, and exhaustion apply.
- Disabling a module with a custom roll mode no longer breaks chat rolls on Foundry V14.
- Compendium source picker groups no longer clip long pack lists and can now be collapsed and resized.

## [3.4.0] - 2026-12-13

### Added
- Per-device Camera Motion Comfort and screen flash settings across companion modules.
- Shared scene scale, enclosure, and terrain metadata for companion modules.

### Fixed
- Browser console errors are no longer wrapped by the library unless Debug Mode is enabled.

## [3.3.4] - 2026-12-06

### Added
- Shared dark journal card, banner, and chip styling for companion modules.

### Changed
- Removed unused/erroneously bundled tokens.

## [3.3.3] - 2026-11-29

### Fixed
- Grounded tokens on upper Foundry V14 levels are no longer treated as flying, and reach checks now respect V14 wall and region levels.
- Pathfinder 2e creature classification now honors actor traits so non-undead and non-humanoid creatures are not misclassified by name, and recognizes twigjacks and blights as plants.

## [3.3.2] - 2026-11-16

### Fixed
- Improved performance of creature classification lookups.

## [3.3.1] - 2026-11-08

### Added
- Flying creature detection for water and terrain effects across companion modules.
- Shared viewport camera shake and sway handling so board effects from multiple modules compose cleanly.

### Fixed
- Overlay pack items now validate item types and Pathfinder 2e rules more reliably during import.

## [3.3.0] - 2026-11-01

### Added
- Localized interface labels, settings, and dialogs for translation support.
- Fallback item, creature, and check modifier lookups for generic game systems.

### Fixed
- Players without file-browsing permissions now see scene and camp banner overlays from installed packs (such as Arctic and underground terrains).
- Token reach checks now account for level elevation on Foundry V14.

## [3.2.1] - 2026-10-25

### Added
- Stealth modifier lookup for D&D 5e and Pathfinder 2e roll requests.

### Fixed
- Roll cards no longer hang waiting on 3D dice when the dice tray is already idle.

## [3.2.0] - 2026-10-18

### Added
- Ionrift chat cards share one dark card style with readable buttons, and other modules' chat styling no longer bleeds into them.
- Shared check handling for D&D 5e and Pathfinder 2e roll requests.
- Support for lighting and putting out carried light sources, used by companion modules.
- Scene configuration panels and the compendium source curator match the rest of the suite.

### Changed
- Better Pathfinder 2e creature recognition, with bestiary defaults.

### Fixed
- Socket messages now verify who sent them.
- Range checks no longer skip measurement when a module turns the GM bypass off.
- The roll request prompt clears once 3D dice finish rolling.
- Chat and roll prompts no longer break when a hosted server briefly returns an error page while loading.
- Item Piles containers are no longer counted as party members.

## [3.1.1] - 2026-10-07

### Changed
- Removed leftover pack download links and external connection prompts.

## [3.1.0] - 2026-10-04

### Added
- Standardized segmented tab navigation across windows.
- Universal compendium source picker to filter packs scanned by modules.
- Shared canvas HUD button primitives.
- Centralized D&D 5e spell school and damage classification.
- Standardized status badges, card containers, and toggle inputs.

### Changed
- Directory toolbar buttons embed icons and labels.
- Directory and HUD buttons default to GM-only.
- Suppressed the default red border on directory buttons.

### Fixed
- On Foundry 13, settings sections under Quick setup show their buttons and options again.
- Headings on light chat cards render in dark text.
- Glass styling is scoped to windows and dialogs, leaving chat cards untouched.
- Dialog buttons no longer stretch when using subtle or secondary styles.
- Restored accent glow compatibility across companion modules.

## [3.0.0] - 2026-09-28

### Added
- Central socket library introduced.
- Settings menus now show only sections relevant to currently installed and active Ionrift modules.
- Collapsed settings groups stay pinned to their headers during scrolling for easier navigation.
- Roll request prompts now synchronize with 3D dice animations, waiting for rolls to settle before closing.
- Table roll requests now resolve matching result rows and record the outcome text directly onto chat cards.
- Primary Art Root folder selector in the Avatar Manifest manager for custom token directories.
- One-click folder scaffolding tool to generate standard species and archetype directories on disk.
- Sources drawer in the Entity Classifier allowing GMs to choose which compendiums and world actors to scan.
- Standby status indicators for subsystems waiting on companion modules.
- Refreshed Ionrift Glass styling across configuration windows, buttons, and inputs.

### Fixed
- Settings sections keep header controls visible when window height is constrained.
- Species queries with cross-species fallbacks now match correctly in the avatar reservoir.
- Suppressed unnecessary notification toasts during token folder verification.

## [2.6.0] - 2026-09-20

### Added
- Custom terrain support across Ionrift modules, with example configurations and guide on the [wiki](https://github.com/ionrift-gm/ionrift-library/wiki/18-Custom-Terrains).
- Cross-system meal and buff support for D&D 5e and Pathfinder 2e.

## [2.5.14] - 2026-09-03

### Added
- Starfinder 2e system support, using the PF2e engine.

### Fixed
- Starfinder and Pathfinder item prices now read credits, UPB, and silver pieces properly instead of returning invalid coin objects.

## [2.5.13] - 2026-07-26

### Changed
- Cleared redundant settings footer and header hint text shared across modules.

## [2.5.12] - 2026-07-19

### Changed
- Content packs now load from manually placed overlay folders.
- Manually placed overlays are active by default unless a world has explicitly disabled them.

## [2.5.11] - 2026-07-19

### Changed
- Pack management controls moved to Ionrift Annex.
- Overlays stay offline: extract into the overlay folder, then reload.

## [2.5.10] - 2026-07-14

### Changed
- Early-access module management moved out of core library controls.

## [2.5.9] - 2026-07-14

### Changed
- Early-access module installers updated to standard archive extraction.

## [2.5.7] - 2026-07-14

### Changed
- Cloud module installation deprecated in favor of standard archive extraction.

## [2.5.6] - 2026-07-14

### Changed
- Package listing uses Foundry's default module icon.

## [2.5.5] - 2026-07-14

### Changed
- Content packs no longer install via cloud download. Packs already on disk keep working.

## [2.5.4] - 2026-07-07

### Fixed
- Improved load performance when opening the overlay manager on managed hosting.
- Pack availability checks now run in parallel to reduce wait times.
- Switching between grid and detail views in the pack manager is now instant.



## [2.5.3] - 2026-06-30

### Added
- Shared cooking and feeding kernel for Ionrift modules: canonical meal buffs, ingredient matching, GM feed routing, and a buff-handler registry overlays can plug into.
- New meal buff types: passive perception, flat ability bonus, and save bonus (with per-rest charge tracking).
- Effect automation helper on `game.ionrift.library.effects` so modules detect DAE, Midi-QoL, Times-Up, and Convenient Effects consistently and pick the right apply path.
- Formula roll requests with a queued prompt UI and a dismiss control.
- Local overlay packs now appear in the overlay manager list alongside remote packs.
- PF2e system adapter: scroll-forge and SRD curse hooks enabled where supported.

### Changed
- Orphan overlay sideloads no longer default to active.
- Ingredient matching treats spoilage cohort suffixes on item names as the same base item.
- Token reach for station interactions delegates to Arms Reach when that module is installed.
- Cooking buff windows align more reliably with feed timing at camp.

### Fixed
- Save-bonus meal buffs now lose one charge per save rolled, not only on the first save in a rest.
- Feeding while a character is already Well Fed is blocked at the kernel layer (anti-overeating gate).

## [2.5.2] - 2026-06-24

### Fixed
- Fixed sublayer discovery failing on Sqyre-hosted games. Installed sublayers are now enumerated from the file index when directory listing is unavailable.

## [2.5.1] - 2026-06-24

### Changed
- Changed large content packs materialise faster after install.

## [2.5.0] - 2026-06-24

### Fixed
- Overlay content now loads reliably on Sqyre hosting. Installed packs are tracked by a file index instead of relying on directory listings, which were unreliable on that platform.

## [2.4.2] - 2026-06-21

### Added
- **Story moment panel.** A shared narrative surface that gives modules one consistent way to present story beats to the GM.

### Changed
- Overlay manager and pack catalogue now recognise provision overlays, so Respite forage and provision content lists alongside other overlays.

### Removed
- Retired the unused legacy session tracking service.

## [2.4.0] - 2026-06-15

### Added
- **Shared roll request service.** Modules can now surface a roll request prompt to players directly through the library, removing the need for each module to ship its own implementation.

### Fixed
- The party roster now correctly detects player characters in Universal Tabletop System, which uses a different actor type to standard systems.

### Changed
- The roll request prompt no longer has a Decline button - closing the overlay or pressing Escape now executes the roll rather than cancelling it.
- Pack minting now uses normalised DnD5e identifiers and damage types for consistent output across content packs.
- The install health check now only flags installs with genuine structural problems, reducing false positives for partial or in-progress installs.

## [2.3.7] - 2026-06-10

### Added
- **Bug report tool.** New support tool that captures console errors and module state directly from the game. Accessible from the library settings menu.

## [2.3.6] - 2026-06-09

### Added
- On startup, the library now inspects the modules folder for EA modules that Foundry cannot see. If it finds a structural problem (ZIP left unextracted, double-nested folder, empty directory, or a valid install that just needs a restart), it surfaces a console warning with the exact cause and fix. Saves a support round-trip for the most common install mistakes.

### Changed
- The manual install fallback dialog now shows OS-specific extraction steps and the exact target path for the module folder, so you're not guessing where files should land.
- When the server-side installer falls back to manual mode, it now pre-creates the target module folder so users do not have to create it themselves.

### Fixed
- Fixed a UTF-8 BOM in the shipped module.json that caused a JSON parse error in the Foundry package installer on some platforms.

## [2.3.3] - 2026-06-07

### Fixed
- Fixed an issue where the party roster would fail to load if the primary D&D 5e party group was empty, now gracefully falling back to alternate groups.

## [2.3.2] - 2026-06-04

### Added
- **Module config profiles.** Shared Quick Setup card with preset profiles and grouped settings headers for module settings panels.

### Changed
- **Profile apply confirm.** The confirm dialog now highlights only the values that will actually change. Unchanged settings show in neutral text instead of green.

## [2.3.1] - 2026-06-03

### Fixed
- Foundry could not update the library past 2.2.1. The v2.3.0 release shipped with a download URL still pointing at the previous version, so every update attempt silently re-installed 2.2.1. Modules that require 2.3.0 or later - including Respite 3.0 - were blocked from activating.

## [2.3.0] - 2026-06-02

### Added
- Native party roster on Foundry v14. DnD5e v14 worlds now use the system's built-in party membership instead of the manual roster. Existing v13 worlds continue using the configured roster as before.
- Built terrain category. Terrains registered by content overlays are now tagged as built-in or overlay-provided, with a legacy normalizer for packs that predate the distinction.

### Fixed
- Compendium sidebar folders that lost their name no longer block a world from loading. The library repairs the stored folder layout on startup, renaming any nameless compendium folder and clearing references to folders that no longer exist.

## [2.2.1] - 2026-05-29

### Fixed
- Compatibility declared for Foundry v14. Worlds upgrading from v13 could have the library auto-disabled, which cascades to break all dependent Ionrift modules.

## [2.2.0] - 2026-05-27

### Changed
- Manual zip import now accepts current-format overlay packs only. Legacy content-pack zips are no longer supported on the import surface.
- Overlay zip imports route archives into the standard on-disk path.

### Added
- `OverlayService.installFromBlob()` for sideloading overlay zips without a cloud download step.

## [2.1.5] - 2026-05-26

### Changed
- Terrain registry exposes a stable kernel base of five terrains (forest, swamp, desert, urban, dungeon). Modules that need additional terrains now bring them with their own pack data instead of pushing into the shared list.

### Added
- Content overlays can register and unregister terrains at runtime. Installing or removing an overlay updates the terrain picker automatically.

### Fixed
- Minting validation no longer rejects Foundry deletion-syntax keys in update payloads.
- Flameskull and demilich now resolve to the floating-skull sound profile instead of the generic undead fallback.

## [2.1.4] - 2026-05-24

### Added
- **Graduated EA nudge.** Modules that have moved from Early Access to the public Foundry listing now prompt GMs still running the old EA copy to uninstall and reinstall from the module browser. The dialog is snoozable.

### Fixed
- Quieter console on The Forge. The platform helper now resolves the FilePicker class once per session instead of on every overlay manifest read, so the v13 deprecation warning logs once at boot rather than several times per Library render.

## [2.1.3] - 2026-05-22

### Added
- **Connection status detection.** The library detects when an external service connection is expired and surfaces an advisory in settings.

## [2.1.2] - 2026-05-20

### Added
- Pre-install notice on hosted Foundry warns that large packs can take up to 15 minutes and that the browser tab needs to stay open.
- Estimated time remaining shown in the progress dialog once a stable rate is established.

### Changed
- Content pack installs now show a progress dialog with file count and current file - large packs no longer look like a hang on slow connections.
- Hosted installs upload in throttled batches to avoid tripping the Forge API rate monitor.

### Fixed
- The Forge's per-file upload toasts no longer flood the notification area during pack installs.
- Installing several packs in quick succession now queues them instead of running in parallel, preventing doubled API load.


## [2.1.1] - 2026-05-20

### Added
- Centralised pack-nudge banner served from the library. Consumer modules register once; the banner injects into Settings with shared dismiss and snooze state.
- The Library shows your full module inventory even when not connected. Modules display the packs you have installed locally and their on/off state. The on/off toggle and manual zip install stay reachable.

### Changed
- Library section header reads "Your Library" when disconnected, and hides the actions that require a registry round-trip.
- The connect prompt now reads "Connect your account to automatically download and install content packs." It sits at the top of the panel alongside the library management header.
- Footer "Install .zip" control matches the existing primary-action palette and shares the footer with a left-aligned hint and timestamp.

### Fixed
- Installed content packs can now be managed even when the host module is behind the version the latest pack requires. The on/off toggle and repair button stay reachable so the installed copy is not stranded.
- Download failures now return structured error objects with status codes instead of null. Modules that check downloads silently no longer pop Foundry toasts; only user-initiated downloads show notifications.

## [2.1.0] - 2026-05-20

### Added

- **Overlay Manager.** New unified panel in Ionrift Library settings for managing content packs in one place. Replaces the per-module pack install menu.

- **Content overlay distribution.** Terrain packs, data expansions, and rules modules can be installed, updated, and removed directly from the overlay panel. Each pack shows its install status, version, and contents.

- **System adapter registry.** Adapters are now registered per game system instead of a single static class. Ships with DnD5e, PF2e, and Daggerheart adapters. Third-party system modules can register their own.

- **Terrain registry.** Shared terrain list at `game.ionrift.library.terrains` gives all modules a single canonical set of terrain IDs and labels. Content packs register additional terrains via the `ionrift.terrainsReady` hook. Respite and Quartermaster both read from this spine.


### Changed

- Content pack management in Respite and Quartermaster settings is replaced by the overlay manager when overlay distribution is active. The legacy pack manager still appears if overlay distribution is off.

- Nested directory creation now walks each path segment instead of attempting the full path at once - fixes failures on platforms that do not create parent directories automatically.

- Batch file operations (zip extraction, module installs) suppress additional toast categories during extraction so the notification area stays clean.

### Fixed

- Download failures now return structured error objects with status codes instead of null. Modules that check downloads silently (overlay auto-checks) no longer pop Foundry toasts - only user-initiated downloads show notifications.

## [2.0.2] - 2026-05-07

### Fixed
- The Resonance v2.2.2 advisory notification has been removed. The notice was intended to appear once for users on an affected version, but was instead firing for any fresh install where the dismissal flag had never been set.

## [2.0.1] - 2026-05-03

### Added
- **Party Roster service.** Shared party membership tracking exposed at `game.ionrift.library.partyRoster`. Consumer modules (Respite, Quartermaster) use a single roster instead of maintaining independent party lists.
- **PartyRosterApp** configuration UI for managing party membership from the library settings panel.

## [1.9.2] - 2026-04-23

### Fixed
- **Module installs on newer V13 builds.** The server-side install path added in v1.9.1 was gated to V14 only, but recent V13 builds (351+) enforce the same upload restrictions. Installs on managed platforms now use the server-side route on V13 as well, fixing the silent failure where directories were created but no files were written.

## [1.9.1] - 2026-04-21

### Fixed
- **Module installs on Foundry v14.** One-click module installs were failing on v14 due to stricter upload rules. Installs now use a server-side route that works with v14's stricter upload rules. If the server route isn't available (some hosting environments), a download dialog with manual extraction steps appears instead of a silent failure.
- Module backup before upgrade is skipped on v14 where the backup would also be blocked. The existing version stays in place until the new one extracts successfully.

## [1.9.0] - 2026-04-20

### Added
- **Platform API** exposed at `game.ionrift.library.platform`. Modules that need to browse directories, create folders, or detect The Forge now call one shared service instead of carrying their own copy of that logic. This won't change anything you see in-game, but it means fewer things can break when the next hosting quirk surfaces.
- **Logger factory** at `game.ionrift.library.createLogger("YourModule")`. Gives any consumer module a ready-made log/info/warn/error proxy with the correct Ionrift prefix and debug gating, without hand-rolling a wrapper file.

### Changed
- Respite, Resonance, Quartermaster, and Cloud all delegate their platform logic to the library now. This removes roughly 200 lines of copy-pasted Forge detection, FilePicker resolution, and directory-creation helpers that had drifted out of sync across modules. The next Forge compatibility fix only needs to land in one place.

### Internal
- Added `DuplicationAudit.test.js` as a permanent static analysis guard. If a consumer module re-introduces a private copy of Forge detection or file-source branching, the library test suite will fail.

## [1.8.3] - 2026-04-20

### Fixed
- File operations on The Forge now work correctly with Foundry v13. The Forge module patches the global FilePicker class to handle its S3-backed storage, but v13 introduced a second (namespaced) copy that the Forge doesn't patch. All browse, upload, and directory-creation calls now use the correct class on each platform.

## [1.8.2] - 2026-04-19

### Fixed
- Diagnostics panel, connection menu, and Test Report app no longer crash on Foundry v14. All three were using a removed global that was dropped in v14.
- Forge install dialog now links to the correct wiki page instead of a 404.
- ZIP extraction no longer floods the notification bar with per-file "saved to" toasts during module installs and pack imports.

## [1.8.1] - 2026-04-17

### Added
- Forge install dialog now links to the [setup guide](https://github.com/ionrift-gm/ionrift-library/wiki/Installing-on-The-Forge).

### Fixed
- Content pack downloads now return specific errors for auth failures, tier restrictions, and missing packs.
- ZIP extraction on The Forge now writes to the correct storage location.

## [1.8.0] - 2026-04-17

### Added
- **Pathfinder 2e support.** The creature classifier now reads PF2e trait data (`system.traits.value`) Ã¢â‚¬â€ so when Resonance's Adaptive Sounds activates on a PF2e creature, it has real trait signal to work with rather than falling back to name-only guessing. A zombie tagged `["undead", "mindless"]` will now be identified as undead even if the name alone wouldn't tip it off.

### Changed
- The Creature Index setup wizard no longer pops automatically on first install. It's still a click away in the Ionrift Library settings, but it won't interrupt you the moment you enable the library. Modules that need the index (like Resonance's Adaptive Sounds) will let you know when it matters.
- PF2e worlds no longer see all 25+ bundled Pathfinder compendiums in the Creature Index scan list. The system's own adventure paths and bestiaries are filtered out Ã¢â‚¬â€ only world-specific and third-party packs appear.

### Fixed
- The **Calibration Warning** shown at the end of Creature Index setup was firing incorrectly on PF2e worlds. The self-test suite had no PF2e entries and was falling through to a DnD5e-specific test that was never going to pass. PF2e installs now correctly show all-clear after the integrity check.

## [1.7.6] - 2026-04-16


### Fixed
- Forge installation dialog now shows the correct steps: **Summon Import Wizard** instead of the old "Manage Modules" path, and step 3 clarifies the ZIP File tab and Analyze button. If you followed the v1.7.5 dialog, you probably figured it out, but the instructions are accurate now.

## [1.7.5] - 2026-04-16

### Added
- **Managed hosting support.** Installing early-access modules on The Forge (and other managed platforms) now shows a guided download dialog instead of attempting file extraction that fails silently. Download the ZIP, import it through The Forge's Import Wizard, restart your server. Full walkthrough on the [wiki](https://github.com/ionrift-gm/ionrift-library/wiki/Early-Access-on-The-Forge).
- **Check for Updates** button in the connection panel. Forces a fresh registry fetch without waiting for the 24-hour cache.

### Fixed
- File upload throttle during module extraction. Self-hosted installs no longer flood the server with parallel FilePicker calls; uploads are batched to prevent timeouts on slower connections.

## [1.7.4] - 2026-04-16

### Fixed
- Connection panel now fetches a live copy of the registry when opened, instead of relying on the 24-hour startup cache. Previously a stale cache could show outdated version numbers or missing entries; this was the cause of "pack not found" errors for users whose cache predated the current release.

## [1.7.3] - 2026-04-16

### Fixed
- Tier checks now work correctly even when the tier name in the token has a trailing space. Some tier names were being stored with extra whitespace, which caused the access check to fail silently.

## [1.7.2] - 2026-04-16

### Fixed
- Opening the connection panel now fetches a fresh copy of the registry rather than relying on the 24-hour cache. Users who connected shortly after an early-access release went live will now see their correct install button straight away, without needing to wait for the cache to expire or manually clear settings.

## [1.7.1] - 2026-04-16

### Added
- **Connection panel.** The settings menu button now opens a full panel showing your status and any available early-access modules. Modules you qualify for show an Install Now button; modules that need an upgrade are visible but locked.
- **Early-access badge** on the connection settings button. Appears when an early-access offer was snoozed and is still waiting. Clicking it opens the panel directly.
- `PackRegistryService.clearSnooze()` Ã¢â‚¬â€ internal utility for resetting a snoozed offer when the GM acts on it.

### Changed
- Disconnect button now styled in amber for clarity.

## [1.6.1] - 2026-04-15

### Fixed
- JSON pack importer now accepts packs that predate the manifest schema. Previously any pack without a `_manifest` block was rejected with a schema error. Legacy packs now import in a compatibility mode - the `onImport` callback still runs, no version metadata is stored.

## [1.6.0] - 2026-04-15

### Added
*   **Content Pack Versioning.** Packs now embed version manifests. Installed pack versions are tracked and checked against a public registry on startup (GM only, once per day max).
*   **Pack Update Notifications.** When a newer version is available, GMs see a notification. If Ionrift Cloud is connected, a one-click update button appears instead.
*   **Cloud Pack Downloads.** Authenticated downloads via presigned URLs with streaming progress bar and cancel support.
*   **JSON Pack Importer.** Content packs can ship as standalone JSON files. Consumer modules call `game.ionrift.library.importJsonPack()` with a schema validator callback.
*   **Module Installer.** Early-access module previews can be installed with automatic backup of the existing version.
*   **Settings Layout.** Standardised settings panel with visual dividers and support section, shared across all Ionrift modules.

### Changed
*   Zip Importer reads pack manifests automatically when present. Falls back to manual options if no manifest.
*   Pack registry checks cached to prevent redundant network calls.

### Fixed
*   FilePicker guard for headless test environments.

## [1.5.5] - 2026-04-11

*   **Fix**: Item Enrichment Engine registry key normalisation. Unicode apostrophe variants (curly quotes, prime) are now collapsed to a plain ASCII apostrophe before lookup, so SRD items like "Cook's Utensils" match enrichments registered with a straight apostrophe and vice versa. Resolves silent enrichment misses on items sourced from the 2024 SRD compendium.
*   **Feature**: System Adapter exposed on the public API as `game.ionrift.library.system`. Provides system-agnostic actor queries (character level, spell slots, class list) used by Workshop and future consumer modules.
*   **Infra**: Discord patch notes workflow. A `notify-discord` job fires on every stable release, parsing the top CHANGELOG entry and posting a formatted embed to `#patch-notes` (Library purple `#7C5CBF`).

## [1.5.0] - Item Enrichment Engine, Session Tracker, Zip Pack Importer

*   **Feature**: Item Enrichment Engine (`ItemEnrichmentEngine`). Kernel-level service that injects styled mechanical-notes blocks into Foundry item sheets. Any Ionrift module can register enrichment data via `game.ionrift.library.enrichment.register()` or `registerBatch()`. Registry is name-keyed and normalises Unicode apostrophe variants so SRD items match regardless of smart-quote encoding. Hook wiring covers AppV1 (`renderItemSheet`) and AppV2 (`renderItemSheet5e`, `renderItemSheet5e2`). Respite is the first consumer; Workshop will follow.
*   **Feature**: Session Tracker (`SessionTracker`). Records session metadata (date, session number, player list) to world settings across restarts. Exposed as `game.ionrift.library.sessions`. Required dependency for Workshop Phase 4.
*   **Style**: `.ionrift-enrichment` CSS block moved to library `ionrift.css`. Consumer modules no longer need to carry their own copy.
*   **Feature**: Zip Pack Importer. Shared utility for importing ZIP archives (art, SFX) through the Foundry UI. Consumer modules call `game.ionrift.library.importZipPack()` with module ID, asset type, and optional validators.
*   **Feature**: Ionrift Glass styled progress modal with cancel support and auto-close on completion.
*   **Convention**: Imported assets land in `ionrift-data/{module}/{type}/` at the Data root. Survives module updates.
*   **Dependency**: Vendored JSZip v3.10.1 (MIT, ~100KB minified). No external CDN calls.
*   **Safety**: 50 MB zip size cap enforced before parsing. Extension filtering and OS metadata stripping built in.

## [1.4.6] - Settings Layout and Wiki Links
*   **Feature**: Standardised settings layout with header/body/footer structure. Attunement at the top, module settings in the middle, support and diagnostics at the bottom with a visual divider.
*   **Feature**: Wiki / Guides button in module settings footer. Opens the Ionrift wiki directly from Foundry.
*   **Fix**: Wiki links in README updated to numbered URLs.
*   **Docs**: Standardised README footer with wiki and community links.

## [1.4.5] - Resonance v2.2.2 Advisory
*   **Advisory**: One-time GM notification alerting Linux-hosted users about the Resonance v2.2.2 case-sensitivity fix. Users who had a broken Resonance module are prompted to update.

## [1.4.4] - Hotfix (supersedes 1.4.3)
*   **Fix**: Removed unreleased `TokenArtResolver` import that caused module crash on load.

## [1.4.3] - Discord Support Link
*   **Feature**: Added "Get Support" button to module settings. Opens the Ionrift Discord server.
*   **Feature**: New `SupportHelper` utility class for ecosystem-wide support link registration.
*   **Improvement**: Added `bugs` field to `module.json` pointing to Discord.
## [1.4.0] - Public Launch
*   **Release**: First public release alongside Ionrift Resonance v2.0.0.
*   **Improvement**: Updated copyright to 2026.
*   **Improvement**: Added `license` field to `module.json`.
*   **Improvement**: Hardened release workflow exclusions.

## [1.3.2]
*   Fix: Diagnostic refresh and status indicator improvements.

## [1.2.0]
*   Feature: Creature Classifier with DnD5e and Daggerheart data sets.
*   Feature: Integration Status service for cross-module health monitoring.
*   Feature: Runtime Validator for system schema checks.

## [1.1.1]
*   Docs: Add README with API documentation.