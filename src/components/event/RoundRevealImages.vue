<template>
    <section v-if="images.length" class="round-reveal-images" :aria-label="eventText('revealImages.title')">
        <figure v-if="!failed">
            <img :key="position" :src="current.url" :alt="current.alt" referrerpolicy="no-referrer" @error="failed = true">
            <figcaption v-if="current.caption">{{ current.caption }}</figcaption>
        </figure>
        <p v-else role="status">{{ eventText('revealImages.unavailable') }}</p>
        <div v-if="images.length > 1" class="round-reveal-images__controls">
            <button type="button" :disabled="position === 0" @click="select(position - 1)">{{ eventText('revealImages.previous') }}</button>
            <button type="button" :disabled="position === images.length - 1" @click="select(position + 1)">{{ eventText('revealImages.next') }}</button>
        </div>
    </section>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import { normalizeRevealImages } from '@/event/reveal-images';

export default {
    name: 'RoundRevealImages',
    mixins: [eventLanguage],
    props: { value: { type: Array, default: () => [] } },
    data: () => ({ position: 0, failed: false }),
    computed: {
        images() {
            try { return normalizeRevealImages(this.value); }
            catch { return []; }
        },
        current() { return this.images[this.position]; },
    },
    watch: {
        value() { this.select(0); },
    },
    methods: {
        select(position) { this.position = position; this.failed = false; },
    },
};
</script>

<style scoped>
.round-reveal-images { width: min(100%, 68rem); margin: 1rem auto; text-align: center; }
img { display: block; margin: auto; max-width: 100%; max-height: 62vh; object-fit: contain; }
figcaption { padding: .5rem; overflow-wrap: anywhere; }
.round-reveal-images__controls { display: flex; flex-wrap: wrap; justify-content: center; gap: .75rem; }
button { min-height: 44px; border: 1px solid currentColor; border-radius: .25rem; padding: .5rem 1rem; }
button:disabled { opacity: .6; }
</style>
