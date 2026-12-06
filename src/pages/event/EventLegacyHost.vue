<template>
    <main class="event-host">
        <h1>{{ eventText('host.heading') }}</h1>

        <form v-if="!authenticated" class="event-host__sign-in" @submit.prevent="signIn">
            <label for="event-host-email">{{ eventText('host.email') }}</label>
            <input id="event-host-email" v-model="email" type="email" autocomplete="username" required>
            <label for="event-host-password">{{ eventText('host.password') }}</label>
            <input id="event-host-password" v-model="password" type="password" autocomplete="current-password" required>
            <button type="submit" :disabled="busy || authError || authUid === undefined || !readyToSignIn">{{ busy ? eventText('host.pleaseWait') : eventText('host.signIn') }}</button>
        </form>

        <p v-if="message" class="event-host__message" role="status" aria-live="polite">{{ eventText(message) }}</p>
        <p v-if="error" class="event-host__error" role="alert">{{ eventText(error) }}</p>
        <button v-if="authError || ((error || timingError) && authenticated)" type="button" :disabled="busy" @click="reconnect">{{ eventText('common.reconnect') }}</button>

        <section v-if="authenticated && authorized" class="event-host__session" :aria-label="eventText('host.controls')">
            <button type="button" :disabled="busy" @click="signOut">{{ eventText('host.signOut') }}</button>
            <template v-if="authorized">
                <section v-if="phase === 'guessing'" class="event-host__timing" :aria-label="eventText('host.roundTiming')">
                    <EventRoundTimer :timing="timing" :now-ms="nowMs" :connected="timingConnected" />
                    <EventTimingControls
                        :timing="timing" :now-ms="nowMs" :connected="timingConnected"
                        :busy="busy" :error="timingError" :retry-available="pendingDeadlineMs !== null"
                        @request-duration="requestDuration" @retry="retryTiming"
                    />
                </section>
                <h2>{{ title || eventText('common.eventTitle') }}</h2>
                <p>{{ phaseMessage }}</p>
                <p>{{ eventCount('common.lobbyCount', guestCount) }}</p>
                <ul v-if="participants.length" :aria-label="eventText('common.guests')">
                    <li v-for="participant in participants" :key="participant.id">{{ participant.nickname }}</li>
                </ul>

                <button v-if="phase === 'lobby'" type="button" :disabled="busy || guestCount < 1" @click="runCommand('start')">
                    {{ eventText('host.startGame') }}
                </button>
                <button v-if="phase === 'guessing'" type="button" :disabled="busy" @click="runCommand('close')">
                    {{ eventText('host.closeGuessing') }}
                </button>
                <button v-if="phase === 'closed'" type="button" :disabled="busy" @click="runCommand('reveal')">
                    {{ eventText('host.revealResults') }}
                </button>
                <EventRoundResults v-if="phase === 'reveal' && reveal" :reveal="reveal" />
                <EventGameCreation :source-event-id="eventId" :host-uid="authUid || ''" :host-client="hostClient" />
            </template>
        </section>
    </main>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import EventRoundResults from '@/components/event/EventRoundResults.vue';
import EventRoundTimer from '@/components/event/EventRoundTimer.vue';
import EventTimingControls from '@/components/event/EventTimingControls.vue';
import EventGameCreation from '@/components/event/EventGameCreation.vue';
import timingView from '@/event/timing-view';
import { deadlineAfter, validTiming } from '@/event/timing';

const PHASES = new Set(['lobby', 'guessing', 'closed', 'reveal', 'complete']);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function safeProjection(value) {
    if (!isRecord(value) || typeof value.title !== 'string' || !PHASES.has(value.phase) ||
        !Array.isArray(value.participants)) return null;
    const participants = [];
    for (const participant of value.participants) {
        if (!isRecord(participant) || typeof participant.id !== 'string' ||
            typeof participant.nickname !== 'string') return null;
        participants.push({ id: participant.id, nickname: participant.nickname });
    }
    return { title: value.title, phase: value.phase, participants };
}

