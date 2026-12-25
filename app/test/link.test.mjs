// 잇기 규칙 시험: 가짜 보관함과 기기 세 대. node --test
import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import { readFileSync } from 'node:fs';
const code = readFileSync(new URL(process.env.LINK_JS ?? '../../link.js', import.meta.url), 'utf8');
const vaults = new Map(); let down = false;
const server = async (_u, { method, headers, body }) => {
  if (down) throw new TypeError('offline'); const k = headers.Authorization, b = body && JSON.parse(body), v = vaults.get(k), say = (status, j = {}) => ({ ok: status < 300, status, json: async () => j });
  if (method === 'POST') { vaults.set(k, { blob: b.blob, rev: 1 }); return say(201, { rev: 1 }); } if (!v) return say(404);
  if (method === 'GET') return say(200, { ...v }); if (method === 'DELETE') { vaults.delete(k); return say(200); }
  if (b.base !== v.rev) return say(409); vaults.set(k, { blob: b.blob, rev: v.rev + 1 }); return say(200, { rev: v.rev + 1 });
};
function device(data) {
  const m = new Map(), localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  const g = { localStorage, fetch: server, crypto, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, btoa, atob, setTimeout, setInterval() {}, clearTimeout, addEventListener() {}, dispatchEvent() {}, CustomEvent: class {}, document: { addEventListener() {}, hidden: false } };
  vm.runInNewContext(code, g); const d = { data };
  d.link = g.Link({ app: 't', get: () => structuredClone(d.data), put: c => { for (const k in c) if (c[k] === undefined) delete d.data[k]; else d.data[k] = structuredClone(c[k]); }, merge: (_k, a, b) => Array.isArray(a) ? [...new Set([...a, ...b])] : Math.max(a, b) }); return d;
}
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
test('두 기기를 합치고, 지운 것은 되살아나지 않고, 끊겨도 잃지 않는다', async () => {
  const a = device({ fav: ['x', 'y'], best: 3 }), b = device({ fav: ['z'], best: 9, only: 1 }); await a.link.start(); const key = a.link.key();
  assert.ok(!JSON.stringify([...vaults]).includes(key)); assert.equal(await b.link.join('A'.repeat(28)), 'none'); assert.equal(await b.link.join('짧다'), 'short');
  assert.equal(await b.link.join(b.link.pretty(key).toLowerCase()), 'ok'); same(b.data, { fav: ['z', 'x', 'y'], best: 9, only: 1 });
  await a.link.sync(); same(a.data, { fav: ['z', 'x', 'y'], best: 9, only: 1 });
  a.data.fav = ['z']; delete a.data.only; await a.link.sync(); await b.link.sync(); same(b.data, { fav: ['z'], best: 9 }); // 뺀 것도 이어진다
  const rev = [...vaults.values()][0].rev; await a.link.sync(); await b.link.sync(); assert.equal([...vaults.values()][0].rev, rev); // 바뀐 것이 없으면 올리지 않는다
  down = true; a.data.best = 12; await a.link.sync(); assert.equal(a.link.state, 'off'); down = false; b.data.fav = ['z', 'q']; await b.link.sync(); await a.link.sync(); await b.link.sync();
  same(a.data, { fav: ['z', 'q'], best: 12 }); same(b.data, { fav: ['z', 'q'], best: 12 });
  a.data.fav.push('a1'); b.data.fav.push('b1'); await Promise.all([a.link.sync(), b.link.sync()]); await a.link.sync(); await b.link.sync(); await a.link.sync(); same([...a.data.fav].sort(), ['a1', 'b1', 'q', 'z']); same(b.data, a.data);
  await a.link.stop(); assert.equal(vaults.size, 0); assert.equal(a.link.key(), null); await b.link.sync(); assert.equal(b.link.key(), null); assert.equal(b.link.state, 'gone'); assert.equal(b.data.best, 12);
});
