export function validGuess(value) {
    return !!value && Number.isFinite(value.lat) && value.lat >= -90 && value.lat <= 90 &&
        Number.isFinite(value.lng) && value.lng >= -180 && value.lng <= 180;
}

export function ownGuessDraft(eventId, uid, roundId) {
    if (!eventId || !uid || !roundId) return null;
    const key = 'geoguess:guess-draft:' + JSON.stringify([eventId, uid]);
    const read = () => {
        const draft = JSON.parse(window.sessionStorage.getItem(key));
        return draft && draft.roundId === roundId && validGuess(draft.guess) ? draft.guess : null;
    };
    return {
        restore() {
            try { return read(); } catch { return null; }
        },
        save(guess) {
            try { window.sessionStorage.setItem(key, JSON.stringify({ roundId, guess })); }
            catch { /* The in-memory selection still works with browser storage disabled. */ }
        },
        clear() {
            try { if (read()) window.sessionStorage.removeItem(key); }
            catch { /* Storage is optional. */ }
        },
    };
}
