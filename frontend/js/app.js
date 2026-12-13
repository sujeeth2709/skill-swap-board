/* Skill Swap Board : frontend
   Plain JavaScript. Talks to the FastAPI backend with fetch() and updates the page without reloading. */
(() => {
  'use strict';

  const API = (window.APP_CONFIG && window.APP_CONFIG.API_BASE) || 'http://localhost:8000/api';
  const PAGE_SIZE = 12;

  const state = {
    token: readStore('ss_token'),
    user: null,
    categories: [],
    view: 'board',
    board: { offset: 0, total: 0 },
    reqBox: 'received',
    authMode: 'login',
    editingPostId: null,
    editingRequestId: null,
  };

  /* ---------- small helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function readStore(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function writeStore(key, value) {
    try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private mode */ }
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function timeAgo(iso) {
    const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (secs < 60) return 'just now';
    const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [name, size] of units) {
      if (secs >= size) { const n = Math.floor(secs / size); return `${n} ${name}${n > 1 ? 's' : ''} ago`; }
    }
    return 'just now';
  }
  const MODE_LABEL = { online: 'Online', 'in-person': 'In person', either: 'Online or in person' };
  const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());

  function toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    $('#toasts').append(el);
    setTimeout(() => el.remove(), 4500);
  }

  /* ---------- API ---------- */
  class ApiError extends Error {
    constructor(status, message, fields = []) { super(message); this.status = status; this.fields = fields; }
  }

  async function api(path, { method = 'GET', body } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    let res;
    try {
      res = await fetch(API + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch {
      throw new ApiError(0, "Can't reach the server. Check your connection and that the backend is running.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const isAuthCall = path.startsWith('/auth/login') || path.startsWith('/auth/register');
      if (res.status === 401 && state.token && !isAuthCall) {
        setAuth(null, null);
        toast('Your session expired. Please log in again.', 'error');
      }
      throw new ApiError(res.status, (data && data.detail) || `Request failed (${res.status}).`, (data && data.errors) || []);
    }
    return data;
  }

  /* ---------- auth ---------- */
  function setAuth(token, user) {
    state.token = token; state.user = user;
    writeStore('ss_token', token);
    renderAccount();
    refreshBadge();
    route();
  }

  function renderAccount() {
    const el = $('#account');
    if (state.user) {
      el.innerHTML = `<span class="who"><span class="avatar">${initial(state.user.name)}</span><span>${esc(state.user.name)}</span></span>
        <button class="btn ghost small" data-action="logout">Log out</button>`;
    } else {
      el.innerHTML = `<button class="btn ghost small" data-action="login">Log in</button>
        <button class="btn primary small" data-action="register">Create account</button>`;
    }
  }

  function openAuth(mode) {
    state.authMode = mode;
    const login = mode === 'login';
    $('#auth-title').textContent = login ? 'Log in' : 'Create your account';
    $$('#dlg-auth .tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
    $$('#form-auth [data-only="register"]').forEach((el) => (el.hidden = login));
    $('#form-auth [name="password"]').autocomplete = login ? 'current-password' : 'new-password';
    $('#form-auth button[type="submit"]').textContent = login ? 'Log in' : 'Create account';
    $('#auth-hint').hidden = !login;
    clearFormError($('#form-auth'));
    $('#dlg-auth').showModal();
  }

  async function submitAuth(form) {
    const f = new FormData(form);
    const login = state.authMode === 'login';
    const body = login
      ? { email: f.get('email'), password: f.get('password') }
      : { name: f.get('name'), email: f.get('email'), password: f.get('password'), bio: f.get('bio') || '' };
    await withSubmit(form, login ? 'Logging in…' : 'Creating account…', async () => {
      const data = await api(login ? '/auth/login' : '/auth/register', { method: 'POST', body });
      $('#dlg-auth').close();
      form.reset();
      setAuth(data.token, data.user);
      toast(login ? `Welcome back, ${data.user.name}.` : `Account created. Welcome, ${data.user.name}.`);
    });
  }

  function requireLogin() {
    if (state.user) return true;
    openAuth('login');
    return false;
  }

  /* ---------- form helpers ---------- */
  function showFormError(form, err) {
    const box = $('.form-error', form);
    if (!box) return;
    let html = esc(err.message);
    if (err.fields && err.fields.length) {
      html += `<ul>${err.fields.map((e) => `<li>${esc(e.field ? e.field + ': ' : '')}${esc(e.message)}</li>`).join('')}</ul>`;
      err.fields.forEach((e) => { const input = form.elements[e.field]; if (input) input.setAttribute('aria-invalid', 'true'); });
    }
    box.innerHTML = html;
    box.hidden = false;
  }
  function clearFormError(form) {
    const box = $('.form-error', form);
    if (box) { box.hidden = true; box.innerHTML = ''; }
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
  }
  async function withSubmit(form, busyText, fn) {
    const btn = $('button[type="submit"]', form);
    const original = btn.textContent;
    clearFormError(form);
    btn.disabled = true; btn.textContent = busyText;
    try { await fn(); }
    catch (err) { if (err instanceof ApiError) showFormError(form, err); else throw err; }
    finally { btn.disabled = false; btn.textContent = original; }
  }

  function confirmAction({ title, message, confirmText = 'Confirm' }) {
    return new Promise((resolve) => {
      const d = $('#dlg-confirm');
      $('#confirm-title').textContent = title;
      $('#confirm-text').textContent = message;
      $('#confirm-ok').textContent = confirmText;
      d.onclose = () => resolve(false);
      $('#confirm-ok').onclick = () => { resolve(true); d.close(); };
      $('#confirm-cancel').onclick = () => d.close();
      d.showModal();
    });
  }

  /* ---------- rendering: posts ---------- */
  const SWAP_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>`;

  function swapBlock(p) {
    return `<div class="swap">
      <div class="side offer"><span class="side-label">I can teach</span><span class="side-skill">${esc(p.offering)}</span></div>
      <span class="swap-mark" aria-hidden="true">${SWAP_ICON}</span>
      <div class="side want"><span class="side-label">I want to learn</span><span class="side-skill">${esc(p.seeking)}</span></div>
    </div>`;
  }

  function postCard(p, manage = false) {
    const tags = [p.category, MODE_LABEL[p.mode]];
    if (p.availability) tags.push(p.availability);
    const actions = manage ? `<div class="card-actions">
        <button class="btn small" data-action="edit-post" data-id="${p.id}">Edit</button>
        <button class="btn small" data-action="toggle-post" data-id="${p.id}" data-status="${p.status}">${p.status === 'open' ? 'Close' : 'Reopen'}</button>
        <button class="btn small" data-action="delete-post" data-id="${p.id}">Delete</button>
      </div>` : '';
    return `<article class="card ${p.status === 'closed' ? 'is-closed' : ''}">
      ${swapBlock(p)}
      <div class="card-body">
        <h3><button class="card-title" data-action="open-post" data-id="${p.id}">${esc(p.title)}</button></h3>
        ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}
        <ul class="tags">${tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
      <div class="card-foot">
        <span class="author"><span class="avatar sm">${initial(p.author_name)}</span><b>${esc(p.author_name)}</b><time datetime="${esc(p.created_at)}">${timeAgo(p.created_at)}</time></span>
        <span class="chip ${p.status}">${p.status === 'open' ? (manage ? `Open, ${p.request_count} request${p.request_count === 1 ? '' : 's'}` : 'Open') : 'Closed'}</span>
      </div>
      ${actions}
    </article>`;
  }

  const skeletons = (n = 6) => Array.from({ length: n }, () => '<div class="skeleton" aria-hidden="true"></div>').join('');

  function errorBlock(err, retryAction) {
    return `<div class="empty"><h3>That didn't load</h3><p>${esc(err.message)}</p>
      <button class="btn" data-action="${retryAction}">Try again</button></div>`;
  }

  /* ---------- board view ---------- */
  function boardParams(offset) {
    const p = new URLSearchParams({ limit: PAGE_SIZE, offset, status: $('#f-status').value });
    const q = $('#f-q').value.trim();
    if (q) p.set('q', q);
    if ($('#f-category').value) p.set('category', $('#f-category').value);
    if ($('#f-mode').value) p.set('mode', $('#f-mode').value);
    return p;
  }

  async function loadBoard(append = false) {
    const grid = $('#board');
    const offset = append ? state.board.offset : 0;
    if (!append) { grid.innerHTML = skeletons(); $('#board-count').textContent = ''; $('#btn-more').hidden = true; }
    else { $('#btn-more').disabled = true; $('#btn-more').textContent = 'Loading…'; }
    try {
      const data = await api('/posts?' + boardParams(offset));
      state.board.total = data.total;
      state.board.offset = offset + data.items.length;
      if (!append) grid.innerHTML = '';
      if (data.items.length === 0 && !append) {
        grid.innerHTML = `<div class="empty"><h3>No posts match</h3>
          <p>Try a different word or filter, or be the first to post this skill.</p>
          <button class="btn primary" data-action="new-post">Post a skill</button></div>`;
      } else {
        grid.insertAdjacentHTML('beforeend', data.items.map((p) => postCard(p)).join(''));
      }
      $('#board-count').textContent = data.total ? `Showing ${state.board.offset} of ${data.total} post${data.total === 1 ? '' : 's'}` : '';
      $('#btn-more').hidden = state.board.offset >= data.total;
    } catch (err) {
      if (!append) grid.innerHTML = errorBlock(err, 'reload-board');
      else toast(err.message, 'error');
    } finally {
      $('#btn-more').disabled = false; $('#btn-more').textContent = 'Show more';
    }
  }

  /* ---------- my posts view ---------- */
  async function loadMine() {
    const list = $('#mine-list');
    if (!state.user) {
      list.innerHTML = `<div class="empty"><h3>Log in to see your posts</h3><p>Your posts live here once you're signed in.</p>
        <button class="btn primary" data-action="login">Log in</button></div>`;
      return;
    }
    list.innerHTML = skeletons(3);
    try {
      const data = await api('/posts?mine=true&status=all&limit=50');
      list.innerHTML = data.items.length
        ? data.items.map((p) => postCard(p, true)).join('')
        : `<div class="empty"><h3>You haven't posted yet</h3><p>Share one skill you can teach and one you want to learn.</p>
            <button class="btn primary" data-action="new-post">Post a skill</button></div>`;
    } catch (err) { list.innerHTML = errorBlock(err, 'reload-mine'); }
  }

  /* ---------- post detail ---------- */
  async function openPost(id) {
    const body = $('#post-body');
    body.innerHTML = `<h2 id="post-title">Loading…</h2><div class="skeleton" style="height:160px;margin-top:1rem"></div>`;
    $('#dlg-post').showModal();
    try {
      const p = await api(`/posts/${id}`);
      body.innerHTML = postDetail(p);
    } catch (err) {
      body.innerHTML = `<div class="dlg-head"><h2 id="post-title">Couldn't open this post</h2>
        <button class="icon-btn" data-action="close-dialog" aria-label="Close">&times;</button></div><p>${esc(err.message)}</p>`;
    }
  }

  function postDetail(p) {
    const mine = state.user && state.user.id === p.user_id;
    let action;
    if (mine) {
      action = `<div class="actions">
        <button class="btn" data-action="edit-post" data-id="${p.id}">Edit</button>
        <button class="btn" data-action="toggle-post" data-id="${p.id}" data-status="${p.status}">${p.status === 'open' ? 'Close post' : 'Reopen post'}</button>
        <button class="btn" data-action="delete-post" data-id="${p.id}">Delete</button></div>
        <p class="hint" style="text-align:left">${p.request_count} swap request${p.request_count === 1 ? '' : 's'} so far. Manage them under Requests.</p>`;
    } else if (p.status !== 'open') {
      action = `<p class="note">This post is closed to new requests.</p>`;
    } else if (!state.user) {
      action = `<button class="btn primary" data-action="login">Log in to request a swap</button>`;
    } else if (p.my_request_status) {
      action = `<p class="note">You already sent a request. Status: <span class="chip ${p.my_request_status}">${p.my_request_status}</span>
        <button class="link" data-action="go-requests-sent">See your sent requests</button></p>`;
    } else {
      action = `<form id="form-request" data-post="${p.id}" novalidate>
        <label class="field"><span>Message to ${esc(p.author_name)}</span>
          <textarea name="message" rows="3" maxlength="500" required placeholder="Say what you can offer in return and when you're free."></textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">Send swap request</button></form>`;
    }
    return `<div class="dlg-head"><h2 id="post-title" class="detail-title">${esc(p.title)}</h2>
        <button class="icon-btn" data-action="close-dialog" aria-label="Close">&times;</button></div>
      <div class="detail-swap">${swapBlock(p)}</div>
      ${p.description ? `<p class="detail-desc">${esc(p.description)}</p>` : ''}
      <dl class="facts">
        <dt>Posted by</dt><dd>${esc(p.author_name)}, ${timeAgo(p.created_at)}</dd>
        <dt>Category</dt><dd>${esc(p.category)}</dd>
        <dt>Format</dt><dd>${esc(MODE_LABEL[p.mode])}</dd>
        ${p.availability ? `<dt>Free</dt><dd>${esc(p.availability)}</dd>` : ''}
        <dt>Status</dt><dd><span class="chip ${p.status}">${p.status === 'open' ? 'Open' : 'Closed'}</span></dd>
      </dl>
      <div class="detail-actions">${action}</div>`;
  }

  async function submitRequest(form) {
    const id = form.dataset.post;
    await withSubmit(form, 'Sending…', async () => {
      await api(`/posts/${id}/requests`, { method: 'POST', body: { message: new FormData(form).get('message') } });
      toast('Swap request sent.');
      refreshAfterChange();
      openPost(id);
    });
  }

  /* ---------- create / edit post ---------- */
  function openPostForm(post = null) {
    if (!requireLogin()) return;
    const form = $('#form-post');
    form.reset();
    clearFormError(form);
    state.editingPostId = post ? post.id : null;
    $('#form-title').textContent = post ? 'Edit your post' : 'Post a skill';
    $('#pf-submit').textContent = post ? 'Save changes' : 'Publish post';
    $('#pf-status-wrap').hidden = !post;
    if (post) {
      for (const key of ['title', 'offering', 'seeking', 'category', 'mode', 'availability', 'description', 'status']) {
        form.elements[key].value = post[key] ?? '';
      }
    }
    $('#dlg-post').close();
    $('#dlg-form').showModal();
  }

  async function submitPost(form) {
    const editing = state.editingPostId;
    const f = Object.fromEntries(new FormData(form));
    if (!editing) delete f.status;
    await withSubmit(form, editing ? 'Saving…' : 'Publishing…', async () => {
      await api(editing ? `/posts/${editing}` : '/posts', { method: editing ? 'PUT' : 'POST', body: f });
      $('#dlg-form').close();
      toast(editing ? 'Post updated.' : 'Post published.');
      refreshAfterChange();
    });
  }

  async function editPost(id) {
    try { openPostForm(await api(`/posts/${id}`)); } catch (err) { toast(err.message, 'error'); }
  }

  async function togglePost(id, current) {
    try {
      const p = await api(`/posts/${id}`);
      const next = current === 'open' ? 'closed' : 'open';
      const { title, offering, seeking, category, description, mode, availability } = p;
      await api(`/posts/${id}`, { method: 'PUT', body: { title, offering, seeking, category, description, mode, availability, status: next } });
      toast(next === 'closed' ? 'Post closed to new requests.' : 'Post reopened.');
      $('#dlg-post').close();
      refreshAfterChange();
    } catch (err) { toast(err.message, 'error'); }
  }

  async function deletePost(id) {
    const ok = await confirmAction({
      title: 'Delete this post?',
      message: 'The post and every swap request on it will be removed. This can\'t be undone.',
      confirmText: 'Delete post',
    });
    if (!ok) return;
    try {
      await api(`/posts/${id}`, { method: 'DELETE' });
      $('#dlg-post').close();
      toast('Post deleted.');
      refreshAfterChange();
    } catch (err) { toast(err.message, 'error'); }
  }

  /* ---------- requests view ---------- */
  async function loadRequests() {
    const list = $('#req-list');
    if (!state.user) {
      list.innerHTML = `<div class="empty"><h3>Log in to see your requests</h3><p>Requests you send and receive show up here.</p>
        <button class="btn primary" data-action="login">Log in</button></div>`;
      return;
    }
    list.innerHTML = skeletons(2);
    try {
      const items = await api(`/requests?box=${state.reqBox}`);
      if (state.reqBox === 'received') updateBadge(items.filter((r) => r.status === 'pending').length);
      if (!items.length) {
        list.innerHTML = state.reqBox === 'received'
          ? `<div class="empty"><h3>No requests yet</h3><p>When someone wants to swap on one of your posts, it will appear here.</p></div>`
          : `<div class="empty"><h3>You haven't sent any requests</h3><p>Browse the board and ask someone to swap.</p>
              <button class="btn primary" data-action="go-board">Browse the board</button></div>`;
        return;
      }
      list.innerHTML = items.map(requestCard).join('');
    } catch (err) { list.innerHTML = errorBlock(err, 'reload-requests'); }
  }

  function requestCard(r) {
    const received = state.reqBox === 'received';
    const who = received ? r.requester_name : r.owner_name;
    const contact = r.status === 'accepted'
      ? `<p class="contact">Accepted. Reach ${esc(who)} at <a href="mailto:${esc(received ? r.requester_email : r.owner_email)}">${esc(received ? r.requester_email : r.owner_email)}</a> to plan your swap.</p>` : '';
    let buttons = '';
    if (r.status === 'pending') {
      buttons = received
        ? `<button class="btn primary small" data-action="req-accept" data-id="${r.id}">Accept</button>
           <button class="btn small" data-action="req-decline" data-id="${r.id}">Decline</button>`
        : `<button class="btn small" data-action="req-edit" data-id="${r.id}" data-message="${esc(r.message)}">Edit message</button>
           <button class="btn small" data-action="req-withdraw" data-id="${r.id}">Withdraw</button>`;
    } else if (!received) {
      buttons = `<button class="btn small" data-action="req-withdraw" data-id="${r.id}">Remove</button>`;
    }
    return `<article class="req">
      <div class="req-head">
        <p>${received ? `<b>${esc(r.requester_name)}</b> asked about` : `You asked <b>${esc(r.owner_name)}</b> about`}
          <button class="link" data-action="open-post" data-id="${r.post_id}">${esc(r.post_title)}</button></p>
        <span class="chip ${r.status}">${r.status}</span>
      </div>
      <p class="context">${received ? 'You teach' : `${esc(r.owner_name)} teaches`} <span class="t">${esc(r.offering)}</span> and ${received ? 'want' : 'wants'} <span class="w">${esc(r.seeking)}</span>. Sent ${timeAgo(r.created_at)}.</p>
      <blockquote>${esc(r.message)}</blockquote>
      ${contact}
      ${buttons ? `<div class="actions" style="justify-content:flex-start">${buttons}</div>` : ''}
    </article>`;
  }

  async function answerRequest(id, status) {
    try {
      await api(`/requests/${id}`, { method: 'PUT', body: { status } });
      toast(status === 'accepted' ? 'Request accepted. Contact details are now visible.' : 'Request declined.');
      loadRequests(); refreshBadge();
    } catch (err) { toast(err.message, 'error'); }
  }

  async function withdrawRequest(id) {
    const ok = await confirmAction({ title: 'Remove this request?', message: 'It will be deleted for both of you.', confirmText: 'Remove request' });
    if (!ok) return;
    try { await api(`/requests/${id}`, { method: 'DELETE' }); toast('Request removed.'); loadRequests(); }
    catch (err) { toast(err.message, 'error'); }
  }

  async function submitEditRequest(form) {
    await withSubmit(form, 'Saving…', async () => {
      await api(`/requests/${state.editingRequestId}`, { method: 'PUT', body: { message: new FormData(form).get('message') } });
      $('#dlg-edit-req').close();
      toast('Message updated.');
      loadRequests();
    });
  }

  function updateBadge(n) { const b = $('#badge'); b.textContent = n; b.hidden = n === 0; }
  async function refreshBadge() {
    if (!state.user) return updateBadge(0);
    try { updateBadge((await api('/requests?box=received')).filter((r) => r.status === 'pending').length); } catch { /* badge is optional */ }
  }

  /* ---------- routing ---------- */
  function route() {
    const name = (location.hash || '#board').slice(1);
    state.view = ['board', 'mine', 'requests'].includes(name) ? name : 'board';
    $$('.view').forEach((v) => (v.hidden = v.id !== `view-${state.view}`));
    $$('#nav a').forEach((a) => (a.dataset.view === state.view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (state.view === 'board') loadBoard();
    if (state.view === 'mine') loadMine();
    if (state.view === 'requests') loadRequests();
    document.title = { board: 'Skill Swap Board', mine: 'My posts | Skill Swap', requests: 'Requests | Skill Swap' }[state.view];
  }
  function refreshAfterChange() { route(); refreshBadge(); }

  /* ---------- event wiring ---------- */
  const actions = {
    login: () => { $('#dlg-post').close(); openAuth('login'); },
    register: () => openAuth('register'),
    logout: () => { setAuth(null, null); toast('You are logged out.'); },
    'auth-tab': (el) => openAuth(el.dataset.mode),
    'close-dialog': (el) => el.closest('dialog').close(),
    'new-post': () => openPostForm(),
    'open-post': (el) => openPost(el.dataset.id),
    'edit-post': (el) => editPost(el.dataset.id),
    'toggle-post': (el) => togglePost(el.dataset.id, el.dataset.status),
    'delete-post': (el) => deletePost(el.dataset.id),
    'load-more': () => loadBoard(true),
    'reload-board': () => loadBoard(),
    'reload-mine': () => loadMine(),
    'reload-requests': () => loadRequests(),
    'go-board': () => { location.hash = '#board'; },
    'go-requests-sent': () => { $('#dlg-post').close(); state.reqBox = 'sent'; syncReqTabs(); if (location.hash === '#requests') route(); else location.hash = '#requests'; },
    'req-tab': (el) => { state.reqBox = el.dataset.box; syncReqTabs(); loadRequests(); },
    'req-accept': (el) => answerRequest(el.dataset.id, 'accepted'),
    'req-decline': (el) => answerRequest(el.dataset.id, 'declined'),
    'req-withdraw': (el) => withdrawRequest(el.dataset.id),
    'req-edit': (el) => {
      state.editingRequestId = el.dataset.id;
      const form = $('#form-edit-req');
      clearFormError(form);
      form.elements.message.value = el.dataset.message;
      $('#dlg-edit-req').showModal();
    },
  };

  function syncReqTabs() {
    $$('[data-action="req-tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.box === state.reqBox)));
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el); return; }
    // clicking the dimmed area behind a dialog closes it
    if (e.target instanceof HTMLDialogElement && e.target.id !== 'dlg-confirm') e.target.close();
  });

  const forms = {
    'form-auth': submitAuth,
    'form-post': submitPost,
    'form-request': submitRequest,
    'form-edit-req': submitEditRequest,
  };
  document.addEventListener('submit', (e) => {
    const handler = forms[e.target.id];
    if (handler) { e.preventDefault(); handler(e.target).catch((err) => toast(err.message || 'Something went wrong.', 'error')); }
  });

  // filters: search waits for a pause in typing; selects apply immediately
  let typingTimer;
  $('#filters').addEventListener('submit', (e) => e.preventDefault());
  $('#f-q').addEventListener('input', () => { clearTimeout(typingTimer); typingTimer = setTimeout(() => loadBoard(), 300); });
  ['#f-category', '#f-mode', '#f-status'].forEach((s) => $(s).addEventListener('change', () => loadBoard()));

  window.addEventListener('hashchange', route);

  /* ---------- start ---------- */
  async function init() {
    renderAccount();
    try {
      const meta = await api('/categories');
      state.categories = meta.categories;
      const options = state.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      $('#f-category').insertAdjacentHTML('beforeend', options);
      $('#pf-category').innerHTML = options;
    } catch { /* the board shows its own error with a retry button */ }
    if (state.token) {
      try { state.user = await api('/auth/me'); } catch { state.token = null; writeStore('ss_token', null); }
      renderAccount();
    }
    route();
    refreshBadge();
  }
  init();
})();
