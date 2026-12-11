const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const parser = require('@babel/parser');

const itemText = fs.readFileSync('src/Resources/public/js/components/c4g-starboard-scope-item.jsx', 'utf8');
const itemAst = parser.parse(itemText, {sourceType: 'module', plugins: ['jsx']});
const itemClass = itemAst.program.body.find(node => node.type === 'ExportNamedDeclaration'
  && node.declaration && node.declaration.type === 'ClassDeclaration'
  && node.declaration.id.name === 'StarboardScopeItem').declaration;
const itemMethods = itemClass.body.body.filter(node => node.type === 'ClassMethod');
const methodText = name => itemText.slice(itemMethods.find(node => node.key.name === name).start,
  itemMethods.find(node => node.key.name === name).end);
const lifecycle = eval(`(() => ({${methodText('observerFunction')}, ${methodText('componentWillUnmount')}}))()`);

const scopeText = fs.readFileSync('src/Resources/public/js/components/c4g-starboard-scope.jsx', 'utf8');
const scopeAst = parser.parse(scopeText, {sourceType: 'module', plugins: ['jsx']});
const scopeClass = scopeAst.program.body.find(node => node.type === 'ExportDefaultDeclaration'
  && node.declaration && node.declaration.type === 'ClassDeclaration'
  && node.declaration.id.name === 'StarboardScope').declaration;
const getKeyMethod = scopeClass.body.body.find(node => node.type === 'ClassMethod' && node.key.name === 'getKey');
const getKey = eval(`(() => ({${scopeText.slice(getKeyMethod.start, getKeyMethod.end)}}))()`).getKey;

test('intersection callback unobserves the entry before side effects can clear its ref', () => {
  const calls = [];
  const target = {nodeType: 1};
  const observer = {unobserve: element => calls.push(['unobserve', element])};
  const item = {
    props: {lastElement: true, loadMore: () => { calls.push(['loadMore']); item.ref.current = null; }},
    ref: {current: target},
    loadPopup: () => calls.push(['loadPopup'])
  };

  lifecycle.observerFunction.call(item, [{isIntersecting: true, target}], observer);

  assert.deepEqual(calls, [['unobserve', target], ['loadMore'], ['loadPopup']]);
});

test('unmount safely handles a missing observer and disconnects when its element ref is gone', () => {
  assert.doesNotThrow(() => lifecycle.componentWillUnmount.call({observer: null, ref: {current: null}}));

  const calls = [];
  const observer = {
    unobserve: element => calls.push(['unobserve', element]),
    disconnect: () => calls.push(['disconnect'])
  };
  const item = {observer, ref: {current: null}};

  assert.doesNotThrow(() => lifecycle.componentWillUnmount.call(item));
  assert.deepEqual(calls, [['disconnect']]);
  assert.equal(item.observer, null);
  assert.doesNotThrow(() => lifecycle.componentWillUnmount.call(item));
});

test('unmount unobserves a remaining DOM element before disconnecting', () => {
  const target = {nodeType: 1};
  const calls = [];
  const observer = {
    unobserve: element => calls.push(['unobserve', element]),
    disconnect: () => calls.push(['disconnect'])
  };

  lifecycle.componentWillUnmount.call({observer, ref: {current: target}});

  assert.deepEqual(calls, [['unobserve', target], ['disconnect']]);
});

test('starboard item keys remain stable for the same feature', () => {
  const feature = {
    ol_uid: 'ol-uid-42',
    get: name => name === 'tid' ? 'map-element-42' : undefined
  };

  assert.equal(getKey.call({}, feature, 0), getKey.call({}, feature, 0));
  assert.equal(getKey.call({}, feature, 0), 'map-element-42');
});