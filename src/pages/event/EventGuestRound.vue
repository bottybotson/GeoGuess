<template>
    <section class="event-guest-round">
        <p v-if="loading" role="status">{{ eventText('common.loadingRound') }}</p>
        <p v-if="error" role="alert">{{ eventText('common.roundLoadError') }}</p>
        <button v-if="error" type="button" @click="refresh">{{ eventText('common.retryConnection') }}</button>
        <EventRoundTimer v-if="phase === 'guessing'" :timing="timing" :now-ms="nowMs" :connected="timingConnected" />
        <EventRoundPlay
            v-if="activeRound"
            :round="activeRound" :phase="effectivePhase" :maps-loader="mapsLoader"
            :submission-state="submissionState" :submitted-guess="submittedGuess"
            :event-id="eventId" :current-uid="currentUid" :connection-lost="phase === 'guessing' && !timingConnected"
            :answer="authorizedReveal ? authorizedReveal.answer : null"
            @submit="submit"
        />
        <EventRoundResults v-if="authorizedReveal" :reveal="authorizedReveal" :current-uid="currentUid" />
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import EventRoundPlay from '@/components/event/EventRoundPlay.vue';
import EventRoundResults from '@/components/event/EventRoundResults.vue';
import EventRoundTimer from '@/components/event/EventRoundTimer.vue';
import { validGuess } from '@/event/guess-draft';
import guessRecovery from '@/event/guess-recovery';
import timingView from '@/event/timing-view';

