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
                        <p v-if="pendingLocation" role="status">{{ eventText('setup.streetViewMapPointPending') }}</p>
                    </template>
                    <button
                        v-if="!streetViewPicker"
                        type="button"
                        :disabled="(!selectedLocation && !validPanoramaId) || locating"
                        @click="openStreetViewPicker"
                    >{{ eventText('setup.openStreetViewPicker') }}</button>
                    <p v-if="lookupMessage" role="status">{{ eventText(lookupMessage) }}</p>
                    <section v-if="streetViewPicker" :aria-label="eventText('setup.openStreetViewPicker')">
                        <button type="button" @click="closeStreetViewPicker">{{ eventText('setup.cancelStreetViewPicker') }}</button>
                        <EventPanorama
                            v-if="streetViewPicker.round"
                            :round="streetViewPicker.round"
                            :maps-loader="mapsLoader"
                            picker
                            @selection="pickerSelectionHandler"
                        />
                    </section>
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
                    <button type="button" :disabled="!selectedLocation || locating || Boolean(streetViewPicker)" @click="findPanorama()">
                        {{ eventText('setup.findPanorama') }}
                    </button>
                </template>
                <label :for="fieldId('difficulty')">{{ eventText('setup.difficulty') }}</label>
                <input :id="fieldId('difficulty')" v-model="activeRound.difficulty" inputmode="decimal" autocomplete="off">
            </fieldset>
            <RoundRevealImagesEditor v-if="adminMode" :key="activeId" v-model="activeRound.revealImages" />

            <section v-if="!streetViewPicker" class="ordered-rounds__preview" aria-labelledby="ordered-preview-title">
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
import EventPanorama from '@/components/event/EventPanorama.vue';
import EventPanoramaPreview from '@/components/event/EventPanoramaPreview.vue';
import RoundRevealImagesEditor from '@/components/event/RoundRevealImagesEditor.vue';
import {
    MAX_ROUNDS, createRound, confirmationKey, isConfirmed, roundValues,
    canAdd, canRemove, moveRound, removeRound,
} from '@/utils/event/orderedSetup';

const LOOKUP_TIMEOUT_MS = 10000;

