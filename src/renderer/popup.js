(async function () {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode') === 'files' ? 'files' : 'apps';

  const inputEl = document.getElementById('search-input');
  const statusEl = document.getElementById('status-line');
  const listEl = document.getElementById('result-list');
  const hintEl = document.getElementById('hint-bar');

  let allApps = [];
  let items = [];
  let selectedIndex = 0;
  let debounceTimer = null;
  let searchSeq = 0;

  if (mode === 'apps') {
    inputEl.placeholder = 'Search installed apps...';
    hintEl.textContent = 'Enter: Launch app   |   Esc: Close';
  } else {
    inputEl.placeholder = 'Search files by name...';
    hintEl.textContent = 'Click / Enter: Open   |   Ctrl+Click: Show in folder   |   Esc: Close';
  }

  function setStatus(message, isError = false) {
    if (!message) {
      statusEl.classList.add('hidden');
      statusEl.classList.remove('error');
      statusEl.textContent = '';
      return;
    }
    statusEl.textContent = message;
    statusEl.classList.remove('hidden');
    statusEl.classList.toggle('error', isError);
  }

  function renderList() {
    listEl.textContent = '';
    if (items.length === 0) return;

    items.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'result-item' + (index === selectedIndex ? ' selected' : '');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', index === selectedIndex ? 'true' : 'false');

      if (item.iconDataUrl) {
        const img = document.createElement('img');
        img.className = 'result-icon';
        img.src = item.iconDataUrl;
        img.alt = '';
        li.appendChild(img);
      } else {
        const badge = document.createElement('span');
        badge.className = 'result-icon-placeholder';
        badge.textContent = mode === 'apps' ? 'A' : 'F';
        li.appendChild(badge);
      }

      const textWrap = document.createElement('div');
      textWrap.className = 'result-text';

      const nameEl = document.createElement('div');
      nameEl.className = 'result-name';
      nameEl.textContent = item.name;
      textWrap.appendChild(nameEl);

      if (item.subtitle) {
        const subEl = document.createElement('div');
        subEl.className = 'result-sub';
        subEl.textContent = item.subtitle;
        textWrap.appendChild(subEl);
      }

      li.appendChild(textWrap);

      li.addEventListener('click', (event) => {
        selectedIndex = index;
        activateItem(item, event.ctrlKey || event.metaKey);
      });

      listEl.appendChild(li);
    });
  }

  function updateSelection(nextIndex) {
    if (items.length === 0) return;
    selectedIndex = Math.max(0, Math.min(items.length - 1, nextIndex));
    const children = listEl.children;
    for (let i = 0; i < children.length; i += 1) {
      const isSel = i === selectedIndex;
      children[i].classList.toggle('selected', isSel);
      children[i].setAttribute('aria-selected', isSel ? 'true' : 'false');
    }
    if (children[selectedIndex]) {
      children[selectedIndex].scrollIntoView({ block: 'nearest' });
    }
  }

  async function activateItem(item, ctrlPressed) {
    if (!item) return;
    if (mode === 'apps') {
      await window.popupApi.launchApp(item.appId);
    } else {
      await window.popupApi.openFile(item.path, ctrlPressed);
    }
    window.popupApi.closePopup();
  }

  function filterApps(query) {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? allApps.filter((a) => a.name.toLowerCase().includes(q))
      : allApps;

    items = filtered.slice(0, 100).map((a) => ({
      name: a.name,
      subtitle: a.appId,
      appId: a.appId,
    }));
    selectedIndex = 0;
    renderList();

    if (items.length === 0) {
      setStatus('No matching apps found.');
    } else {
      setStatus('');
    }
  }

  async function runFileSearch(query) {
    const trimmed = query.trim();
    const currentSeq = ++searchSeq;

    if (!trimmed) {
      window.popupApi.cancelFileSearch();
      items = [];
      renderList();
      setStatus('Type a file name to search.');
      return;
    }

    setStatus('Sniffing for files...');
    const res = await window.popupApi.findFiles(trimmed);
    if (currentSeq !== searchSeq || res.cancelled) {
      return;
    }

    if (!res.ok) {
      items = [];
      renderList();
      setStatus(res.error || 'Windows Search is turned off or nothing was found.', true);
      return;
    }

    items = (res.results || []).map((r) => ({
      name: r.name,
      subtitle: r.folder,
      path: r.path,
      iconDataUrl: r.iconDataUrl,
    }));
    selectedIndex = 0;
    renderList();

    if (items.length === 0) {
      setStatus('Windows Search is turned off or nothing was found.');
    } else {
      setStatus('');
    }
  }

  inputEl.addEventListener('input', () => {
    if (mode === 'apps') {
      filterApps(inputEl.value);
      return;
    }

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      runFileSearch(inputEl.value);
    }, 300);
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      window.popupApi.closePopup();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      updateSelection(selectedIndex + 1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      updateSelection(selectedIndex - 1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (items[selectedIndex]) {
        activateItem(items[selectedIndex], event.ctrlKey || event.metaKey);
      }
    }
  });

  window.addEventListener('beforeunload', () => {
    if (mode === 'files') {
      window.popupApi.cancelFileSearch();
    }
  });

  inputEl.focus();

  if (mode === 'apps') {
    setStatus('Loading installed apps...');
    const res = await window.popupApi.getStartApps();
    if (!res.ok) {
      setStatus(res.error || 'Could not load installed apps.', true);
      return;
    }
    allApps = res.apps || [];
    filterApps('');
  } else {
    setStatus('Type a file name to search.');
  }
})();
