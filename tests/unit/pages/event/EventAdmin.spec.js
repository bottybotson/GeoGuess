import { shallowMount } from '@vue/test-utils';
import EventAdmin from '@/pages/event/EventAdmin.vue';

describe('EventAdmin', () => {
    it('shows draft management only for the current password account', async () => {
        let onChange;
        const unsubscribe = jest.fn();
        const hostClient = {
            subscribeAuth: jest.fn(callback => { onChange = callback; return unsubscribe; }),
            signOut: jest.fn(async () => { onChange(null); }),
        };
        const wrapper = shallowMount(EventAdmin, { propsData: { hostClient, mapsLoader: jest.fn() } });
        const setup = () => wrapper.findComponent({ name: 'EventSetup' });
        expect(setup().exists()).toBe(false);

        onChange({ uid: 'guest', providerData: [] });
        await wrapper.vm.$nextTick();
        expect(setup().exists()).toBe(false);
        expect(wrapper.find('form').exists()).toBe(true);

        onChange({ uid: 'host-a', providerData: [{ providerId: 'password' }] });
        await wrapper.vm.$nextTick();
        const first = setup().vm;
        expect(setup().props('adminHostUid')).toBe('host-a');
        onChange({ uid: 'host-b', providerData: [{ providerId: 'password' }] });
        await wrapper.vm.$nextTick();
        expect(setup().vm).not.toBe(first);
        expect(setup().props('adminHostUid')).toBe('host-b');

        await wrapper.vm.signOut();
        await wrapper.vm.$nextTick();
        expect(setup().exists()).toBe(false);
        wrapper.destroy();
        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});
