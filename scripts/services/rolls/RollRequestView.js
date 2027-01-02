/**
 * RollRequestView
 * Normalized view model for the shared player roll-request UI component.
 * Flow-specific state (event, tree, camp, etc.) maps into this shape via helpers.
 */

import { SKILL_DISPLAY_NAMES } from "./RollRequestMechanics.js";

/**
 * Normalize a raw `describeOutcome` / socket outcome payload into `{ text, img, items }`.
 * Accepts legacy string outcomes as well as rich `{ text|outcome, img, items }` objects.
 * @param {string|object|null|undefined} raw
 * @param {string} [fallbackText]
 * @returns {{ text: string, img: string, items: Array<{ name: string, img: string, qty: number, qtyLabel: string }> }}
 */
export function normalizeRollOutcome(raw, fallbackText = "") {
    if (raw == null) {
        return { text: fallbackText, img: "", items: [] };
    }
    if (typeof raw !== "object") {
        const text = String(raw || fallbackText);
        return { text, img: "", items: [] };
    }

    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    const items = [];
    for (const entry of rawItems) {
        if (!entry || typeof entry !== "object") continue;
        const name = String(entry.name ?? "").trim();
        if (!name) continue;
        const rawImg = String(entry.img ?? "").trim();
        const img = rawImg && !rawImg.includes("mystery-man") ? rawImg : "";
        const qty = Math.max(1, Number(entry.qty ?? entry.quantity ?? 1) || 1);
        const qtyLabel = entry.qtyLabel != null
            ? String(entry.qtyLabel).trim()
            : (qty > 1 ? `x${qty}` : "");
        items.push({ name, img, qty, qtyLabel });
    }

    const explicitText = String(raw.text ?? raw.outcome ?? "").trim();
    const derivedText = items.length
        ? items.map((item) => (item.qtyLabel ? `${item.name} ${item.qtyLabel}` : item.name)).join(", ")
        : "";
    const text = explicitText || derivedText || fallbackText;

    const explicitImg = String(raw.img ?? "").trim();
    const cleanExplicitImg = explicitImg && !explicitImg.includes("mystery-man") ? explicitImg : "";
    const img = cleanExplicitImg || (items.length === 1 ? items[0].img : "");

    return { text, img, items };
}

/**
 * @typedef {object} RollRequestParticipant
 * @property {string} id
 * @property {string} name
 * @property {string} [img]
 * @property {'normal'|'advantage'|'disadvantage'} rollMode
 * @property {boolean} rolled
 * @property {number|null} [total]
 * @property {boolean|null} [passed]
 * @property {boolean} isOwner
 * @property {boolean} canRoll
 */

/**
 * Build participant rows for every character challenged on this roll.
 * @param {string[]} participantIds
 * @param {object} [options]
 * @returns {RollRequestParticipant[]}
 */
export function buildRollParticipants(participantIds, options = {}) {
    const rollModes = options.rollModes ?? {};
    const resolvedRolls = options.resolvedRolls ?? [];
    const resolvedById = new Map(
        resolvedRolls.map((entry) => [entry.characterId ?? entry.id, entry])
    );
    const rolledLocal = options.rolledCharacters ?? new Set();

    return participantIds.map((id) => {
        const actor = game.actors.get(id);
        const resolved = resolvedById.get(id);
        const rolled = (rolledLocal.has?.(id) ?? rolledLocal.includes?.(id) ?? false) || !!resolved;
        const isOwner = actor?.isOwner ?? false;
        const rollMode = rollModes[id] ?? "normal";
        // A GM force override is resolved GM-side; the player never rolls or confirms.
        const forced = rollMode === "force-pass" || rollMode === "force-fail";

        return {
            id,
            name: actor?.name ?? resolved?.name ?? game.i18n.localize("ionrift-library.rollRequest.unknownActor"),
            img: actor?.img ?? "",
            rollMode,
            forced,
            rolled,
            total: resolved?.total ?? null,
            passed: resolved?.passed ?? null,
            isOwner,
            canRoll: isOwner && !rolled && !forced
        };
    });
}

