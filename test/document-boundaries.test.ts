import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  findValue,
  replaceValue,
  renameMember,
  setMember,
  removeMember,
} from '../src/core/json-edit.ts';
import { normalizeTokens, jsonPointer } from '../src/core/normalize.ts';
import { readProperty, expandGroups, resolveDocument } from '../src/core/token-document.ts';
import { valueKind, nearestByValue } from '../src/core/nearest.ts';

it('edits an array item in place without touching siblings and refuses invalid or ambiguous paths', () => {
  const raw = '{\n\t"items": [0, {"text":"a,b"}, false]\n}';
  const next = replaceValue(raw, ['items', '1', 'text'], 'edited');
  assert.equal(next, raw.replace('a,b', 'edited'));
  assert.deepEqual(JSON.parse(replaceValue(raw, ['items', '2'], { checked: true })).items[2], {
    checked: true,
  });
  assert.equal(findValue(raw, ['items', '3']), null);
  assert.equal(findValue(raw, ['items', '01']), null);
  assert.throws(() => replaceValue(raw, ['items', '3'], 1), /Path not found/);
  assert.throws(() => setMember(raw, ['items'], 'test', false), /Not an object/);
  assert.throws(() => renameMember(raw, ['missing', 'text'], 'name'), /Path not found/);
  assert.throws(() => renameMember(raw, ['items', '1', 'absent'], 'name'), /Path not found/);
  assert.equal(removeMember(raw, ['items'], '1'), raw);
  assert.throws(
    () => removeMember('{"dup":1,"dup":2}', [], 'dup', { unique: true }),
    /Duplicate JSON key/
  );
});

it('normalizes flat group roots and rejects collisions without changing legacy arrays or metadata', () => {
  const options = { nameSeparator: '-' };
  const tree = {
    $description: '{space-sm}',
    'space-sm': { $root: { $value: 4 }, other: { $value: 8 } },
    copy: { $ref: '#/space-sm/$root' },
    unsupported: true,
  };
  const normalized = normalizeTokens(tree, options);
  assert.equal(normalized.$description, '{space-sm}');
  assert.equal(resolveDocument(normalized).resolveToken('copy').value, 4);
  assert.throws(
    () => normalizeTokens({ ...tree, space: { sm: { $root: { $value: 2 } } } }, options),
    /Duplicate token after splitting/
  );
  assert.deepEqual(
    normalizeTokens({
      duration: { type: 'duration', value: '200ms' },
      fonts: { type: 'fontFamily', value: ['Inter', '{font.value}'] },
    }),
    {
      duration: { $type: 'duration', $value: { value: 200, unit: 'ms' } },
      fonts: { $type: 'fontFamily', $value: ['Inter', '{font}'] },
    }
  );
});

it('validates document-root and array pointers and rejects malformed group references', () => {
  assert.deepEqual(jsonPointer('#'), []);
  assert.equal(readProperty(['a', 'b'], '1'), 'b');
  assert.equal(readProperty(['a', 'b'], '01'), undefined);
  assert.throws(() => expandGroups({ $extends: '{absent}' }), /document root/);
  assert.throws(
    () => expandGroups({ group: { $extends: { $ref: 'not-a-pointer' } } }),
    /extends|pointer/i
  );
  assert.throws(() => expandGroups({ a: { $extends: '{b}' }, b: { $extends: '{a}' } }), /Circular/);
});

it('recognizes sizes and colors without interpreting unsupported values as a nearest match', () => {
  assert.equal(valueKind('0.5rem'), 'size');
  assert.equal(valueKind('#1234'), 'color');
  assert.equal(valueKind('auto'), null);
  const candidates = [
    { id: 'size', type: 'dimension', css: '8px' },
    { id: 'fg', type: 'color', css: '#000' },
  ];
  assert.equal(nearestByValue(candidates, '0.5rem')?.items[0].exact, true);
  assert.deepEqual(nearestByValue(candidates, '#fff', { maxColorDistance: 0 })?.items, []);
});
