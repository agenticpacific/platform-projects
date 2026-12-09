const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const html = readFileSync(`${__dirname}/index.html`, 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];

function createViewer(href = 'http://localhost/elevation/') {
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) {
            elements.set(id, {
                style: {}, dataset: {}, handlers: {}, checked: true,
                value: id === 'model' ? 'dsm' : id === 'opacity' ? '100' : '',
                addEventListener(type, callback) { this.handlers[type] = callback; }
            });
        }
        return elements.get(id);
    };
    let map;
    class MapMock {
        constructor() { map = this; this.sources = {}; this.layers = {}; this.events = {}; }
        addControl() {}
        on(type, callback) { this.events[type] = callback; }
        addSource(id, source) {
            assert.ok(!this.sources[id], `Duplicate source: ${id}`);
            this.sources[id] = source;
        }
        addLayer(layer) { this.layers[layer.id] = layer; }
        isSourceLoaded(id) { assert.ok(this.sources[id], `Missing source: ${id}`); return true; }
        setLayoutProperty(id, key, value) { (this.layers[id].layout ??= {})[key] = value; }
        setPaintProperty(id, key, value) { this.layers[id].paint[key] = value; }
        easeTo(view) { this.view = view; }
    }
    const context = vm.createContext({
        document: { getElementById: element },
        console: { error() {} },
        location: { href },
        URL
    });
    vm.runInContext(script, context);
    const colorFunctions = new Map();
    context.MaplibreCOGProtocol = {
        cogProtocol() {},
        setColorFunction(url, callback) { colorFunctions.set(url, callback); }
    };
    context.lib = {
        Map: MapMock, NavigationControl: class {}, ScaleControl: class {},
        AttributionControl: class {}, addProtocol() {}
    };
    vm.runInContext('initializeMap(lib)', context);
    map.events.load();
    const change = (id, value) => {
        element(id).value = value;
        element(id).handlers[id === 'opacity' ? 'input' : 'change']();
    };
    return { element, map, colorFunctions, change };
}

test('elevation colours interpolate, clamp and preserve no-data transparency', () => {
    const { colorFunctions } = createViewer();
    const functions = [...colorFunctions.values()];
    assert.equal(functions.length, 4);
    const color = (value, callback = functions[0]) => {
        const rgba = new Uint8ClampedArray(4);
        callback([value], rgba, { noData: -9999 });
        return [...rgba];
    };
    for (const value of [-9999, NaN, Infinity, -Infinity]) {
        assert.deepEqual(color(value), [0, 0, 0, 0]);
    }
    assert.deepEqual(color(-1), color(0));
    assert.deepEqual(color(2000), color(1400));
    assert.deepEqual(color(200), [152, 182, 104, 255]);
    for (const callback of functions) {
        assert.deepEqual(color(-9999, callback), [0, 0, 0, 0]);
    }
    assert.deepEqual(color(700, functions[1]), color(700));
    assert.deepEqual(color(700, functions[2]), color(700, functions[3]));
    assert.notDeepEqual(color(700), color(700, functions[2]));
    assert.deepEqual(color(0, functions[2]), [39, 23, 78, 255]);
});

test('switching models keeps opacity and reuses both dateline sources', () => {
    const { element, map, change } = createViewer();
    assert.equal(map.layers['dsm-east'].paint['raster-opacity'], 1);
    change('opacity', '40');
    change('model', 'dtm');
    assert.equal(map.layers['dsm-east'].layout.visibility, 'none');
    for (const side of ['east', 'west']) {
        assert.equal(map.layers[`dtm-${side}`].layout.visibility, 'visible');
        assert.equal(map.layers[`dtm-${side}`].paint['raster-opacity'], 0.4);
        assert.equal(map.sources[`dtm-${side}`].url,
            `cog://http://localhost/data/fj_elevation/dtm_3857_${side}.tif`);
    }
    assert.equal(element('legendModel').textContent, 'Terrain');
    assert.match(element('legendDescription').textContent, /purple to pale lavender/);
    assert.match(element('colorRamp').style.background, /rgb\(39,23,78\)/);
    change('model', 'dsm');
    assert.match(element('legendDescription').textContent, /green to brown/);
    assert.match(element('colorRamp').style.background, /rgb\(40,115,91\)/);
    assert.equal(Object.keys(map.sources).length, 5);
    assert.equal(map.layers['dsm-west'].paint['raster-opacity'], 0.4);
    element('imagery').checked = false;
    element('imagery').handlers.change();
    assert.equal(map.layers.basemap.layout.visibility, 'none');
    element('reset').handlers.click();
    assert.deepEqual([...map.view.center], [178.53854456725483, -17.352011076376925]);
    assert.equal(map.view.zoom, 8);
});

test('source completion after a failure does not hide the error with a ready status', () => {
    const { element, map, change } = createViewer();
    map.events.error({ sourceId: 'dsm-west', error: new Error('Missing raster') });
    map.events.sourcedata({ sourceId: 'dsm-west', isSourceLoaded: true, sourceDataType: 'idle' });
    assert.equal(element('status').dataset.error, 'true');
    assert.match(element('status').textContent, /Elevation could not load/);
    change('model', 'dtm');
    assert.equal(element('status').dataset.error, 'false');
    change('model', 'dsm');
    assert.equal(element('status').dataset.error, 'true');
});

test('deployment under platform-projects resolves all display COGs correctly', () => {
    const { colorFunctions } = createViewer('https://agenticpacific.com.fj/platform-projects/elevation/');
    assert.deepEqual([...colorFunctions.keys()].sort(), [
        'https://agenticpacific.com.fj/platform-projects/data/fj_elevation/dsm_3857_east.tif',
        'https://agenticpacific.com.fj/platform-projects/data/fj_elevation/dsm_3857_west.tif',
        'https://agenticpacific.com.fj/platform-projects/data/fj_elevation/dtm_3857_east.tif',
        'https://agenticpacific.com.fj/platform-projects/data/fj_elevation/dtm_3857_west.tif'
    ]);
});