/**
 * Default participant order for GM views and single-character rolls.
 * @param {RollRequestParticipant[]} participants
 * @returns {RollRequestParticipant[]}
 */
export function sortRollParticipants(participants = []) {
    return [...participants].sort((left, right) => {
        if (left.isOwner !== right.isOwner) return left.isOwner ? -1 : 1;
        if (left.canRoll !== right.canRoll) return left.canRoll ? -1 : 1;
        if (left.rolled !== right.rolled) return left.rolled ? 1 : -1;
        return (left.name ?? "").localeCompare(right.name ?? "");
    });
}

/**
 * Place the current player's character in the center with others split to each side.
 * @param {RollRequestParticipant[]} participants
 * @returns {RollRequestParticipant[]}
 */
export function layoutRollParticipants(participants = [], options = {}) {
    const { centerFocus = true, gmView = false } = options;
    if (gmView || !centerFocus) return sortRollParticipants(participants);

    const owner = participants.find((entry) => entry.isOwner);
    if (!owner) return sortRollParticipants(participants);

    const others = participants
        .filter((entry) => !entry.isOwner)
        .sort((left, right) => {
            if (left.rolled !== right.rolled) return left.rolled ? -1 : 1;
            return (left.name ?? "").localeCompare(right.name ?? "");
        });

    const splitAt = Math.ceil(others.length / 2);
    return [...others.slice(0, splitAt), owner, ...others.slice(splitAt)];
}

/**
 * Pick one actor to stand in for the player POV during GM preview.
 * Prefers a character owned by a non-GM user.
 * @param {Actor[]} candidates
 * @returns {Actor|null}
 */
export function findPreviewPlayerActor(candidates = []) {
    for (const actor of candidates) {
        const hasPlayerOwner = game.users?.some(
            (user) => !user.isGM && actor.testUserPermission?.(user, "OWNER")
        );
        if (hasPlayerOwner) return actor;
    }
    return candidates[0] ?? null;
}

/**
 * Scroll a focus-center roster so the current player's token sits in the middle.
 * @param {ParentNode|null} root
 */
export function centerRollRequestRoster(root) {
    const roster = root?.querySelector?.(".ionrift-roll-request__roster--focus-center");
    const focus = roster?.querySelector?.(".ionrift-roll-participant.is-yours");
    if (!roster || !focus) return;
    focus.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
}

/**
 * Build target line for the centered check module (matches event GM UI).
 * @param {object} [mechanical]
 * @returns {string}
 */
export function buildRollTargetLabel(mechanical = {}) {
    const scope = mechanical.targets === "all"
        ? game.i18n.localize("ionrift-library.rollRequest.targetAll")
        : game.i18n.localize("ionrift-library.rollRequest.targetWatch");
    const policy = mechanical.checkPolicy === "individual"
        ? game.i18n.localize("ionrift-library.rollRequest.policyIndividual")
        : game.i18n.localize("ionrift-library.rollRequest.policyGroup");
    return `${scope} · ${policy}`;
}

/**
 * Build a normalized roll-request context for templates and preview harnesses.
 * @param {object} [opts]
 * @returns {object}
 */
