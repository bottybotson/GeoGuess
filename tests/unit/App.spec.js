

import App from '@/App';
import { createLocalVue, mount, shallowMount } from '@vue/test-utils';
import Router from 'vue-router';
import eventLanguage, { EVENT_LANGUAGE_KEY } from '@/lang/event-language';
import appInit from './testutils/appInit';

global.document.addEventListener = jest.fn();
global.navigator.serviceWorker = {addEventListener: jest.fn()};
const args = appInit(createLocalVue());

const factory = () => {
	return shallowMount(App, {
		...args,
	});
};


describe('App.vue', () => {


	it('methods: setUpdate should set update datas', () => {
		const wrapper = factory();
		const event = {
			detail: { waiting: {
				postMessage: jest.fn(),
			}}
		};

		wrapper.vm.setUpdate(event);

		expect(wrapper.vm.updateAvailable).toEqual(true);
		expect(wrapper.vm.registration).toEqual(event.detail);
	});

	it('methods: refreshApp should do nothing', () => {
		const wrapper = factory();
		wrapper.setData({
			registration: { }
		});


		wrapper.vm.refreshApp();

		expect(wrapper.vm.updateAvailable).toEqual(false);	
	
	});

	it('methods: refreshApp should postMessage SKIP_WAITING', () => {
		const wrapper = factory();
		wrapper.setData({
			registration: {
				waiting: {
					postMessage: jest.fn(),
				}
			}
		});

		wrapper.vm.refreshApp();

		expect(wrapper.vm.updateAvailable).toEqual(false);
		expect(wrapper.vm.registration.waiting.postMessage).toHaveBeenCalledWith({type:'SKIP_WAITING'});
	});
	
});

describe('event language selector', () => {
    const EventView = {
        mixins: [eventLanguage],
        data: () => ({ pin: '' }),
        render(h) {
            return h('section', [
                h('p', this.eventText('common.language')),
                h('input', {
                    domProps: { value: this.pin },
                    on: { input: event => { this.pin = event.target.value; } },
                }),
            ]);
        },
    };

    async function openEvent() {
        const router = new Router({
            mode: 'abstract',
            routes: [{ path: '/event/fixture/join', name: 'event-join', component: EventView }],
        });
        await router.push('/event/fixture/join');
        return mount(App, { ...args, router, stubs: { 'v-app': true, 'v-alert': true } });
    }

    afterEach(() => localStorage.removeItem(EVENT_LANGUAGE_KEY));

    it('defaults to de-CH, switches without replacing the event view, and remembers English', async () => {
        localStorage.removeItem(EVENT_LANGUAGE_KEY);
        const wrapper = await openEvent();
        const view = wrapper.findComponent(EventView);
        expect(wrapper.find('select').element.value).toBe('de-CH');
        expect(document.documentElement.lang).toBe('de-CH');
        expect(view.find('p').text()).toBe('Sprache');
        await view.find('input').setValue('selected pin');
        await wrapper.find('select').setValue('en');
        expect(wrapper.findComponent(EventView).vm).toBe(view.vm);
        expect(view.find('input').element.value).toBe('selected pin');
        expect(view.find('p').text()).toBe('Language');
        expect(document.documentElement.lang).toBe('en');
        wrapper.destroy();

        const reopened = await openEvent();
        expect(reopened.find('select').element.value).toBe('en');
        expect(reopened.findComponent(EventView).find('p').text()).toBe('Language');
        reopened.destroy();
    });
});
