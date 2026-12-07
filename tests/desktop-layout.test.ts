import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcile, move } from '../src/shell/desktop-layout.ts';

const defaults = { grid: ['a','b','c','d','e'], dock: ['f'] };
test('restore discards stale/duplicate ids, limits dock and includes new apps', () => {
  assert.deepEqual(reconcile({dock:['z','a','a','b','c','f','d']},defaults), {grid:['d','e'],dock:['a','b','c','f']});
  assert.deepEqual(reconcile(null, defaults), defaults);
});
test('move to another index or across zones without mutating the original', () => {
  assert.deepEqual(move(defaults,'a','grid','c').grid,['b','c','a','d','e']);
  assert.deepEqual(move(defaults,'a','dock'),{grid:['b','c','d','e'],dock:['f','a']});
  assert.equal(defaults.grid[0],'a');
});
test('full dock rejects arrivals but can still reorder or release apps', () => {
  const full = {grid:['e'],dock:['a','b','c','d']};
  assert.equal(move(full,'e','dock'),full);
  assert.deepEqual(move(full,'d','dock','a').dock,['d','a','b','c']);
  assert.deepEqual(move(full,'c','grid').grid,['e','c']);
});
