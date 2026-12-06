<template>
    <v-app>
        <div v-if="isEventRoute" class="event-language">
            <label for="event-language-choice">{{ eventI18n.t('common.language') }}</label>
            <select id="event-language-choice" :value="eventI18n.locale" @change="chooseEventLanguage($event.target.value)">
                <option value="de-CH" lang="de-CH">Deutsch (Schweiz)</option>
                <option value="en" lang="en">English</option>
            </select>
        </div>
        <router-view />
        <v-alert
            v-model="updateAvailable"
            id="alertUpdate"
            dark
            type="info"
            elevation="3"
            prominent
            dismissible
        >
            <v-row align="center">
                <v-col class="grow">
                    {{ isEventRoute ? eventI18n.t('common.updateAvailable') : $t('AlertUpdate.label') }}
                </v-col>
                <v-col class="shrink">
                    <v-btn @click="refreshApp">{{ isEventRoute ? eventI18n.t('common.update') : $t('AlertUpdate.btn') }}</v-btn>
                </v-col>
            </v-row>
        </v-alert>
    </v-app>
</template>

<script>
import { createEventLanguage, setEventLanguage } from '@/lang/event-language';

export default {
    name: 'App',
    data() {
        return {
            refreshing: false,
            registration: null,
            updateAvailable: false,
            eventI18n: createEventLanguage(),
            originalDocumentLanguage: document.documentElement.lang,
        };
    },
    provide() {
        return { eventLanguage: this.eventI18n };
    },
    computed: {
        isEventRoute() {
            return !!this.$route && /^event-/.test(this.$route.name || '');
        },
        documentLanguage() {
            return this.isEventRoute ? this.eventI18n.locale : this.originalDocumentLanguage;
        },
    },
    watch: {
        documentLanguage: {
            immediate: true,
            handler(language) { document.documentElement.lang = language; },
        },
    },
    beforeDestroy() { document.documentElement.lang = this.originalDocumentLanguage; },
    created() {
        // Listen for our custom event from the SW registration
        document.addEventListener('swUpdated', this.setUpdate, { once: true });
        if(navigator.serviceWorker)
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                // Prevent multiple refreshes
                if (this.refreshing) return;
                this.refreshing = true;

                window.location.reload();
            });
    },
    methods:{
        chooseEventLanguage(locale) {
            setEventLanguage(this.eventI18n, locale);
        },
        setUpdate(event) {
            this.registration = event.detail;
            this.updateAvailable = true;
        },

        refreshApp() {
            this.updateAvailable = false;
            if (!this.registration || !this.registration.waiting)
                return;
            this.registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        },
    }
};
</script>

<style lang="scss" scoped>
.event-language {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.25rem 0.5rem;
    padding: 0.25rem 1rem;
    color: #17212b;
    background: #fff;
}
.event-language select {
    min-height: 44px;
    max-width: 100%;
    padding: 0.25rem;
    border: 1px solid #687989;
    border-radius: 0.25rem;
    appearance: auto;
    font: inherit;
}
.event-language select:focus-visible { outline: 3px solid #145b9e; outline-offset: 2px; }

#alertUpdate{
    position: fixed;
    bottom: 2%;
    right: 5%;
    width: 90%;
}
</style>

<style>
.gm-style {
  background-color: var(--v-gmapBg-base) !important;
}
</style>
