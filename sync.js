// 온라인 백업: Supabase REST(PostgREST) API 직접 호출 (SDK 불필요)
// 테이블: users(nick), checks(nick, h)  -- 체크된 항목만 행으로 저장, 해제하면 행 삭제
(() => {
  const URL_ = (window.MBG_SB_URL || "").replace(/\/+$/, ""), KEY = window.MBG_SB_KEY || "", ON = !!(URL_ && KEY);
  const LS = { nick: "mbg.nick", q: "mbg.queue" };
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  // 항목 id(문자열) -> 짧고 안전한 키 (FNV-1a 32bit, base36)
  const hash = (s) => { let h = 0x811c9dc5; for (const c of new TextEncoder().encode(s)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

  let nick = jget(LS.nick, null), queue = jget(LS.q, {}), busy = false, status = ON ? (nick ? "ok" : "off") : "nodb", listeners = [];
  const emit = () => listeners.forEach((f) => f(status));
  const q = (n) => encodeURIComponent(n);
  const req = (path, opt = {}) => fetch(`${URL_}/rest/v1/${path}`, { ...opt, headers: { apikey: KEY, ...(KEY.startsWith("eyJ") ? { Authorization: `Bearer ${KEY}` } : {}), "Content-Type": "application/json", ...(opt.headers || {}) } });
  const bad = async (r) => new Error(`${r.status} ${(await r.text().catch(() => "")).slice(0, 140)}`);
  const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

  async function flush() {
    if (!ON || !nick || busy) return; const ids = Object.keys(queue); if (!ids.length) { status = "ok"; emit(); return; }
    busy = true; status = "pending"; emit();
    const snap = { ...queue }, on = ids.filter((k) => snap[k]), off = ids.filter((k) => !snap[k]);
    try {
      for (const c of chunk(on, 200)) {
        const r = await req("checks?on_conflict=nick,h", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(c.map((h) => ({ nick, h }))) });
        if (!r.ok) throw new Error(r.status);
      }
      for (const c of chunk(off, 100)) {
        const r = await req(`checks?nick=eq.${q(nick)}&h=in.(${c.join(",")})`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        if (!r.ok) throw new Error(r.status);
      }
      for (const k in snap) if (queue[k] === snap[k]) delete queue[k];
      jset(LS.q, queue); status = Object.keys(queue).length ? "pending" : "ok";
    } catch { status = "err"; }
    busy = false; emit();
    if (status === "pending") flush();
  }
  async function loadChecks(n) {
    const out = {};
    for (let from = 0; ; from += 1000) {
      const r = await req(`checks?nick=eq.${q(n)}&select=h&order=h`, { headers: { Range: `${from}-${from + 999}`, "Range-Unit": "items" } });
      if (!r.ok && r.status !== 206) throw new Error(r.status);
      const rows = await r.json(); rows.forEach((x) => (out[x.h] = 1)); if (rows.length < 1000) break;
    }
    return out;
  }
  window.Sync = {
    enabled: ON, get nick() { return nick; }, get status() { return status; }, hash,
    onStatus: (f) => listeners.push(f),
    validNick: (n) => /^[^.$#\[\]\/,()%&?=]{2,12}$/.test(n.trim()),
    push(changes) { // changes: {id: true|false}
      for (const id in changes) queue[hash(id)] = changes[id] ? 1 : 0;
      jset(LS.q, queue); if (nick) flush();
    },
    async register(n, initial) { // 중복이면 "dup"
      n = n.trim();
      const r = await req("users", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ nick: n }) });
      if (r.status === 409) return "dup"; if (!r.ok) throw await bad(r);
      nick = n; jset(LS.nick, nick); status = "ok";
      for (const id in initial) queue[hash(id)] = initial[id] ? 1 : 0; jset(LS.q, queue); emit(); await flush(); return "ok";
    },
    async login(n) { // 없으면 "none", 있으면 체크 맵(hash->1)
      n = n.trim(); const r = await req(`users?nick=eq.${q(n)}&select=nick`); if (!r.ok) throw await bad(r);
      const u = await r.json(); if (!u.length) return "none";
      const m = await loadChecks(n); nick = n; jset(LS.nick, nick); status = "ok"; emit(); return m;
    },
    async pull() { if (!ON || !nick) return null; try { return await loadChecks(nick); } catch { status = "err"; emit(); return null; } },
    pending: () => queue, clearQueue() { queue = {}; jset(LS.q, queue); },
    logout() { nick = null; localStorage.removeItem(LS.nick); status = ON ? "off" : "nodb"; emit(); },
    flush,
  };
  window.addEventListener("online", () => flush());
})();
