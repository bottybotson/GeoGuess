<template>
    <main class="event-round-results" aria-live="polite">
        <h1>{{ final ? eventText('results.final') : cumulative ? eventText('results.overall') : eventText('results.round') }}</h1>
        <section v-if="!final && currentResult" class="event-round-results__summary" :aria-label="eventText('results.yourResult')">
            <h2>{{ eventText('results.yourResult') }}</h2>
            <p v-if="!currentResult.answered">{{ eventText('results.noAnswer') }}</p>
            <p v-else>
                {{ eventText('results.roundPoints', { points: currentResult.points }) }}
                <template v-if="currentResult.distance !== null"> · {{ eventText('results.distance', { distance: currentResult.distance }) }}</template>
            </p>
            <p v-if="currentRank !== null">
                {{ eventText(cumulative ? 'results.overallRank' : 'results.roundRank', { rank: currentRank }) }}
                <template v-if="cumulative"> · {{ eventText('results.total', { points: currentResult.totalPoints }) }}</template>
            </p>
        </section>
        <section v-if="!final && validReveal" class="event-round-results__answer" :aria-label="eventText('common.correctLocation')">
            <h2>{{ eventText('common.correctLocation') }}</h2>
            <details>
                <summary>{{ eventText('results.coordinates') }}</summary>
                <p>{{ eventText('results.coordinateValues', { lat: reveal.answer.lat, lng: reveal.answer.lng }) }}</p>
            </details>
        </section>
        <p v-if="!validReveal" class="event-round-results__status" role="status">{{ final ? eventText('results.finalUnavailable') : eventText('results.roundUnavailable') }}</p>
        <section v-if="validReveal" class="event-round-results__list" :aria-label="eventText('results.playerResults')">
            <h2 v-if="!final">{{ eventText('results.players') }}</h2>
            <p v-if="sortedResults.length === 0">{{ eventText('results.noSubmissions') }}</p>
            <ol v-else>
                <li v-for="result in sortedResults" :key="result.uid" :class="{ 'is-current': result.uid === currentUid }">
                    <span class="event-round-results__nickname">{{ result.nickname }}</span>
                    <span v-if="final || cumulative" class="event-round-results__total">{{ result.totalPoints === null ? eventText('results.totalUnavailable') : eventText('results.total', { points: result.totalPoints }) }}</span>
                    <template v-if="!final">
                        <span v-if="!result.answered" class="event-round-results__no-answer">{{ eventText('results.noAnswer') }}</span>
                        <span v-else class="event-round-results__points">{{ eventText(cumulative ? 'results.roundPoints' : 'results.points', { points: result.points }) }}</span>
                        <span v-if="result.answered && result.distance !== null" class="event-round-results__distance">{{ eventText('results.distance', { distance: result.distance }) }}</span>
                    </template>
                </li>
            </ol>
        </section>
    </main>
</template>

<script>
import eventLanguage from '@/lang/event-language';
function validCoords(value) {
    return !!value && Number.isFinite(value.lat) && Number.isFinite(value.lng) &&
        value.lat >= -90 && value.lat <= 90 && value.lng >= -180 && value.lng <= 180;
}

const resultScore = (item, cumulative) => cumulative ? (item.totalPoints ?? -1) : item.points;

export default {
    name: 'EventRoundResults',
    mixins: [eventLanguage],
    props: {
        reveal: { type: Object, required: true },
        currentUid: { type: String, default: '' },
        cumulative: { type: Boolean, default: false },
        final: { type: Boolean, default: false },
    },
    computed: {
        currentResult() {
            return this.currentUid ? this.sortedResults.find(item => item.uid === this.currentUid) : null;
        },
        currentRank() {
            if (!this.currentResult) return null;
            const score = resultScore(this.currentResult, this.cumulative);
            if (score < 0) return null;
            return 1 + this.sortedResults.filter(item => resultScore(item, this.cumulative) > score).length;
        },
        validReveal() {
            return !!this.reveal && typeof this.reveal.roundId === 'string' &&
                validCoords(this.reveal.answer) && !!this.reveal.results &&
                typeof this.reveal.results === 'object' && !Array.isArray(this.reveal.results);
        },
        sortedResults() {
            if (!this.validReveal) return [];
            return Object.keys(this.reveal.results).map((uid) => {
                const item = this.reveal.results[uid];
                if (!item || typeof item !== 'object') return null;
                const answered = item.answered === true;
                return {
                    uid,
                    nickname: typeof item.nickname === 'string' ? item.nickname : this.eventText('common.guest'),
                    answered,
                    points: answered && Number.isFinite(item.points) && item.points >= 0 ? item.points : 0,
                    totalPoints: Number.isInteger(item.totalPoints) && item.totalPoints >= 0 && item.totalPoints <= 100000
                        ? item.totalPoints : null,
                    distance: answered && Number.isFinite(item.distance) && item.distance >= 0
                        ? (item.distance / 1000).toFixed(1)
                        : null,
                };
            }).filter(Boolean).sort((a, b) => {
                return resultScore(b, this.final || this.cumulative) - resultScore(a, this.final || this.cumulative) ||
                    (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
            });
        },
    },
};
</script>

<style scoped>
.event-round-results { box-sizing: border-box; padding: clamp(1rem, 4vw, 3rem); color: #17212b; font-family: Arial, sans-serif; font-size: 1.25rem; line-height: 1.45; }
.event-round-results h1 { margin: 0 0 1rem; font-size: clamp(2rem, 5vw, 3rem); }
.event-round-results h2 { margin: 0 0 0.5rem; font-size: 1.5rem; }
.event-round-results__answer, .event-round-results__list { margin: 0 auto 1.5rem; max-width: 60rem; }
.event-round-results__summary { margin: 0 auto 1.5rem; max-width: 60rem; padding: 1rem; border: 2px solid #145b9e; border-radius: 0.4rem; }
.event-round-results__summary p { margin: 0; }
.event-round-results__answer p { margin: 0; overflow-wrap: anywhere; }
.event-round-results ol { display: grid; gap: 0.5rem; margin: 0; padding-left: 2rem; }
.event-round-results li { padding: 0.5rem; border-bottom: 1px solid #8a969f; }
.event-round-results li.is-current { border: 3px solid #145b9e; border-radius: 0.4rem; }
.event-round-results__nickname { font-weight: 700; }
.event-round-results__total { display: inline-block; margin-left: 1rem; font-weight: 700; }
.event-round-results__points, .event-round-results__no-answer, .event-round-results__distance { display: inline-block; margin-left: 1rem; }
</style>
