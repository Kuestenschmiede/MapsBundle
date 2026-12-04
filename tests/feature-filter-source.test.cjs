const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const parser = require('@babel/parser');

function methods(path, names) {
  const text = fs.readFileSync(path, 'utf8');
  const ast = parser.parse(text, {sourceType: 'module', plugins: ['jsx', 'classProperties']});
  const declaration = ast.program.body.find(node => node.type.startsWith('Export') && node.declaration && node.declaration.type === 'ClassDeclaration').declaration;
  return declaration.body.body.filter(node => names.includes(node.key.name)).map(node => text.slice(node.start, node.end)).join('\n');
}

class Cluster {
  constructor(source) { this.source = source; }
  getSource() { return this.source; }
}
class Vector {}
class Source {
  constructor() { this.items = []; }
  addFeature(feature) { if (!this.items.includes(feature)) this.items.push(feature); }
  removeFeature(feature) { this.items = this.items.filter(item => item !== feature); }
}
class Feature {
  constructor(properties) { this.properties = properties; }
  get(key) { return this.properties[key]; }
  set(key, value) { this.properties[key] = value; }
}

const Filter = eval(`(class { ${methods('src/Resources/public/js/components/c4g-feature-filter.jsx', ['checkFeature', 'hideFeature', 'hideFeatureMulti', 'resetFeature'])} })`);
const Controller = eval(`(class { ${methods('src/Resources/public/js/c4g-layer-controller.js', ['show', 'filterFeatures'])} })`);

for (const multi of [false, true]) {
  test(`show filters and restores features with ${multi ? 'multi' : 'single'} selection`, () => {
    const source = new Source();
    const filter = new Filter();
    filter.features = [];
    filter.state = {arrChecked: multi ? [[{identifier: 'kind', value: 'wanted'}]] : [{identifier: 'kind', value: 'wanted'}]};
    const controller = new Controller();
    controller.mapController = {filter, data: {filterHandling: multi ? '1' : '0'}};
    controller.vectorSource = new Cluster(source);
    controller.vectorCollection = {getArray: () => source.items, push: feature => source.addFeature(feature)};
    controller.currentZoomLevel = 0;
    controller.loaders = [];
    const feature = new Feature({kind: 'other'});
    controller.show(-1, [feature]);
    assert.deepEqual(source.items, []);
    assert.deepEqual(filter.features, [feature]);
    controller.show(-1, [feature]);
    assert.deepEqual(source.items, []);
    assert.deepEqual(filter.features, [feature]);
    filter.resetFeature(feature, 0);
    assert.deepEqual(source.items, [feature]);
    assert.deepEqual(filter.features, []);
  });
}