<template>
    <section class="event-panorama" :class="{ 'event-panorama--fill': fill }" :aria-label="eventText('panorama.label')" aria-live="polite">
        <div ref="panorama" class="event-panorama__view"></div>
        <div v-if="status !== 'ready'" class="event-panorama__message" role="status">
            <p>{{ message }}</p>
            <button v-if="status === 'error'" type="button" @click="loadPanorama">
                {{ eventText('panorama.retry') }}
            </button>
        </div>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
const LOAD_TIMEOUT_MS = 10000;

function validRound(round) {
    return !!round && typeof round.id === 'string' && round.id.length > 0 &&
        typeof round.panoramaId === 'string' && round.panoramaId.length > 0 && round.panoramaId.length <= 512 &&
        Number.isFinite(round.heading) && round.heading >= 0 && round.heading < 360 &&
        Number.isFinite(round.pitch) && round.pitch >= -90 && round.pitch <= 90;
}

export default {
    name: 'EventPanorama',
    mixins: [eventLanguage],
    props: {
        round: { type: Object, required: true },
        mapsLoader: { type: Function, required: true },
        active: { type: Boolean, default: true },
        fill: { type: Boolean, default: false },
    },
    data() {
        return { status: 'loading', generation: 0, panorama: null, listeners: [], statusTimeout: null, mapsApi: null, resizeObserver: null, resizeFrame: null };
    },
    computed: {
        message() {
            if (this.status === 'ready') return '';
            if (this.status === 'error') return this.eventText('panorama.error');
            if (!validRound(this.round)) return this.eventText('panorama.unavailable');
            return this.eventText('panorama.loading');
        },
        roundKey() {
            if (!validRound(this.round)) return '';
            return [this.round.id, this.round.panoramaId, this.round.heading, this.round.pitch].join('|');
        },
    },
    watch: {
        roundKey() {
            this.loadPanorama();
        },
        mapsLoader() { this.loadPanorama(); },
        active(value) { if (value) this.queueResize(); },
        fill() { this.queueResize(); },
    },
    mounted() {
        this.loadPanorama();
        window.addEventListener('resize', this.queueResize);
        if (window.ResizeObserver) {
            this.resizeObserver = new window.ResizeObserver(this.queueResize);
            this.resizeObserver.observe(this.$refs.panorama);
        }
    },
    beforeDestroy() {
        this.generation += 1;
        window.removeEventListener('resize', this.queueResize);
        if (this.resizeObserver) this.resizeObserver.disconnect();
        this.disposePanorama();
    },
    methods: {
        queueResize() {
            const generation = this.generation;
            this.$nextTick(() => {
                if (generation !== this.generation || !this.active || !this.panorama) return;
                if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
                this.resizeFrame = window.requestAnimationFrame(() => {
                    this.resizeFrame = null;
                    if (generation !== this.generation || !this.active || !this.panorama) return;
                    // Do not reset pano/POV/zoom: guests may have walked away from the clue.
                    if (typeof this.mapsApi.event.trigger === 'function') this.mapsApi.event.trigger(this.panorama, 'resize');
                });
            });
        },
        disposePanorama() {
            if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
            this.resizeFrame = null;
            this.mapsApi = null;
            clearTimeout(this.statusTimeout);
            this.statusTimeout = null;
            this.listeners.forEach((listener) => {
                if (listener && typeof listener.remove === 'function') listener.remove();
            });
            this.listeners = [];
            if (this.panorama) {
                this.panorama.setVisible(false);
                this.panorama = null;
            }
        },
        async loadPanorama() {
            const generation = ++this.generation;
            this.disposePanorama();
            if (!validRound(this.round) || typeof this.mapsLoader !== 'function') {
                this.status = 'error';
                return;
            }
            this.status = 'loading';
            let timeout;
            try {
                const maps = await Promise.race([
                    Promise.resolve().then(() => this.mapsLoader()),
                    new Promise((_, reject) => {
                        timeout = setTimeout(() => reject(new Error('Maps load timed out')), LOAD_TIMEOUT_MS);
                    }),
                ]);
                if (generation !== this.generation) return;
                if (!maps || !maps.StreetViewPanorama || !maps.event || typeof maps.event.addListener !== 'function') {
                    throw new Error('Street View API unavailable');
                }
                const round = this.round;
                const panorama = new maps.StreetViewPanorama(this.$refs.panorama, {
                    pano: round.panoramaId,
                    pov: { heading: round.heading, pitch: round.pitch },
                    visible: true,
                    addressControl: false,
                    ...(this.fill ? { controlSize: 48 } : {}),
                });
                this.panorama = panorama;
                this.mapsApi = maps;
                this.queueResize();
                const checkStatus = () => {
                    if (generation !== this.generation) return;
                    const ok = maps.StreetViewStatus ? maps.StreetViewStatus.OK : 'OK';
                    const status = panorama.getStatus();
                    if (status === ok) {
                        clearTimeout(this.statusTimeout);
                        this.statusTimeout = null;
                        this.status = 'ready';
                    }
                    else if (status === 'ZERO_RESULTS' || status === 'UNKNOWN_ERROR') {
                        this.status = 'error';
                        this.disposePanorama();
                    }
                };
                this.listeners.push(maps.event.addListener(panorama, 'status_changed', checkStatus));
                this.statusTimeout = setTimeout(() => {
                    if (generation !== this.generation) return;
                    this.status = 'error';
                    this.disposePanorama();
                }, LOAD_TIMEOUT_MS);
                checkStatus();
            } catch (error) {
                if (generation === this.generation) {
                    this.status = 'error';
                    this.disposePanorama();
                }
            } finally {
                clearTimeout(timeout);
            }
        },
    },
};
</script>

<style scoped>
.event-panorama { position: relative; min-height: 18rem; width: 100%; }
.event-panorama__view { min-height: 18rem; width: 100%; }
.event-panorama--fill, .event-panorama--fill .event-panorama__view { height: 100%; min-height: 0; }
.event-panorama__message { position: absolute; inset: 0; display: grid; place-content: center; gap: 1rem; padding: 1rem; background: #f3f6f8; color: #17212b; text-align: center; font-size: 1.25rem; }
.event-panorama__message p { margin: 0; }
.event-panorama__message button { min-height: 3.5rem; padding: 0.5rem 1.25rem; font-size: 1.25rem; font-weight: 700; }
</style>
