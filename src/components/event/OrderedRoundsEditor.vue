<template>
    <section class="ordered-rounds" aria-labelledby="ordered-rounds-title">
        <h2 id="ordered-rounds-title">{{ eventText('setup.orderedHeading') }}</h2>
        <p>{{ eventText('setup.orderedHint') }}</p>

        <div class="ordered-rounds__actions">
            <button type="button" :disabled="!canAdd" @click="addRound">{{ eventText('setup.addRound') }}</button>
            <span role="status">{{ eventText('setup.roundCount', { count: rounds.length, limit: MAX_ROUNDS }) }}</span>
        </div>

        <ol class="ordered-rounds__list">
            <li v-for="(round, index) in rounds" :key="round.localId">
                <div class="ordered-rounds__row">
                    <button type="button" class="ordered-rounds__select" :aria-current="activeId === round.localId ? 'step' : null" @click="activeId = round.localId">
                        {{ eventText('common.roundLabel', { round: index + 1 }) }} <span>{{ isConfirmed(round) ? eventText('setup.previewConfirmed') : eventText('setup.needsPreview') }}</span>
                    </button>
                    <div class="ordered-rounds__actions">
                        <button type="button" :disabled="index === 0" :aria-label="eventText('setup.moveRoundUp', { round: index + 1 })" @click="move(index, -1)">{{ eventText('setup.moveUp') }}</button>
                        <button type="button" :disabled="index === rounds.length - 1" :aria-label="eventText('setup.moveRoundDown', { round: index + 1 })" @click="move(index, 1)">{{ eventText('setup.moveDown') }}</button>
                        <button type="button" :disabled="!canRemove" :aria-label="eventText('setup.removeRound', { round: index + 1 })" @click="remove(index)">{{ eventText('setup.remove') }}</button>
                    </div>
                </div>
            </li>
        </ol>

        <template v-if="activeRound">
            <fieldset class="ordered-rounds__fields">
                <legend>{{ eventText('setup.roundDetails', { round: activeIndex + 1 }) }}</legend>
                <template v-if="adminMode">
                    <button type="button" :aria-expanded="mapVisible ? 'true' : 'false'" @click="mapVisible = !mapVisible">
                        {{ eventText(mapVisible ? 'setup.hideLocationMap' : 'setup.openLocationMap') }}
                    </button>
                    <template v-if="mapVisible">
                        <p>{{ eventText('setup.locationMapHelp') }}</p>
                        <EventGuessMap
                            :maps-loader="mapsLoader"
                            :selected="selectedLocation"
                            :selection-label="eventText('setup.locationMap')"
                            gesture-handling="cooperative"
                            @select="selectLocation"
                        />
                    </template>
                </template>
                <label :for="fieldId('panoramaId')">{{ eventText('setup.panoramaId') }}</label>
                <input :id="fieldId('panoramaId')" v-model="activeRound.panoramaId" autocomplete="off" spellcheck="false">
                <label :for="fieldId('heading')">{{ eventText('setup.cameraHeading') }}</label>
                <input :id="fieldId('heading')" v-model="activeRound.heading" inputmode="decimal" autocomplete="off">
                <label :for="fieldId('pitch')">{{ eventText('setup.cameraPitch') }}</label>
                <input :id="fieldId('pitch')" v-model="activeRound.pitch" inputmode="decimal" autocomplete="off">
                <label :for="fieldId('answerLat')">{{ eventText('setup.answerLat') }}</label>
                <input :id="fieldId('answerLat')" v-model="activeRound.answerLat" inputmode="decimal" autocomplete="off">
                <label :for="fieldId('answerLng')">{{ eventText('setup.answerLng') }}</label>
                <input :id="fieldId('answerLng')" v-model="activeRound.answerLng" inputmode="decimal" autocomplete="off">
                <template v-if="adminMode">
                    <button type="button" :disabled="!validLocation || locating" @click="findPanorama">
                        {{ eventText('setup.findPanorama') }}
                    </button>
                    <p v-if="lookupMessage" role="status">{{ eventText(lookupMessage) }}</p>
                </template>
                <label :for="fieldId('difficulty')">{{ eventText('setup.difficulty') }}</label>
                <input :id="fieldId('difficulty')" v-model="activeRound.difficulty" inputmode="decimal" autocomplete="off">
            </fieldset>
            <RoundRevealImagesEditor v-if="adminMode" :key="activeId" v-model="activeRound.revealImages" />

            <section class="ordered-rounds__preview" aria-labelledby="ordered-preview-title">
                <h3 id="ordered-preview-title">{{ eventText('setup.roundPreview', { round: activeIndex + 1 }) }}</h3>
                <p v-if="!previewValid" role="status">{{ eventText('setup.previewRound') }}</p>
                <EventPanoramaPreview
                    v-if="previewValid"
                    :key="previewKey"
                    :panorama-id="activeRound.panoramaId"
                    :heading="values.heading"
                    :pitch="values.pitch"
                    :maps-loader="mapsLoader"
                    @choice="previewChoiceHandler"
                />
                <p v-if="previewValid && !isConfirmed(activeRound)" role="status">{{ eventText('setup.confirmRound') }}</p>
                <p v-if="previewValid && isConfirmed(activeRound)" role="status">{{ eventText('setup.confirmedRound') }}</p>
            </section>
        </template>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import EventGuessMap from '@/components/event/EventGuessMap.vue';
