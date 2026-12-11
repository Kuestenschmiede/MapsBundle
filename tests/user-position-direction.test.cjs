const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const parser = require('@babel/parser');

const text = fs.readFileSync('src/Resources/public/js/c4g-user-position.js', 'utf8');
const ast = parser.parse(text, {sourceType: 'module', plugins: ['classProperties']});
const declarations = ast.program.body
  .filter(node => node.type === 'ExportNamedDeclaration' && node.declaration && node.declaration.type !== 'ClassDeclaration')
  .map(node => text.slice(node.declaration.start, node.declaration.end));
const arrowSource = ast.program.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'createDirectionArrowSource');
declarations.push(text.slice(arrowSource.start, arrowSource.end));
const positionClass = ast.program.body.find(node => node.type === 'ExportNamedDeclaration' && node.declaration && node.declaration.type === 'ClassDeclaration' && node.declaration.id.name === 'UserPosition').declaration;
const positionMethod = positionClass.body.body.find(node => node.key.name === 'getPositionStyle');

class TestIcon {
  constructor(options) { this.options = options; }
}
class TestStyle {
  constructor(options) { this.options = options; }
  getImage() { return this.options.image; }
  getZIndex() { return this.options.zIndex; }
}
const Icon = TestIcon;
const Style = TestStyle;
class TestCircle {
  constructor(options) { this.options = options; }
}
const CircleStyle = TestCircle;
const Fill = class { constructor(options) { this.options = options; } };
const Stroke = class { constructor(options) { this.options = options; } };

const positionModule = eval(`(() => { ${declarations.join('\n')} return {
  UserPosition: class { ${text.slice(positionMethod.start, positionMethod.end)} },
  createDirectionArrowSource,
  getMovementBearing,
  normalizeDirectionColor,
  getLocationImageMetrics,
  getDirectionArrowLayout
}; })()`);
const {UserPosition: Position, getMovementBearing, normalizeDirectionColor, getLocationImageMetrics, getDirectionArrowLayout} = positionModule;

function createImage(size, anchor, scale = [1, 1]) {
  return {
    getSize: () => size,
    getImageSize: () => size,
    getAnchor: () => anchor,
    getScaleArray: () => scale
  };
}

function createPosition(locationStyle, userLocationDirectionColor = 'e63946', rotation = 0) {
  const position = Object.create(Position.prototype);
  position.locationStyle = locationStyle;
  position.mapController = {
    data: {userLocationDirectionColor},
    map: {getView: () => ({getRotation: () => rotation})}
  };

  return position;
}

function createFeature(movementBearing) {
  return {get: key => key === 'movementBearing' ? movementBearing : undefined};
}

function arrowStyle(styles) {
  return styles[styles.length - 1];
}

test('movement bearings accept north and wrap 360 degrees, but reject unavailable or stationary readings', () => {
  assert.equal(getMovementBearing(0, 2), 0);
  assert.equal(getMovementBearing(Math.PI * 2, 2), 0);
  assert.equal(getMovementBearing(Math.PI / 2, null), Math.PI / 2);
  assert.equal(getMovementBearing(null, 2), null);
  assert.equal(getMovementBearing(NaN, 2), null);
  assert.equal(getMovementBearing(Math.PI * 2 + 0.1, 2), null);
  assert.equal(getMovementBearing(Math.PI / 2, 0), null);
});

test('direction colors are normalized and invalid or missing colors use the default', () => {
  assert.equal(normalizeDirectionColor('12aBef'), '#12aBef');
  assert.equal(normalizeDirectionColor('#123456'), '#123456');
  assert.equal(normalizeDirectionColor(''), '#e63946');
  assert.equal(normalizeDirectionColor('red'), '#e63946');
});

test('arrow layout follows scaled marker dimensions, an offset anchor and map rotation', () => {
  const style = new TestStyle({image: createImage([40, 20], [10, 15], [2, 1.5])});
  const metrics = getLocationImageMetrics([style]);
  assert.deepEqual(metrics, {width: 80, height: 30, centerOffsetX: 20, centerOffsetY: 7.5});

  const layout = getDirectionArrowLayout([style], Math.PI / 2, Math.PI / 2);
  assert.ok(Math.abs(layout.rotation - Math.PI) < 1e-10);
  assert.equal(layout.size, 32);
  assert.ok(Math.abs(layout.displacement[0] - 20) < 1e-10);
  assert.ok(Math.abs(layout.displacement[1] - (7.5 - 31.4)) < 1e-10);
});

test('missing or asynchronously unavailable icon dimensions use a safe fallback', () => {
  const style = new TestStyle({image: {getSize: () => null, getImageSize: () => null, getAnchor: () => null}});
  const metrics = getLocationImageMetrics([style]);
  assert.deepEqual(metrics, {width: 24, height: 24, centerOffsetX: 0, centerOffsetY: 0});
  assert.equal(getDirectionArrowLayout([style], 0).size, 15.600000000000001);
});

test('the arrow is omitted without a usable movement bearing and does not replace the chosen location style', () => {
  const baseStyle = new TestStyle({image: createImage([20, 20], [10, 10])});
  const baseStyles = [baseStyle];
  const position = createPosition(baseStyles);

  assert.equal(position.getPositionStyle(createFeature(null), 1), baseStyles);
  assert.equal(position.getPositionStyle(createFeature(undefined), 1), baseStyles);
});

test('the arrow uses the selected color and follows dynamic location styles at their actual size', () => {
  const calls = [];
  const position = createPosition((feature, resolution) => {
    calls.push(resolution);
    const size = resolution === 1 ? 20 : 40;
    return new TestStyle({image: createImage([size, size], [size / 2, size / 2]), zIndex: 4});
  }, '00aa55', Math.PI / 2);
  const feature = createFeature(0);

  const smallStyles = position.getPositionStyle(feature, 1);
  const largeStyles = position.getPositionStyle(feature, 2);
  assert.deepEqual(calls, [1, 2]);
  assert.equal(smallStyles.length, 2);
  assert.equal(largeStyles.length, 2);
  assert.ok(arrowStyle(largeStyles).options.image.options.scale > arrowStyle(smallStyles).options.image.options.scale);
  assert.ok(Math.abs(arrowStyle(smallStyles).options.image.options.rotation - Math.PI / 2) < 1e-10);
  assert.equal(arrowStyle(smallStyles).options.zIndex, 5);
  assert.match(decodeURIComponent(arrowStyle(smallStyles).options.image.options.src), /fill="#00aa55"/);
});

test('invalid configured colors fall back to the visible default arrow color', () => {
  const position = createPosition(new TestStyle({image: createImage([20, 20], [10, 10])}), 'not-a-color');
  const styles = position.getPositionStyle(createFeature(Math.PI / 2), 1);

  assert.match(decodeURIComponent(arrowStyle(styles).options.image.options.src), /fill="#e63946"/);
});

test('the default OpenLayers location style remains visible when no custom style is selected', () => {
  const position = createPosition(null);
  const styles = position.getPositionStyle(createFeature(Math.PI / 2), 1);

  assert.equal(styles.length, 2);
  assert.ok(styles[0].options.image instanceof TestCircle);
  assert.ok(Math.abs(arrowStyle(styles).options.image.options.rotation - Math.PI / 2) < 1e-10);
});

test('the direction SVG declares intrinsic dimensions matching its viewBox', () => {
  const source = positionModule.createDirectionArrowSource('#e63946');

  assert.match(decodeURIComponent(source), /<svg[^>]*width="24"[^>]*height="24"[^>]*viewBox="0 0 24 24"/);
});