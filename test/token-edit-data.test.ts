import assert from 'node:assert/strict';
import { it } from 'node:test';
import { forgetTokenEdit, loadTokenEdit, peekTokenEdit } from '../src/ui/token-edit-data.ts';

it('keeps new editor data if a discarded prefetch fails later', async (t) => {
  const endpoint = '/files';
  const id = 'space.4';
  const old = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<Response>();
  const requests = [old, fresh];
  const fetch = t.mock.method(globalThis, 'fetch', (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.cache, 'no-store');
    const request = requests.shift();
    assert.ok(request);
    return request.promise;
  });
  const discarded = loadTokenEdit(endpoint, id);
  forgetTokenEdit(endpoint, id);
  const loaded = loadTokenEdit(endpoint, id);
  old.reject(new Error('Discarded request'));
  await assert.rejects(discarded, /Discarded request/);
  fresh.resolve(Response.json({ id, revision: 'new' }));
  assert.equal(await loaded, peekTokenEdit(endpoint, id));
  assert.equal(loadTokenEdit(endpoint, id), loaded);
  assert.equal(fetch.mock.callCount(), 2);
  forgetTokenEdit(endpoint, id);
});