export default {
    name: 'EventGuestRound',
    inheritAttrs: false,
    mixins: [timingView, guessRecovery, eventLanguage],
    components: { EventRoundPlay, EventRoundResults, EventRoundTimer },
    props: {
        eventId: { type: String, required: true },
        currentUid: { type: String, default: '' },
        phase: { type: String, required: true },
        roundClient: { type: Object, required: true },
        mapsLoader: { type: Function, required: true },
    },
    data() {
        return { round: null, reveal: null, submittedGuess: null, submissionState: 'checking', submissionAttempt: null,
            loading: false, error: false, epoch: 0, scheduled: false, gone: false,
            scopeEventId: null, scopeClient: null, scopeUid: null };
    },
    computed: {
        guessScopeCurrent() {
            return this.scopeEventId === this.eventId && this.scopeClient === this.roundClient &&
                this.scopeUid === this.currentUid;
        },
        activeRound() { return this.guessScopeCurrent ? this.round : null; },
        authorizedReveal() {
            return this.phase === 'reveal' && this.activeRound && this.reveal &&
                this.reveal.roundId === this.activeRound.id ? this.reveal : null;
        },
        timingExpired() {
            return !!this.timing && Number.isSafeInteger(this.nowMs) && this.timing.deadlineMs <= this.nowMs;
        },
        effectivePhase() {
            if (this.phase === 'guessing' && (!this.timingConnected || !this.timingKnown ||
                !Number.isSafeInteger(this.nowMs) || this.timingExpired)) return 'closed';
            return this.phase;
        },
    },
    watch: {
        eventId() { this.observeTiming(this.roundClient, this.eventId, this.phase === 'guessing'); this.schedule(); },
        currentUid() { this.schedule(); },
        phase(value) { if (value !== 'reveal') this.reveal = null; this.observeTiming(this.roundClient, this.eventId, value === 'guessing'); this.schedule(); },
        roundClient() { this.observeTiming(this.roundClient, this.eventId, this.phase === 'guessing'); this.schedule(); },
    },
    mounted() { this.refresh(); },
    beforeDestroy() { this.gone = true; this.epoch += 1; },
    methods: {
        schedule() {
            this.epoch += 1;
            if (this.scheduled) return;
            this.scheduled = true;
            this.$nextTick(() => { this.scheduled = false; if (!this.gone) this.refresh(); });
        },
        restoreGuess(guess) {
            if (guess !== null && !validGuess(guess)) throw new Error('Guess unavailable');
            if (!this.submittedGuess && guess) this.submittedGuess = { lat: guess.lat, lng: guess.lng };
            if (this.submittedGuess || !this.submissionAttempt) this.submissionState = this.submittedGuess ? 'accepted' : 'idle';
        },
        handleReadError() {
            this.error = true;
            if (!this.submittedGuess && !this.submissionAttempt) this.submissionState = 'error';
        },
        async refresh() {
            const epoch = ++this.epoch;
            const client = this.roundClient;
            const eventId = this.eventId;
            const uid = this.currentUid;
            const phase = this.phase;
            this.observeTiming(client, eventId, phase === 'guessing');
            const current = () => !this.gone && epoch === this.epoch && client === this.roundClient &&
                eventId === this.eventId && uid === this.currentUid && phase === this.phase;
            if (!this.guessScopeCurrent) {
                this.resetGuessRecovery();
                this.round = null;
                this.reveal = null;
                this.submittedGuess = null;
                this.submissionAttempt = null;
                this.scopeEventId = eventId;
                this.scopeClient = client;
                this.scopeUid = uid;
            }
            this.loading = true;
            this.error = false;
            if (!this.submittedGuess && !this.submissionAttempt) this.submissionState = 'checking';
            if (phase === 'reveal') {
                try {
                    const [result, ownGuess] = await Promise.allSettled([
                        client.getReveal(eventId), client.getOwnGuess(eventId, 'r1'),
                    ]);
                    if (!current()) return;
                    const reveal = result.status === 'fulfilled' ? result.value : null;
                    if (!reveal || typeof reveal.roundId !== 'string' || !reveal.roundId ||
                        (this.round && reveal.roundId !== this.round.id)) throw new Error('Reveal unavailable');
                    this.round = this.round || { id: reveal.roundId };
                    this.reveal = reveal;
                    if (ownGuess.status === 'fulfilled') this.restoreGuess(ownGuess.value);
                    else this.handleReadError();
                } catch {
                    if (current()) this.handleReadError();
                } finally {
                    if (current()) this.loading = false;
                }
                return;
            }
            try {
                const [round, guess] = await Promise.all([client.getRound(eventId), client.getOwnGuess(eventId, 'r1')]);
                if (!current()) return;
                if (!round) throw new Error('Round unavailable');
                this.round = round;
                this.restoreGuess(guess);
            } catch {
                if (current()) this.handleReadError();
            } finally {
                if (current()) this.loading = false;
            }
        },
        async submit(payload) {
            if (this.loading || this.submissionAttempt || this.phase !== 'guessing' || !['idle', 'error'].includes(this.submissionState) ||
                !this.timingConnected || !this.timingKnown || !Number.isSafeInteger(this.nowMs) || this.timingExpired ||
                !this.activeRound || !payload || payload.roundId !== this.activeRound.id || !validGuess(payload.guess)) return;
            const client = this.roundClient;
            const eventId = this.eventId;
            const uid = this.currentUid;
            const attempt = {};
            this.submissionAttempt = attempt;
            const current = () => !this.gone && this.submissionAttempt === attempt && client === this.roundClient &&
                eventId === this.eventId && uid === this.currentUid;
            this.submissionState = 'submitting';
            this.error = false;
            try {
                const result = await client.submitGuess(eventId, payload.roundId, payload.guess);
                if (!current()) return;
                if (!result || !['submitted', 'already-submitted'].includes(result.status) || !validGuess(result.guess)) throw new Error('Unconfirmed guess');
                this.submittedGuess = { lat: result.guess.lat, lng: result.guess.lng };
                this.submissionState = 'accepted';
            } catch {
                if (current() && !this.submittedGuess) { this.submissionState = 'error'; this.error = true; }
            } finally {
                if (this.submissionAttempt === attempt) this.submissionAttempt = null;
            }
        },
        onTimingViewError() { this.error = true; },
    },
};
</script>

<style scoped>
.event-guest-round { max-width: 72rem; margin: 1rem auto; }
.event-guest-round > button { min-height: 48px; padding: 0.75rem 1rem; font: inherit; }
@media (max-width: 800px), (max-width: 1000px) and (max-height: 500px) {
    .event-guest-round { margin: 0.25rem auto 0; }
    .event-guest-round .event-round-timer { margin-bottom: 0.25rem; font-size: 1rem; }
}
</style>
