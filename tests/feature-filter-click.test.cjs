const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const parser = require('@babel/parser');

const text = fs.readFileSync('src/Resources/public/js/components/c4g-feature-filter.jsx', 'utf8');
const ast = parser.parse(text, {sourceType: 'module', plugins: ['jsx', 'classProperties']});
const declaration = ast.program.body.find(node => node.type.startsWith('Export') && node.declaration && node.declaration.type === 'ClassDeclaration').declaration;
const method = declaration.body.body.find(node => node.key.name === 'handleClickInside');
const Filter = eval(`(class { ${text.slice(method.start, method.end)} })`);

test('only a direct click on the filter list closes it without native event path', () => {
  const filter = new Filter();
  const updates = [];
  filter.setState = update => updates.push(update);
  const list = {};
  filter.handleClickInside({target: {}, currentTarget: list, nativeEvent: {}});
  assert.deepEqual(updates, []);
  filter.handleClickInside({target: list, currentTarget: list, nativeEvent: {}});
  assert.deepEqual(updates, [{openedList: -1}]);
});