export function buildRollRequestContext(opts = {}) {
    const rawParticipants = opts.participants ?? opts.targets ?? [];
    const hasFocus = rawParticipants.some((entry) => entry.isOwner);
    const participants = layoutRollParticipants(rawParticipants, {
        centerFocus: hasFocus && !opts.gmView,
        gmView: opts.gmView ?? false
    });
    const actionTargets = opts.actionTargets ?? participants.filter((entry) => entry.canRoll);
    const isDone = (entry) => entry.rolled || entry.forced;
    const rolledCount = participants.filter(isDone).length;
    const totalCount = participants.length;
    const allRolled = totalCount > 0 && rolledCount === totalCount;
    const ownerEntry = participants.find((entry) => entry.isOwner);
    const ownerSettled = !!(ownerEntry?.forced && !ownerEntry.canRoll);

    // Acknowledge the player's own result on the DC badge once they have rolled (or
    // the GM forced their outcome). Only meaningful when a pass/fail is known.
    let ownerOutcome = null;
    let ownerTotal = null;
    if (ownerEntry && (ownerEntry.rolled || ownerEntry.forced)) {
        if (ownerEntry.rollMode === "force-pass") ownerOutcome = "pass";
        else if (ownerEntry.rollMode === "force-fail") ownerOutcome = "fail";
        else if (typeof ownerEntry.passed === "boolean") ownerOutcome = ownerEntry.passed ? "pass" : "fail";
        if (typeof ownerEntry.total === "number") ownerTotal = ownerEntry.total;
    }

    let state = opts.state ?? "pending";
    if (!opts.state) {
        if (allRolled) state = "submitted";
        else if (rolledCount > 0) state = "partial";
    }

    const showTitle = opts.showTitle !== false;
    const showRoster = opts.showRoster !== false;

    return {
        title: opts.title ?? game.i18n.localize("ionrift-library.rollRequest.defaultTitle"),
        showTitle,
        showRoster,
        skillKey: opts.skillKey ?? "sur",
        skillName: opts.skillName ?? game.i18n.localize("ionrift-library.rollRequest.skills.sur"),
        dc: opts.dc ?? 10,
        participants,
        actionTargets,
        targets: participants,
        state,
        results: opts.results ?? [],
        gmView: opts.gmView ?? false,
        flow: opts.flow ?? "event",
        meta: opts.meta ?? {},
        multiTarget: totalCount > 1,
        targetLabel: opts.targetLabel ?? "",
        checkContext: opts.checkContext ?? "",
        progressLabel: totalCount > 1
            ? game.i18n.format("ionrift-library.rollRequest.progressLabel", { rolled: rolledCount, total: totalCount })
            : "",
        rolledCount,
        totalCount,
        allRolled,
        ownerSettled,
        ownerOutcome,
        ownerTotal,
        tableLabel: opts.tableLabel ?? "",
        outcomeText: opts.outcomeText ?? "",
        ...(opts.outcomeImg ? { outcomeImg: opts.outcomeImg } : {}),
        ...(Array.isArray(opts.outcomeItems) && opts.outcomeItems.length ? { outcomeItems: opts.outcomeItems } : {}),
        showRollFace: Boolean(opts.tableLabel) && typeof ownerTotal === "number",
        rosterScroll: totalCount >= 6,
        rosterFocusCenter: hasFocus && !(opts.gmView ?? false),
        gmRollAction: opts.gmRollAction ?? "rollEventForPlayer",
        dcPulseActive: opts.dcPulseActive ?? (!(opts.gmView ?? false) && actionTargets.length > 0)
    };
}

/**
 * Map a player-side pending event roll into the shared component context.
 * @param {object|null} pendingEventRoll
 * @param {object|null} [triggeredEvent]
 * @returns {object|null}
 */
