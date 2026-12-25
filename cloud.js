/* Travel Wallet — trips & realtime sync (Firebase Realtime Database).
   Local-first: every change is drawn and saved on this device at once; the network runs in the
   background through a persistent queue of idempotent writes, so nothing waits for the server. */
'use strict';
const Cloud = (() => {
  const CONFIG = FIREBASE_CONFIG; // config.js (public web-app values; access is guarded by database.rules.json)
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/'; // official CDN, version pinned (cached by sw.js)
  const DEFAULT_NAME = '내 여행';
  const HIDE_MS = 60000; // drop the socket after a minute in the background (free tier: 100 connections)
  const K = { trips: 'tw2.trips', cur: 'tw2.cur', q: 'tw2.q', name: 'tw2.name', join: 'tw2.join', sh: tid => 'tw2.sh.' + tid };
  const WATCH = new Set(['tw.wallet', 'tw.pays', 'tw.charges']);
  const raw = { get: store.get.bind(store), set: store.set.bind(store) };
  const rm = k => { try { localStorage.removeItem(k); } catch {} };
  ['tw.syncOn', 'tw.syncBase', 'tw.syncVer', 'tw.syncInflight'].forEach(rm); // retired Apps Script sync

  const S = {
    trips: raw.get(K.trips, {}), cur: raw.get(K.cur, ''), q: raw.get(K.q, []), shadow: null,
    fb: null, auth: null, db: null, user: null, uid: '', online: false, ready: false, err: '', paused: false,
    sent: new Set(), offTrip: null, offIdx: null, subs: new Set(), switching: null, joining: false,
    pendingJoin: '', authSeq: 0,
  };
  const hooks = {}; // UI: confirmJoin(name, cur) -> {ok, name}

  // ---------- state helpers ----------
  const clone = o => JSON.parse(JSON.stringify(o));
  const rid = (n = 20) => {
    const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', a = crypto.getRandomValues(new Uint8Array(n));
    let s = ''; for (const x of a) s += c[x % 62]; return s;
  };
  const EMPTY = () => ({ w: {}, pays: [], charges: [] });
  const LISTS = [['pays', 'p'], ['charges', 'c']];
  const canon = v => Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (o[k] = canon(v[k]), o), {}) : v;
  // the server drops empty objects; restore them so records compare equal and app.js can read them
  const fixRec = (r, L) => canon(L === 'pays' ? { ...r, pay: r.pay || {}, change: r.change || {} } : { ...r, bills: r.bills || {} });
  const byTs = (a, b) => (a.ts || 0) - (b.ts || 0) || String(a.id).localeCompare(String(b.id));
  const intW = (w, pos) => { const o = {}; for (const k in w || {}) { const n = Math.round(+w[k] || 0); if (pos ? n > 0 : n) o[k] = n; } return o; };
  // shadow wallets keep raw ledger sums (can dip below 0 after concurrent spending); screens show max(0, n)
  const norm = s => ({
    w: intW(s && s.w),
    pays: ((s && s.pays) || []).map(r => fixRec(r, 'pays')).sort(byTs),
    charges: ((s && s.charges) || []).map(r => fixRec(r, 'charges')).sort(byTs),
  });
  const sig = s => JSON.stringify([intW(s.w, true), s.pays, s.charges]);
  const same = (a, b) => sig(norm(a)) === sig(norm(b));
  const isEmpty = s => !Object.keys(intW(s.w, true)).length && !s.pays.length && !s.charges.length;
  const snapApp = () => norm(clone({ w: wallet, pays, charges }));

  function diff(a, b) { // ops turning shadow a into working copy b
    const ops = [], d = {};
    for (const k of new Set([...Object.keys(a.w), ...Object.keys(b.w)])) {
      const t = b.w[k] || 0, base = a.w[k] || 0;
      if (t !== Math.max(0, base)) d[k] = t - base;
    }
    if (Object.keys(d).length) ops.push({ t: 'wd', d });
    for (const [L, p] of LISTS) {
      const am = new Map(a[L].map(r => [r.id, JSON.stringify(r)])), bm = new Map(b[L].map(r => [r.id, r]));
      bm.forEach((r, id) => { if (am.get(id) !== JSON.stringify(r)) ops.push({ t: p + 'a', r }); });
      am.forEach((_, id) => { if (!bm.has(id)) ops.push({ t: p + 'd', id }); });
    }
    return ops;
  }
  function apply(s, ops) {
    s = clone(norm(s));
    for (const o of ops) {
      if (o.t === 'wd') for (const [k, x] of Object.entries(o.d)) { const n = (s.w[k] || 0) + x; if (n) s.w[k] = n; else delete s.w[k]; }
      for (const [L, p] of LISTS) {
        if (o.t === p + 'a') { s[L] = s[L].filter(r => r.id !== o.r.id); s[L].push(clone(o.r)); }
        if (o.t === p + 'd') s[L] = s[L].filter(r => r.id !== o.id);
      }
    }
    return norm(s);
  }
  function setLocal(s) { // replace app.js working copy without re-triggering sync
    const w = intW(s.w, true);
    Object.keys(wallet).forEach(k => delete wallet[k]); Object.assign(wallet, w);
    pays.splice(0, pays.length, ...clone(s.pays)); charges.splice(0, charges.length, ...clone(s.charges));
    raw.set('tw.wallet', wallet); raw.set('tw.pays', pays); raw.set('tw.charges', charges);
    const ae = document.activeElement;
    $$('#noteList .note').forEach(li => { const inp = li.querySelector('input'); if (inp && inp !== ae) inp.value = wallet[li.dataset.v] || 0; });
    try { refreshMoney(); } catch (e) { console.error(e); }
  }

  const saveTrips = () => raw.set(K.trips, S.trips);
  const saveQ = () => raw.set(K.q, S.q);
  const saveShadow = () => { if (S.cur && S.shadow) raw.set(K.sh(S.cur), S.shadow); };
  let emitF = 0;
  const emit = () => { if (!emitF) emitF = requestAnimationFrame(() => { emitF = 0; S.subs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }); };
  const myName = () => raw.get(K.name, '') || (S.user && S.user.displayName) || '';
  const isOwner = t => !!t && (t.owner ? t.owner === S.uid : !t.synced);
  const TS = () => S.fb.serverTimestamp();
  const up = P => S.fb.update(S.fb.ref(S.db), P);

  // ---------- queue (persisted until the server acknowledges) ----------
  function enqueue(job) {
    job.id = job.id || 'j' + Date.now().toString(36) + rid(6);
    S.q.push(job); saveQ(); emit(); send(job);
  }
  function paths(j) {
    const u = S.uid, T = 'trips/' + j.tid, P = {}, t = S.trips[j.tid];
    if (j.kind === 'create') {
      P[T + '/meta'] = { name: j.name, cur: j.cur, owner: u, inv: j.inv, created: TS() };
      P[T + '/members/' + u] = { n: myName() || '여행자', t: TS(), k: j.inv };
      P['invites/' + j.inv] = { t: j.tid, n: j.name, c: j.cur };
      P['users/' + u + '/trips/' + j.tid] = { n: j.name, c: j.cur, t: TS() };
    } else if (j.kind === 'ops') {
      for (const o of j.ops) {
        if (o.t === 'wd') P[T + '/wl/' + (j.wk || j.id)] = { d: o.d, t: TS(), u };
        else if (o.t === 'pa') P[T + '/pays/' + o.r.id] = o.r;
        else if (o.t === 'pd') P[T + '/pays/' + o.id] = null;
        else if (o.t === 'ca') P[T + '/charges/' + o.r.id] = o.r;
        else if (o.t === 'cd') P[T + '/charges/' + o.id] = null;
      }
    } else if (j.kind === 'rename') {
      P[T + '/meta/name'] = j.name;
      P['users/' + u + '/trips/' + j.tid + '/n'] = j.name;
      if (t && isOwner(t) && t.inv) P['invites/' + t.inv + '/n'] = j.name;
    } else return null;
    return P;
  }
  function send(job) {
    if (!S.ready || S.sent.has(job.id)) return;
    const P = paths(job);
    if (!P) return drop(job.id);
    S.sent.add(job.id);
    const uid = S.uid;
    up(P).then(() => { drop(job.id); if (job.kind === 'create' && job.tid === S.cur) attachTrip(); }, e => {
      if (uid !== S.uid) return S.sent.delete(job.id); // account switched meanwhile: resent as the new user
      if (/permission/i.test(String((e && (e.code || e.message)) || ''))) {
        // refused by the server: keep it on this device, retry on next start (never loop)
        S.err = '서버가 일부 변경을 거부했습니다'; console.warn('rejected', job, e);
      } else S.sent.delete(job.id);
      emit();
    });
  }
  function drop(id) { const n = S.q.length; S.q = S.q.filter(j => j.id !== id); if (S.q.length !== n) { saveQ(); emit(); } }
  const resend = () => S.q.forEach(send);
  const idle = ms => new Promise(res => { const t0 = Date.now(); (function chk() { if (!S.q.length) return res(true); if (Date.now() - t0 > ms) return res(false); setTimeout(chk, 100); })(); });

  // ---------- local changes → queue ----------
  let flushT = 0;
  const schedule = () => { if (!flushT) flushT = setTimeout(flush, 0); };
  function flush() {
    clearTimeout(flushT); flushT = 0;
    if (!S.cur) {
      if (isEmpty(snapApp())) return;
      const tid = newTrip(DEFAULT_NAME, 'VND');
      S.cur = tid; raw.set(K.cur, tid); S.shadow = EMPTY(); emit();
    }
    if (!S.shadow) S.shadow = EMPTY();
    const ops = diff(S.shadow, snapApp());
    if (!ops.length) return;
    const job = { kind: 'ops', tid: S.cur, ops }, recs = ops.filter(o => o.t !== 'wd');
    if (recs.length === 1 && recs.length < ops.length) {
      // tie the wallet change to its record so two phones deleting the same record restore the bills once
      const o = recs[0], id = o.r ? o.r.id : o.id, L = o.t[0] === 'p' ? 'pays' : 'charges';
      if (o.t[1] === 'd' || !S.shadow[L].some(r => r.id === id)) job.wk = o.t + '_' + id;
    }
    S.shadow = apply(S.shadow, ops); saveShadow();
    enqueue(job);
  }
  store.set = (k, v) => { raw.set(k, v); if (WATCH.has(k)) schedule(); };

  // ---------- server → screen ----------
  function toState(tid, v) { // server data + our not-yet-acknowledged jobs (no double counting: ledger keys)
    v = v ? clone(v) : {};
    const wl = v.wl || {}, P = v.pays || {}, C = v.charges || {};
    for (const j of S.q) if (j.tid === tid && j.kind === 'ops') for (const o of j.ops) {
      if (o.t === 'wd') { const k = j.wk || j.id; if (!wl[k]) wl[k] = { d: o.d }; }
      else if (o.t === 'pa') P[o.r.id] = o.r; else if (o.t === 'pd') delete P[o.id];
      else if (o.t === 'ca') C[o.r.id] = o.r; else if (o.t === 'cd') delete C[o.id];
    }
    const w = {};
    for (const e of Object.values(wl)) for (const [k, x] of Object.entries((e && e.d) || {})) w[k] = (w[k] || 0) + (+x || 0);
    return norm({ w, pays: Object.values(P), charges: Object.values(C) });
  }
  let toastAt = 0;
  function onTrip(tid, snap) {
    if (tid !== S.cur) return;
    const v = snap.val(), t = S.trips[tid];
    if (!t) return;
    if (!v) { if (t.synced) gone(tid); return; } // deleted by its owner
    t.synced = true;
    if (v.meta) {
      Object.assign(t, { name: v.meta.name, cur: v.meta.cur, owner: v.meta.owner, inv: v.meta.inv });
      if (S.ready && (t.idx || '') !== t.name + '|' + t.cur) {
        t.idx = t.name + '|' + t.cur;
        up({ ['users/' + S.uid + '/trips/' + tid + '/n']: t.name, ['users/' + S.uid + '/trips/' + tid + '/c']: t.cur }).catch(() => {});
      }
    }
    t.members = v.members || {};
    saveTrips();
    const server = toState(tid, v), cur = snapApp(), unsent = diff(S.shadow || EMPTY(), cur);
    S.shadow = server; saveShadow();
    const merged = unsent.length ? apply(server, unsent) : server;
    if (!same(merged, cur)) {
      setLocal(merged);
      if (Date.now() - toastAt > 4000) { toastAt = Date.now(); toast('다른 기기에서 바뀐 내용을 반영했습니다'); }
    }
    if (unsent.length) schedule();
    emit();
  }
  function onTripErr(tid) {
    if (tid !== S.cur) return;
    S.offTrip = null;
    const t = S.trips[tid];
    if (t && t.synced) gone(tid); // removed from the trip, or it was deleted
    else setTimeout(() => { if (S.cur === tid && !S.offTrip) attachTrip(); }, 1500); // not created yet: retry
  }
  function attachTrip() {
    if (!S.ready || !S.cur || S.offTrip) return;
    const tid = S.cur;
    S.offTrip = S.fb.onValue(S.fb.ref(S.db, 'trips/' + tid), s => onTrip(tid, s), () => onTripErr(tid));
  }
  const detachTrip = () => { if (S.offTrip) { S.offTrip(); S.offTrip = null; } };
  function listenIndex() {
    if (S.offIdx) S.offIdx();
    const uid = S.uid;
    S.offIdx = S.fb.onValue(S.fb.ref(S.db, 'users/' + uid + '/trips'), s => {
      if (uid !== S.uid) return;
      const v = s.val() || {};
      let changed = false;
      for (const [tid, e] of Object.entries(v)) {
        const t = S.trips[tid];
        if (t) { if (!t.idx) t.idx = e.n + '|' + e.c; continue; }
        S.trips[tid] = { name: e.n, cur: e.c, owner: '', inv: '', members: {}, at: e.t || Date.now(), synced: true, idx: e.n + '|' + e.c };
        changed = true;
        S.fb.get(S.fb.ref(S.db, 'trips/' + tid + '/meta')).then(m => {
          const x = S.trips[tid], mv = m.val();
          if (x && mv && uid === S.uid) { Object.assign(x, { name: mv.name, cur: mv.cur, owner: mv.owner, inv: mv.inv }); saveTrips(); emit(); }
        }).catch(() => {});
      }
      for (const tid of Object.keys(S.trips)) {
        const t = S.trips[tid];
        if (!v[tid] && t.synced && !S.q.some(j => j.tid === tid)) { removeLocal(tid); changed = true; } // left on another device
      }
      if (changed) { saveTrips(); emit(); }
    }, () => {});
  }
  function gone(tid) {
    const t = S.trips[tid]; if (!t) return;
    toast(`‘${t.name}’ 여행이 삭제되었거나 더 이상 참여 중이 아닙니다`);
    if (S.ready) up({ ['users/' + S.uid + '/trips/' + tid]: null }).catch(() => {});
    removeLocal(tid);
  }

  // ---------- trips ----------
  function newTrip(name, cur, init) {
    const tid = rid(20), inv = rid(22);
    S.trips[tid] = { name, cur, owner: '', inv, members: {}, at: Date.now() };
    saveTrips();
    const sh = init ? norm(init) : EMPTY();
    raw.set(K.sh(tid), sh);
    enqueue({ kind: 'create', tid, name, cur, inv });
    if (init && !isEmpty(sh)) enqueue({ kind: 'ops', tid, ops: diff(EMPTY(), sh) });
    return tid;
  }
  function activate(tid) {
    detachTrip();
    S.cur = tid; raw.set(K.cur, tid);
    S.shadow = norm(raw.get(K.sh(tid), null) || EMPTY());
    setLocal(S.shadow);
    attachTrip(); emit();
  }
  function ensureCurrent() {
    if (S.trips[S.cur]) return;
    const ids = Object.keys(S.trips).sort((a, b) => (S.trips[b].at || 0) - (S.trips[a].at || 0));
    activate(ids[0] || newTrip(DEFAULT_NAME, 'VND'));
  }
  function removeLocal(tid) {
    delete S.trips[tid]; saveTrips(); rm(K.sh(tid));
    S.q = S.q.filter(j => j.tid !== tid); saveQ();
    if (S.cur === tid) { detachTrip(); S.cur = ''; S.shadow = null; ensureCurrent(); }
    emit();
  }
  function switchTrip(tid) { if (!S.trips[tid] || tid === S.cur) return; flush(); activate(tid); }
  function createTrip(name, cur = 'VND') { flush(); const tid = newTrip(name, cur); activate(tid); return tid; }
  function renameTrip(tid, name) {
    const t = S.trips[tid]; name = String(name || '').trim().slice(0, 40);
    if (!t || !name || name === t.name) return;
    t.name = name; saveTrips(); enqueue({ kind: 'rename', tid, name });
  }
  async function leaveTrip(tid) {
    const t = S.trips[tid]; if (!t) return false;
    if (!t.synced && !S.q.some(j => j.tid === tid && S.sent.has(j.id))) { removeLocal(tid); return true; } // never left this phone
    if (!S.ready || !S.online) { toast('인터넷 연결이 필요합니다'); return false; }
    await idle(4000);
    const u = S.uid, others = Object.keys(t.members || {}).filter(x => x !== u);
    const P = { ['users/' + u + '/trips/' + tid]: null };
    if (S.cur === tid) detachTrip();
    try {
      if (isOwner(t) && !others.length) { P['trips/' + tid] = null; if (t.inv) P['invites/' + t.inv] = null; }
      else {
        if (isOwner(t)) { // hand the trip to the longest-standing member before leaving
          const heir = others.sort((a, b) => ((t.members[a] || {}).t || 0) - ((t.members[b] || {}).t || 0))[0];
          await up({ ['trips/' + tid + '/meta/owner']: heir });
        }
        P['trips/' + tid + '/members/' + u] = null;
      }
      await up(P);
    } catch (e) { console.warn(e); attachTrip(); toast('처리하지 못했습니다. 다시 시도하세요'); return false; }
    removeLocal(tid);
    return true;
  }
  async function rotateInvite(tid) {
    const t = S.trips[tid];
    if (!isOwner(t) || !S.ready || !S.online) { toast('인터넷 연결이 필요합니다'); return false; }
    const inv = rid(22), P = { ['invites/' + inv]: { t: tid, n: t.name, c: t.cur }, ['trips/' + tid + '/meta/inv']: inv };
    if (t.inv) P['invites/' + t.inv] = null;
    try { await up(P); } catch (e) { console.warn(e); toast('새 링크를 만들지 못했습니다'); return false; }
    t.inv = inv; saveTrips(); emit(); return true;
  }
  const inviteUrl = tid => { const t = S.trips[tid]; return t && t.inv ? location.origin + location.pathname + '#j=' + t.inv : ''; };
  function setName(n) {
    n = String(n || '').trim().slice(0, 30); raw.set(K.name, n); emit();
    if (!S.ready || !n) return;
    for (const [tid, t] of Object.entries(S.trips)) if (t.synced) up({ ['trips/' + tid + '/members/' + S.uid + '/n']: n }).catch(() => {});
  }

  // ---------- invite links: <app>#j=<code> ----------
  { const m = location.hash.match(/[#&]j=([A-Za-z0-9]{16,40})/); if (m) { raw.set(K.join, m[1]); history.replaceState(null, '', location.pathname + location.search); } }
  S.pendingJoin = raw.get(K.join, '');
  async function joinPending() {
    const code = S.pendingJoin;
    if (!code || !S.ready || !S.online || S.joining) return;
    S.joining = true;
    const done = () => { S.pendingJoin = ''; rm(K.join); };
    try {
      const s = await S.fb.get(S.fb.ref(S.db, 'invites/' + code));
      if (!s.exists()) { done(); toast('초대 링크가 만료되었거나 잘못되었습니다'); return; }
      const { t: tid, n: name, c: cur } = s.val();
      if (S.trips[tid] && S.trips[tid].synced) { done(); switchTrip(tid); toast(`이미 참여 중인 여행입니다 · ${name}`); return; }
      const r = hooks.confirmJoin ? await hooks.confirmJoin(name, cur) : { ok: confirm(`‘${name}’ 여행에 참여할까요?`), name: myName() };
      if (!r || !r.ok) { done(); return; }
      if (r.name) raw.set(K.name, String(r.name).trim().slice(0, 30));
      await up({
        ['trips/' + tid + '/members/' + S.uid]: { n: myName() || '여행자', t: TS(), k: code },
        ['users/' + S.uid + '/trips/' + tid]: { n: name, c: cur, t: TS() },
      });
      done();
      S.trips[tid] = { name, cur, owner: '', inv: code, members: {}, at: Date.now(), synced: true };
      saveTrips(); raw.set(K.sh(tid), EMPTY());
      switchTrip(tid);
      toast(`‘${name}’ 여행에 참여했습니다`);
    } catch (e) {
      console.warn(e); toast('참여하지 못했습니다 · 인터넷 연결을 확인하세요');
    } finally {
      S.joining = false;
      if (!S.pendingJoin && !S.cur) ensureCurrent();
      emit();
    }
  }

  // ---------- account ----------
  async function linkGoogle() {
    if (!S.ready) { toast('서버에 연결된 뒤 다시 시도하세요'); return; }
    const fb = S.fb;
    try {
      const r = await fb.linkWithPopup(S.auth.currentUser, new fb.GoogleAuthProvider(), fb.browserPopupRedirectResolver);
      S.user = r.user;
      if (!raw.get(K.name, '') && r.user.displayName) setName(r.user.displayName);
      toast('Google 계정을 연결했습니다'); emit();
    } catch (e) {
      const code = (e && e.code) || '';
      if (/credential-already-in-use|email-already-in-use|account-exists/.test(code)) {
        const cred = fb.GoogleAuthProvider.credentialFromError(e);
        if (cred) return switchAccount(cred);
      }
      if (!/popup-closed|cancelled-popup/.test(code)) toast('연결하지 못했습니다' + (code ? ` (${code.replace('auth/', '')})` : ''));
    }
  }
  async function switchAccount(cred) {
    if (!confirm('이 Google 계정에는 이미 저장된 여행이 있습니다.\n이 계정으로 전환할까요? 이 기기의 여행도 함께 옮깁니다.')) return;
    flush();
    if (!(await idle(6000))) { toast('아직 전송 중인 변경이 있습니다 · 인터넷 연결 후 다시 시도하세요'); return; }
    const fb = S.fb, old = S.uid;
    const carry = Object.entries(S.trips).filter(([, t]) => t.synced)
      .map(([tid, t]) => ({ tid, inv: t.inv, name: t.name, cur: t.cur, owner: t.owner === old, members: t.members || {} }));
    let nu = '';
    try { // learn the Google account's uid without switching yet
      const app2 = fb.initializeApp(CONFIG, 'x' + Date.now());
      nu = (await fb.signInWithCredential(fb.initializeAuth(app2, { persistence: fb.inMemoryPersistence }), cred)).user.uid;
      fb.deleteApp(app2).catch(() => {});
    } catch (e) { console.warn(e); }
    let added = false;
    detachTrip(); if (S.offIdx) { S.offIdx(); S.offIdx = null; }
    if (nu && nu !== old && carry.length) { // old account hands its trips (and ownership) to the Google account
      const P = {};
      for (const c of carry) {
        if (!c.members[nu]) P[`trips/${c.tid}/members/${nu}`] = { n: myName() || '여행자', t: TS(), by: old };
        if (c.owner) P[`trips/${c.tid}/meta/owner`] = nu;
        P[`trips/${c.tid}/members/${old}`] = null;
        P[`users/${old}/trips/${c.tid}`] = null;
      }
      try { await up(P); added = true; } catch (e) { console.warn(e); }
    }
    S.switching = { carry, added };
    try { await fb.signInWithCredential(S.auth, cred); }
    catch (e) {
      console.warn(e);
      if (confirm('계정 전환을 마치려면 확인을 누른 뒤 Google 계정을 한 번 더 선택하세요.')) {
        try { await fb.signInWithPopup(S.auth, new fb.GoogleAuthProvider(), fb.browserPopupRedirectResolver); } catch (e2) { console.warn(e2); S.switching = null; toast('계정을 전환하지 못했습니다'); }
      } else S.switching = null;
      if (!S.switching && S.uid === old) { listenIndex(); attachTrip(); }
    }
  }
  async function finishSwitch() {
    const sw = S.switching; S.switching = null;
    const jobs = sw.carry.map(c => up(sw.added
      ? { ['users/' + S.uid + '/trips/' + c.tid]: { n: c.name, c: c.cur, t: TS() } }
      : { ['trips/' + c.tid + '/members/' + S.uid]: { n: myName() || '여행자', t: TS(), k: c.inv }, ['users/' + S.uid + '/trips/' + c.tid]: { n: c.name, c: c.cur, t: TS() } }));
    await Promise.allSettled(jobs);
    toast('Google 계정으로 전환했습니다');
  }
  async function logout() {
    if (!S.ready) return;
    const msg = S.q.length ? '아직 전송되지 않은 변경이 있습니다. 그래도 로그아웃할까요?' : '로그아웃할까요?\n이 기기의 여행 목록이 지워집니다(Google 계정에는 그대로 남아 있습니다).';
    if (!confirm(msg)) return;
    detachTrip(); if (S.offIdx) { S.offIdx(); S.offIdx = null; }
    Object.keys(S.trips).forEach(tid => rm(K.sh(tid)));
    S.trips = {}; saveTrips(); S.q = []; saveQ(); S.cur = ''; raw.set(K.cur, ''); S.shadow = null; rm(K.name);
    setLocal(EMPTY());
    S.ready = false; emit();
    await S.fb.signOut(S.auth); // → anonymous account with a fresh trip
  }

  // ---------- boot ----------
  let signing = null;
  function signInAnon() { // only after persistence restored (S.authInit), never twice at once
    if (!S.authInit || signing || S.auth.currentUser) return;
    signing = S.fb.signInAnonymously(S.auth).catch(e => { S.err = authErr(e); emit(); }).finally(() => { signing = null; });
  }
  async function onUser(u) {
    const seq = ++S.authSeq;
    S.authInit = true;
    if (!u) { S.ready = false; S.user = null; emit(); signInAnon(); return; }
    S.user = u; S.uid = u.uid; S.err = ''; S.ready = true; S.sent.clear();
    detachTrip();
    if (S.switching) await finishSwitch();
    if (seq !== S.authSeq) return;
    resend(); listenIndex();
    if (!S.cur && !S.pendingJoin) ensureCurrent(); else attachTrip();
    emit();
    joinPending();
  }
  function authErr(e) {
    const c = (e && e.code) || '';
    if (/network/.test(c)) return '';
    if (/operation-not-allowed|admin-restricted/.test(c)) return '서버 준비 중 · 이 기기에만 저장됩니다';
    return '로그인 실패' + (c ? ` (${c.replace('auth/', '')})` : '');
  }
  async function loadSdk() {
    const mods = await Promise.all(['app', 'auth', 'database'].map(m => import(`${SDK}firebase-${m}.js`)));
    return Object.assign({}, ...mods);
  }
  async function boot() {
    if (S.fb || S.booting) return;
    S.booting = true;
    try {
      const fb = await loadSdk();
      const app = fb.initializeApp(CONFIG);
      // no popup resolver here: it would preload Google's sign-in frame on every start; passed per call instead
      S.auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
      S.db = fb.getDatabase(app);
      S.fb = fb;
      fb.onValue(fb.ref(S.db, '.info/connected'), s => {
        S.online = !!s.val(); emit();
        if (S.online) { signInAnon(); joinPending(); }
      });
      fb.onAuthStateChanged(S.auth, onUser);
    } catch (e) { console.warn(e); S.err = '서버 연결 모듈을 불러오지 못했습니다'; emit(); setTimeout(boot, 15000); } // retried, also on 'online'
    S.booting = false;
  }
  let hideT = 0;
  document.addEventListener('visibilitychange', () => {
    if (!S.db) return;
    if (document.hidden) hideT = setTimeout(() => { S.paused = true; S.fb.goOffline(S.db); }, HIDE_MS);
    else { clearTimeout(hideT); if (S.paused) { S.paused = false; S.fb.goOnline(S.db); } }
  });
  window.addEventListener('pagehide', flush);
  window.addEventListener('online', () => { if (S.fb) signInAnon(); else boot(); });

  function status() {
    const n = S.q.length;
    if (S.err) return { s: 'err', text: S.err + (n ? ` · 대기 ${n}건` : '') };
    if (!S.fb) return { s: 'off', text: '연결 준비 중 · 이 기기에 저장됩니다' };
    if (!S.online) return { s: 'off', text: n ? `오프라인 · ${n}건 대기 (연결되면 자동 전송)` : '오프라인 · 이 기기에 저장 중' };
    if (!S.ready) return { s: 'off', text: '로그인 중…' };
    if (n) return { s: 'busy', text: `전송 중 ${n}건` };
    return { s: 'ok', text: '실시간 연결됨' };
  }
  const trips = () => Object.entries(S.trips).map(([id, t]) => ({ id, ...t, n: Object.keys(t.members || {}).length }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  const account = () => ({ anon: !S.user || S.user.isAnonymous, email: (S.user && S.user.email) || '', ready: S.ready });

  // ---------- init (synchronous: the first frame already shows the right trip) ----------
  if (!S.trips[S.cur]) {
    const ids = Object.keys(S.trips);
    if (ids.length) activate(ids[0]);
    else {
      const work = snapApp();
      if (!isEmpty(work)) { S.cur = newTrip('푸꾸옥', 'VND', work); toast('기존 기록을 ‘푸꾸옥’ 여행으로 옮겼습니다'); }
      else if (!S.pendingJoin) S.cur = newTrip(DEFAULT_NAME, 'VND');
      raw.set(K.cur, S.cur);
    }
  }
  if (S.cur && !S.shadow) { S.shadow = norm(raw.get(K.sh(S.cur), null) || EMPTY()); schedule(); }
  const kick = () => ('requestIdleCallback' in window ? requestIdleCallback(() => boot(), { timeout: 800 }) : setTimeout(boot, 100));
  if (document.readyState === 'complete') kick(); else addEventListener('load', kick);

  return {
    S, hooks, status, trips, account, isOwner, myName, inviteUrl,
    on: f => { S.subs.add(f); return () => S.subs.delete(f); },
    current: () => S.trips[S.cur] || null, curId: () => S.cur,
    switchTrip, createTrip, renameTrip, leaveTrip, rotateInvite, setName, linkGoogle, logout, flush, boot,
  };
})();
