import { buildOrderedEvent, confirmationKey } from './orderedSetup';

const keyFor = hostUid => `geoguess:lobby-drafts:v1:${encodeURIComponent(hostUid)}`;
const hasDraftId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);

export function rowsFromEvent(event) {
    const rounds = event?.private?.rounds;
    const count = event?.public?.roundCount;
    if (!rounds || !Number.isInteger(count) || count < 1 || count > 20) return [];
    return Array.from({ length: count }, (_, index) => {
        const round = rounds[`r${String(index + 1).padStart(2, '0')}`];
        if (!round?.answer) return null;
        const row = {
            panoramaId: round.panoramaId,
            heading: String(round.heading),
            pitch: String(round.pitch),
            answerLat: String(round.answer.lat),
            answerLng: String(round.answer.lng),
            difficulty: String(round.difficulty),
            revealImages: round.revealImages || [],
        };
        return { ...row, confirmation: confirmationKey(row) };
    });
}

export function readLobbyDrafts(storage, hostUid) {
    const records = JSON.parse(storage.getItem(keyFor(hostUid)) ?? '[]');
    if (!Array.isArray(records)) throw new Error('invalid-lobby-drafts');
    return records.filter(record => record && hasDraftId(record.id) && record.event?.hostUid === hostUid)
        .map(({ id, event }) => {
            const rows = rowsFromEvent(event);
            return { id, event: buildOrderedEvent({ hostUid, title: event.public?.title }, rows) };
        }).filter(record => record.event);
}

export function saveLobbyDraft(storage, hostUid, record) {
    const records = readLobbyDrafts(storage, hostUid);
    const index = records.findIndex(draft => draft.id === record.id);
    if (index === -1) records.push(record);
    else records[index] = record;
    storage.setItem(keyFor(hostUid), JSON.stringify(records));
    return records;
}

export function deleteLobbyDraft(storage, hostUid, id) {
    const records = readLobbyDrafts(storage, hostUid).filter(record => record.id !== id);
    storage.setItem(keyFor(hostUid), JSON.stringify(records));
    return records;
}
