import { mount } from '@vue/test-utils';
import EventGuessMap from '@/components/event/EventGuessMap.vue';
import { createEventLanguage } from '@/lang/event-language';

function makeMaps() {
    const listeners = [];
    const markers = [];
    const line = { setPath: jest.fn(), setMap: jest.fn() };
    const map = { options: null, fitBounds: jest.fn(), setOptions: jest.fn() };
    const maps = {
        LatLngBounds: jest.fn(() => ({ extend: jest.fn() })),
        Map: jest.fn((element, options) => { map.options = options; return map; }),
        Marker: jest.fn((options) => {
            const marker = {
                options,
                setPosition: jest.fn((position) => { marker.position = position; }),
                setMap: jest.fn((value) => { marker.map = value; }),
                setTitle: jest.fn(),
            };
            markers.push(marker);
            return marker;
        }),
        Polyline: jest.fn(() => line),
        event: {
            addListener: jest.fn((target, event, callback) => {
                const listener = { target, event, callback, remove: jest.fn() };
                listeners.push(listener);
                return listener;
            }),
        },
    };
    return { maps, map, markers, listeners, line };
}
const click = (lat, lng) => ({ latLng: { lat: () => lat, lng: () => lng } });

async function mounted(propsData) {
    const wrapper = mount(EventGuessMap, { propsData });
    await Promise.resolve();
    await wrapper.vm.$nextTick();
    return wrapper;
}