export default {
    name: 'EventLegacyHost',
    inheritAttrs: false,
    mixins: [timingView, eventLanguage],
    components: { EventRoundResults, EventRoundTimer, EventTimingControls, EventGameCreation },
    props: {
        eventId: { type: String, required: true },
        hostClient: { type: Object, required: true },
    },
    data() {
        return {
            email: '',
            password: '',
            authenticated: false,
            authorized: false,
            title: '',
            phase: 'unavailable',
            participants: [],
            privateSetup: null,
            reveal: null,
            error: '',
            message: 'host.checkSession',
            busy: false,
            epoch: 0,
            disposer: null,
            connectScheduled: false,
            destroyed: false,
            pendingDeadlineMs: null,
            timingError: '',
            authUid: undefined,
            authError: false,
            authDisposer: null,
            authEpoch: 0,
        };
    },
    computed: {
        guestCount() { return this.participants.length; },
        readyToSignIn() { return this.email.trim().length > 0 && this.password.length > 0; },
        phaseMessage() {
            return this.eventText({
                lobby: 'host.lobbyOpen',
                guessing: 'host.guestsGuessing',
                closed: 'host.guessingClosed',
                reveal: 'host.resultsRevealed',
                complete: 'common.eventComplete',
            }[this.phase] || 'common.statusUnavailable');
        },
    },
    watch: {
        eventId() { this.observeHostAuth(); },
        hostClient() { this.observeHostAuth(); },
        phase(value) {
            if (value !== 'guessing') {
                this.pendingDeadlineMs = null;
                this.timingError = '';
                this.observeTiming(this.hostClient, this.eventId, false);
            } else if (this.authorized) this.observeTiming(this.hostClient, this.eventId);
        },
    },
    mounted() { this.observeHostAuth(); },
    beforeDestroy() {
        this.destroyed = true;
        this.pendingDeadlineMs = null;
        this.stopHostAuth();
        this.invalidateSession();
    },
    methods: {
        stopHostAuth() {
            this.authEpoch += 1;
            const dispose = this.authDisposer;
            this.authDisposer = null;
            if (dispose) { try { dispose(); } catch (error) { /* best effort */ } }
        },
        isCurrent(epoch, client, eventId) {
            return !this.destroyed && this.epoch === epoch && this.hostClient === client && this.eventId === eventId;
        },
        reconnect() {
            if (this.authError) this.observeHostAuth();
            else this.restore();
        },
        observeHostAuth() {
            this.stopHostAuth();
            this.invalidateSession();
            this.authUid = undefined;
            this.authError = false;
            this.error = '';
            this.message = 'host.checkSession';
            this.busy = true;
            const authEpoch = this.authEpoch, client = this.hostClient, eventId = this.eventId;
            let cancelled = false, returned, disposed = false;
            const release = () => { if (!disposed && typeof returned === 'function') { disposed = true; returned(); } };
            const cancel = () => { cancelled = true; try { release(); } catch (error) { /* best effort */ } };
            const current = () => !cancelled && !this.destroyed && authEpoch === this.authEpoch &&
                client === this.hostClient && eventId === this.eventId;
            const fail = () => {
                if (!current()) return;
                cancel();
                this.invalidateSession();
                this.authUid = undefined;
                this.authError = true;
                this.message = '';
                this.error = 'host.accountStatusError';
            };
            this.authDisposer = cancel;
            try {
                returned = client.subscribeAuth(user => {
                    if (!current()) return;
                    if (user !== null && (!isRecord(user) || typeof user.uid !== 'string' || !user.uid)) { fail(); return; }
                    const uid = user ? user.uid : null;
                    if (uid === this.authUid) return;
                    this.authUid = uid;
                    // Invalidate private data and in-flight creation callbacks
                    // before checking access for a different account.
                    this.invalidateSession();
                    this.error = '';
                    if (uid === null) this.message = 'host.signInPrompt';
                    else this.scheduleReconnect();
                }, fail);
                if (cancelled) release();
            } catch (error) { fail(); }
        },
        clearPrivateState() {
            this.authenticated = false;
            this.authorized = false;
            this.privateSetup = null;
            this.reveal = null;
            this.participants = [];
            this.title = '';
            this.phase = 'unavailable';
            this.pendingDeadlineMs = null;
            this.timingError = '';
        },
        stopSubscription() {
            const dispose = this.disposer;
            this.disposer = null;
            if (dispose) {
                try { dispose(); } catch (error) { /* cleanup is best effort */ }
            }
        },
        invalidateSession() {
            this.epoch += 1;
            this.stopSubscription();
            this.observeTiming(this.hostClient, this.eventId, false);
            this.pendingDeadlineMs = null;
            this.timingError = '';
            this.clearPrivateState();
            this.busy = false;
        },
        scheduleReconnect() {
            this.pendingDeadlineMs = null;
            this.timingError = '';
            this.invalidateSession();
            this.password = '';
            this.error = '';
            this.message = 'host.checkSession';
            if (this.connectScheduled) return;
            this.connectScheduled = true;
            this.$nextTick(() => {
                this.connectScheduled = false;
                if (!this.destroyed) this.restore();
            });
        },
        async restore() {
            if (this.authError || this.authUid === undefined) return;
            this.invalidateSession();
            const epoch = this.epoch;
            const client = this.hostClient;
            const eventId = this.eventId;
            this.busy = true;
            this.error = '';
            this.message = 'host.checkSession';
            try {
                const user = await client.restore();
                if (!this.isCurrent(epoch, client, eventId)) return;
                if ((user ? user.uid : null) !== this.authUid) return;
                if (!user) {
                    this.message = 'host.signInPrompt';
                    return;
                }
                if (typeof user.uid !== 'string' || !user.uid) throw new Error('invalid-host-user');
                this.authenticated = true;
                await this.authorizeAndSubscribe(epoch, client, eventId);
            } catch (error) {
                if (this.isCurrent(epoch, client, eventId)) {
                    this.clearPrivateState();
                    this.error = 'host.restoreSessionError';
                    this.message = '';
                }
            } finally {
                if (this.isCurrent(epoch, client, eventId)) this.busy = false;
            }
        },
        async authorizeAndSubscribe(epoch, client, eventId) {
            // This server read is the authorization check. No controls are
            // rendered until it succeeds for the current host session.
            const setup = await client.getHostSetup(eventId);
            if (!this.isCurrent(epoch, client, eventId)) return;
            this.privateSetup = setup;
            this.authorized = true;
            this.message = 'host.ready';
            this.subscribe(epoch, client, eventId);
            if (this.phase === 'guessing') this.observeTiming(client, eventId);
        },
        subscribe(epoch, client, eventId) {
            let cancelled = false;
            let returnedDisposer = null;
            let disposed = false;
            const disposeOnce = () => {
                if (disposed || typeof returnedDisposer !== 'function') return;
                disposed = true;
                returnedDisposer();
            };
            const cancel = () => {
                cancelled = true;
                try { disposeOnce(); } catch (error) { /* cleanup is best effort */ }
            };
            const current = () => !cancelled && this.isCurrent(epoch, client, eventId);
            const onChange = value => {
                if (!current()) return;
                const projection = safeProjection(value);
                if (!projection) {
                    this.phase = 'unavailable';
                    this.participants = [];
                    this.reveal = null;
                    this.error = 'host.statusError';
                    return;
                }
                this.error = '';
                this.title = projection.title;
                this.phase = projection.phase;
                this.participants = projection.participants;
                if (projection.phase === 'reveal') this.loadReveal(epoch, client, eventId);
                else this.reveal = null;
            };
            const onError = () => {
                if (!current()) return;
                cancelled = true;
                this.phase = 'unavailable';
                this.participants = [];
                this.reveal = null;
                this.error = 'host.connectionLost';
                try { disposeOnce(); } catch (error) { /* cleanup is best effort */ }
                if (this.disposer === cancel) this.disposer = null;
            };
            this.disposer = cancel;
            try {
                returnedDisposer = client.subscribe(eventId, onChange, onError);
                if (cancelled) disposeOnce();
            } catch (error) {
                if (current()) {
                    cancelled = true;
                    this.phase = 'unavailable';
                    this.participants = [];
                    this.reveal = null;
                    this.error = 'host.connectionLost';
                    if (this.disposer === cancel) this.disposer = null;
                    disposeOnce();
                }
            }
        },
        async loadReveal(epoch, client, eventId) {
            if (this.reveal) return;
            try {
                const value = await client.getReveal(eventId);
                if (!this.isCurrent(epoch, client, eventId) || this.phase !== 'reveal') return;
                this.reveal = value;
            } catch (error) {
                if (this.isCurrent(epoch, client, eventId) && this.phase === 'reveal') {
                    this.error = 'host.revealedResultsError';
                }
            }
        },
        async signIn() {
            if (this.busy || this.authError || this.authUid === undefined || !this.readyToSignIn) return;
            this.invalidateSession();
            const currentEpoch = this.epoch;
            const client = this.hostClient;
            const eventId = this.eventId;
            const email = this.email.trim();
            const password = this.password;
            this.password = '';
            this.busy = true;
            this.error = '';
            this.message = 'host.signingIn';
            try {
                const user = await client.signIn(email, password);
                if (!this.isCurrent(currentEpoch, client, eventId)) return;
                this.message = 'host.checkAccess';
                if (this.authUid && user && user.uid === this.authUid) await this.restore();
            } catch (error) {
                if (this.isCurrent(currentEpoch, client, eventId)) {
                    this.clearPrivateState();
                    this.error = 'host.signInError';
                    this.message = '';
                }
            } finally {
                if (this.isCurrent(currentEpoch, client, eventId)) this.busy = false;
            }
        },
        async signOut() {
            const client = this.hostClient;
            this.pendingDeadlineMs = null;
            this.invalidateSession();
            this.authUid = null;
            const epoch = this.epoch;
            this.password = '';
            this.error = '';
            this.message = 'host.signingOut';
            this.busy = true;
            try {
                await client.signOut();
                if (this.isCurrent(epoch, client, this.eventId)) this.message = 'host.signedOut';
            } catch (error) {
                if (this.isCurrent(epoch, client, this.eventId)) {
                    this.error = 'host.signOutError';
                    this.message = '';
                }
            } finally {
                if (this.isCurrent(epoch, client, this.eventId)) this.busy = false;
            }
        },
        async runCommand(command) {
            if (!this.authorized || this.busy) return;
            const epoch = this.epoch;
            const client = this.hostClient;
            const eventId = this.eventId;
            this.busy = true;
            this.error = '';
            this.message = 'host.waitConfirmation';
            try {
                const result = await client[command](eventId);
                if (!this.isCurrent(epoch, client, eventId)) return;
                if (!result || !['started', 'already-started', 'closed', 'already-closed', 'revealed', 'already-revealed'].includes(result.status)) {
                    throw new Error('uncertain');
                }
                this.message = 'host.updateAcknowledged';
            } catch (error) {
                if (this.isCurrent(epoch, client, eventId)) {
                    this.error = 'host.confirmStatus';
                    this.message = '';
                }
            } finally {
                if (this.isCurrent(epoch, client, eventId)) this.busy = false;
            }
        },
        async requestDuration(request) {
            if (!this.authorized || this.busy || this.phase !== 'guessing' || !this.timingConnected ||
                !Number.isSafeInteger(this.serverNowMs) || this.pendingDeadlineMs !== null ||
                !request || !Number.isSafeInteger(request.durationMs)) return;
            const epoch = this.epoch;
            const client = this.hostClient;
            const eventId = this.eventId;
            this.busy = true;
            this.timingError = '';
            this.error = '';
            try {
                const serverTime = await client.getServerTime(eventId);
                if (!this.isCurrent(epoch, client, eventId) || this.phase !== 'guessing') return;
                if (!serverTime || !Number.isSafeInteger(serverTime.nowMs)) throw new Error('unavailable');
                this.pendingDeadlineMs = deadlineAfter(serverTime.nowMs, request.durationMs,
                    validTiming(this.timing) ? this.timing.deadlineMs : null);
                await this.writePendingDeadline(epoch, client, eventId);
            } catch (error) {
                if (this.isCurrent(epoch, client, eventId)) {
                    this.timingError = 'host.timingCheckStatus';
                }
            } finally {
                if (this.isCurrent(epoch, client, eventId)) this.busy = false;
            }
        },
        async retryTiming() {
            if (!this.authorized || this.busy || this.phase !== 'guessing' || !this.timingConnected ||
                this.pendingDeadlineMs === null) return;
            const epoch = this.epoch;
            const client = this.hostClient;
            const eventId = this.eventId;
            this.busy = true;
            this.timingError = '';
            try {
                await this.writePendingDeadline(epoch, client, eventId);
            } catch (error) {
                if (this.isCurrent(epoch, client, eventId)) {
                    this.timingError = 'host.timingCheckStatus';
                }
            } finally {
                if (this.isCurrent(epoch, client, eventId)) this.busy = false;
            }
        },
        onTimingViewError() {
            this.timingError = 'host.timingLost';
            this.error = 'host.connectionLost';
            this.message = '';
        },
        async writePendingDeadline(epoch, client, eventId) {
            const target = this.pendingDeadlineMs;
            const result = await client.setDeadline(eventId, target);
            if (!this.isCurrent(epoch, client, eventId) || this.phase !== 'guessing') return;
            if (!result || !['set', 'already-set'].includes(result.status)) throw new Error('unconfirmed');
            this.pendingDeadlineMs = null;
            this.timingError = '';
            this.message = 'host.timingAcknowledged';
        },
    },
};
</script>

<style scoped>
.event-host { box-sizing: border-box; max-width: 54rem; min-height: 100vh; margin: 0 auto; padding: clamp(1rem, 4vw, 3rem); color: #17212b; font-family: Arial, sans-serif; font-size: 1.2rem; line-height: 1.45; }
.event-host h1 { font-size: clamp(2rem, 5vw, 3rem); }
.event-host__sign-in { display: grid; gap: 0.6rem; max-width: 32rem; }
.event-host input, .event-host button { box-sizing: border-box; min-height: 3rem; padding: 0.5rem 0.75rem; font: inherit; }
.event-host button { margin: 0.5rem 0.5rem 0.5rem 0; cursor: pointer; }
.event-host button:focus-visible, .event-host input:focus-visible { outline: 3px solid #145b9e; outline-offset: 2px; }
.event-host__error { color: #8b1e1e; }
.event-host ul { display: grid; gap: 0.25rem; padding-left: 1.5rem; }
</style>
