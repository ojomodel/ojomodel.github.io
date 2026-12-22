(() => {
  'use strict';
  const list = document.querySelector('.birthday-list');
  const section = document.getElementById('christmas-messages');
  if (!list || !section) return;
  const api = 'https://dashboard.oluwaseuno.com/api/christmas-list?part=';
  const storageKey = 'christmas-visitor-id-v1';
  const managing = location.hash === '#manage';
  window.BirthdayClaims.mount(list, { endpoint: api + 'claims', storageKey });

  function element(parent, tag, className, text) {
    const child = document.createElement(tag);
    child.className = className;
    if (text) child.textContent = text;
    parent.append(child);
    return child;
  }

  async function request(part, { method = 'GET', body, owner = false, visitor } = {}) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (visitor) headers['X-Birthday-Visitor'] = visitor;
    const response = await fetch(api + part + (owner ? '&owner=1' : ''), {
      method, headers, credentials: owner ? 'include' : 'omit', cache: 'no-store',
      redirect: 'error', referrerPolicy: 'no-referrer', body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.message || 'Please try again.');
      if (response.status === 409) {
        error.code = 'conflict';
        error.latestOrder = data.order;
        error.latestRevision = data.revision;
      }
      error.status = response.status;
      throw error;
    }
    return data;
  }

  section.classList.add('birthday-messages');
  element(section, 'h2', 'birthday-messages-heading', 'Did you get something?');
  element(section, 'p', 'birthday-messages-privacy', 'Only Oluwaseun can read your message.');
  const form = element(section, 'form', 'birthday-message-form');
  const input = element(form, 'textarea', 'birthday-message-input');
  input.placeholder = 'Leave a private message…';
  input.setAttribute('aria-label', 'Private message for Oluwaseun');
  const controls = element(form, 'div', 'birthday-message-controls');
  const send = element(controls, 'button', 'birthday-message-send', 'Send message');
  send.type = 'submit';
  const counter = element(controls, 'span', 'birthday-message-counter');
  const status = element(form, 'p', 'birthday-message-status');
  status.setAttribute('role', 'status');
  let pending;
  function count() {
    const size = [...input.value].length;
    counter.textContent = size.toLocaleString('en-US') + ' / 2,000';
    counter.dataset.overLimit = String(size > 2000);
    input.setAttribute('aria-invalid', String(size > 2000));
    send.disabled = !input.value.trim() || size > 2000 || input.readOnly;
  }
  input.addEventListener('input', () => { status.textContent = ''; count(); });
  count();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (send.disabled) return;
    input.readOnly = true;
    count();
    form.dataset.status = 'sending';
    status.textContent = 'Sending…';
    try {
      const message = input.value.trim();
      // A network retry of this draft reuses its original receipt and visitor.
      if (pending?.message !== message) {
        let visitor;
        try { visitor = localStorage.getItem(storageKey); } catch { /* memory only */ }
        if (!/^[a-f0-9]{64}$/.test(visitor || '')) visitor = window.BirthdayClaims.createVisitorId(crypto);
        pending = { id: crypto.randomUUID(), message, visitor };
      }
      const { id, visitor } = pending;
      const result = await request('messages', { method: 'POST', body: { id, message }, visitor });
      if (result.id !== id) throw new Error();
      input.value = '';
      pending = undefined;
      form.dataset.status = 'success';
      status.textContent = 'Message sent. Thank you!';
    } catch (error) {
      form.dataset.status = 'error';
      status.textContent = error.status ? error.message : 'Could not confirm delivery. Try sending again.';
    } finally { input.readOnly = false; count(); }
  });

  let inbox;
  let messageRequest = 0;
  function clearInbox() {
    messageRequest++;
    inbox?.remove();
    inbox = undefined;
  }
  function showInbox() {
    if (inbox) return;
    const details = inbox = element(section, 'details', 'birthday-message-inbox');
    element(details, 'summary', 'birthday-message-inbox-summary', 'Private messages');
    const row = element(details, 'div', 'birthday-message-inbox-controls');
    const refresh = element(row, 'button', '', 'Refresh');
    refresh.type = 'button';
    const info = element(row, 'span', 'birthday-message-inbox-status');
    info.setAttribute('role', 'status');
    const notes = element(details, 'ul', 'birthday-message-notes');
    async function read() {
      const ticket = ++messageRequest;
      notes.replaceChildren();
      refresh.disabled = true;
      info.textContent = 'Loading…';
      try {
        const { messages } = await request('messages', { owner: true });
        if (ticket !== messageRequest || !details.open) return;
        info.textContent = messages.length ? String(messages.length) : 'No messages yet.';
        for (const note of messages) {
          const item = element(notes, 'li', 'birthday-message-note');
          const date = new Date(note.createdAt);
          element(item, 'time', 'birthday-message-date', date.toLocaleString()).dateTime = date.toISOString();
          element(item, 'p', 'birthday-message-note-text', note.message);
        }
      } catch (error) {
        info.textContent = error.status === 401 ? 'Sign in to your dashboard and refresh.' : 'Could not load messages. Please retry.';
      } finally { refresh.disabled = false; }
    }
    refresh.addEventListener('click', read);
    details.addEventListener('toggle', () => {
      if (details.open) read();
      else { messageRequest++; notes.replaceChildren(); }
    });
  }
  const initial = request('order', { owner: managing });
  const reorder = window.BirthdayReorder.mount(list, {
    editable: false,
    persistence: {
      label: 'Order saved for everyone.',
      load: () => initial,
      save: (order, { revision }) => request('order', { owner: true, method: 'PUT', body: { order, revision } }),
    },
  });
  if (managing) {
    const notice = document.createElement('p');
    notice.className = 'birthday-messages-privacy';
    list.before(notice);
    let check = 0;
    async function checkSession(response = request('order', { owner: true })) {
      const ticket = ++check;
      try {
        const { canEdit } = await response;
        if (ticket !== check) return;
        reorder.setEditable(canEdit === true);
        notice.replaceChildren();
        if (canEdit) { showInbox(); return; }
        clearInbox();
        const link = element(notice, 'a', '', 'Sign in to your dashboard');
        link.href = 'https://dashboard.oluwaseuno.com/';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        notice.append(' and refresh to manage this list.');
      } catch {
        if (ticket !== check) return;
        clearInbox();
        notice.textContent = 'Could not verify dashboard access. Refresh to retry.';
      }
    }
    checkSession(initial);
    window.addEventListener('pagehide', () => { check++; clearInbox(); });
    window.addEventListener('pageshow', event => { if (event.persisted) checkSession(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { check++; clearInbox(); }
      else checkSession();
    });
  }
  window.addEventListener('hashchange', () => {
    if (managing !== (location.hash === '#manage')) location.reload();
  });
})();
