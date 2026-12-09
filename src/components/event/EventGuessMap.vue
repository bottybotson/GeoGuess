<template>
    <section class="event-guess-map-container" :class="{ 'event-guess-map-container--fill': fill }">
        <ul v-if="hasAnswer && compareGuess" class="event-guess-map-comparison" :aria-label="eventText('map.legend')">
            <li><span class="event-guess-map-comparison__answer" aria-hidden="true">A</span>{{ eventText('map.actualLocation') }}</li>
            <li v-if="hasGuess"><span class="event-guess-map-comparison__guess" aria-hidden="true">G</span>{{ eventText('map.yourGuess') }}</li>
            <li v-else>{{ eventText('map.noSavedGuess') }}</li>
        </ul>
        <div class="event-guess-map-shell">
            <div ref="map" class="event-guess-map" role="application" :aria-label="mapLabel"></div>
            <div v-if="status === 'loading'" class="map-message" role="status" aria-live="polite">
                {{ eventText('map.loading') }}
            </div>
            <div v-else-if="status === 'error'" class="map-message map-error" role="alert">
                <p>{{ eventText('map.loadError') }}</p>
                <p>{{ eventText('map.reloadHint') }}</p>
                <button type="button" class="map-retry" @click="retry">{{ eventText('map.retry') }}</button>
            </div>
        </div>
        <p v-if="hasAnswer && !compareGuess" class="event-guess-map-legend" :aria-label="eventText('map.legend')">
            A — {{ eventText('map.correctLocation') }} · {{ hasGuess ? 'G — ' + eventText('map.savedGuess') : eventText('map.noSavedGuess') }}
        </p>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';

const WORLD_CENTER = { lat: 15, lng: 0 };
const LOAD_TIMEOUT_MS = 15000;
const CIRCLE_SYMBOL = 'M -1,0 a 1,1 0 1,0 2,0 a 1,1 0 1,0 -2,0';
const SQUARE_SYMBOL = 'M -1,-1 H 1 V 1 H -1 Z';

function validCoords(value) {
    return !!value && Number.isFinite(value.lat) && Number.isFinite(value.lng) &&
        value.lat >= -90 && value.lat <= 90 && value.lng >= -180 && value.lng <= 180;
}