export function buildEventPlayerRollContext(pendingEventRoll, triggeredEvent = null) {
    if (!pendingEventRoll) return null;

    const targetIds = pendingEventRoll.targets ?? [];
    // Prefer the GM-resolved rolls; fall back to the roller's own locally stored
    // result so their DC badge can show pass/fail before the snapshot round-trips.
    const localResults = pendingEventRoll.rolledResults instanceof Map
        ? [...pendingEventRoll.rolledResults.entries()].map(([characterId, r]) => ({
            characterId,
            total: r?.total ?? null,
            passed: r?.passed ?? null
        }))
        : [];
    const resolvedRolls = (triggeredEvent?.resolvedRolls?.length)
        ? triggeredEvent.resolvedRolls
        : localResults;
    const participants = buildRollParticipants(targetIds, {
        rollModes: pendingEventRoll.rollModes ?? {},
        resolvedRolls,
        rolledCharacters: pendingEventRoll.rolledCharacters ?? new Set()
    });

    return buildRollRequestContext({
        title: pendingEventRoll.eventTitle ?? game.i18n.localize("ionrift-library.rollRequest.defaultTitle"),
        showTitle: false,
        showRoster: false,
        skillKey: pendingEventRoll.skill ?? "sur",
        skillName: pendingEventRoll.skillName ?? game.i18n.localize("ionrift-library.rollRequest.skills.sur"),
        dc: pendingEventRoll.dc ?? 10,
        participants,
        flow: "event",
        meta: { eventIndex: pendingEventRoll.eventIndex },
        targetLabel: pendingEventRoll.targetLabel ?? ""
    });
}

/**
 * Map a GM-side awaiting event roll into the shared component context.
 * @param {object} event
 * @param {number} eventIndex
 * @returns {object|null}
 */
export function buildEventGmRollContext(event, eventIndex) {
    if (!event?.awaitingRolls) return null;

    const targetIds = event.targets?.length
        ? event.targets
        : [
            ...(event.pendingRolls ?? []),
            ...(event.resolvedRolls ?? []).map((entry) => entry.characterId)
        ];

    const uniqueIds = [...new Set(targetIds.filter(Boolean))];
    const participants = buildRollParticipants(uniqueIds, {
        rollModes: event.rollModes ?? {},
        resolvedRolls: event.resolvedRolls ?? [],
        rolledCharacters: new Set((event.resolvedRolls ?? []).map((entry) => entry.characterId))
    });

    const skillKey = event.mechanical?.skill ?? "sur";

    return buildRollRequestContext({
        title: event.title ?? event.name ?? game.i18n.localize("ionrift-library.rollRequest.defaultTitle"),
        showTitle: false,
        showRoster: false,
        skillKey,
        skillName: event.skillName ?? skillKey.toUpperCase(),
        dc: event.mechanical?.dc ?? 10,
        participants,
        gmView: true,
        flow: "event",
        meta: { eventIndex },
        targetLabel: buildRollTargetLabel(event.mechanical),
        checkContext: event.checkContext ?? "",
        results: (event.resolvedRolls ?? []).map((entry) => ({
            name: entry.name,
            total: entry.total,
            passed: entry.passed
        })),
        gmRollAction: "rollEventForPlayer"
    });
}

function mapRolledResults(rolledResults) {
    if (!rolledResults) return [];
    if (rolledResults instanceof Map) {
        return [...rolledResults.entries()].map(([characterId, result]) => ({
            characterId,
            total: result?.total ?? null,
            passed: result?.passed ?? null
        }));
    }
    return rolledResults;
}

/**
 * Map a player-side pending decision tree roll into the shared component context.
 * @param {object|null} pendingTreeRoll
 * @returns {object|null}
 */
export function buildTreePlayerRollContext(pendingTreeRoll) {
    if (!pendingTreeRoll) return null;

    const targetIds = pendingTreeRoll.targets?.length
        ? pendingTreeRoll.targets
        : [...new Set([
            ...(pendingTreeRoll.ownedTargets?.map((entry) => entry.id) ?? []),
            ...mapRolledResults(pendingTreeRoll.rolledResults).map((entry) => entry.characterId)
        ])];

    const participants = buildRollParticipants(targetIds, {
        rollModes: pendingTreeRoll.rollModes ?? {},
        resolvedRolls: mapRolledResults(pendingTreeRoll.rolledResults),
        rolledCharacters: pendingTreeRoll.rolledCharacters ?? new Set()
    });

    return buildRollRequestContext({
        title: pendingTreeRoll.eventName ?? game.i18n.localize("ionrift-library.rollRequest.decisionCheck"),
        showTitle: false,
        showRoster: false,
        skillKey: pendingTreeRoll.skills?.[0] ?? "sur",
        skillName: pendingTreeRoll.skillName ?? game.i18n.localize("ionrift-library.rollRequest.defaultSkill"),
        dc: pendingTreeRoll.dc ?? 12,
        participants,
        flow: "tree",
        meta: { choiceId: pendingTreeRoll.choiceId ?? null },
        targetLabel: pendingTreeRoll.skills?.length > 1
            ? game.i18n.localize("ionrift-library.rollRequest.bestOfSkillCheck")
            : ""
    });
}

