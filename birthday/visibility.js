(function () {
  'use strict';
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function button(cls, title, click) {
    const b = element('button', cls, title);
    b.type = 'button';
    b.addEventListener('click', click);
    return b;
  }

  // Keep full collages intact and substitute only the remaining photos in a partial group.
  function bundleRenderer(group) {
    const members = [...group.querySelectorAll('.gift-bundle-item')];
    const figure = group.querySelector('figure');
    const original = figure.querySelector('img');
    const caption = figure.querySelector('figcaption');
    const summary = group.querySelector('summary strong');
    const heading = group.querySelector('.gift-choice-title');
    const message = group.querySelector('.gift-choice-message');
    const preference = group.querySelector('.gift-bundle-preference');
    const [total, note] = group.querySelectorAll('.gift-bundle-total-note');
    const isCamera = group.id === 'camera-options', options = group.id === 'motor-options';
    const defaults = new Map([summary, caption, total, note, heading].filter(Boolean).map(n => [n, n.textContent]));
    const photos = element('div', 'birthday-subset');
    original.after(photos);
    const currency = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
    let last;
    return function update() {
      const visible = members.filter(x => !x.hidden);
      const count = visible.length;
      const key = visible.map(x => x.id).join(',');
      if (key === last) return;
      last = key;
      group.hidden = count === 0;
      const partial = count !== members.length;
      original.hidden = partial;
      photos.hidden = !partial;
      photos.replaceChildren();
      for (const [node,text] of defaults) { node.textContent = text; node.hidden = false; }
      if (message) message.hidden = count < 2;
      if (preference) preference.hidden = count < 2;
      group.querySelectorAll('.gift-or').forEach(n => { n.hidden = count < 2; });
      if (!count || !partial) return;
      photos.style.setProperty('--photo-columns', String(Math.ceil(Math.sqrt(count))));
      for (const member of visible) {
        const img = document.createElement('img');
        img.alt = member.querySelector('.gift-bundle-item-title').textContent;
        img.loading = 'lazy';
        img.src = member.dataset.productPhoto;
        photos.append(img);
      }
      caption.textContent = count + (isCamera ? ' camera' : ' product') + (count === 1 ? '' : 's');
      if (isCamera) {
        heading.textContent = 'Camera';
        summary.textContent = '1 camera';
        total.hidden = true;
        return;
      }
      if (options) {
        summary.textContent = count + (count === 1 ? ' option' : ' options');
        total.textContent = 'Individual prices before tax and shipping';
        return;
      }
      const complete = visible.every(x => /^\d+$/.test(x.dataset.cents));
      const cents = visible.reduce((sum,x) => sum + Number(x.dataset.cents || 0), 0);
      summary.textContent = complete ? currency.format(cents/100) + ' total' : 'Check current total';
      total.textContent = caption.textContent + ' · before tax and shipping';
      if (group.id === 'skincare-bundle' && note) {
        note.hidden = !visible.some(x => x.id === 'kisocare-azelaic-acid-15');
        note.textContent = defaults.get(note).replace(/^The five item prices exclude tax and shipping\. /,'');
      }
      if (group.id === 'desk-setup-bundle' && note) note.hidden = true;
    };
  }

  function mount(list, request) {
    const host = element('section','birthday-management');
    host.id = 'manage';
    host.hidden = true;
    host.setAttribute('aria-label','Manage birthday wishes');
    const nav = document.querySelector('.birthday-nav');
    const header = document.querySelector('header.site-header');
    const tools = element('div','birthday-management-tools');
    const status = element('p','birthday-save-status');
    status.setAttribute('role','status');
    const hint = element('p','birthday-manage-hint','Remove hides a wish for everyone. You can restore it here.');
    const archive = element('details','birthday-removed');
    const archiveTitle = element('summary','');
    const archiveList = element('div','birthday-removed-list');
    archive.append(archiveTitle, archiveList);
    const empty = element('p','birthday-empty','There are no wishes on the list right now.');
    empty.hidden = true;
    list.before(host, empty);
    const groups = [...list.querySelectorAll('.gift-bundle,.gift-choice-bundle')].map(bundleRenderer);
    const items = new Map();
    const control = button('birthday-manage-toggle','Remove items', () => {
      editing = !editing;
      lastAction = null;
      status.textContent = '';
      updateControls();
    });
    const undo = button('birthday-undo','Undo', () => {
      if (lastAction) change(lastAction.id, !lastAction.removed);
    });
    const retry = button('birthday-sync-retry','Retry', () => sync());
    const signIn = element('a','birthday-owner-link','Sign in to Stark');
    signIn.href = 'https://dashboard.oluwaseuno.com/';
    signIn.target = '_blank';
    signIn.rel = 'noopener noreferrer';
    tools.append(control, signIn, status, undo, retry);
    host.append(tools, hint, archive);
    let revision = -1, removed = new Set(), canEdit = false, enabled = false;
    let editing = false, busy = false, lastAction = null, failure = false, loading = false;
    let openRequested = location.hash === '#manage', generation = 0;
    for (const mount of list.querySelectorAll('[data-birthday-claim]')) {
      const id = mount.dataset.itemId;
      const row = document.getElementById(id);
      const title = row.querySelector('.gift-bundle-item-title,.gift-title').textContent;
      const brand = row.querySelector('.gift-brand')?.textContent || '';
      const name = title.toLowerCase().startsWith(brand.toLowerCase()) ? title : (brand + ' ' + title).trim();
      items.set(id, {row, name, mount});
    }

    function updateControls() {
      if (!canEdit) editing = false;
      host.hidden = !(canEdit || failure || location.hash === '#manage' || status.textContent);
      host.classList.toggle('is-editing',editing);
      list.classList.toggle('is-removing',editing);
      control.hidden = !canEdit;
      control.textContent = editing ? 'Done' : 'Remove items';
      control.disabled = busy;
      control.setAttribute('aria-expanded',String(editing));
      undo.hidden = !(canEdit && editing && lastAction);
      undo.disabled = busy;
      signIn.hidden = canEdit || !enabled || location.hash !== '#manage';
      hint.hidden = !editing || !!status.textContent;
      retry.hidden = !failure;
      if (!canEdit && !failure && location.hash === '#manage') {
        status.textContent = enabled ? 'Sign in, then return to this tab to edit.' : 'Editing is closed.';
      }
      archive.hidden = !editing || !removed.size;
      if (archive.hidden) archive.open = false;
      archiveTitle.textContent = 'Removed (' + removed.size + ')';
      if (!canEdit || !editing) archiveList.replaceChildren();
      for (const [id,item] of items) {
        if (!canEdit) {
          item.remove?.remove();
          item.remove = null;
          continue;
        }
        if (!item.remove) {
          item.remove = button('birthday-remove','Remove', () => change(id,true));
          item.remove.setAttribute('aria-label','Remove ' + item.name);
          item.mount.after(item.remove);
        }
        item.remove.hidden = !editing || removed.has(id);
        item.remove.disabled = busy;
      }
      if (editing) {
        for (const row of [...archiveList.children]) {
          if (!removed.has(row.dataset.id)) row.remove();
        }
        for (const id of removed) {
          if (archiveList.querySelector('[data-id="' + id + '"]')) continue;
          const item = items.get(id);
          const row = element('div','birthday-removed-row');
          row.dataset.id = id;
          const restore = button('birthday-restore','Restore', () => change(id,false));
          restore.dataset.itemId = id;
          restore.setAttribute('aria-label','Restore ' + item.name);
          row.append(element('span','',item.name),restore);
          archiveList.append(row);
        }
        archiveList.querySelectorAll('button').forEach(b=>{b.disabled=busy;});
      }
    }

    function show(data) {
      if (!Number.isSafeInteger(data?.revision) || data.revision < 0 ||
          !Array.isArray(data.removed) || typeof data.canEdit !== 'boolean' || typeof data.enabled !== 'boolean') {
        throw Error('Invalid list');
      }
      if (data.revision < revision) return;
      const first = revision < 0;
      const changed = data.revision !== revision;
      const authChanged = canEdit !== (data.canEdit && data.enabled);
      if (changed || authChanged || failure) { lastAction = null; status.textContent = ''; }
      revision = data.revision;
      enabled = data.enabled;
      canEdit = data.canEdit && enabled;
      failure = false;
      if (openRequested && canEdit) {editing = true;openRequested = false;}
      if (changed) {
        removed = new Set(data.removed.filter(id=>items.has(id)));
        for (const [id,item] of items) item.row.hidden = removed.has(id);
        groups.forEach(update=>update());
        nav.querySelectorAll('a[href^="#"]').forEach(link=>{
          const target = document.getElementById(link.hash.slice(1));
          link.hidden = !target || !!target.closest('.gift-row[hidden],.gift-bundle-item[hidden]');
        });
        nav.hidden = !nav.querySelector('a:not([hidden])');
        empty.hidden = removed.size !== items.size;
      }
      list.classList.remove('birthday-sync-pending');
      updateControls();
      if ((first || authChanged) && location.hash === '#manage') host.scrollIntoView({block:'start'});
    }

    async function send(method, payload) {
      const controller = new AbortController();
      const timer = setTimeout(()=>controller.abort(),10000);
      try {
        const response = await request(method, payload, controller.signal);
        const data = await response.json();
        return { response, data };
      } finally {clearTimeout(timer);}
    }

    async function sync() {
      if (busy || loading) return;
      loading = true;
      const seq = ++generation;
      try {
        const {response,data} = await send('GET');
        if (seq !== generation) return;
        if (!response.ok) throw Error('Sync failed');
        show(data);
      } catch {
        if (seq !== generation) return;
        failure = true;
        lastAction = null;
        canEdit = false;
        status.textContent = 'Couldn’t update the list. Check your connection and retry.';
        updateControls();
      } finally {loading = false;}
    }

    async function change(id, remove) {
      if (busy || !canEdit || !editing || removed.has(id) === remove) return;
      busy = true;
      ++generation;
      lastAction = null;
      status.textContent = 'Saving…';
      updateControls();
      try {
        const {response,data} = await send('PUT', {id,removed:remove,revision});
        if (response.status === 409) {
          show(data);
          status.textContent = 'The list changed elsewhere. Review it and try again.';
        } else if (response.status === 401 || response.status === 403) {
          enabled = response.status !== 403;
          canEdit = false;
          status.textContent = enabled ? 'Please sign in again.' : 'Editing is closed.';
        } else {
          if (!response.ok) throw Error('Save failed');
          show(data);
          if (removed.has(id) !== remove) throw Error('Out of sync');
          lastAction = {id,removed:remove};
          status.textContent = remove ? 'Removed from the list.' : 'Restored to the list.';
        }
      } catch {
        failure = true;
        status.textContent = 'Couldn’t confirm the change. Retry to check the list.';
      } finally {
        busy = false;
        updateControls();
      }
    }

    const offset = () => host.style.setProperty('--birthday-top',(header?.offsetHeight || 0)+'px');
    offset();
    if (header && window.ResizeObserver) new ResizeObserver(offset).observe(header);
    list.classList.add('birthday-sync-pending');
    sync();
    window.addEventListener('hashchange',()=>{
      openRequested = location.hash === '#manage';
      if (openRequested && canEdit) {editing=true;openRequested=false;}
      if (openRequested) sync();
      updateControls();
      if (location.hash === '#manage') host.scrollIntoView({block:'start'});
    });
    window.addEventListener('focus',sync);
    window.addEventListener('pageshow',event=>{if(event.persisted) sync();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
    setInterval(()=>{if(!document.hidden)sync();},30000);
  }
  window.BirthdayVisibility = { mount };
})();
