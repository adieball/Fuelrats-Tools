import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFilter, buildRescuesUrl, parseRescues, lookupClient, paperworkUrl } from '../lib/lookup.mjs';

test('Filter sucht exakt in client und clientNick', () => {
  assert.deepEqual(buildFilter('Foo Bar'), {
    or: [{ client: { iLike: 'Foo Bar' } }, { clientNick: { iLike: 'Foo Bar' } }],
  });
});

test('Teilsuche setzt Platzhalter, doppelte Namen fallen weg', () => {
  const f = buildFilter(['abc', 'ABC', ' xyz '], { fuzzy: true });
  assert.equal(f.or.length, 4);
  assert.deepEqual(f.or[2], { client: { iLike: '%xyz%' } });
});

test('Leerer Name gibt keinen Filter', () => {
  assert.equal(buildFilter('  '), null);
  assert.throws(() => buildRescuesUrl(''));
});

test('URL enthält Filter, Sortierung, Limit und include', () => {
  const u = new URL(buildRescuesUrl('Foo', { limit: 500 }));
  assert.equal(u.origin + u.pathname, 'https://api.fuelrats.com/rescues');
  assert.equal(u.searchParams.get('sort'), '-createdAt');
  assert.equal(u.searchParams.get('page[limit]'), '100');
  assert.equal(u.searchParams.get('include'), 'rats');
  assert.deepEqual(JSON.parse(u.searchParams.get('filter')), buildFilter('Foo'));
});

const body = {
  meta: { total: 3, rateLimitRemaining: 99, rateLimitTotal: 100, rateLimitReset: 'x' },
  data: [
    {
      type: 'rescues', id: 'aaa',
      attributes: { client: 'Foo', clientNick: 'Foo_', commandIdentifier: 7, codeRed: true, status: 'closed', outcome: 'success', system: 'SOL', platform: 'pc', expansion: 'odyssey', createdAt: '2025-01-02T03:04:05Z' },
      relationships: { rats: { data: [{ type: 'rats', id: 'r1' }, { type: 'rats', id: 'r2' }] }, firstLimpet: { data: { type: 'rats', id: 'r1' } } },
    },
    { type: 'rescues', id: 'bbb', attributes: { client: 'Foo', status: 'open' }, relationships: {} },
    { type: 'rescues', id: 'ccc', attributes: { client: 'Foo', status: 'closed', outcome: 'failure' }, relationships: {} },
  ],
  included: [
    { type: 'rats', id: 'r1', attributes: { name: 'RatOne' } },
    { type: 'rats', id: 'r2', attributes: { name: 'RatTwo' } },
  ],
};

test('Antwort wird flach gemacht, offene Fälle fallen raus', () => {
  const r = parseRescues(body);
  assert.equal(r.cases.length, 2);
  assert.equal(r.total, 2);
  const c = r.cases[0];
  assert.equal(c.caseNumber, 7);
  assert.deepEqual(c.rats, ['RatOne', 'RatTwo']);
  assert.equal(c.firstLimpet, 'RatOne');
  assert.equal(c.paperwork, 'https://fuelrats.com/paperwork/aaa');
  assert.equal(r.rateLimit.remaining, 99);
});

test('Mit closedOnly=false bleiben offene Fälle drin', () => {
  assert.equal(parseRescues(body, { closedOnly: false }).cases.length, 3);
});

test('lookupClient schickt Bearer-Token und meldet 401 verständlich', async () => {
  let seen;
  const ok = async (url, init) => { seen = init; return { ok: true, status: 200, json: async () => body }; };
  const r = await lookupClient('Foo', { token: 'T', fetchImpl: ok });
  assert.equal(seen.headers.Authorization, 'Bearer T');
  assert.equal(r.cases.length, 2);

  const denied = async () => ({ ok: false, status: 401 });
  await assert.rejects(lookupClient('Foo', { token: 'T', fetchImpl: denied }), { status: 401 });
  await assert.rejects(lookupClient('Foo', { fetchImpl: ok }), { status: 401 });
});

test('Paperwork-Link', () => {
  assert.equal(paperworkUrl('x-1'), 'https://fuelrats.com/paperwork/x-1');
});