/**
 * Map one pending camp activity roll into the shared component context.
 * @param {object|null} activity
 * @param {Set<string>} [rolledCharacters]
 * @returns {object|null}
 */
export function buildCampActivityRollContext(activity, rolledCharacters = new Set()) {
    if (!activity) return null;

    const actor = game.actors.get(activity.characterId);
    if (!actor?.isOwner) return null;

    const rolled = rolledCharacters.has?.(activity.characterId)
        ?? rolledCharacters.includes?.(activity.characterId)
        ?? false;
    const resolved = activity.status === "pass" || activity.status === "fail";

    const participants = [{
        id: activity.characterId,
        name: actor.name,
        img: actor.img ?? "",
        rollMode: "normal",
        rolled: rolled || resolved,
        total: activity.total ?? null,
        passed: activity.total != null && activity.dc != null ? activity.total >= activity.dc : null,
        isOwner: true,
        canRoll: !rolled && !resolved
    }];

    return buildRollRequestContext({
        title: activity.activityName ?? game.i18n.localize("ionrift-library.rollRequest.campActivity"),
        skillKey: activity.skill ?? "sur",
        skillName: activity.skillName ?? game.i18n.localize("ionrift-library.rollRequest.skills.sur"),
        dc: activity.dc ?? 10,
        participants,
        flow: "camp",
        meta: {
            activityId: activity.activityId,
            characterId: activity.characterId
        }
    });
}

/**
 * Map one pending travel activity roll into the shared component context.
 * @param {object|null} activity
 * @param {Set<string>} [rolledCharacters]
 * @returns {object|null}
 */
export function buildTravelActivityRollContext(activity, rolledCharacters = new Set()) {
    if (!activity?.isOwner) return null;

    const actor = game.actors.get(activity.actorId);
    if (!actor) return null;

    const rolled = rolledCharacters.has?.(activity.actorId)
        ?? rolledCharacters.includes?.(activity.actorId)
        ?? activity.rolled
        ?? false;

    const participants = [{
        id: activity.actorId,
        name: actor.name,
        img: actor.img ?? "",
        rollMode: "normal",
        rolled,
        total: null,
        passed: null,
        isOwner: true,
        canRoll: !rolled
    }];

    const scoutNoDc = activity.activity === "scout" && !activity.dc;

    return buildRollRequestContext({
        title: game.i18n.format("ionrift-library.rollRequest.travelDayTitle", {
            activity: activity.activityLabel ?? activity.activity ?? game.i18n.localize("ionrift-library.rollRequest.travelDefault"),
            day: activity.day ?? 1
        }),
        skillKey: activity.skill ?? "sur",
        skillName: activity.skillName ?? game.i18n.localize("ionrift-library.rollRequest.skills.sur"),
        dc: activity.dc ?? 0,
        participants,
        flow: "travel",
        meta: {
            actorId: activity.actorId,
            day: activity.day ?? 1,
            activity: activity.activity ?? null,
            noDc: scoutNoDc
        },
        targetLabel: scoutNoDc ? game.i18n.localize("ionrift-library.rollRequest.scoutingNoDc") : ""
    });
}

/**
 * Map a copy-spell Arcana prompt into the shared component context.
 * @param {object|null} prompt
 * @returns {object|null}
 */