import EventPanoramaPreview from '@/components/event/EventPanoramaPreview.vue';
import RoundRevealImagesEditor from '@/components/event/RoundRevealImagesEditor.vue';
import {
    MAX_ROUNDS, createRound, confirmationKey, isConfirmed, roundValues,
    canAdd, canRemove, moveRound, removeRound,
} from '@/utils/event/orderedSetup';

export default {
    name: 'OrderedRoundsEditor',
    mixins: [eventLanguage],
    components: { EventGuessMap, EventPanoramaPreview, RoundRevealImagesEditor },
    props: {
        mapsLoader: { type: Function, required: true },
        initialRows: { type: Array, default: () => [] },
        adminMode: { type: Boolean, default: false },
    },
    data() {
        const rounds = this.initialRows.length
            ? this.initialRows.map(row => ({ ...createRound(), ...row, revealImages: (row.revealImages || []).map(image => ({ ...image })) }))
            : [createRound()];
        return {
            rounds, activeId: rounds[0].localId, MAX_ROUNDS, mapVisible: false,
            lookupMessage: '', locating: false, lookupRevision: 0,
        };
    },
    computed: {
        activeIndex() { return this.rounds.findIndex(round => round.localId === this.activeId); },
        activeRound() { return this.rounds[this.activeIndex] || null; },
        values() { return this.activeRound ? roundValues(this.activeRound) : {}; },
        validLocation() {
            const { lat, lng } = this.values;
            return Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180;
        },
        selectedLocation() {
            return this.validLocation ? { lat: this.values.lat, lng: this.values.lng } : null;
        },
        lookupKey() {
            return this.activeRound ? JSON.stringify([
                this.activeId, this.activeRound.answerLat, this.activeRound.answerLng, this.activeRound.panoramaId,
            ]) : '';
        },
        previewValid() {
            return this.activeRound && this.values.panoramaId && this.values.panoramaId.length <= 512 &&
                this.activeRound.panoramaId.trim() === this.activeRound.panoramaId &&
                Number.isFinite(this.values.heading) && this.values.heading >= 0 && this.values.heading < 360 &&
                Number.isFinite(this.values.pitch) && this.values.pitch >= -90 && this.values.pitch <= 90;
        },
        previewKey() {
            return this.activeRound ? JSON.stringify([this.activeRound.localId, confirmationKey(this.activeRound)]) : '';
        },
        previewChoiceHandler() {
            const localId = this.activeRound && this.activeRound.localId;
            const key = this.previewKey;
            return choice => this.recordChoice(localId, key, choice);
        },
        canAdd() { return canAdd(this.rounds); },
        canRemove() { return canRemove(this.rounds); },
    },
    watch: {
        lookupKey: {
            sync: true,
            handler() {
                this.lookupRevision += 1;
                this.locating = false;
                this.lookupMessage = '';
            },
        },
        rounds: {
            deep: true,
            handler() {
                // Keep the confirmation attached to its row and invalidate it as soon as its location changes.
                this.rounds.forEach(round => {
                    if (round.confirmation && round.confirmation !== confirmationKey(round)) round.confirmation = '';
                });
                this.emitRows();
            },
        },
    },
    mounted() { this.emitRows(); },
    beforeDestroy() { this.lookupRevision += 1; },
    methods: {
        isConfirmed,
        fieldId(field) { return `ordered-round-${this.activeRound.localId}-${field}`; },
        emitRows() { this.$emit('change', this.rounds.map(round => ({ ...round }))); },
        selectLocation({ lat, lng }) {
            this.activeRound.answerLat = String(lat);
            this.activeRound.answerLng = String(lng);
            this.activeRound.panoramaId = '';
            this.activeRound.confirmation = '';
        },
        async findPanorama() {
            if (!this.validLocation || this.locating) return;
            const revision = ++this.lookupRevision;
            const { lat, lng } = this.values;
            this.locating = true;
            this.lookupMessage = 'setup.locatingPanorama';
            try {
                const maps = await this.mapsLoader();
                if (revision !== this.lookupRevision) return;
                const panoramaId = await new Promise(resolve => {
                    new maps.StreetViewService().getPanorama({ location: { lat, lng }, radius: 50 }, (result, status) => {
                        resolve(status === 'OK' ? result?.location?.pano : null);
                    });
                });
                if (revision !== this.lookupRevision) return;
                if (!panoramaId) {
                    this.lookupMessage = 'setup.panoramaNotFound';
                    return;
                }
                this.activeRound.panoramaId = panoramaId;
                if (!this.activeRound.heading) this.activeRound.heading = '0';
                if (!this.activeRound.pitch) this.activeRound.pitch = '0';
                this.lookupMessage = 'setup.panoramaFound';
            } catch (error) {
                if (revision === this.lookupRevision) this.lookupMessage = 'setup.panoramaNotFound';
            } finally {
                if (revision === this.lookupRevision) this.locating = false;
            }
        },
        addRound() {
            if (!this.canAdd) return;
            const round = createRound();
            this.rounds.push(round);
            this.activeId = round.localId;
            this.emitRows();
        },
        move(index, direction) {
            const moved = moveRound(this.rounds, index, direction);
            if (moved === this.rounds) return;
            const selectedId = this.activeId;
            this.rounds = moved;
            this.activeId = selectedId;
            this.emitRows();
        },
        remove(index) {
            const removed = removeRound(this.rounds, index);
            if (removed === this.rounds) return;
            this.rounds = removed;
            if (!this.rounds.some(round => round.localId === this.activeId)) {
                this.activeId = this.rounds[Math.min(index, this.rounds.length - 1)].localId;
            }
            this.emitRows();
        },
        recordChoice(localId, key, choice) {
            // A late preview event can only confirm the same row and exact configuration that requested it.
            const row = this.rounds.find(item => item.localId === localId);
            if (!row || this.activeId !== localId || key !== this.previewKey ||
                !choice || choice.panoramaId !== row.panoramaId ||
                choice.heading !== this.values.heading || choice.pitch !== this.values.pitch) return;
            row.confirmation = confirmationKey(row);
            this.emitRows();
        },
    },
};
</script>

<style scoped>
.ordered-rounds { margin-top: 1rem; }
.ordered-rounds__actions, .ordered-rounds__row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.ordered-rounds__list { padding-left: 1.5rem; }
.ordered-rounds__row { justify-content: space-between; margin: 0.5rem 0; }
.ordered-rounds__select { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
.ordered-rounds__fields { display: grid; gap: 0.5rem; margin: 1rem 0; padding: 1rem; }
.ordered-rounds__fields input { box-sizing: border-box; width: 100%; min-height: 2.75rem; padding: 0.5rem; font: inherit; }
.ordered-rounds button { min-height: 3rem; padding: 0.5rem 1rem; font: inherit; }
.ordered-rounds button:disabled { cursor: not-allowed; opacity: 0.6; }
.ordered-rounds__preview { margin-top: 1.5rem; }
@media (max-width: 36rem) { .ordered-rounds__row { align-items: stretch; flex-direction: column; } .ordered-rounds__row > * { width: 100%; } }
</style>
