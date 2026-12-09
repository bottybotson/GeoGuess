import { mount } from '@vue/test-utils';
import EventDraftLaunch from '@/components/event/EventDraftLaunch.vue';

describe('EventDraftLaunch', () => {
    const hostUid = 'draft-launch-test';
    const hostClient = { getIdToken: jest.fn().mockResolvedValue('host-token') };
    const eventId = 'game_' + 'a'.repeat(64);
    const seed = { hostUid, public: { title: 'Original snapshot', formatVersion: 2 }, private: { rounds: {} } };

    beforeEach(() => window.sessionStorage.clear());
    afterEach(() => window.sessionStorage.clear());

    it('retries the same snapshot after remounting, then allows another intentional launch', async () => {
        const createRequest = jest.fn()
            .mockRejectedValueOnce(new Error('connection lost'))
            .mockResolvedValue({ eventId, links: { host: `/event/${eventId}/host`, join: `/event/${eventId}/join`, presenter: `/event/${eventId}/present` } });
        const propsData = { hostClient, hostUid, seed, createRequest };
        const first = mount(EventDraftLaunch, { propsData });
        first.vm.begin();
        first.vm.begin();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(createRequest).toHaveBeenCalledTimes(1);
        const sent = createRequest.mock.calls[0][0];
        first.destroy();

        const second = mount(EventDraftLaunch, { propsData: { ...propsData, seed: null } });
        await second.vm.send(second.vm.pending);
        expect(createRequest.mock.calls[1][0]).toEqual(sent);
        expect(second.findAll('a')).toHaveLength(3);
        second.destroy();
        const third = mount(EventDraftLaunch, { propsData });
        await third.vm.$nextTick();
        expect(third.findAll('a')).toHaveLength(3);
        third.vm.begin();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(createRequest.mock.calls[2][0].requestId).not.toBe(sent.requestId);
        third.destroy();
    });
});
