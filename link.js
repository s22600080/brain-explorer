'use strict';
/* 앱과 웹 잇기. 가입 없이 열쇠 하나로 여러 기기의 기록을 합친다. 두뇌 탐험, 종이 수학, BORED?가 같은 파일을 쓴다.
   기록은 이 기기에서 잠근 뒤(AES-GCM) 보관함으로 간다. 열쇠는 보내지 않아서 서버에서는 내용을 읽을 수 없다.
   get()은 { 칸: 값 }을 주고, put(바뀐 칸들)은 저장한다(지울 칸은 undefined). 마지막으로 맞춘 뒤 한쪽만 바뀐 칸은 바뀐 쪽을 따르므로
   지운 것도 이어진다. 양쪽이 다 바뀐 칸만 merge(칸, 내 것, 저쪽 것)으로 합친다.
   보관함: github.com/s22600080/curriculum-routine-v3 의 backend/vault.py */
globalThis.Link = ({ app, get, put, merge }) => {
  const URL_ = globalThis.LINK_SERVER || 'https://curriculum-routine-v3.vercel.app/api/v1/vault', KEY = app + '-key', BASE = app + '-base', ABC = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789';
  const te = new TextEncoder(), b64 = u => { let s = ''; for (const b of new Uint8Array(u)) s += String.fromCharCode(b); return btoa(s); }, unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const mine = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const clean = t => t.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V').replace(/[^A-Z0-9]/g, '');
  let box = null, busy = false, again = false, timer = 0, state = 'wait'; // wait: 아직 확인 전, ok, off: 인터넷 없음
  const tell = () => dispatchEvent(new CustomEvent('link'));

  async function open(key) {
    const base = await crypto.subtle.importKey('raw', te.encode(key), 'HKDF', false, ['deriveBits', 'deriveKey']), how = info => ({ name: 'HKDF', hash: 'SHA-256', salt: te.encode(app + '-v1'), info: te.encode(info) });
    const token = [...new Uint8Array(await crypto.subtle.deriveBits(how('token'), base, 256))].map(b => b.toString(16).padStart(2, '0')).join(''), aes = await crypto.subtle.deriveKey(how('lock'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const pipe = async (u, by) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(by)).arrayBuffer());
    const lock = async d => { let u = te.encode(JSON.stringify(d)); if (globalThis.CompressionStream) u = await pipe(u, new CompressionStream('gzip')); const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, u)); };
    const unlock = async t => { const [iv, c] = t.split('.'); let u = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, aes, unb64(c))); if (u[0] === 0x1f) u = await pipe(u, new DecompressionStream('gzip')); return JSON.parse(new TextDecoder().decode(u)); };
    const call = (method, body) => fetch(URL_, { method, cache: 'no-store', credentials: 'omit', headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const need = async (r, ...ok) => { if (!r.ok && !ok.includes(r.status)) throw Error(r.status); return r; };
    return { rev: 0,
      async make(d) { this.rev = (await (await need(await call('POST', { blob: await lock(d) }))).json()).rev; },
      async read() { const r = await need(await call('GET'), 404); if (r.status === 404) return null; const j = await r.json(), d = await unlock(j.blob); this.rev = j.rev; return d; },
      async write(d) { const r = await need(await call('PUT', { blob: await lock(d), base: this.rev }), 404, 409); if (r.ok) this.rev = (await r.json()).rev; return r.status; },
      async erase() { await need(await call('DELETE'), 404); } };
  }
  /* 칸마다 짧은 지문. 이름 순서가 달라도 같은 값이면 같다 */
  const flat = v => Array.isArray(v) ? '[' + v.map(flat).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + flat(v[k])).join() + '}' : JSON.stringify(v) ?? 'null';
  const print = v => { if (v === undefined) return ''; const t = flat(v); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i += 1) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return t.length.toString(36) + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
  const base = () => { try { return JSON.parse(localStorage.getItem(BASE)); } catch { return null; } };
  const settle = d => { try { localStorage.setItem(BASE, JSON.stringify(Object.fromEntries(Object.entries(d).filter(e => e[1] !== undefined).map(([k, v]) => [k, print(v)])))); } catch { /* 다음에 처음처럼 합친다 */ } };
  const join3 = (near, far) => {
    const was = base(), all = {}, changed = {};
    for (const k of new Set([...Object.keys(near), ...Object.keys(far)])) {
      const n = print(near[k]), f = print(far[k]), b = was ? was[k] ?? '' : null;
      const v = n === f || f === b ? near[k] : n === b ? far[k] : near[k] === undefined ? far[k] : far[k] === undefined ? near[k] : merge(k, near[k], far[k]);
      if (v !== undefined) all[k] = v; if (print(v) !== n) changed[k] = v;
    }
    return { all, changed, up: Object.keys({ ...all, ...far }).some(k => print(all[k]) !== print(far[k])) };
  };
  const forget = () => { try { localStorage.removeItem(KEY); localStorage.removeItem(BASE); } catch { /* 저장소를 못 쓴다 */ } box = null; clearTimeout(timer); };

  /* 받아서 합치고, 달라졌으면 올린다. 다른 기기가 먼저 올렸으면 다시 받는다. */
  async function sync() {
    const key = mine(); if (!key) return; if (busy) { again = true; return; } busy = true;
    try {
      const b = box ??= await open(key);
      for (let i = 0; i < 5; i += 1) {
        again = false; const far = await b.read(); if (mine() !== key) break;
        if (!far) { forget(); state = 'gone'; break; } // 다른 기기에서 껐다. 이 기기의 기록은 그대로 둔다
        const { all, changed, up } = join3(get(), far); if (Object.keys(changed).length) put(changed);
        if (!up || await b.write(all) === 200) { settle(all); state = 'ok'; break; }
      }
    } catch (e) { state = /^4(13|22)$/.test(e.message) ? 'big' : 'off'; }
    busy = false; tell(); if (again && state === 'ok') sync();
  }
  const wake = () => { if (!document.hidden) sync(); };
  addEventListener('online', wake); document.addEventListener('visibilitychange', wake); setInterval(wake, 60_000); if (mine()) setTimeout(sync, 300);

  return {
    can: !!(globalThis.crypto && crypto.subtle), key: mine, pretty: k => k.match(/.{1,4}/g).join('-'), get state() { return state; }, sync,
    /* 기록이 바뀔 때마다 부른다 */
    touch() { if (mine()) { clearTimeout(timer); timer = setTimeout(sync, 1200); } },
    async start() { const k = [...crypto.getRandomValues(new Uint8Array(28))].map(b => ABC[b % 32]).join(''), b = await open(k), d = get(); await b.make(d); localStorage.setItem(KEY, k); settle(d); box = b; state = 'ok'; tell(); },
    /* 'ok', 'short' 글자 수가 다르다, 'none' 그 열쇠로 저장된 것이 없다 */
    async join(text) { const k = clean(text); if (k.length !== 28) return 'short'; const b = await open(k), far = await b.read(); if (!far) return 'none'; localStorage.removeItem(BASE); localStorage.setItem(KEY, k); box = b; await sync(); return 'ok'; },
    async stop() { const b = box ?? await open(mine()); await b.erase(); forget(); state = 'wait'; tell(); },
  };
};

