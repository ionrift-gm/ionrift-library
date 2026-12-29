/**
 * game.ionrift.library.conditions
 *
 * One embedded document per (actor, scope, sourceId, key). The caller supplies
 * native document data and a variant identifying its mechanics. An equal
 * variant refreshes its deadline; a weaker variant cannot replace a stronger
 * one. No actor-wide status toggles or second copy of state on the actor.
 *
 * The caller owns hook registration, audience, rules and reconciliation.
 * Only the primary GM writes. Reads also work on player clients.
 */
const NS = "ionrift-library";
const pending = new WeakMap();
const metadata = doc => doc?.flags?.[NS]?.condition;

function assertPrimary() {
    const { user, users } = globalThis.game ?? {};
    const gm = users?.activeGM;
    if (!user?.isGM || (gm && !(gm.isSelf ?? (gm.id && gm.id === user.id)))) {
        throw new Error("Only the primary GM can change managed conditions.");
    }
}

function serialize(actor, task) {
    assertPrimary();
    const previous = pending.get(actor) ?? Promise.resolve();
    const run = previous.catch(() => {}).then(() => {
        assertPrimary();
        return task();
    });
    pending.set(actor, run);
    return run.finally(() => {
        if (pending.get(actor) === run) pending.delete(actor);
    });
}

function find(actor, { scope, sourceId, key }) {
    if (!scope) throw new TypeError("A condition scope is required.");
    const matches = [];
    for (const [documentName, collection] of [["ActiveEffect", actor?.effects], ["Item", actor?.items]]) {
        for (const document of collection ?? []) {
            const record = metadata(document);
            if (record?.scope !== scope || (sourceId != null && record.sourceId !== sourceId)
                || (key != null && record.key !== key)) continue;
            if (documentName === "Item" && !["condition", "effect"].includes(document.type)) continue;
            matches.push({ document, documentName, record });
        }
    }
    return matches;
}

async function remove(actor, entries) {
    const removed = [];
    for (const documentName of ["ActiveEffect", "Item"]) {
        const ids = entries.filter(entry => entry.documentName === documentName).map(entry => entry.document.id);
        if (!ids.length) continue;
        const deleted = await actor.deleteEmbeddedDocuments(documentName, ids);
        for (const doc of deleted) removed.push(doc.id);
    }
    return entries.filter(entry => removed.includes(entry.document.id));
}

/** The predicate runs inside the write queue so a stale expiry cannot remove a refresh. */
function clear(actor, selector, predicate = () => true) {
    return serialize(actor, () => remove(actor, find(actor, selector).filter(entry => predicate(entry.record))));
}

function apply(actor, spec) {
    const { scope, sourceId, key, variant, rank = 0, expires = null, documentName, data } = spec;
    if (!scope || !sourceId || !key || !variant || !data || !["ActiveEffect", "Item"].includes(documentName)
        || (documentName === "Item" && !["condition", "effect"].includes(data.type))) {
        throw new TypeError("Invalid managed condition specification.");
    }
    return serialize(actor, async () => {
        const matches = find(actor, spec).sort((left, right) => right.record.rank - left.record.rank);
        const [existing, ...duplicates] = matches;
        if (existing && existing.record.rank > rank) {
            await remove(actor, duplicates);
            return { ...existing, outcome: "retained" };
        }
        const record = { scope, sourceId, key, variant, rank, expires };
        // Foundry merges nested flag updates. Recreate when the clock changes
        // so a world-time deadline cannot survive a switch to combat turns.
        const clock = deadline => deadline?.combatId ? "combat" : deadline ? "time" : "persistent";
        if (existing?.record.variant === variant && existing.documentName === documentName
            && clock(existing.record.expires) === clock(expires)) {
            if (JSON.stringify(existing.record) !== JSON.stringify(record)) {
                await existing.document.update({ [`flags.${NS}.condition`]: record });
            }
            await remove(actor, duplicates);
            return { ...existing, record, outcome: "refreshed" };
        }
        // A native template can have a fixed id. Never claim the system's
        // canonical status or mutate the object shared by its other users.
        const payload = structuredClone(data);
        delete payload._id;
        payload.flags ??= {};
        payload.flags[NS] = { ...payload.flags[NS], condition: record };
        const [document] = await actor.createEmbeddedDocuments(documentName, [payload], { keepId: false });
        if (!document || !metadata(document)) throw new Error("Condition creation was cancelled.");
        await remove(actor, matches);
        return { document, documentName, record, outcome: existing ? "replaced" : "applied" };
    });
}

/** A hit before the bearer acts expires this round. A hit during or after waits until next round. */
function nextTurnEnd(actor, combat = globalThis.game?.combat) {
    const index = combat?.turns?.findIndex(turn => turn.actor === actor || (actor.uuid && turn.actor?.uuid === actor.uuid));
    if (!combat?.started || !combat.id || !(index >= 0) || combat.turn == null) {
        const now = globalThis.game?.time?.worldTime;
        if (!Number.isFinite(now)) throw new Error("Cannot determine a condition deadline.");
        return { worldTime: now + (Number(globalThis.CONFIG?.time?.roundTime) || 6) };
    }
    return {
        combatId: combat.id,
        combatantId: combat.turns[index].id,
        round: combat.round + (index <= combat.turn ? 1 : 0)
    };
}

/** Pass the originating combat, or null if it has ended or no longer exists. */
function expired(expires, combat, worldTime = globalThis.game?.time?.worldTime) {
    if (!expires) return false;
    if (expires.worldTime != null) return worldTime >= expires.worldTime;
    if (!combat) return true;
    if (combat.id !== expires.combatId) return false;
    const index = combat.turns.findIndex(turn => turn.id === expires.combatantId);
    return !combat.started || index < 0 || combat.round > expires.round
        || (combat.round === expires.round && combat.turn > index);
}

export const ManagedConditions = Object.freeze({ find, apply, clear, nextTurnEnd, expired });