export function buildCopySpellRollContext(prompt) {
    if (!prompt) return null;

    const actor = game.actors.get(prompt.actorId);
    if (!actor?.isOwner) return null;

    const participants = [{
        id: prompt.actorId,
        name: actor.name,
        img: actor.img ?? "",
        rollMode: "normal",
        rolled: false,
        total: null,
        passed: null,
        isOwner: true,
        canRoll: true
    }];

    return buildRollRequestContext({
        title: game.i18n.localize("ionrift-library.rollRequest.copySpell"),
        skillKey: "arc",
        skillName: game.i18n.localize("ionrift-library.rollRequest.skills.arc"),
        dc: prompt.dc ?? 10,
        participants,
        flow: "copySpell",
        meta: { actorId: prompt.actorId },
        targetLabel: game.i18n.format("ionrift-library.rollRequest.copySpellTargetLabel", {
            level: prompt.spellLevel,
            cost: prompt.cost,
            remaining: prompt.remainingGold
        })
    });
}

/**
 * Build roll-request context for the library standalone player prompt overlay.
 * @param {object} payload
 * @returns {object}
 */
export function buildPromptRollContext(payload = {}) {
    const actor = payload.actor;
    if (!actor) {
        return buildRollRequestContext({
            title: payload.title ?? game.i18n.localize("ionrift-library.rollRequest.rollRequestTitle")
        });
    }

    const type = payload.type ?? "skill";
    const key = payload.key ?? "wis";
    const keyLabel = payload.skillName ?? SKILL_DISPLAY_NAMES[key] ?? String(key).toUpperCase();
    let skillName = keyLabel;
    if (type === "save") {
        skillName = game.i18n.format("ionrift-library.rollRequest.savingThrowLabel", { ability: keyLabel });
    } else if (type === "ability") {
        skillName = game.i18n.format("ionrift-library.rollRequest.abilityCheckLabel", { ability: keyLabel });
    } else if (type === "formula") {
        skillName = payload.formula ?? game.i18n.localize("ionrift-library.rollRequest.rollLabel");
    }

    const rolled = !!payload.rolled;
    const total = payload.total;
    const passed = payload.passed;
    const isFormula = type === "formula";

    const participants = [{
        id: actor.id,
        name: actor.name,
        img: actor.img ?? "",
        rollMode: payload.rollMode ?? "normal",
        rolled,
        total: rolled && typeof total === "number" ? total : null,
        passed: rolled && typeof passed === "boolean" ? passed : null,
        isOwner: true,
        canRoll: !rolled
    }];

    return buildRollRequestContext({
        title: payload.title ?? skillName,
        showTitle: true,
        showRoster: false,
        skillKey: key,
        skillName,
        dc: isFormula ? null : (payload.dc ?? 10),
        meta: isFormula ? { noDc: true } : {},
        participants,
        flow: payload.flow ?? "library",
        tableLabel: payload.tableLabel ?? "",
        outcomeText: payload.outcomeText ?? "",
        outcomeImg: payload.outcomeImg ?? "",
        outcomeItems: Array.isArray(payload.outcomeItems) ? payload.outcomeItems : [],
        targetLabel: payload.flavor ?? "",
        state: rolled ? "submitted" : "pending",
        dcPulseActive: !isFormula
    });
}