export default {
    name: 'EventGuessMap',
    mixins: [eventLanguage],
    props: {
        mapsLoader: { type: Function, required: true },
        disabled: { type: Boolean, default: false },
        selected: { type: Object, default: null },
        answer: { type: Object, default: null },
        active: { type: Boolean, default: true },
        fill: { type: Boolean, default: false },
        gestureHandling: { type: String, default: 'auto' },
        compareGuess: { type: Boolean, default: false },
        selectionLabel: { type: String, default: '' },
    },
    data() {
        return {
            map: null,
            marker: null,
            answerMarker: null,
            comparisonLine: null,
            clickListener: null,
            generation: 0,
            mapsApi: null,
            status: 'loading',
            timeoutId: null,
            resizeObserver: null,
            resizeFrame: null,
        };
    },
    computed: {
        hasAnswer() { return validCoords(this.answer); },
        hasGuess() { return validCoords(this.selected); },
        mapLabel() {
            if (this.selectionLabel) return this.selectionLabel;
            if (!this.hasAnswer) return this.eventText('map.guessMap');
            return this.eventText(this.hasGuess ? 'map.answerAndGuess' : 'map.answerOnly');
        },
        guessTitle() { return this.selectionLabel || this.eventText('map.yourGuess'); },
        answerTitle() { return this.eventText(this.compareGuess ? 'map.actualLocation' : 'map.correctLocation'); },
    },
    watch: {
        selected(value) { this.updateMarker(value); this.updateComparison(); this.fitReveal(); },
        answer() { this.updateAnswer(); },
        guessTitle(value) { if (this.marker) this.marker.setTitle(value); },
        answerTitle(value) { if (this.answerMarker) this.answerMarker.setTitle(value); },
        mapsLoader() { this.createMap(); },
        active(value) { if (value) this.queueResize(); },
        fill() { this.queueResize(); },
        gestureHandling(value) { if (this.map) this.map.setOptions({ gestureHandling: value }); },
    },
    mounted() {
        this.createMap();
        window.addEventListener('resize', this.queueResize);
        if (window.ResizeObserver) {
            this.resizeObserver = new window.ResizeObserver(this.queueResize);
            this.resizeObserver.observe(this.$refs.map);
        }
    },
    beforeDestroy() {
        this.generation += 1;
        window.removeEventListener('resize', this.queueResize);
        if (this.resizeObserver) this.resizeObserver.disconnect();
        this.disposeMap();
    },
    methods: {
        queueResize() {
            const generation = this.generation;
            this.$nextTick(() => {
                if (generation !== this.generation || !this.active || !this.map) return;
                if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
                this.resizeFrame = window.requestAnimationFrame(() => {
                    this.resizeFrame = null;
                    if (generation !== this.generation || !this.active || !this.map) return;
                    // Google needs a resize after a display:none panel becomes visible.
                    // Keep the guest's viewport; toggling must never recenter their pin.
                    const center = typeof this.map.getCenter === 'function' ? this.map.getCenter() : null;
                    if (typeof this.mapsApi.event.trigger === 'function') this.mapsApi.event.trigger(this.map, 'resize');
                    if (this.hasAnswer) this.fitReveal();
                    else if (center && typeof this.map.setCenter === 'function') this.map.setCenter(center);
                });
            });
        },
        async createMap() {
            const generation = ++this.generation;
            this.disposeMap();
            this.status = 'loading';
            try {
                const maps = await Promise.race([
                    this.mapsLoader(),
                    new Promise((resolve, reject) => {
                        this.timeoutId = setTimeout(() => reject(new Error('Map load timed out')), LOAD_TIMEOUT_MS);
                    }),
                ]);
                if (generation !== this.generation) return;
                if (!maps || typeof maps.Map !== 'function' || typeof maps.Marker !== 'function' ||
                    !maps.event || typeof maps.event.addListener !== 'function') {
                    throw new Error('Invalid Maps API');
                }
                const map = new maps.Map(this.$refs.map, {
                    center: WORLD_CENTER,
                    zoom: 2,
                    mapTypeId: 'roadmap',
                    streetViewControl: false,
                    clickableIcons: false,
                    fullscreenControl: false,
                    gestureHandling: this.gestureHandling,
                    ...(this.fill ? { controlSize: 48 } : {}),
                });
                this.map = map;
                this.mapsApi = maps;
                this.status = 'ready';
                this.clickListener = maps.event.addListener(map, 'click', (event) => {
                    if (!this.active || this.disabled || this.hasAnswer || generation !== this.generation || !event || !event.latLng) return;
                    const lat = typeof event.latLng.lat === 'function' ? event.latLng.lat() : NaN;
                    const lng = typeof event.latLng.lng === 'function' ? event.latLng.lng() : NaN;
                    const coords = { lat, lng };
                    if (!validCoords(coords)) return;
                    this.updateMarker(coords, maps);
                    this.$emit('select', { lat, lng });
                });
                this.updateMarker(this.selected, maps);
                this.updateAnswer();
                this.queueResize();
            } catch (error) {
                if (generation === this.generation) {
                    this.disposeMap();
                    this.status = 'error';
                    this.$emit('map-error');
                }
            } finally {
                if (generation === this.generation && this.timeoutId) {
                    clearTimeout(this.timeoutId);
                    this.timeoutId = null;
                }
            }
        },
        retry() {
            if (this.status !== 'error') return;
            this.createMap();
        },
        disposeMap() {
            if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
            this.resizeFrame = null;
            if (this.timeoutId) {
                clearTimeout(this.timeoutId);
                this.timeoutId = null;
            }
            if (this.clickListener && typeof this.clickListener.remove === 'function') {
                try { this.clickListener.remove(); } catch (error) { /* Provider listener may already be disposed. */ }
            }
            this.clickListener = null;
            if (this.marker && typeof this.marker.setMap === 'function') {
                try { this.marker.setMap(null); } catch (error) { /* Provider map may already be disposed. */ }
            }
            this.marker = null;
            if (this.answerMarker && typeof this.answerMarker.setMap === 'function') {
                try { this.answerMarker.setMap(null); } catch (error) { /* Provider map may already be disposed. */ }
            }
            this.answerMarker = null;
            this.removeComparison();
            this.map = null;
            this.mapsApi = null;
        },
        updateAnswer() {
            if (!this.map) return;
            this.updateComparison();
            if (!this.hasAnswer) {
                if (this.answerMarker) this.answerMarker.setMap(null);
                this.answerMarker = null;
                if (typeof this.map.setOptions === 'function') this.map.setOptions({ maxZoom: null });
                return;
            }
            const position = { lat: this.answer.lat, lng: this.answer.lng };
            if (!this.answerMarker) {
                this.answerMarker = new this.mapsApi.Marker({
                    map: this.map, position, title: this.answerTitle,
                    label: { text: 'A', color: '#fff', fontWeight: 'bold' },
                    ...(this.compareGuess ? {
                        icon: { path: SQUARE_SYMBOL, scale: 12, fillColor: '#9d281c', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
                    } : {}),
                });
            } else {
                this.answerMarker.setPosition(position);
            }
            this.fitReveal();
        },
        updateComparison() {
            if (!this.map || !this.compareGuess || !this.hasAnswer || !this.hasGuess ||
                typeof this.mapsApi.Polyline !== 'function') {
                this.removeComparison();
                return;
            }
            const path = [this.selected, this.answer].map(({ lat, lng }) => ({ lat, lng }));
            if (this.comparisonLine) {
                this.comparisonLine.setPath(path);
                return;
            }
            this.comparisonLine = new this.mapsApi.Polyline({
                map: this.map,
                path,
                clickable: false,
                strokeOpacity: 0,
                icons: [{
                    icon: { path: CIRCLE_SYMBOL, scale: 3, fillColor: '#17212b', fillOpacity: 1,
                        strokeColor: '#fff', strokeOpacity: 1, strokeWeight: 1 },
                    offset: '0',
                    repeat: '12px',
                }],
            });
        },
        removeComparison() {
            if (this.comparisonLine) this.comparisonLine.setMap(null);
            this.comparisonLine = null;
        },
        fitReveal() {
            if (!this.map || !this.hasAnswer) return;
            const bounds = new this.mapsApi.LatLngBounds();
            bounds.extend({ lat: this.answer.lat, lng: this.answer.lng });
            if (this.hasGuess) bounds.extend({ lat: this.selected.lat, lng: this.selected.lng });
            // Bound the zoom for coincident pins and unanswered rounds, too.
            this.map.setOptions({ maxZoom: 16 });
            this.map.fitBounds(bounds, this.fill ? 32 : 56);
        },
        updateMarker(value, api) {
            if (!this.map) return;
            if (!validCoords(value)) {
                if (this.marker) this.marker.setMap(null);
                this.marker = null;
                return;
            }
            if (!this.marker) {
                const maps = api || this.mapsApi;
                if (!maps || !maps.Marker) return;
                this.marker = new maps.Marker({
                    map: this.map, position: { lat: value.lat, lng: value.lng },
                    title: this.guessTitle, label: { text: 'G', color: '#fff', fontWeight: 'bold' },
                    icon: { path: CIRCLE_SYMBOL,
                        scale: 12, fillColor: '#145b9e', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
                });
            } else {
                this.marker.setPosition({ lat: value.lat, lng: value.lng });
                this.marker.setMap(this.map);
            }
        },
    },
};
</script>

<style scoped>
.event-guess-map-container { min-width: 0; }
.event-guess-map-container--fill { height: 100%; display: flex; flex-direction: column; }
.event-guess-map-container--fill .event-guess-map-shell { flex: 1; height: auto; min-height: 0; }
.event-guess-map-container--fill .event-guess-map { min-height: 0; }
.event-guess-map-container--fill .event-guess-map-legend { flex: none; font-size: 0.875rem; }
.event-guess-map-shell { position: relative; width: 100%; min-height: 18rem; height: 42vh; background: #eef2f5; }
.event-guess-map { width: 100%; height: 100%; min-height: 18rem; }
.map-message { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.75rem; padding: 1rem; text-align: center; background: rgba(238, 242, 245, 0.94); font-size: 1rem; }
.map-message p { margin: 0; }
.event-guess-map-legend { margin: 0.5rem 0 0; font: inherit; }
.event-guess-map-comparison { display: flex; flex: none; flex-wrap: wrap; gap: 0.35rem 1rem; padding: 0; margin: 0 0 0.5rem; list-style: none; font-weight: 700; }
.event-guess-map-comparison li { display: flex; align-items: center; gap: 0.4rem; }
.event-guess-map-comparison span { display: inline-grid; place-items: center; min-width: 1.5rem; min-height: 1.5rem; color: #fff; font-size: 0.875rem; }
.event-guess-map-comparison__answer { background: #9d281c; }
.event-guess-map-comparison__guess { border-radius: 50%; background: #145b9e; }
.map-retry { min-height: 3rem; padding: 0.65rem 1.25rem; border: 0; border-radius: 0.25rem; background: #174ea6; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
.map-retry:focus { outline: 3px solid #111; outline-offset: 2px; }
</style>
