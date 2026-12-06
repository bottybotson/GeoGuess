<template>
    <section class="event-game-creation" :aria-label="eventText('creation.label')">
        <h2>{{ eventText('creation.title') }}</h2>
        <p>{{ eventText('creation.help') }}</p>
        <button v-if="!pending" type="button" :disabled="busy || !hostUid" @click="begin">
            {{ result ? eventText('creation.another') : eventText('creation.create') }}
        </button>
        <button v-else-if="pending && !result" type="button" :disabled="busy || !hostUid" @click="checkAgain">
            {{ busy ? eventText('creation.checking') : eventText('creation.checkAgain') }}
        </button>
        <p v-if="pending && !busy && !error" role="status">{{ eventText('creation.pending') }}</p>
        <p v-if="busy" role="status" aria-live="polite">{{ waitingMessage }}</p>
        <p v-if="error" role="alert" class="event-game-creation__error">{{ eventText(error) }}</p>
        <div v-if="result" class="event-game-creation__result" role="status">
            <p>{{ result.status === 'created' ? eventText('creation.created') : eventText('creation.alreadyCreated') }}</p>
            <a class="event-game-creation__open" :href="result.links.host">{{ eventText('creation.open') }}</a>
            <ul :aria-label="eventText('creation.links')">
                <li><a :href="result.links.host">{{ eventText('creation.hostPage') }}</a></li>
                <li><a :href="result.links.join">{{ eventText('creation.joinPage') }}</a></li>
                <li><a :href="result.links.presenter">{{ eventText('creation.presenterPage') }}</a></li>
            </ul>
        </div>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import {
    absoluteCreationLinks, clearPendingCreation, createGameFromHost, GameCreationError,
    newRequestId, readPendingCreation, writePendingCreation,
} from '@/event/game-creation';

export default {
    name: 'EventGameCreation',
    mixins: [eventLanguage],
    props: {
        sourceEventId: { type: String, required: true },
        hostUid: { type: String, default: '' },
        hostClient: { type: Object, required: true },
        createRequest: { type: Function, default: createGameFromHost },
    },
    data: () => ({ pending: null, result: null, busy: false, error: '', generation: 0, destroyed: false }),
    computed: { waitingMessage() { return this.eventText('creation.waiting'); } },
    watch: {
        sourceEventId() { this.resetForIdentityChange(); },
        hostUid() { this.resetForIdentityChange(); },
        hostClient() { this.resetForIdentityChange(); },
    },
    mounted() { this.loadPending(); },
    beforeDestroy() { this.destroyed = true; this.generation += 1; },
    methods: {
        current(generation, uid, source, client) {
            return !this.destroyed && this.generation === generation && this.hostUid === uid &&
                this.sourceEventId === source && this.hostClient === client;
        },
        resetForIdentityChange() {
            this.generation += 1;
            this.pending = null;
            this.result = null;
            this.busy = false;
            this.error = '';
            this.loadPending();
        },
        loadPending() {
            try { this.pending = this.hostUid ? readPendingCreation(window.sessionStorage, this.hostUid, this.sourceEventId) : null; }
            catch (error) { this.pending = null; }
        },
        async begin() {
            if (this.busy || this.pending || !this.hostUid) return;
            let attempt;
            try {
                attempt = { hostUid: this.hostUid, sourceEventId: this.sourceEventId, requestId: newRequestId() };
                writePendingCreation(window.sessionStorage, attempt);
            } catch (error) {
                this.error = error instanceof GameCreationError ? `creationError.${error.code}` :
                    'creation.storageError';
                return;
            }
            this.pending = attempt;
            this.result = null;
            this.error = '';
            await this.send(attempt);
        },
        async checkAgain() {
            if (!this.busy && this.pending && this.hostUid === this.pending.hostUid && this.sourceEventId === this.pending.sourceEventId) {
                await this.send(this.pending);
            }
        },
        async send(attempt) {
            if (this.busy || !attempt || attempt.hostUid !== this.hostUid || attempt.sourceEventId !== this.sourceEventId) return;
            const generation = this.generation, uid = this.hostUid, source = this.sourceEventId, client = this.hostClient;
            this.busy = true;
            this.error = '';
            try {
                const token = await client.getIdToken(uid);
                if (!this.current(generation, uid, source, client)) return;
                const value = await this.createRequest({ sourceEventId: source, requestId: attempt.requestId, token });
                if (!this.current(generation, uid, source, client) || this.pending !== attempt) return;
                this.result = { status: value.status, eventId: value.eventId, links: absoluteCreationLinks(value.links) };
                try { clearPendingCreation(window.sessionStorage, attempt); } catch (error) { /* storage may become unavailable after confirmation */ }
                this.pending = null;
            } catch (error) {
                if (!this.current(generation, uid, source, client)) return;
                if (error instanceof GameCreationError) this.error = `creationError.${error.code}`;
                else if (error && error.code === 'host-identity-changed') this.error = 'creation.hostChanged';
                else this.error = 'creation.unconfirmed';
            } finally {
                if (this.current(generation, uid, source, client)) this.busy = false;
            }
        },
    },
};
</script>

<style scoped>
.event-game-creation { margin-top: 2rem; padding: 1rem; border: 2px solid #52677a; border-radius: 0.4rem; }
.event-game-creation button, .event-game-creation__open { display: inline-block; box-sizing: border-box; min-height: 3rem; padding: 0.65rem 1rem; font: inherit; }
.event-game-creation a { overflow-wrap: anywhere; }
.event-game-creation__error { color: #8b1e1e; }
</style>
