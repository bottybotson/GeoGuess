import { mount } from '@vue/test-utils';
import EventPanorama from '@/components/event/EventPanorama.vue';

function makeMaps(status) {
    const listeners = [];
    let currentStatus = arguments.length === 0 ? 'OK' : status;
    const panorama = {
        getStatus: jest.fn(() => currentStatus),
        setVisible: jest.fn(),
    };
    const maps = {
        StreetViewStatus: { OK: 'OK' },
        StreetViewPanorama: jest.fn(() => panorama),
        event: {
            addListener: jest.fn((target, name, callback) => {
                const listener = { target, name, callback, remove: jest.fn() };
                listeners.push(listener);
                return listener;
            }),
        },
    };
    return { maps, panorama, listeners, setStatus(value) { currentStatus = value; } };
}
const round = { id: 'r1', panoramaId: 'exact-pano-42', heading: 137, pitch: -8 };
async function flushPromises() {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('EventPanorama', () => {
    it('loads the exact panorama ID and initial heading and pitch', async () => {
        const { maps, panorama } = makeMaps();
        const mapsLoader = jest.fn().mockResolvedValue(maps);
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader } });
        await flushPromises();
        await wrapper.vm.$nextTick();

        expect(mapsLoader).toHaveBeenCalledTimes(1);
        expect(maps.StreetViewPanorama).toHaveBeenCalledWith(wrapper.vm.$refs.panorama, {
            pano: 'exact-pano-42',
            pov: { heading: 137, pitch: -8 },
            visible: true,
            addressControl: false,
        });
        expect(wrapper.vm.status).toBe('ready');
        expect(wrapper.find('.event-panorama__confirm').exists()).toBe(false);
        expect(maps.event.addListener).toHaveBeenCalledTimes(1);
        wrapper.destroy();
        expect(panorama.setVisible).toHaveBeenCalledWith(false);
    });

    it('confirms the walked-to panorama and current camera only after its coordinates arrive', async () => {
        const { maps, panorama, listeners } = makeMaps();
        const first = { pano: round.panoramaId, latLng: { lat: () => 45, lng: () => 8 } };
        panorama.getPano = jest.fn().mockReturnValue(round.panoramaId);
        panorama.getLocation = jest.fn().mockReturnValue(undefined);
        panorama.getPov = jest.fn().mockReturnValue({ heading: 137, pitch: -8 });
        const wrapper = mount(EventPanorama, { propsData: { round, picker: true, mapsLoader: () => Promise.resolve(maps) } });
        const confirm = wrapper.find('.event-panorama__confirm');
        const notify = name => listeners.find(listener => listener.name === name).callback();
        try {
            await flushPromises();
            await wrapper.vm.$nextTick();
            expect(confirm.element.disabled).toBe(true);

            panorama.getLocation.mockReturnValue(first);
            notify('position_changed');
            await wrapper.vm.$nextTick();
            expect(confirm.element.disabled).toBe(false);

            panorama.getPano.mockReturnValue('walked-to-next-panorama');
            await confirm.trigger('click');
            expect(wrapper.emitted('selection')).toBeUndefined();
            notify('pano_changed');
            await wrapper.vm.$nextTick();
            expect(confirm.element.disabled).toBe(true);

            panorama.getLocation.mockReturnValue({ pano: 'walked-to-next-panorama', latLng: { lat: () => 46.25, lng: () => 7.5 } });
            panorama.getPov.mockReturnValue({ heading: -12.5, pitch: 92 });
            notify('position_changed');
            await wrapper.vm.$nextTick();
            expect(confirm.element.disabled).toBe(true);

            panorama.getPov.mockReturnValue({ heading: -12.5, pitch: 23 });
            notify('pov_changed');
            await wrapper.vm.$nextTick();
            expect(confirm.element.disabled).toBe(false);
            await confirm.trigger('click');
            expect(wrapper.emitted('selection')).toEqual([[{
                panoramaId: 'walked-to-next-panorama', lat: 46.25, lng: 7.5, heading: 347.5, pitch: 23,
            }]]);
        } finally {
            wrapper.destroy();
        }
        expect(listeners.every(listener => listener.remove.mock.calls.length === 1)).toBe(true);
    });

    it('shows a retry action after a panorama status failure and removes the listener', async () => {
        const { maps, panorama, listeners } = makeMaps('ZERO_RESULTS');
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader: () => Promise.resolve(maps) } });
        await flushPromises();
        await wrapper.vm.$nextTick();
        expect(wrapper.vm.status).toBe('error');
        expect(wrapper.find('button').text()).toBe('Retry Street View');
        expect(panorama.setVisible).toHaveBeenCalledWith(false);
        expect(listeners[0].remove).toHaveBeenCalled();
        wrapper.destroy();
    });

    it('keeps an unset initial status loading until a later success event', async () => {
        const { maps, listeners, setStatus } = makeMaps(undefined);
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader: () => Promise.resolve(maps) } });
        await flushPromises();
        expect(wrapper.vm.status).toBe('loading');
        expect(wrapper.find('button').exists()).toBe(false);
        setStatus('OK');
        listeners[0].callback();
        expect(wrapper.vm.status).toBe('ready');
        wrapper.destroy();
    });

    it('fails with a retry action if a panorama never emits a terminal status within ten seconds', async () => {
        jest.useFakeTimers();
        const { maps } = makeMaps(undefined);
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader: () => Promise.resolve(maps) } });
        await flushPromises();
        expect(wrapper.vm.status).toBe('loading');
        jest.advanceTimersByTime(10000);
        await flushPromises();
        expect(wrapper.vm.status).toBe('error');
        expect(wrapper.find('button').text()).toBe('Retry Street View');
        wrapper.destroy();
        jest.useRealTimers();
    });

    it('keeps the current panorama and POV when unrelated round metadata changes', async () => {
        const { maps } = makeMaps();
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader: () => Promise.resolve(maps) } });
        await flushPromises();
        await wrapper.setProps({ round: { ...round, title: 'A public caption' } });
        await flushPromises();
        expect(maps.StreetViewPanorama).toHaveBeenCalledTimes(1);
        expect(wrapper.vm.panorama).not.toBe(null);
        wrapper.destroy();
    });

    it('fails closed after a ten second loader timeout and supports explicit retry', async () => {
        jest.useFakeTimers();
        let resolveLoader;
        const mapsLoader = jest.fn(() => new Promise((resolve) => { resolveLoader = resolve; }));
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader } });
        await flushPromises();
        jest.advanceTimersByTime(10000);
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(wrapper.vm.status).toBe('error');
        expect(wrapper.find('button').exists()).toBe(true);
        wrapper.find('button').trigger('click');
        await flushPromises();
        expect(mapsLoader).toHaveBeenCalledTimes(2);
        wrapper.destroy();
        if (resolveLoader) resolveLoader(makeMaps().maps);
        jest.useRealTimers();
    });

    it('ignores stale loads and status callbacks after a round change or unmount', async () => {
        let resolveFirst;
        const first = new Promise((resolve) => { resolveFirst = resolve; });
        const fresh = makeMaps();
        const mapsLoader = jest.fn().mockReturnValueOnce(first).mockResolvedValue(fresh.maps);
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader } });
        await wrapper.setProps({ round: { ...round, id: 'r2', panoramaId: 'next-pano', heading: 12 } });
        await flushPromises();
        await wrapper.vm.$nextTick();
        expect(fresh.maps.StreetViewPanorama).toHaveBeenCalledTimes(1);
        const stale = makeMaps();
        resolveFirst(stale.maps);
        await flushPromises();
        expect(stale.maps.StreetViewPanorama).not.toHaveBeenCalled();
        const callback = fresh.listeners[0].callback;
        wrapper.destroy();
        callback();
        expect(fresh.panorama.setVisible).toHaveBeenCalledWith(false);
    });

    it('resizes a retained panorama without resetting actual navigation, camera or zoom', async () => {
        jest.useFakeTimers();
        const observerBefore = window.ResizeObserver;
        let resize;
        const disconnect = jest.fn();
        window.ResizeObserver = jest.fn(callback => {
            resize = callback;
            return { observe: jest.fn(), disconnect };
        });
        const { maps, panorama } = makeMaps();
        maps.event.trigger = jest.fn();
        panorama.pano = 'walked-to-another-panorama';
        panorama.pov = { heading: 275, pitch: 12 };
        panorama.zoom = 3;
        panorama.setPano = jest.fn();
        panorama.setPov = jest.fn();
        panorama.setZoom = jest.fn();
        const loader = jest.fn().mockResolvedValue(maps);
        const wrapper = mount(EventPanorama, { propsData: { round, mapsLoader: loader, fill: true } });
        await flushPromises();
        expect(maps.StreetViewPanorama.mock.calls[0][1].controlSize).toBe(48);
        jest.runOnlyPendingTimers();
        await wrapper.setProps({ active: false });
        const count = maps.event.trigger.mock.calls.length;
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledTimes(count);
        await wrapper.setProps({ active: true, fill: true });
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledWith(panorama, 'resize');
        expect(maps.StreetViewPanorama).toHaveBeenCalledTimes(1);
        expect(loader).toHaveBeenCalledTimes(1);
        expect(panorama.pano).toBe('walked-to-another-panorama');
        expect(panorama.pov).toEqual({ heading: 275, pitch: 12 });
        expect(panorama.zoom).toBe(3);
        expect(panorama.setPano).not.toHaveBeenCalled();
        expect(panorama.setPov).not.toHaveBeenCalled();
        expect(panorama.setZoom).not.toHaveBeenCalled();
        wrapper.destroy();
        expect(disconnect).toHaveBeenCalledTimes(1);
        const finalCount = maps.event.trigger.mock.calls.length;
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledTimes(finalCount);
        window.ResizeObserver = observerBefore;
        jest.useRealTimers();
    });

    it('does not select a fallback panorama when the configured identifier is absent', async () => {
        const mapsLoader = jest.fn();
        const wrapper = mount(EventPanorama, {
            propsData: { round: { id: 'r1', heading: 0, pitch: 0 }, mapsLoader },
        });
        await wrapper.vm.$nextTick();
        expect(wrapper.vm.status).toBe('error');
        expect(mapsLoader).not.toHaveBeenCalled();
        wrapper.destroy();
    });
});