describe('EventGuessMap', () => {
    it('starts at a neutral world view and emits plain validated coordinates on map click', async () => {
        const { maps, map, markers } = makeMaps();
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps) });
        expect(maps.Map).toHaveBeenCalledWith(wrapper.vm.$refs.map, expect.objectContaining({
            center: { lat: 15, lng: 0 }, zoom: 2,
        }));
        maps.event.addListener.mock.calls[0][2](click(47.5, -122.3));
        expect(wrapper.emitted('select')).toEqual([[{ lat: 47.5, lng: -122.3 }]]);
        expect(Object.getPrototypeOf(wrapper.emitted('select')[0][0])).toBe(Object.prototype);
        expect(markers).toHaveLength(1);
        expect(markers[0].options.position).toEqual({ lat: 47.5, lng: -122.3 });
        expect(markers[0].options.map).toBe(map);
        wrapper.destroy();
    });

    it('ignores clicks while disabled and rejects malformed or out of range coordinates', async () => {
        const { maps } = makeMaps();
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps), disabled: true });
        const clickHandler = maps.event.addListener.mock.calls[0][2];
        clickHandler(click(0, 0));
        await wrapper.setProps({ disabled: false });
        clickHandler(click(91, 0));
        clickHandler(click(0, -181));
        clickHandler({ latLng: { lat: () => NaN, lng: () => 0 } });
        expect(wrapper.emitted('select')).toBeUndefined();
        wrapper.destroy();
    });

    it('moves or clears its marker when the acknowledged selection changes', async () => {
        const { maps, markers } = makeMaps();
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps), selected: { lat: 1, lng: 2 } });
        expect(markers).toHaveLength(1);
        expect(markers[0].options.position).toEqual({ lat: 1, lng: 2 });
        await wrapper.setProps({ selected: { lat: -20, lng: 160 } });
        expect(markers[0].setPosition).toHaveBeenCalledWith({ lat: -20, lng: 160 });
        await wrapper.setProps({ selected: null });
        expect(markers[0].setMap).toHaveBeenLastCalledWith(null);
        wrapper.destroy();
        expect(maps.event.addListener.mock.results[0].value.remove).toHaveBeenCalled();
    });

    it('retains the phone map at reveal and fits clearly labeled pins joined by a dotted line', async () => {
        const { maps, map, markers, listeners, line } = makeMaps();
        const guess = { lat: 10, lng: 20 };
        const answer = { lat: -10, lng: -30 };
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps), selected: guess, compareGuess: true, fill: true });
        await wrapper.setProps({ disabled: true });
        expect(markers).toHaveLength(1);
        expect(map.fitBounds).not.toHaveBeenCalled();
        expect(maps.Polyline).not.toHaveBeenCalled();
        expect(wrapper.find('[aria-label="Map legend"]').exists()).toBe(false);
        await wrapper.setProps({ answer });
        expect(maps.Map).toHaveBeenCalledTimes(1);
        expect(markers).toHaveLength(2);
        expect(markers[0].options).toMatchObject({ label: { text: 'G' }, title: 'Your guess' });
        expect(markers[1].options).toMatchObject({ label: { text: 'A' }, title: 'Actual location', position: answer });
        expect(markers[0].options.icon.path).not.toEqual(markers[1].options.icon.path);
        expect(maps.Polyline).toHaveBeenCalledWith(expect.objectContaining({
            map, path: [guess, answer], clickable: false, strokeOpacity: 0,
            icons: [expect.objectContaining({ repeat: '12px', icon: expect.objectContaining({ fillOpacity: 1 }) })],
        }));
        const bounds = maps.LatLngBounds.mock.results[0].value;
        expect(bounds.extend.mock.calls).toEqual([[answer], [guess]]);
        expect(map.fitBounds).toHaveBeenCalledWith(bounds, 32);
        expect(map.setOptions).toHaveBeenCalledWith({ maxZoom: 16 });
        const legend = wrapper.find('[aria-label="Map legend"]');
        expect(legend.text()).toContain('Actual location');
        expect(legend.text()).toContain('Your guess');
        expect(wrapper.find('[role="application"]').attributes('aria-label')).toBe('Round result map: your guess and actual location');
        // An answer map stays read-only even if a caller forgets disabled.
        await wrapper.setProps({ disabled: false });
        listeners[0].callback(click(1, 2));
        expect(wrapper.emitted('select')).toBeUndefined();
        const lateGuess = { lat: 11, lng: 22 };
        await wrapper.setProps({ selected: lateGuess });
        expect(line.setPath).toHaveBeenLastCalledWith([lateGuess, answer]);
        expect(maps.Polyline).toHaveBeenCalledTimes(1);
        wrapper.destroy();
        expect(listeners[0].remove).toHaveBeenCalledTimes(1);
        markers.forEach(marker => expect(marker.setMap).toHaveBeenLastCalledWith(null));
        expect(line.setMap).toHaveBeenLastCalledWith(null);
    });

    it('fits the actual location alone for a missed guess and removes reveal data when cleared', async () => {
        const { maps, map, markers, line } = makeMaps();
        const answer = { lat: 0, lng: 0 };
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps), answer, compareGuess: true });
        expect(markers).toHaveLength(1);
        expect(markers[0].options.label.text).toBe('A');
        expect(maps.LatLngBounds.mock.results[0].value.extend.mock.calls).toEqual([[answer]]);
        expect(map.fitBounds).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('No saved guess');
        expect(wrapper.text()).toContain('Actual location');
        expect(wrapper.find('[role="application"]').attributes('aria-label')).toBe('Round result map: actual location');
        expect(maps.Polyline).not.toHaveBeenCalled();
        await wrapper.setProps({ selected: { lat: 2, lng: 3 } });
        expect(maps.Polyline).toHaveBeenCalledTimes(1);
        await wrapper.setProps({ answer: null });
        expect(markers[0].setMap).toHaveBeenLastCalledWith(null);
        expect(line.setMap).toHaveBeenLastCalledWith(null);
        expect(wrapper.find('[aria-label="Map legend"]').exists()).toBe(false);
        wrapper.destroy();
    });

    it('retains the presenter’s original marker and legend', async () => {
        const { maps, markers } = makeMaps();
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(maps), answer: { lat: 0, lng: 0 } });
        expect(markers[0].options.icon).toBeUndefined();
        expect(wrapper.text()).toContain('A — Correct location · No saved guess');
        expect(maps.Polyline).not.toHaveBeenCalled();
        wrapper.destroy();
    });

    it('updates the visible legend, map name and existing marker titles when the language changes', async () => {
        const eventLanguage = createEventLanguage();
        eventLanguage.locale = 'en';
        const { maps, markers } = makeMaps();
        const wrapper = mount(EventGuessMap, {
            provide: { eventLanguage },
            propsData: { mapsLoader: () => Promise.resolve(maps), compareGuess: true,
                answer: { lat: 0, lng: 0 }, selected: { lat: 1, lng: 1 } },
        });
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(wrapper.find('.event-guess-map-comparison').text()).toContain('Actual location');
        eventLanguage.locale = 'de-CH';
        await wrapper.vm.$nextTick();
        const legend = wrapper.find('.event-guess-map-comparison');
        expect(legend.text()).not.toContain('Actual location');
        expect(legend.text()).toContain(eventLanguage.t('map.actualLocation'));
        expect(wrapper.find('[role="application"]').attributes('aria-label')).toBe(eventLanguage.t('map.answerAndGuess'));
        expect(markers[0].setTitle).toHaveBeenLastCalledWith(eventLanguage.t('map.yourGuess'));
        expect(markers[1].setTitle).toHaveBeenLastCalledWith(eventLanguage.t('map.actualLocation'));
        wrapper.destroy();
    });

    it('disposes a late loader result after unmount', async () => {
        let resolveLoader;
        const mapsLoader = () => new Promise((resolve) => { resolveLoader = resolve; });
        const wrapper = mount(EventGuessMap, { propsData: { mapsLoader } });
        await Promise.resolve();
        wrapper.destroy();
        const { maps } = makeMaps();
        resolveLoader(maps);
        await Promise.resolve();
        expect(maps.Map).not.toHaveBeenCalled();
    });

    it('shows loading, exposes a retry after failure, and restores the acknowledged pin on success', async () => {
        const { maps, markers } = makeMaps();
        const wrapper = mount(EventGuessMap, {
            propsData: { mapsLoader: jest.fn().mockRejectedValue(new Error('private provider detail')), selected: { lat: 8, lng: 9 } },
        });
        expect(wrapper.find('[role="status"]').text()).toContain('Loading');
        await Promise.resolve();
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[role="alert"]').text()).toContain('could not be loaded');
        expect(wrapper.find('[role="alert"]').text()).toContain('If this keeps happening, reload this page.');
        expect(wrapper.find('[role="alert"]').text()).not.toContain('private provider detail');
        expect(wrapper.find('button').text()).toBe('Try again');

        await wrapper.setProps({ mapsLoader: () => Promise.resolve(maps) });
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(maps.Map).toHaveBeenCalledTimes(1);
        expect(markers[0].options.position).toEqual({ lat: 8, lng: 9 });
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        wrapper.destroy();
    });

    it('restores both revealed pins after a provider failure and explicit retry', async () => {
        const { maps, markers, map } = makeMaps();
        const loader = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(maps);
        const wrapper = await mounted({ mapsLoader: loader, disabled: true,
            selected: { lat: 3, lng: 4 }, answer: { lat: 1, lng: 2 } });
        expect(wrapper.find('[role="alert"]').exists()).toBe(true);
        await wrapper.find('button').trigger('click');
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(markers.map(marker => marker.options.label.text)).toEqual(['G', 'A']);
        expect(map.fitBounds).toHaveBeenCalledTimes(1);
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        wrapper.destroy();
    });

    it('allows explicit retry, prevents duplicate maps, and gates clicks while disabled', async () => {
        const { maps, markers } = makeMaps();
        const loader = jest.fn()
            .mockRejectedValueOnce(new Error('failed'))
            .mockRejectedValueOnce(new Error('failed again'))
            .mockResolvedValue(maps);
        const wrapper = mount(EventGuessMap, { propsData: { mapsLoader: loader, disabled: true } });
        await Promise.resolve();
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        await wrapper.find('button').trigger('click');
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[role="alert"]').exists()).toBe(true);
        await wrapper.find('button').trigger('click');
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(loader).toHaveBeenCalledTimes(3);
        expect(maps.Map).toHaveBeenCalledTimes(1);
        maps.event.addListener.mock.calls[0][2](click(0, 0));
        expect(wrapper.emitted('select')).toBeUndefined();
        expect(markers).toHaveLength(0);
        wrapper.destroy();
    });

    it('shows a finite timeout error and ignores a loader that resolves afterward', async () => {
        jest.useFakeTimers();
        let resolveLoader;
        const mapsLoader = () => new Promise((resolve) => { resolveLoader = resolve; });
        const wrapper = mount(EventGuessMap, { propsData: { mapsLoader } });
        await Promise.resolve();
        jest.advanceTimersByTime(15000);
        await Promise.resolve();
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[role="alert"]').exists()).toBe(true);
        const { maps } = makeMaps();
        resolveLoader(maps);
        await Promise.resolve();
        expect(maps.Map).not.toHaveBeenCalled();
        wrapper.destroy();
        jest.useRealTimers();
    });

    it('removes old listeners and ignores callbacks after the loader prop changes', async () => {
        const first = makeMaps();
        const second = makeMaps();
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve(first.maps) });
        const staleCallback = first.maps.event.addListener.mock.calls[0][2];
        await wrapper.setProps({ mapsLoader: () => Promise.resolve(second.maps) });
        await Promise.resolve();
        await wrapper.vm.$nextTick();
        expect(first.listeners[0].remove).toHaveBeenCalled();
        staleCallback(click(10, 20));
        expect(wrapper.emitted('select')).toBeUndefined();
        expect(second.maps.Map).toHaveBeenCalledTimes(1);
        wrapper.destroy();
    });

    it('resizes the same map after visibility and element changes, preserving viewport and pin', async () => {
        jest.useFakeTimers();
        const observerBefore = window.ResizeObserver;
        let resize;
        const disconnect = jest.fn();
        window.ResizeObserver = jest.fn(callback => {
            resize = callback;
            return { observe: jest.fn(), disconnect };
        });
        const { maps, map, markers, listeners } = makeMaps();
        let center = { lat: 42, lng: -71 };
        map.getCenter = jest.fn(() => center);
        map.setCenter = jest.fn(value => { center = value; });
        map.zoom = 9;
        maps.event.trigger = jest.fn(() => { center = { lat: 0, lng: 0 }; });
        const loader = jest.fn().mockResolvedValue(maps);
        const wrapper = await mounted({ mapsLoader: loader, active: false, fill: true, selected: { lat: 10, lng: 20 } });
        expect(maps.Map.mock.calls[0][1].controlSize).toBe(48);
        listeners[0].callback(click(1, 2));
        expect(wrapper.emitted('select')).toBeUndefined();
        await wrapper.setProps({ active: true, fill: true, gestureHandling: 'greedy' });
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledWith(map, 'resize');
        expect(center).toEqual({ lat: 42, lng: -71 });
        expect(map.zoom).toBe(9);
        expect(map.setOptions).toHaveBeenCalledWith({ gestureHandling: 'greedy' });
        expect(markers).toHaveLength(1);
        const resized = maps.event.trigger.mock.calls.length;
        await wrapper.setProps({ active: false });
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledTimes(resized);
        await wrapper.setProps({ active: true });
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.Map).toHaveBeenCalledTimes(1);
        expect(loader).toHaveBeenCalledTimes(1);
        expect(markers[0].options.position).toEqual({ lat: 10, lng: 20 });
        expect(maps.event.trigger.mock.calls.length).toBeGreaterThan(resized);
        wrapper.destroy();
        expect(disconnect).toHaveBeenCalledTimes(1);
        const calls = maps.event.trigger.mock.calls.length;
        resize();
        await wrapper.vm.$nextTick();
        jest.runOnlyPendingTimers();
        expect(maps.event.trigger).toHaveBeenCalledTimes(calls);
        window.ResizeObserver = observerBefore;
        jest.useRealTimers();
    });

    it('ignores a stale unresolved loader when a replacement succeeds first', async () => {
        let finishOld;
        const stale = makeMaps();
        const fresh = makeMaps();
        const wrapper = mount(EventGuessMap, { propsData: {
            mapsLoader: () => new Promise(resolve => { finishOld = resolve; }), active: false,
        } });
        await wrapper.setProps({ mapsLoader: () => Promise.resolve(fresh.maps) });
        await Promise.resolve();
        finishOld(stale.maps);
        await Promise.resolve();
        expect(stale.maps.Map).not.toHaveBeenCalled();
        expect(fresh.maps.Map).toHaveBeenCalledTimes(1);
        wrapper.destroy();
    });

    it('reports an unusable Maps API and keeps the retry control available', async () => {
        const wrapper = await mounted({ mapsLoader: () => Promise.resolve({}) });
        expect(wrapper.find('[role="alert"]').exists()).toBe(true);
        expect(wrapper.find('button').exists()).toBe(true);
        wrapper.destroy();
    });
});