export default {
    name: 'OrderedRoundsEditor',
    mixins: [eventLanguage],
    components: { EventGuessMap, EventPanorama, EventPanoramaPreview, RoundRevealImagesEditor },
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
            rounds, activeId: rounds[0].localId, MAX_ROUNDS, mapVisible: false, pendingLocation: null,
            lookupMessage: '', locating: false, lookupRevision: 0, streetViewPicker: null,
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
            if (this.pendingLocation) return this.pendingLocation;
            return this.validLocation ? { lat: this.values.lat, lng: this.values.lng } : null;
        },
        lookupKey() {
            return this.activeRound ? JSON.stringify([
                this.activeId, this.activeRound.answerLat, this.activeRound.answerLng, this.activeRound.panoramaId,
            ]) : '';
        },
        validPanoramaId() {
            const { panoramaId } = this.values;
            return typeof panoramaId === 'string' && panoramaId.length > 0 && panoramaId.length <= 512 &&
                panoramaId.trim() === panoramaId;
        },
        previewValid() {
            return this.validPanoramaId &&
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
        pickerSelectionHandler() {
            const picker = this.streetViewPicker;
            return choice => this.applyStreetViewSelection(picker, choice);
        },
        canAdd() { return canAdd(this.rounds); },
        canRemove() { return canRemove(this.rounds); },
    },
    watch: {
        previewKey: { sync: true, handler() { this.closeStreetViewPicker(); } },
        lookupKey: {
            sync: true,
            handler() {
                this.pendingLocation = null;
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
    beforeDestroy() {
        this.closeStreetViewPicker();
        this.lookupRevision += 1;
    },
    methods: {
        isConfirmed,
        fieldId(field) { return `ordered-round-${this.activeRound.localId}-${field}`; },
        emitRows() { this.$emit('change', this.rounds.map(round => ({ ...round }))); },
        selectLocation({ lat, lng }) {
            this.closeStreetViewPicker();
            this.lookupRevision += 1;
            this.locating = false;
            this.lookupMessage = '';
            this.pendingLocation = { lat, lng };
        },
        openStreetViewPicker() {
            if (!this.adminMode || this.streetViewPicker || this.locating || (!this.selectedLocation && !this.validPanoramaId)) return;
            const picker = { localId: this.activeId, key: this.previewKey, round: null };
            this.streetViewPicker = picker;
            if (this.validPanoramaId && !this.pendingLocation) {
                this.setPickerPanorama(picker, this.values.panoramaId);
                return;
            }
            return this.findPanorama(picker);
        },
        setPickerPanorama(picker, panoramaId) {
            const { heading, pitch } = this.values;
            picker.round = {
                id: picker.localId,
                panoramaId,
                heading: Number.isFinite(heading) && heading >= 0 && heading < 360 ? heading : 0,
                pitch: Number.isFinite(pitch) && pitch >= -90 && pitch <= 90 ? pitch : 0,
            };
            this.lookupMessage = '';
        },
        closeStreetViewPicker() {
            if (!this.streetViewPicker) return;
            this.streetViewPicker = null;
            this.lookupRevision += 1;
            this.locating = false;
            this.lookupMessage = '';
        },
        applyStreetViewSelection(picker, choice) {
            if (!picker?.round || picker !== this.streetViewPicker ||
                picker.localId !== this.activeId || picker.key !== this.previewKey || !choice) return;
            const next = {
                ...this.activeRound,
                panoramaId: choice.panoramaId,
                answerLat: String(choice.lat),
                answerLng: String(choice.lng),
                heading: String(choice.heading),
                pitch: String(choice.pitch),
            };
            if (!roundValues(next).valid) return;
            next.confirmation = confirmationKey(next);
            this.closeStreetViewPicker();
            this.rounds.splice(this.activeIndex, 1, next);
            this.pendingLocation = null;
            this.lookupMessage = 'setup.streetViewSelectionApplied';
        },
        async findPanorama(picker = null) {
            const location = this.selectedLocation;
            if (!location || this.locating) return;
            const revision = ++this.lookupRevision;
            this.locating = true;
            this.lookupMessage = 'setup.locatingPanorama';
            let timeout;
            const lookup = async () => {
                const maps = await this.mapsLoader();
                if (revision !== this.lookupRevision) return null;
                return new Promise(resolve => {
                    new maps.StreetViewService().getPanorama({ location, radius: 50 }, (result, status) => {
                        resolve(status === 'OK' ? result?.location?.pano : null);
                    });
                });
            };
            try {
                const panoramaId = await Promise.race([
                    lookup(),
                    new Promise((_, reject) => {
                        timeout = setTimeout(() => reject(new Error('Panorama lookup timed out')), LOOKUP_TIMEOUT_MS);
                    }),
                ]);
                if (revision !== this.lookupRevision) return;
                if (!panoramaId) throw new Error('Panorama unavailable');
                if (picker) {
                    this.setPickerPanorama(picker, panoramaId);
                } else {
                    this.activeRound.answerLat = String(location.lat);
                    this.activeRound.answerLng = String(location.lng);
                    this.activeRound.panoramaId = panoramaId;
                    if (!this.activeRound.heading) this.activeRound.heading = '0';
                    if (!this.activeRound.pitch) this.activeRound.pitch = '0';
                    this.pendingLocation = null;
                    this.lookupMessage = 'setup.panoramaFound';
                }
            } catch (error) {
                if (revision === this.lookupRevision) {
                    if (picker) this.closeStreetViewPicker();
                    else {
                        this.lookupRevision += 1;
                        this.locating = false;
                    }
                    this.lookupMessage = 'setup.panoramaNotFound';
                }
            } finally {
                clearTimeout(timeout);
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
            this.closeStreetViewPicker();
            const selectedId = this.activeId;
            this.rounds = moved;
            this.activeId = selectedId;
            this.emitRows();
        },
        remove(index) {
            const removed = removeRound(this.rounds, index);
            if (removed === this.rounds) return;
            this.closeStreetViewPicker();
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