/** Preview harness variant ids. */
export const ROLL_REQUEST_PREVIEW_VARIANTS = [
    { id: "pending-single", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.pendingSingle"); } },
    { id: "pending-multi", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.pendingMulti"); } },
    { id: "party-partial", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.partyPartial"); } },
    { id: "pending-advantage", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.pendingAdvantage"); } },
    { id: "pending-disadvantage", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.pendingDisadvantage"); } },
    { id: "submitted", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.submitted"); } },
    { id: "resolved-pass", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.resolvedPass"); } },
    { id: "resolved-fail", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.resolvedFail"); } },
    { id: "gm-pending", get label() { return game.i18n.localize("ionrift-library.rollRequest.previewVariants.gmPending"); } }
];

const MOCK_PARTY = [
    { id: "a1", name: "Aldric" },
    { id: "a2", name: "Bruna" },
    { id: "a3", name: "Cade" },
    { id: "a4", name: "Dara" },
    { id: "a5", name: "Elowen" }
];

/**
 * Build mock roll-request contexts for the DevTools preview harness.
 * @param {string} variantId
 * @returns {object}
 */
export function buildMockRollRequestContext(variantId = "pending-single") {
    const gmCheckContext = "Perception check. High roll means the watcher caught it early and scared it off before it got much. Low roll means it had all night.";
    const base = {
        title: "Night Watch Check",
        skillKey: "prc",
        skillName: "Perception",
        dc: 12,
        flow: "preview",
        meta: { eventIndex: 0 },
        targetLabel: "Watch only · Group Check (averaged)"
    };

    switch (variantId) {
        case "pending-multi":
            return buildRollRequestContext({
                ...base,
                participants: [
                    { id: "a1", name: "Aldric", rollMode: "normal", rolled: false, isOwner: true, canRoll: true },
                    { id: "a2", name: "Bruna", rollMode: "normal", rolled: false, isOwner: false, canRoll: false }
                ]
            });
        case "party-partial":
            return buildRollRequestContext({
                ...base,
                participants: MOCK_PARTY.map((member, index) => ({
                    id: member.id,
                    name: member.name,
                    rollMode: index === 1 ? "advantage" : "normal",
                    rolled: index < 2,
                    total: index < 2 ? 14 + index : null,
                    passed: index < 2 ? true : null,
                    isOwner: index === 2,
                    canRoll: index === 2
                }))
            });
        case "pending-advantage":
            return buildRollRequestContext({
                ...base,
                participants: [{ id: "a1", name: "Aldric", rollMode: "advantage", rolled: false, isOwner: true, canRoll: true }]
            });
        case "pending-disadvantage":
            return buildRollRequestContext({
                ...base,
                participants: [{ id: "a1", name: "Aldric", rollMode: "disadvantage", rolled: false, isOwner: true, canRoll: true }]
            });
        case "submitted":
            return buildRollRequestContext({
                ...base,
                state: "submitted",
                participants: [{ id: "a1", name: "Aldric", rollMode: "normal", rolled: true, isOwner: true, canRoll: false }]
            });
        case "resolved-pass":
            return buildRollRequestContext({
                ...base,
                state: "resolved",
                participants: [{ id: "a1", name: "Aldric", rollMode: "normal", rolled: true, total: 17, passed: true, isOwner: true, canRoll: false }],
                results: [{ name: "Aldric", total: 17, passed: true }]
            });
        case "resolved-fail":
            return buildRollRequestContext({
                ...base,
                state: "resolved",
                participants: [{ id: "a1", name: "Aldric", rollMode: "normal", rolled: true, total: 8, passed: false, isOwner: true, canRoll: false }],
                results: [{ name: "Aldric", total: 8, passed: false }]
            });
        case "gm-pending":
            return buildRollRequestContext({
                ...base,
                gmView: true,
                checkContext: gmCheckContext,
                participants: MOCK_PARTY.map((member, index) => ({
                    id: member.id,
                    name: member.name,
                    rollMode: index === 1 ? "advantage" : "normal",
                    rolled: index < 2,
                    total: index < 2 ? 15 - index : null,
                    passed: index < 2 ? true : null,
                    isOwner: false,
                    canRoll: false
                })),
                results: MOCK_PARTY.slice(0, 2).map((member, index) => ({
                    name: member.name,
                    total: 15 - index,
                    passed: true
                })),
                meta: { eventIndex: 0 }
            });
        case "pending-single":
        default:
            return buildRollRequestContext({
                ...base,
                participants: [{ id: "a1", name: "Aldric", rollMode: "normal", rolled: false, isOwner: true, canRoll: true }]
            });
    }
}
