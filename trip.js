/* Travel Wallet — trip switcher, invites (link / QR) and account */
'use strict';
(() => {
  const C = Cloud;
  const bar = { btn: $('#tripBtn'), name: $('#tripName'), cur: $('#tripCur'), dot: $('#syncDot') };
  let wrap = null, onClose = null, view = '', lastHtml = '';

  // ---------- sheet helpers ----------
  function open(html, onClick, close) {
    shut();
    wrap = document.createElement('div');
    wrap.className = 'ed-wrap tp-wrap';
    wrap.innerHTML = html;
    wrap.addEventListener('click', e => { if (e.target === wrap) return shut(); if (onClick) onClick(e); });
    document.body.appendChild(wrap); document.body.classList.add('ed-open');
    onClose = close || null;
  }
  function shut() {
    if (!wrap) return;
    wrap.remove(); wrap = null; view = ''; lastHtml = '';
    document.body.classList.remove('ed-open');
    const f = onClose; onClose = null; if (f) f();
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && wrap) shut(); });
  const panel = (title, body) => `<div class="ed-panel small tp" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="ed-head"><button type="button" class="ed-x" data-a="close" aria-label="닫기">✕</button><h3>${esc(title)}</h3></header>
    <div class="ed-body">${body}</div></div>`;
  function form(title, body, okText, onOk) { // resolves with onOk's value, or null when cancelled
    return new Promise(res => {
      let val = null;
      open(panel(title, `<form class="tp-ask">${body}
        <div class="tp-row"><button type="button" class="btn ghost" data-a="close">취소</button><button class="btn" type="submit">${esc(okText)}</button></div></form>`),
        e => { if (e.target.closest('[data-a="close"]')) shut(); }, () => res(val));
      const f = wrap.querySelector('form'), inp = f.querySelector('input');
      f.addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return inp.focus(); val = onOk(v); shut(); });
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
    });
  }
  const ask = ({ title, label, value = '', ok = '확인', hint = '' }) => form(title,
    `<label class="ed-label" for="tpIn">${esc(label)}</label>
     <input class="input" id="tpIn" maxlength="30" value="${esc(value)}" autocomplete="off" required>${hint ? `<p class="ed-hint">${esc(hint)}</p>` : ''}`, ok, v => v);

  // ---------- top bar ----------
  function render() {
    const t = C.current(), st = C.status();
    bar.name.textContent = t ? t.name : (C.S.pendingJoin ? '초대 확인 중…' : '여행지갑');
    bar.cur.textContent = t ? t.cur : 'VND';
    bar.dot.dataset.s = st.s;
    bar.btn.setAttribute('aria-label', `여행 ${t ? t.name : '없음'} · ${st.text}`);
    if (view === 'trips' && wrap) {
      const html = tripsHtml();
      if (html === lastHtml) return;
      const y = (wrap.querySelector('.ed-body') || {}).scrollTop || 0;
      wrap.innerHTML = lastHtml = html;
      const b = wrap.querySelector('.ed-body'); if (b) b.scrollTop = y;
    }
  }
  C.on(render); render();
  bar.btn.addEventListener('click', openTrips);

  // ---------- trips sheet ----------
  function tripsHtml() {
    const cur = C.curId(), t = C.current(), me = C.S.uid, acct = C.account(), st = C.status();
    const mem = t ? Object.entries(t.members || {}).sort((a, b) => (a[1].t || 0) - (b[1].t || 0)) : [];
    const owner = t && C.isOwner(t), solo = !mem.some(([u]) => u !== me);
    return panel('내 여행', `
      <ul class="tp-list">${C.trips().map(x => `<li><button type="button" class="tp-item${x.id === cur ? ' on' : ''}" data-a="switch" data-id="${x.id}">
        <span class="tp-nm">${esc(x.name)}</span>
        <span class="tp-sub">${esc(x.cur)}${x.n > 1 ? ` · ${x.n}명 함께` : ''}${x.n > 1 && C.isOwner(x) ? ' · 방장' : ''}${x.synced ? '' : ' · 업로드 대기'}</span>
        ${x.id === cur ? '<span class="tp-ck" aria-label="현재 여행">✓</span>' : ''}</button></li>`).join('')}</ul>
      <button type="button" class="btn ghost wide" data-a="new">＋ 새 여행</button>
      ${t ? `<h4 class="tp-sec">현재 여행 · ${esc(t.name)}</h4>
        <button type="button" class="btn wide" data-a="invite">친구 초대 · 링크/QR</button>
        <div class="tp-row"><button type="button" class="btn ghost" data-a="rename">이름 변경</button>
          <button type="button" class="btn ghost tp-danger" data-a="leave">${owner && solo ? '여행 삭제' : '나가기'}</button></div>
        <p class="tp-mem">${mem.length > 1
          ? '함께하는 사람 · ' + mem.map(([u, m]) => `${esc(m.n || '여행자')}${u === me ? '(나)' : ''}${u === t.owner ? ' ★' : ''}`).join(', ')
          : '아직 혼자 쓰는 여행입니다. 초대하면 지갑·결제·충전을 실시간으로 함께 씁니다.'}</p>` : ''}
      <h4 class="tp-sec">계정</h4>
      <div class="tp-acct">${acct.anon
        ? `<p>가입 없이 쓰는 중입니다. <b>Google 계정을 연결</b>하면 휴대폰을 바꾸거나 앱 데이터를 지워도 여행이 그대로 남습니다.</p>
           <button type="button" class="btn wide" data-a="google"${acct.ready ? '' : ' disabled'}>Google 계정 연결</button>`
        : `<p><b>${esc(acct.email || 'Google 계정')}</b> 연결됨</p><button type="button" class="btn ghost wide" data-a="logout">로그아웃</button>`}
        <div class="tp-row tp-name"><span>내 이름</span><b>${esc(C.myName() || '미설정')}</b><button type="button" class="linkish" data-a="name">변경</button></div>
      </div>
      <p class="tp-st"><span class="sync-dot" data-s="${st.s}"></span>${esc(st.text)}</p>`);
  }
  function openTrips() { open(tripsHtml(), onTrips); view = 'trips'; lastHtml = wrap.innerHTML; }
  async function onTrips(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, t = C.current(), tid = C.curId();
    if (a === 'close') return shut();
    if (a === 'switch') { C.switchTrip(b.dataset.id); return shut(); }
    if (a === 'google') { shut(); return C.linkGoogle(); } // popup must open inside this tap
    if (a === 'logout') { shut(); return C.logout(); }
    if (a === 'invite') return openInvite();
    if (a === 'new') {
      const n = await ask({ title: '새 여행', label: '여행 이름', ok: '만들기', hint: '예: 다낭 3박 4일' });
      if (n) { C.createTrip(n, 'VND'); toast(`‘${n}’ 여행을 만들었습니다`); }
      return;
    }
    if (a === 'rename') {
      const n = await ask({ title: '이름 변경', label: '여행 이름', value: t.name, ok: '저장' });
      if (n) C.renameTrip(tid, n);
      return openTrips();
    }
    if (a === 'name') {
      const n = await ask({ title: '내 이름', label: '함께하는 사람에게 보일 이름', value: C.myName(), ok: '저장' });
      if (n) C.setName(n);
      return openTrips();
    }
    if (a === 'leave') {
      const me = C.S.uid, owner = C.isOwner(t), solo = !Object.keys(t.members || {}).some(u => u !== me);
      const msg = owner && solo
        ? `‘${t.name}’ 여행을 삭제할까요?\n지갑·결제·충전 기록이 모두 지워지며 되돌릴 수 없습니다.`
        : `‘${t.name}’ 여행에서 나갈까요?\n이 기기에서만 사라지고, 함께하는 사람의 기록은 그대로 남습니다.${owner ? '\n방장은 가장 먼저 참여한 사람에게 넘어갑니다.' : ''}`;
      if (!confirm(msg)) return;
      const name = t.name;
      if (await C.leaveTrip(tid)) { shut(); toast(owner && solo ? `‘${name}’ 여행을 삭제했습니다` : `‘${name}’ 여행에서 나왔습니다`); }
    }
  }

  // ---------- invite sheet ----------
  function openInvite() {
    const tid = C.curId(), t = C.current(), url = C.inviteUrl(tid);
    open(panel('친구 초대', `
      <p class="tp-lead"><b>${esc(t.name)}</b>의 지갑·결제·충전을 함께 쓸 사람에게 보내세요.</p>
      ${t.synced ? '' : '<p class="tp-warn">아직 서버에 올라가지 않았습니다. 인터넷에 연결되면 링크가 작동합니다.</p>'}
      <div class="tp-qr" id="tpQr" role="img" aria-label="초대 QR 코드">QR 만드는 중…</div>
      <input class="input tp-url" id="tpUrl" readonly value="${esc(url)}" aria-label="초대 링크">
      <div class="tp-row"><button type="button" class="btn" data-a="copy">링크 복사</button>${navigator.share ? '<button type="button" class="btn ghost" data-a="share">공유하기</button>' : ''}</div>
      ${C.isOwner(t) ? '<button type="button" class="linkish tp-link" data-a="rotate">초대 링크 새로 만들기 (기존 링크 사용 중지)</button>' : ''}
      <button type="button" class="linkish tp-link" data-a="back">← 여행 목록</button>`), onInvite);
    view = 'invite';
    drawQr(url);
  }
  async function drawQr(url) {
    const el = () => $('#tpQr');
    try {
      const { default: qrcode } = await import('./vendor/qr.js');
      const q = qrcode(0, 'M'); q.addData(url); q.make();
      if (el()) el().innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch { if (el()) el().textContent = 'QR 코드를 만들지 못했습니다'; }
  }
  async function onInvite(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, tid = C.curId(), t = C.current(), url = C.inviteUrl(tid);
    if (a === 'close') return shut();
    if (a === 'back') return openTrips();
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(url); toast('초대 링크를 복사했습니다'); }
      catch { const i = $('#tpUrl'); i.select(); try { document.execCommand('copy'); toast('초대 링크를 복사했습니다'); } catch { toast('링크를 길게 눌러 복사하세요'); } }
      return;
    }
    if (a === 'share') { try { await navigator.share({ title: '여행지갑 초대', text: `‘${t.name}’ 여행 지갑에 초대합니다`, url }); } catch {} return; }
    if (a === 'rotate') {
      if (!confirm('새 링크를 만들면 기존 링크로는 더 이상 참여할 수 없습니다. 계속할까요?')) return;
      if (await C.rotateInvite(tid)) { toast('새 초대 링크를 만들었습니다'); openInvite(); }
    }
  }

  // ---------- join confirmation (opened from an invite link) ----------
  C.hooks.confirmJoin = (name, cur) => form('여행 참여',
    `<p class="tp-lead"><b>‘${esc(name)}’</b> 여행(${esc(cur)})에 초대받았습니다.<br>참여하면 지갑·결제·충전을 함께 보고 고칠 수 있습니다.</p>
     <label class="ed-label" for="tpIn">내 이름 <span class="ed-hint">함께하는 사람에게 보입니다</span></label>
     <input class="input" id="tpIn" maxlength="30" value="${esc(C.myName())}" placeholder="예: 지은" autocomplete="off" required>`,
    '참여하기', v => ({ ok: true, name: v })).then(r => r || { ok: false });

  // ---------- new version ready (service worker) ----------
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
    if (!e.data || e.data.type !== 'updated' || $('.tp-update')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tp-update'; b.textContent = '새 버전이 준비되었습니다 · 눌러서 적용';
    b.addEventListener('click', () => location.reload());
    document.body.appendChild(b);
  });
})();
