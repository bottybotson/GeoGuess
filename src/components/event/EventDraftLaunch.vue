<template>
    <section v-if="seed || pending || result || error" class="draft-launch" aria-labelledby="draft-launch-title">
        <h2 id="draft-launch-title">{{ eventText('setup.launchHeading') }}</h2>
        <p>{{ eventText(launchEnabled ? 'setup.launchHelp' : 'setup.launchDisabled') }}</p>
        <button v-if="launchEnabled && pending" type="button" :disabled="busy" @click="send(pending)">
            {{ eventText(busy ? 'creation.checking' : 'creation.checkAgain') }}
        </button>
        <button v-else-if="launchEnabled && seed" type="button" :disabled="busy" @click="begin">{{ eventText('setup.launch') }}</button>
        <p v-if="busy" role="status">{{ eventText('creation.waiting') }}</p>
        <p v-else-if="pending" role="status">{{ eventText('setup.pendingDraft', { title: pending.seed.public.title }) }}</p>
        <p v-if="error" role="alert">{{ eventText(error) }}</p>
        <div v-if="result" role="status">
            <p>{{ eventText('setup.launchedDraft') }}</p>
            <ul :aria-label="eventText('creation.links')">
                <li><a :href="result.host">{{ eventText('creation.hostPage') }}</a></li>
                <li><a :href="result.join">{{ eventText('creation.joinPage') }}</a></li>
                <li><a :href="result.presenter">{{ eventText('creation.presenterPage') }}</a></li>
            </ul>
        </div>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import { absoluteCreationLinks, createGameFromDraft, GameCreationError, newRequestId } from '@/event/game-creation';

export default {
    name: 'EventDraftLaunch',
    mixins: [eventLanguage],
    props: {
        seed: { type: Object, default: null },
        hostUid: { type: String, required: true },
        hostClient: { type: Object, required: true },
        createRequest: { type: Function, default: createGameFromDraft },
    },
    data: () => ({ busy: false, pending: null, result: null, error: '' }),
    computed: {
        launchEnabled() { return process.env.VUE_APP_DRAFT_LAUNCH_ENABLED !== 'false'; },
        storageKey() { return `geoguess:draft-launch:v1:${encodeURIComponent(this.hostUid)}`; },
    },
    mounted() {
        try {
            const eventId = window.sessionStorage.getItem(`${this.storageKey}:last-event`);
            if (/^game_[a-f0-9]{64}$/.test(eventId || '')) {
                this.result = absoluteCreationLinks({
                    host: `/event/${eventId}/host`,
                    join: `/event/${eventId}/join`,
                    presenter: `/event/${eventId}/present`,
                });
            }
            const attempt = JSON.parse(window.sessionStorage.getItem(this.storageKey) || 'null');
            if (attempt?.seed?.hostUid === this.hostUid && attempt.seed.public?.formatVersion === 2 &&
                /^[a-f0-9]{32}$/.test(attempt.requestId)) this.pending = attempt;
        } catch (error) {
            this.error = 'creation.storageError';
        }
    },
    methods: {
        begin() {
            if (!this.launchEnabled || this.busy || this.pending || this.seed?.hostUid !== this.hostUid) return;
            try {
                const attempt = { requestId: newRequestId(), seed: JSON.parse(JSON.stringify(this.seed)) };
                window.sessionStorage.setItem(this.storageKey, JSON.stringify(attempt));
                this.pending = attempt;
                this.result = null;
                this.send(attempt);
            } catch (error) {
                this.error = error instanceof GameCreationError ? `creationError.${error.code}` : 'creation.storageError';
            }
        },
        clearPending() {
            try { window.sessionStorage.removeItem(this.storageKey); } catch (error) { /* May recover the same result on return. */ }
            this.pending = null;
        },
        async send(attempt) {
            if (!this.launchEnabled || this.busy || this.pending !== attempt || attempt.seed.hostUid !== this.hostUid) return;
            const uid = this.hostUid;
            const current = () => !this._isDestroyed && !this._isBeingDestroyed && this.hostUid === uid && this.pending === attempt;
            this.error = '';
            this.busy = true;
            try {
                const token = await this.hostClient.getIdToken(uid);
                if (!current()) return;
                const value = await this.createRequest({ ...attempt, token });
                if (!current()) return;
                this.result = absoluteCreationLinks(value.links);
                try {
                    window.sessionStorage.setItem(`${this.storageKey}:last-event`, value.eventId);
                } catch (error) { /* Confirmed links are still visible in this view. */ }
                this.clearPending();
            } catch (error) {
                if (!current()) return;
                if (error instanceof GameCreationError) {
                    this.error = `creationError.${error.code}`;
                    if (['invalid-draft', 'organizer-required', 'payload-too-large', 'request-conflict'].includes(error.code)) this.clearPending();
                } else {
                    this.error = error?.code === 'host-identity-changed' ? 'creation.hostChanged' : 'creation.unconfirmed';
                }
            } finally {
                if (!this._isDestroyed && !this._isBeingDestroyed && this.hostUid === uid) this.busy = false;
            }
        },
    },
};
</script>

<style scoped>
.draft-launch { margin-top: 1rem; padding: 1rem; border: 1px solid #52677a; }
.draft-launch button { min-height: 3rem; padding: 0.5rem 1rem; font: inherit; }
.draft-launch a { display: inline-block; min-height: 2.75rem; padding: 0.5rem; }
</style>
