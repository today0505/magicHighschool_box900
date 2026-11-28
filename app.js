(() => {
  const KEY = "mbg.checked.v2", LAST = "mbg.zone.v2", FOLD = "mbg.fold.v2";
  const $ = (s) => document.querySelector(s);
  let data, zi = 0, nav = [], cur = -1, sub = 0, PK = { n: 20, count: 1 }, byHash = {};
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let checked = load(KEY, {}), fold = load(FOLD, {});
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2200); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const itemLeaves = (it) => (it.t === "leaf" ? [it] : it.rows);
  const cardLeaves = (c) => c.items.flatMap(itemLeaves);
  const zoneLeaves = (z) => z.cards.flatMap(cardLeaves);
  const cnt = (ls) => ls.filter((l) => checked[l.id]).length;
  const hasImg = (l) => l.img && l.img.length > 0;

  fetch("data.json").then((r) => r.json()).then(async (d) => {
    data = d; PK = d.pack; $("#title").textContent = d.title;
    d.zones.forEach((z) => zoneLeaves(z).forEach((l) => (byHash[Sync.hash(l.id)] = l.id)));
    zi = Math.min(+localStorage.getItem(LAST) || 0, d.zones.length - 1);
    $("#totalAll").textContent = d.zones.reduce((n, z) => n + zoneLeaves(z).length, 0);
    render(); acctBtn();
    if (Sync.nick) { await pullRemote(); Sync.flush(); }
    else if (Sync.enabled && !localStorage.getItem("mbg.skipAcct")) openAcct();
  }).catch(() => { $("#list").innerHTML = '<p class="empty">data.json을 불러오지 못했습니다.</p>'; });

  // ---- 온라인 동기화 ----
  function applyRemote(map) { // 서버 상태를 기준으로 하되, 아직 못 보낸 변경은 위에 덧씌움
    const next = {}; for (const h in map) if (byHash[h]) next[byHash[h]] = 1;
    const q = Sync.pending(); for (const h in q) { const id = byHash[h]; if (!id) continue; if (q[h]) next[id] = 1; else delete next[id]; }
    checked = next; store(KEY, checked);
  }
  async function pullRemote() { const m = await Sync.pull(); if (m) { applyRemote(m); render(); } }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Sync.nick && !Object.keys(Sync.pending()).length) pullRemote(); });
  function acctBtn() {
    const b = $("#acct"), st = Sync.status; b.className = "acct " + (Sync.nick ? st : "");
    b.textContent = Sync.nick ? `${st === "ok" ? "☁ " : st === "pending" ? "⏳ " : st === "err" ? "⚠ " : ""}${Sync.nick}` : "☁ 로그인";
  }
  Sync.onStatus(acctBtn);
  const change = (ids, v) => { const ch = {}; ids.forEach((id) => { if (v) checked[id] = 1; else delete checked[id]; ch[id] = v; }); store(KEY, checked); Sync.push(ch); };

  // ---- 계정 창 ----
  function openAcct() {
    const logged = !!Sync.nick; $("#acctDlg").hidden = false; $("#acctMsg").textContent = ""; $("#acctMsg").className = "msg";
    $("#acctTitle").textContent = logged ? `로그인됨: ${Sync.nick}` : "닉네임으로 진행 상황 저장";
    $("#acctHint").textContent = !Sync.enabled ? "온라인 저장이 아직 설정되지 않았습니다. (config.js에 Supabase 주소와 키를 넣으면 켜집니다)" : logged ? "체크할 때마다 자동으로 저장됩니다." : "닉네임을 정하면 체크 상태가 온라인에 저장되어, 다른 기기에서도 이어서 쓸 수 있습니다.";
    $("#nick").hidden = logged; $("#regBtn").hidden = logged; $("#loginBtn").hidden = logged; $("#logoutBtn").hidden = !logged;
    $("#regBtn").disabled = $("#loginBtn").disabled = !Sync.enabled;
  }
  $("#acct").onclick = openAcct;
  const msg = (t, ok) => { $("#acctMsg").textContent = t; $("#acctMsg").className = "msg" + (ok ? " ok" : ""); };
  $("#regBtn").onclick = async () => {
    const n = $("#nick").value.trim(); if (!Sync.validNick(n)) return msg("닉네임은 2~12자이고 특수문자(. , / ( ) % & ? = 등)는 쓸 수 없습니다.");
    msg("확인 중…", true);
    try { const r = await Sync.register(n, checked); if (r === "dup") return msg("이미 사용 중인 닉네임입니다. 다른 이름을 입력하세요."); msg("등록했습니다.", true); acctBtn(); setTimeout(closeAll, 700); }
    catch (e) { msg("서버 오류: " + (e && e.message ? e.message : "연결 실패")); }
  };
  $("#loginBtn").onclick = async () => {
    const n = $("#nick").value.trim(); if (!Sync.validNick(n)) return msg("닉네임은 2~12자이고 특수문자(. , / ( ) % & ? = 등)는 쓸 수 없습니다.");
    msg("불러오는 중…", true);
    try { const r = await Sync.login(n); if (r === "none") return msg("등록된 닉네임이 아닙니다. '새 닉네임으로 등록'을 눌러 주세요.");
      Sync.clearQueue(); applyRemote(r); render(); acctBtn(); msg("불러왔습니다.", true); setTimeout(closeAll, 700); }
    catch (e) { msg("서버 오류: " + (e && e.message ? e.message : "연결 실패")); }
  };
  $("#logoutBtn").onclick = () => { Sync.logout(); acctBtn(); closeAll(); toast("로그아웃했습니다. 이 기기의 체크는 그대로 남아 있습니다."); };

  // ---- 표시 ----
  function nameHtml(label, kind) {
    const m = label.match(/^(균열 - )(.*)$/);
    if (m) return `${esc(m[1])}<span class="pu">${esc(m[2])}</span>`;
    return kind === "dungeon" ? `<span class="pu">${esc(label)}</span>` : esc(label);
  }
  const rowHtml = (l, cls, kind) => `<li class="${cls}${kind === "dungeon" ? " dun" : ""}${checked[l.id] ? " checked" : ""}${hasImg(l) ? "" : " noimg"}" data-leaf="${esc(l.id)}">
      <label class="cb"><input type="checkbox" ${checked[l.id] ? "checked" : ""}></label>
      <button class="txt" data-view="${esc(l.id)}"><span class="loc">${kind === "dungeon" ? esc(l.label) : nameHtml(l.label)}</span>${l.rw ? `<span class="rw">${esc(l.rw)}</span>` : ""}</button>
      <span class="cam${hasImg(l) ? "" : " off"}">🖼</span></li>`;

  function zoneHtml(Zi, q, hide) {
    const z = data.zones[Zi]; let html = "";
    z.cards.forEach((c, ci) => {
      const all = cardLeaves(c), cm = q && c.name.toLowerCase().includes(q);
      const ok = (l) => (!hide || !checked[l.id]) && (!q || cm || l.label.toLowerCase().includes(q) || (l.rw || "").toLowerCase().includes(q));
      let body = "";
      c.items.forEach((it, ii) => {
        if (it.t === "leaf") { if (ok(it)) { nav.push(it); body += rowHtml(it, "", c.kind); } return; }
        const rows = it.rows.filter(ok); if (!rows.length) return;
        if (it.img != null) nav.push({ id: `G:${Zi}:${ci}:${ii}`, label: it.name, img: [it.img], group: true });
        body += `<li class="group${it.img != null ? "" : " noimg"}">
          <label class="cb"><input type="checkbox" data-all="${Zi}:${ci}:${ii}"></label>
          <button class="txt" ${it.img != null ? `data-view="G:${Zi}:${ci}:${ii}"` : ""}><span class="loc">${nameHtml(it.name, it.kind)}</span></button>
          <span class="cam${it.img != null ? "" : " off"}">🖼</span><span class="gc">${cnt(it.rows)}/${it.rows.length}</span></li>`;
        rows.forEach((l) => { nav.push(l); body += rowHtml(l, "child", c.kind); });
      });
      if (!body) return;
      const plain = all.length === 1 && c.items.length === 1, fk = z.name + "/" + c.name, closed = !plain && fold[fk] && !q;
      html += `<section class="card${plain ? " plain" : ""}${closed ? " closed" : ""}" data-zi="${Zi}" data-ci="${ci}">
        <div class="sh"><label class="cb"><input type="checkbox" data-callall="${Zi}:${ci}"></label>
        <button class="fold" data-fold="${esc(fk)}"><span>${nameHtml(c.name, c.kind)}${c.kind === "dungeon" ? '<span class="badge">던전</span>' : ""}</span><span class="cnt">${cnt(all)}/${all.length}<i>▾</i></span></button></div>
        <div class="body"><ul>${body}</ul></div></section>`;
    });
    return html;
  }

  function render() {
    const q = $("#q").value.trim().toLowerCase(), hide = $("#hideDone").checked;
    nav = []; let html = "";
    if (q) data.zones.forEach((z, i) => { const h = zoneHtml(i, q, hide); if (h) html += `<div class="zh">${esc(z.name)}</div>` + h; });
    else html = zoneHtml(zi, q, hide);
    $("#list").innerHTML = html || '<p class="empty">표시할 항목이 없습니다.</p>';
    $("#list").querySelectorAll("input[data-callall],input[data-all]").forEach((el) => {
      const ls = leavesFor(el.dataset.callall ?? el.dataset.all, el.dataset.callall != null);
      const n = cnt(ls); el.checked = n === ls.length; el.indeterminate = n > 0 && n < ls.length;
    });
    stats();
  }
  const leavesFor = (key, card) => { const p = key.split(":").map(Number); const c = data.zones[p[0]].cards[p[1]]; return card ? cardLeaves(c) : c.items[p[2]].rows; };

  function stats() {
    const all = data.zones.flatMap(zoneLeaves), n = cnt(all);
    $("#totalDone").textContent = n; $("#totalBar").style.width = (n / Math.max(all.length, 1) * 100) + "%";
    const tabs = $("#tabs"); tabs.innerHTML = "";
    data.zones.forEach((x, i) => {
      const L = zoneLeaves(x), b = document.createElement("button");
      b.className = (i === zi ? "on " : "") + (cnt(L) === L.length ? "done" : "");
      b.innerHTML = `${esc(x.name)}<small>${cnt(L)}/${L.length}</small>`;
      b.onclick = () => { zi = i; store(LAST, i); $("#q").value = ""; render(); window.scrollTo(0, 0); };
      tabs.appendChild(b);
      if (i === zi) setTimeout(() => b.scrollIntoView({ inline: "center", block: "nearest" }), 0);
    });
  }

  $("#list").addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.callall != null) change(leavesFor(t.dataset.callall, true).map((l) => l.id), t.checked);
    else if (t.dataset.all != null) change(leavesFor(t.dataset.all, false).map((l) => l.id), t.checked);
    else change([t.closest("li").dataset.leaf], t.checked);
    render();
  });
  $("#list").addEventListener("click", (e) => {
    const f = e.target.closest("[data-fold]");
    if (f) { const k = f.dataset.fold; fold[k] = !fold[k]; store(FOLD, fold); f.closest(".card").classList.toggle("closed", !!fold[k]); return; }
    const b = e.target.closest("[data-view]"); if (b) open(b.dataset.view);
  });
  $("#q").addEventListener("input", render); $("#hideDone").addEventListener("change", render);

  // ---- 이미지 뷰어 (스프라이트에서 잘라 표시) ----
  const packUrl = (i) => `img/p${String(Math.floor(i / PK.n)).padStart(2, "0")}.jpg`;
  function pic(i) {
    const d = document.createElement("div"), s = i % PK.n; d.className = "pic";
    d.style.backgroundImage = `url(${packUrl(i)})`; d.style.backgroundSize = `100% ${PK.n * 100}%`;
    d.style.backgroundPosition = `0 ${(s / (PK.n - 1)) * 100}%`; return d;
  }
  function show() {
    const l = nav[cur], fr = $("#vFrame"), seg = $("#vSeg");
    $("#vTitle").textContent = l.label; $("#vSub").textContent = l.group ? "균열 위치(입구) 화면" : l.rw ? `보상: ${l.rw}` : "";
    $("#vPos").textContent = `${cur + 1} / ${nav.length}`;
    $("#vCheckRow").hidden = !!l.group; $("#vCheck").checked = !!checked[l.id];
    fr.innerHTML = "";
    if (!hasImg(l)) fr.innerHTML = '<p class="miss">이 항목의 이미지가 없습니다.</p>';
    else fr.appendChild(pic(l.img[Math.min(sub, l.img.length - 1)]));
    seg.hidden = !(l.img && l.img.length > 1);
    if (!seg.hidden) seg.innerHTML = `<button data-s="0" class="${sub === 0 ? "on" : ""}">상자 위치</button><button data-s="1" class="${sub === 1 ? "on" : ""}">균열 입구 위치</button>`;
    $("#vPrev").disabled = cur <= 0; $("#vNext").disabled = cur >= nav.length - 1;
  }
  function open(id) { cur = nav.findIndex((l) => l.id === id); if (cur < 0) return; sub = 0; show(); $("#viewer").hidden = false; document.body.style.overflow = "hidden"; }
  const go = (d) => { const n = cur + d; if (n >= 0 && n < nav.length) { cur = n; sub = 0; show(); } };
  $("#vSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { sub = +b.dataset.s; show(); } });
  const closeAll = () => { $("#viewer").hidden = true; $("#menu").hidden = true; $("#acctDlg").hidden = true; document.body.style.overflow = ""; render(); };
  document.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) { if (!$("#acctDlg").hidden) localStorage.setItem("mbg.skipAcct", "1"); closeAll(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); if (!$("#viewer").hidden) { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); } });
  $("#vPrev").onclick = () => go(-1); $("#vNext").onclick = () => go(1);
  $("#vCheck").onchange = (e) => change([nav[cur].id], e.target.checked);
  let sx = null;
  $("#vFrame").addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
  $("#vFrame").addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });

  // ---- 메뉴 ----
  $("#menuBtn").onclick = () => ($("#menu").hidden = false);
  $("#exportBtn").onclick = async () => { const s = JSON.stringify(Object.keys(checked)); $("#io").value = s;
    try { await navigator.clipboard.writeText(s); toast("복사했습니다. 메모 앱 등에 붙여넣어 보관하세요"); } catch { $("#io").select(); toast("아래 문자열을 직접 복사하세요"); } };
  $("#importBtn").onclick = () => { try { const a = JSON.parse($("#io").value); if (!Array.isArray(a)) throw 0; const old = Object.keys(checked); change(old, false); change(a, true); render(); toast(`${a.length}개 복원했습니다`); } catch { toast("백업 문자열이 올바르지 않습니다"); } };
  $("#resetZone").onclick = () => { if (!confirm("이 구역의 체크를 모두 해제할까요?")) return; change(zoneLeaves(data.zones[zi]).map((l) => l.id), false); closeAll(); };
  $("#resetAll").onclick = () => { if (!confirm("모든 체크를 초기화할까요?")) return; change(Object.keys(checked), false); closeAll(); };
})();
