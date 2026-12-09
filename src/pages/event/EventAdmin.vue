<template>
    <div class="event-admin">
        <header>
            <template v-if="hostUid">
                <button type="button" :disabled="busy" @click="signOut">{{ eventText('host.signOut') }}</button>
            </template>
            <template v-else>
                <h1>{{ eventText('setup.drafts') }}</h1>
                <p v-if="checking" role="status">{{ eventText('host.checkSession') }}</p>
                <form v-else @submit.prevent="signIn">
                    <label for="event-admin-email">{{ eventText('host.email') }}</label>
                    <input id="event-admin-email" v-model="email" type="email" autocomplete="username" required>
                    <label for="event-admin-password">{{ eventText('host.password') }}</label>
                    <input id="event-admin-password" v-model="password" type="password" autocomplete="current-password" required>
                    <button type="submit" :disabled="busy || !hostClient || !email.trim() || !password">{{ eventText('host.signIn') }}</button>
                </form>
            </template>
            <p v-if="error" role="alert">{{ eventText(error) }}</p>
            <button v-if="authFailed" type="button" :disabled="busy" @click="observe">{{ eventText('common.reconnect') }}</button>
        </header>
        <EventSetup v-if="hostUid" :key="hostUid" admin-mode :admin-host-uid="hostUid" :maps-loader="mapsLoader">
            <template #launch="{ event }">
                <EventDraftLaunch :seed="event" :host-uid="hostUid" :host-client="hostClient" />
            </template>
        </EventSetup>
    </div>
</template>

<script>
import eventLanguage from '@/lang/event-language';
import EventDraftLaunch from '@/components/event/EventDraftLaunch.vue';
import EventSetup from './EventSetup.vue';

export default {
    name: 'EventAdmin',
    mixins: [eventLanguage],
    components: { EventDraftLaunch, EventSetup },
    props: {
        hostClient: { type: Object, default: null },
        mapsLoader: { type: Function, required: true },
    },
    data: () => ({
        hostUid: '', email: '', password: '', checking: true, busy: false,
        error: '', authFailed: false, unsubscribe: null, generation: 0,
    }),
    watch: { hostClient() { this.observe(); } },
    mounted() { this.observe(); },
    beforeDestroy() {
        this.generation += 1;
        if (this.unsubscribe) this.unsubscribe();
    },
    methods: {
        observe() {
            const generation = ++this.generation;
            if (this.unsubscribe) this.unsubscribe();
            this.hostUid = '';
            this.checking = true;
            this.busy = false;
            this.authFailed = false;
            this.error = '';
            if (!this.hostClient) {
                this.checking = false;
                this.error = 'host.accountStatusError';
                return;
            }
            this.unsubscribe = this.hostClient.subscribeAuth(user => {
                if (generation !== this.generation) return;
                this.checking = false;
                this.hostUid = user?.providerData?.some(provider => provider?.providerId === 'password') ? user.uid : '';
            }, () => {
                if (generation !== this.generation) return;
                this.checking = false;
                this.authFailed = true;
                this.hostUid = '';
                this.error = 'host.accountStatusError';
            });
        },
        async signIn() {
            if (this.busy || !this.hostClient || !this.email.trim() || !this.password) return;
            const generation = this.generation;
            this.error = '';
            this.busy = true;
            try {
                await this.hostClient.signIn(this.email, this.password);
                if (generation === this.generation) {
                    this.password = '';
                    if (this.authFailed) this.observe();
                }
            } catch (error) {
                if (generation === this.generation) this.error = 'host.signInError';
            } finally {
                if (generation === this.generation) this.busy = false;
            }
        },
        async signOut() {
            if (this.busy) return;
            const generation = this.generation;
            this.hostUid = '';
            this.busy = true;
            this.error = '';
            try {
                await this.hostClient.signOut();
            } catch (error) {
                if (generation === this.generation) {
                    this.authFailed = true;
                    this.error = 'host.signOutError';
                }
            } finally {
                if (generation === this.generation) this.busy = false;
            }
        },
    },
};
</script>

<style scoped>
.event-admin header { max-width: 54rem; margin: 0 auto; padding: 1rem; }
.event-admin form { display: grid; max-width: 24rem; gap: 0.5rem; }
.event-admin button, .event-admin input { min-height: 2.75rem; padding: 0.5rem; font: inherit; }
</style>
