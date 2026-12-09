<template>
    <fieldset class="round-reveal-images-editor">
        <legend>{{ eventText('revealImages.title') }}</legend>
        <div v-for="(image, index) in value" :key="index" class="round-reveal-images-editor__image">
            <label>
                {{ eventText('revealImages.url') }}
                <input type="url" :value="image.url" :maxlength="limits.url" @input="update(index, 'url', $event.target.value)">
            </label>
            <label>
                {{ eventText('revealImages.alt') }}
                <input type="text" :value="image.alt" :maxlength="limits.alt" @input="update(index, 'alt', $event.target.value)">
            </label>
            <label>
                {{ eventText('revealImages.caption') }}
                <input type="text" :value="image.caption" :maxlength="limits.caption" @input="update(index, 'caption', $event.target.value)">
            </label>
            <button type="button" @click="$emit('input', value.filter((item, position) => index !== position))">
                {{ eventText('revealImages.remove') }}
            </button>
        </div>
        <button v-if="value.length < maxImages" type="button" @click="$emit('input', [...value, { url: '', alt: '', caption: '' }])">
            {{ eventText('revealImages.add') }}
        </button>
        <p v-if="invalid" role="status">{{ eventText('revealImages.invalid') }}</p>
    </fieldset>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import { MAX_REVEAL_IMAGES, REVEAL_IMAGE_LIMITS, normalizeRevealImages } from '@/event/reveal-images';

export default {
    name: 'RoundRevealImagesEditor',
    mixins: [eventLanguage],
    props: { value: { type: Array, default: () => [] } },
    data: () => ({ maxImages: MAX_REVEAL_IMAGES, limits: REVEAL_IMAGE_LIMITS }),
    computed: {
        invalid() {
            try { normalizeRevealImages(this.value); return false; }
            catch { return true; }
        },
    },
    methods: {
        update(index, key, value) {
            this.$emit('input', this.value.map((image, position) => index === position ? { ...image, [key]: value } : image));
        },
    },
};
</script>

<style scoped>
.round-reveal-images-editor { padding: 1rem; min-width: 0; }
.round-reveal-images-editor__image { display: grid; gap: .5rem; margin-block-end: .75rem; }
label { display: grid; gap: .25rem; }
input { min-height: 44px; width: 100%; border: 1px solid currentColor; border-radius: .25rem; padding: .4rem; }
button { justify-self: start; min-height: 44px; text-decoration: underline; }
</style>
