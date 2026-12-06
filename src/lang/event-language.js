import Vue from 'vue';
import VueI18n from 'vue-i18n';
import deCH from './event/de-CH.json';
import en from './event/en.json';

Vue.use(VueI18n);

export const EVENT_LANGUAGE_KEY = 'geoguess:event-language';
const defaultLocale = 'de-CH';
const messages = { [defaultLocale]: deCH, en };
const supported = locale => Object.prototype.hasOwnProperty.call(messages, locale);
const makeI18n = locale => new VueI18n({ locale, fallbackLocale: 'en', messages });

export function createEventLanguage() {
    try {
        const saved = window.localStorage.getItem(EVENT_LANGUAGE_KEY);
        return makeI18n(supported(saved) ? saved : defaultLocale);
    } catch {
        return makeI18n(defaultLocale);
    }
}

export function setEventLanguage(i18n, locale) {
    if (!supported(locale)) return;
    i18n.locale = locale;
    try { window.localStorage.setItem(EVENT_LANGUAGE_KEY, locale); }
    catch { /* Leave the current view usable when storage is unavailable. */ }
}

const standaloneEnglish = makeI18n('en');

export default {
    inject: { eventLanguage: { default: null } },
    methods: {
        eventText(key, values) {
            return (this.eventLanguage || standaloneEnglish).t(key, values);
        },
        eventCount(key, count) {
            return (this.eventLanguage || standaloneEnglish).tc(key, count);
        },
    },
};