/* 켜고 끄는 화면. box 안을 채운다. site는 "웹 주소", what은 무엇을 잇는지 */
globalThis.linkPanel = (box, link, { site, what, button = '' }) => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const btn = (text, onclick) => el('button', { type: 'button', className: button, textContent: text, onclick }), note = (text = '') => el('p', { textContent: text }), msg = el('p', { className: 'linkmsg' }); msg.setAttribute('role', 'status');
  const head = el('h3', { textContent: '앱과 웹 잇기' }), draw = () => { if (box.isConnected) linkPanel(box, link, { site, what, button }); };
  const run = (b, f) => async () => { if (b.disabled) return; b.disabled = true; msg.textContent = '잠시만요…'; try { await f(); } catch (e) { msg.textContent = e.message === '429' ? '너무 여러 번 만들었어요. 한 시간 뒤에 다시 해 주세요.' : /^4(13|22)$/.test(e.message) ? '기록이 너무 커서 올리지 못했어요.' : '연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요. 기록은 이 기기에 그대로 있어요.'; } b.disabled = false; };
  const k = link.key();
  if (!link.can) return box.replaceChildren(head, note('이 브라우저에서는 쓸 수 없어요.'));
  if (k) {
    const show = el('textarea', { readOnly: true, rows: 2, value: link.pretty(k) }); show.setAttribute('aria-label', '내 열쇠');
    const copy = btn('열쇠 복사하기', async () => { try { await navigator.clipboard.writeText(link.pretty(k)); msg.textContent = '복사했어요.'; } catch { show.select(); msg.textContent = '열쇠를 길게 눌러 복사해 주세요.'; } }), off = btn('끄기', null); let sure = false;
    off.onclick = () => { if (!sure) { sure = true; off.textContent = '정말 끌까요?'; msg.textContent = '서버의 사본만 지워요. 기기마다 기록은 남아요.'; return; } run(off, async () => { await link.stop(); draw(); })(); };
    return box.replaceChildren(head, note(link.state === 'off' ? '켜져 있어요. 지금은 인터넷에 연결되지 않아서 연결되면 이어요.' : link.state === 'big' ? '켜져 있지만 기록이 너무 커서 올리지 못했어요. 이 기기에는 그대로 있어요.' : '켜져 있어요.'), note(`다른 폰의 앱이나 웹(${site})에서 이 열쇠를 넣으면 ${what} 이어져요. 열쇠를 가진 사람은 기록을 볼 수 있으니 나만 보관하세요.`), show, el('div', { className: 'row' }, copy, off), msg);
  }
  const inp = el('input', { placeholder: '다른 기기에서 만든 열쇠', autocomplete: 'off', spellcheck: false }); inp.setAttribute('aria-label', '열쇠 넣기');
  const make = btn('열쇠 만들고 켜기', null), join = btn('이 열쇠로 잇기', null); make.onclick = run(make, async () => { await link.start(); draw(); });
  join.onclick = run(join, async () => { const r = await link.join(inp.value); if (r === 'ok') draw(); else msg.textContent = r === 'short' ? '열쇠는 28글자예요. 다시 확인해 주세요.' : '그 열쇠로 저장된 기록이 없어요.'; });
  box.replaceChildren(head, note(link.state === 'gone' ? '다른 기기에서 잇기를 껐어요. 이 기기의 기록은 그대로 있어요.' : `앱과 웹에서 ${what} 이어져요. 가입 없이 열쇠 하나만 만들어요. 기록은 이 기기에서 잠근 뒤 보내서 운영자도 읽을 수 없어요.`), el('div', { className: 'row' }, make), note('이미 열쇠가 있다면'), inp, el('div', { className: 'row' }, join), msg);
};
