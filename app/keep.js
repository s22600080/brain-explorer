// 앱이 갑자기 꺼지면 웹 저장소(localStorage)의 마지막 몇 초가 사라질 수 있다. 바뀔 때마다 휴대폰 저장소에도 두고, 켤 때 되살린다.
(() => {
  const A = window.PaperApp || window.BrainApp; if (!A || !A.keep) return;
  try { const s = JSON.parse(A.kept() || 'null'); if (s) { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); } } catch (e) { /* 저장소를 못 쓰면 그대로 연다 */ }
  const all = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } A.keep(JSON.stringify(o)); };
  for (const n of ['setItem', 'removeItem', 'clear']) { const f = Storage.prototype[n]; Storage.prototype[n] = function (...a) { const r = f.apply(this, a); if (this === localStorage) all(); return r; }; }
})();
