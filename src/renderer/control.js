(async function () {
  const navButtons = Array.from(document.querySelectorAll('.nav-item[data-page]'));
  const pages = Array.from(document.querySelectorAll('.page'));
  const quitBtn = document.getElementById('quit-btn');

  // Home elements
  const sidebarStatusEl = document.getElementById('sidebar-status');
  const homeDogStateEl = document.getElementById('home-dog-state');
  const homeDogSubEl = document.getElementById('home-dog-sub');
  const homeVisibleToggle = document.getElementById('home-visible-toggle');
  const homeModeRadios = Array.from(document.querySelectorAll('input[name="home-mode"]'));
  const quickJumpBtns = Array.from(document.querySelectorAll('.quick-tile[data-jump]'));

  // Apps elements
  const addFavoriteBtn = document.getElementById('add-favorite-btn');
  const favoritesGrid = document.getElementById('favorites-grid');
  const appSearchInput = document.getElementById('app-search-input');
  const appSearchStatus = document.getElementById('app-search-status');
  const appSearchList = document.getElementById('app-search-list');

  // Files elements
  const fileSearchInput = document.getElementById('file-search-input');
  const fileSearchStatus = document.getElementById('file-search-status');
  const fileSearchList = document.getElementById('file-search-list');

  // Close apps elements
  const refreshProcsBtn = document.getElementById('refresh-procs-btn');
  const procStatus = document.getElementById('proc-status');
  const procList = document.getElementById('proc-list');

  // Wake-up bark elements
  const barkEnabledToggle = document.getElementById('bark-enabled-toggle');
  const barkIdleRadios = Array.from(document.querySelectorAll('input[name="bark-idle"]'));
  const barkVolumeRadios = Array.from(document.querySelectorAll('input[name="bark-volume"]'));
  const testBarkBtn = document.getElementById('test-bark-btn');

  // Settings & Updates elements
  const settingsBadge = document.getElementById('settings-badge');
  const startupToggle = document.getElementById('startup-toggle');
  const defaultModeRadios = Array.from(document.querySelectorAll('input[name="default-mode"]'));
  const resetPosBtn = document.getElementById('reset-pos-btn');
  const appVersionText = document.getElementById('app-version-text');

  const updateMetaText = document.getElementById('update-meta-text');
  const checkUpdatesBtn = document.getElementById('check-updates-btn');
  const autoCheckToggle = document.getElementById('auto-check-toggle');
  const updateStatusText = document.getElementById('update-status-text');
  const updateProgressBox = document.getElementById('update-progress-box');
  const updateProgressBarWrap = document.getElementById('update-progress-bar-wrap');
  const updateProgressFill = document.getElementById('update-progress-fill');
  const updateProgressText = document.getElementById('update-progress-text');
  const updateCancelBtn = document.getElementById('update-cancel-btn');
  const updateAvailableBox = document.getElementById('update-available-box');
  const updateAvailableTitle = document.getElementById('update-available-title');
  const updateReleaseNotes = document.getElementById('update-release-notes');
  const updateDownloadBtn = document.getElementById('update-download-btn');
  const updateLaterBtn = document.getElementById('update-later-btn');
  const updateSkipBtn = document.getElementById('update-skip-btn');
  const updateDownloadedBox = document.getElementById('update-downloaded-box');
  const updateInstallNowBtn = document.getElementById('update-install-now-btn');
  const updateInstallLaterBtn = document.getElementById('update-install-later-btn');
  const updateErrorActions = document.getElementById('update-error-actions');
  const updateRetryBtn = document.getElementById('update-retry-btn');
  const viewSourceBtn = document.getElementById('view-source-btn');
  const viewReleasesBtn = document.getElementById('view-releases-btn');
  const reportIssueBtn = document.getElementById('report-issue-btn');

  // Modal elements
  const modalBackdrop = document.getElementById('confirm-backdrop');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalCancelBtn = document.getElementById('modal-cancel-btn');
  const modalConfirmBtn = document.getElementById('modal-confirm-btn');

  let currentState = null;
  let allStartApps = [];
  let appsLoaded = false;
  let fileDebounceTimer = null;
  let fileSearchSeq = 0;
  let isClosingApp = false;
  let modalResolve = null;
  let lastFocusedBeforeModal = null;

  function describeDogState(visible, mode, activity) {
    if (!visible) return 'Hidden';
    if (activity === 'sleep') return 'Sleeping';
    if (activity === 'bark') return 'Barking';
    if (activity === 'held') return 'Held';
    if (activity === 'skid') return 'Skidding';
    if (activity === 'sniff') return 'Sniffing';
    if (activity === 'sit') return 'Sitting';
    if (mode === 'follow') return 'Following your cursor';
    if (mode === 'stay') return 'Staying put';
    return 'Wandering';
  }

  function setBoxStatus(el, text, variant = 'neutral') {
    if (!text) {
      el.classList.add('hidden');
      el.classList.remove('error', 'success');
      el.textContent = '';
      return;
    }
    el.textContent = text;
    el.classList.remove('hidden', 'error', 'success');
    if (variant === 'error') el.classList.add('error');
    if (variant === 'success') el.classList.add('success');
  }

  function renderFavorites(favorites) {
    favoritesGrid.textContent = '';
    if (!favorites || favorites.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'state-message';
      empty.textContent = 'No favorites yet. Click "Add favorite..." to add one.';
      favoritesGrid.appendChild(empty);
      return;
    }

    favorites.forEach((fav) => {
      const card = document.createElement('div');
      card.className = 'fav-card';

      const label = document.createElement('div');
      label.className = 'fav-label';
      label.textContent = fav.label;
      label.title = fav.path;
      card.appendChild(label);

      const actions = document.createElement('div');
      actions.className = 'fav-actions';

      const launchBtn = document.createElement('button');
      launchBtn.type = 'button';
      launchBtn.className = 'btn btn-primary';
      launchBtn.textContent = 'Launch';
      launchBtn.addEventListener('click', () => {
        window.controlApi.launchFavorite(fav.path);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-secondary';
      removeBtn.textContent = 'Remove';
      removeBtn.setAttribute('aria-label', `Remove ${fav.label} from favorites`);
      removeBtn.addEventListener('click', () => {
        window.controlApi.removeFavorite(fav.path);
      });

      actions.appendChild(launchBtn);
      actions.appendChild(removeBtn);
      card.appendChild(actions);
      favoritesGrid.appendChild(card);
    });
  }

  function renderSyncedState(state) {
    currentState = state;
    const { settings, openAtLogin, appVersion, dogActivityState } = state;

    const statusLabel = describeDogState(settings.visible, settings.mode, dogActivityState);
    sidebarStatusEl.textContent = statusLabel;
    homeDogStateEl.textContent = statusLabel;
    homeDogSubEl.textContent = settings.visible
      ? 'Your dog is visible on your desktop.'
      : 'Your dog is currently hidden.';

    homeVisibleToggle.checked = Boolean(settings.visible);
    homeModeRadios.forEach((r) => {
      r.checked = r.value === settings.mode;
    });

    const bark = settings.wakeUpBark || { enabled: true, idleSeconds: 10, volume: 'medium' };
    barkEnabledToggle.checked = Boolean(bark.enabled);
    barkIdleRadios.forEach((r) => {
      r.checked = Number(r.value) === bark.idleSeconds;
    });
    barkVolumeRadios.forEach((r) => {
      r.checked = r.value === bark.volume;
    });

    startupToggle.checked = Boolean(openAtLogin);
    defaultModeRadios.forEach((r) => {
      r.checked = r.value === settings.defaultMode;
    });
    if (appVersion) {
      appVersionText.textContent = appVersion;
    }

    renderFavorites(settings.favorites);
  }

  // --- Navigation ---
  function switchPage(pageId) {
    navButtons.forEach((btn) => {
      const isMatch = btn.dataset.page === pageId;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });
    pages.forEach((page) => {
      page.classList.toggle('active', page.id === `page-${pageId}`);
    });

    if (pageId === 'apps' && !appsLoaded) {
      loadStartApps();
    }
    if (pageId === 'close-apps') {
      loadRunningApps();
    }
  }

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });

  quickJumpBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.jump));
  });

  quitBtn.addEventListener('click', () => {
    window.controlApi.quitApp();
  });

  // --- Home controls ---
  homeVisibleToggle.addEventListener('change', () => {
    window.controlApi.setVisible(homeVisibleToggle.checked);
  });

  homeModeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        window.controlApi.setMode(radio.value);
      }
    });
  });

  // --- Apps page ---
  addFavoriteBtn.addEventListener('click', async () => {
    await window.controlApi.pickFavoriteApp();
  });

  function renderStartApps(query) {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? allStartApps.filter((a) => a.name.toLowerCase().includes(q))
      : allStartApps;
    const shown = filtered.slice(0, 80);

    appSearchList.textContent = '';
    if (shown.length === 0) {
      setBoxStatus(appSearchStatus, 'No matching apps found.');
      return;
    }
    setBoxStatus(appSearchStatus, '');

    shown.forEach((appItem) => {
      const li = document.createElement('li');
      li.className = 'item-row';

      const main = document.createElement('div');
      main.className = 'item-main';

      const title = document.createElement('div');
      title.className = 'item-title';
      title.textContent = appItem.name;

      const sub = document.createElement('div');
      sub.className = 'item-sub';
      sub.textContent = appItem.appId;

      main.appendChild(title);
      main.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const launchBtn = document.createElement('button');
      launchBtn.type = 'button';
      launchBtn.className = 'btn btn-secondary';
      launchBtn.textContent = 'Launch';
      launchBtn.addEventListener('click', () => {
        window.controlApi.launchStartApp(appItem.appId);
      });

      actions.appendChild(launchBtn);
      li.appendChild(main);
      li.appendChild(actions);
      appSearchList.appendChild(li);
    });
  }

  async function loadStartApps() {
    setBoxStatus(appSearchStatus, 'Loading installed apps...');
    const res = await window.controlApi.getStartApps();
    if (!res.ok) {
      setBoxStatus(appSearchStatus, res.error || 'Could not load installed apps.', 'error');
      return;
    }
    appsLoaded = true;
    allStartApps = res.apps || [];
    renderStartApps(appSearchInput.value);
  }

  appSearchInput.addEventListener('input', () => {
    if (appsLoaded) {
      renderStartApps(appSearchInput.value);
    }
  });

  // --- Files page ---
  async function runFileSearch(query) {
    const trimmed = query.trim();
    const seq = ++fileSearchSeq;

    if (!trimmed) {
      window.controlApi.cancelFileSearch();
      fileSearchList.textContent = '';
      setBoxStatus(fileSearchStatus, 'Type a file name to search.');
      return;
    }

    setBoxStatus(fileSearchStatus, 'Searching Windows Search index...');
    const res = await window.controlApi.findFiles(trimmed);
    if (seq !== fileSearchSeq || res.cancelled) {
      return;
    }

    fileSearchList.textContent = '';
    if (!res.ok) {
      setBoxStatus(
        fileSearchStatus,
        res.error || 'Windows Search is turned off or nothing was found.',
        'error'
      );
      return;
    }

    const results = res.results || [];
    if (results.length === 0) {
      setBoxStatus(fileSearchStatus, 'Windows Search is turned off or nothing was found.');
      return;
    }
    setBoxStatus(fileSearchStatus, '');

    results.forEach((file) => {
      const li = document.createElement('li');
      li.className = 'item-row';

      const main = document.createElement('div');
      main.className = 'item-main';
      main.style.cursor = 'pointer';
      main.addEventListener('click', (event) => {
        window.controlApi.openFile(file.path, event.ctrlKey || event.metaKey);
      });

      const title = document.createElement('div');
      title.className = 'item-title';
      title.textContent = file.name;

      const sub = document.createElement('div');
      sub.className = 'item-sub';
      sub.textContent = file.folder;

      main.appendChild(title);
      main.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-secondary';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => {
        window.controlApi.openFile(file.path, false);
      });

      const revealBtn = document.createElement('button');
      revealBtn.type = 'button';
      revealBtn.className = 'btn btn-secondary';
      revealBtn.textContent = 'Show in folder';
      revealBtn.addEventListener('click', () => {
        window.controlApi.openFile(file.path, true);
      });

      actions.appendChild(openBtn);
      actions.appendChild(revealBtn);
      li.appendChild(main);
      li.appendChild(actions);
      fileSearchList.appendChild(li);
    });
  }

  fileSearchInput.addEventListener('input', () => {
    if (fileDebounceTimer !== null) {
      clearTimeout(fileDebounceTimer);
    }
    fileDebounceTimer = setTimeout(() => {
      runFileSearch(fileSearchInput.value);
    }, 300);
  });

  // --- Confirmation modal ---
  function openConfirmModal({ title, body, confirmLabel }) {
    lastFocusedBeforeModal = document.activeElement;
    modalTitle.textContent = title;
    modalBody.textContent = body;
    modalConfirmBtn.textContent = confirmLabel;
    modalBackdrop.classList.remove('hidden');
    modalConfirmBtn.focus();

    return new Promise((resolve) => {
      modalResolve = resolve;
    });
  }

  function closeConfirmModal(confirmed) {
    if (!modalResolve) return;
    const resolve = modalResolve;
    modalResolve = null;
    modalBackdrop.classList.add('hidden');
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
    }
    resolve(confirmed);
  }

  modalCancelBtn.addEventListener('click', () => closeConfirmModal(false));
  modalConfirmBtn.addEventListener('click', () => closeConfirmModal(true));
  modalBackdrop.addEventListener('click', (event) => {
    if (event.target === modalBackdrop) {
      closeConfirmModal(false);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (!modalResolve) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeConfirmModal(false);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      closeConfirmModal(true);
    }
  });

  // --- Close apps page ---
  function renderRunningApps(apps) {
    procList.textContent = '';
    if (!apps || apps.length === 0) {
      setBoxStatus(procStatus, 'No closeable desktop windows found.');
      return;
    }

    apps.forEach((proc) => {
      const li = document.createElement('li');
      li.className = 'item-row';

      const main = document.createElement('div');
      main.className = 'item-main';

      const title = document.createElement('div');
      title.className = 'item-title';
      title.textContent = proc.title;

      const sub = document.createElement('div');
      sub.className = 'item-sub';
      sub.textContent = `${proc.name} (PID ${proc.pid})`;

      main.appendChild(title);
      main.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn btn-danger-outline';
      closeBtn.textContent = 'Close';
      closeBtn.disabled = isClosingApp;
      closeBtn.addEventListener('click', () => handleCloseApp(proc));

      actions.appendChild(closeBtn);
      li.appendChild(main);
      li.appendChild(actions);
      procList.appendChild(li);
    });
  }

  async function loadRunningApps(preserveMessage = false) {
    if (!preserveMessage) {
      setBoxStatus(procStatus, 'Loading running apps...');
    }
    const res = await window.controlApi.listRunningApps();
    if (!res.ok) {
      procList.textContent = '';
      setBoxStatus(procStatus, res.error || 'Could not list running applications.', 'error');
      return;
    }
    if (!preserveMessage) {
      setBoxStatus(procStatus, '');
    }
    renderRunningApps(res.apps || []);
  }

  async function handleCloseApp(proc) {
    if (isClosingApp) return;

    const confirmed = await openConfirmModal({
      title: `Close ${proc.name}?`,
      body: `Window: "${proc.title}" (PID ${proc.pid}). Unsaved work in this window may prompt you to save.`,
      confirmLabel: 'Close app',
    });
    if (!confirmed) return;

    isClosingApp = true;
    refreshProcsBtn.disabled = true;
    setBoxStatus(procStatus, `Closing ${proc.name}...`);
    Array.from(procList.querySelectorAll('button')).forEach((b) => {
      b.disabled = true;
    });

    try {
      const res = await window.controlApi.closeApp(proc.pid, proc.name);

      if (res.status === 'closed' || res.status === 'not_found') {
        setBoxStatus(procStatus, `${proc.name} was closed.`, 'success');
        await loadRunningApps(true);
        return;
      }

      if (res.status === 'access_denied') {
        setBoxStatus(
          procStatus,
          res.message || 'Access denied. This app may be running as administrator.',
          'error'
        );
        return;
      }

      if (res.status === 'still_running') {
        const forceConfirmed = await openConfirmModal({
          title: 'Force close?',
          body: `${proc.name} ("${proc.title}") did not close within 5 seconds. Force closing may lose unsaved work.`,
          confirmLabel: 'Force close',
        });

        if (!forceConfirmed) {
          setBoxStatus(procStatus, `${proc.name} is still running.`);
          return;
        }

        const forceRes = await window.controlApi.forceCloseApp(proc.pid, proc.name);
        if (forceRes.status === 'closed' || forceRes.status === 'not_found') {
          setBoxStatus(procStatus, `${proc.name} was force closed.`, 'success');
          await loadRunningApps(true);
        } else {
          setBoxStatus(
            procStatus,
            forceRes.message || 'Could not force close the application.',
            'error'
          );
        }
        return;
      }

      setBoxStatus(procStatus, res.message || 'Could not close the application.', 'error');
    } finally {
      isClosingApp = false;
      refreshProcsBtn.disabled = false;
      Array.from(procList.querySelectorAll('button')).forEach((b) => {
        b.disabled = false;
      });
    }
  }

  refreshProcsBtn.addEventListener('click', () => loadRunningApps(false));

  // --- Wake-up bark page ---
  barkEnabledToggle.addEventListener('change', () => {
    window.controlApi.updateWakeUpBark({ enabled: barkEnabledToggle.checked });
  });

  barkIdleRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        window.controlApi.updateWakeUpBark({ idleSeconds: Number(radio.value) });
      }
    });
  });

  barkVolumeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        window.controlApi.updateWakeUpBark({ volume: radio.value });
      }
    });
  });

  testBarkBtn.addEventListener('click', () => {
    window.controlApi.testBark();
  });

  // --- Settings page ---
  startupToggle.addEventListener('change', () => {
    window.controlApi.setOpenAtLogin(startupToggle.checked);
  });

  defaultModeRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        window.controlApi.setDefaultMode(radio.value);
      }
    });
  });

  resetPosBtn.addEventListener('click', () => {
    window.controlApi.resetDogPosition();
  });

  // --- Updates & About ---
  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function renderUpdaterState(u) {
    settingsBadge.classList.toggle('hidden', !u.hasBadge);
    autoCheckToggle.checked = Boolean(u.autoCheckUpdates);

    const lastCheckedLabel = u.lastCheckedAt
      ? `Last checked: ${new Date(u.lastCheckedAt).toLocaleString()}`
      : 'Never checked';
    updateMetaText.textContent = `Current version: ${u.currentVersion}  |  ${lastCheckedLabel}`;

    updateProgressBox.classList.add('hidden');
    updateAvailableBox.classList.add('hidden');
    updateDownloadedBox.classList.add('hidden');
    updateErrorActions.classList.add('hidden');
    updateStatusText.classList.remove('error', 'success');

    if (!u.isPackaged) {
      checkUpdatesBtn.disabled = true;
      autoCheckToggle.disabled = true;
      updateStatusText.textContent = 'Updates are available in the installed version only.';
      return;
    }

    autoCheckToggle.disabled = false;
    checkUpdatesBtn.disabled = u.status === 'checking' || u.status === 'downloading';

    if (u.status === 'checking') {
      updateStatusText.textContent = 'Checking for updates...';
    } else if (u.status === 'up-to-date') {
      updateStatusText.textContent = 'Pet is up to date.';
      updateStatusText.classList.add('success');
    } else if (u.status === 'available' && u.updateInfo) {
      updateStatusText.textContent = `Version ${u.updateInfo.version} is available.`;
      updateAvailableTitle.textContent = `Update ${u.updateInfo.version} available`;
      updateReleaseNotes.textContent = u.updateInfo.releaseNotes || 'No release notes provided.';
      updateAvailableBox.classList.remove('hidden');
    } else if (u.status === 'downloading' && u.progress) {
      const pct = Math.round(u.progress.percent);
      updateStatusText.textContent = 'Downloading update...';
      updateProgressFill.style.width = `${pct}%`;
      updateProgressBarWrap.setAttribute('aria-valuenow', String(pct));
      updateProgressText.textContent = `${pct}%  (${formatBytes(u.progress.transferred)} / ${formatBytes(u.progress.total)} at ${formatBytes(u.progress.bytesPerSecond)}/s)`;
      updateProgressBox.classList.remove('hidden');
    } else if (u.status === 'downloaded') {
      updateStatusText.textContent = 'Update downloaded.';
      updateStatusText.classList.add('success');
      updateDownloadedBox.classList.remove('hidden');
    } else if (u.status === 'error') {
      updateStatusText.textContent = u.errorMessage || 'Update error.';
      updateStatusText.classList.add('error');
      updateErrorActions.classList.remove('hidden');
    } else if (u.pendingInstallOnQuit) {
      updateStatusText.textContent = 'Update will be installed when you quit Pet.';
    } else {
      updateStatusText.textContent = '';
    }
  }

  checkUpdatesBtn.addEventListener('click', () => window.controlApi.checkForUpdates());
  autoCheckToggle.addEventListener('change', () => {
    window.controlApi.setAutoCheckUpdates(autoCheckToggle.checked);
  });
  updateDownloadBtn.addEventListener('click', () => window.controlApi.downloadUpdate());
  updateLaterBtn.addEventListener('click', () => window.controlApi.laterUpdatePrompt());
  updateSkipBtn.addEventListener('click', () => window.controlApi.skipUpdateVersion());
  updateCancelBtn.addEventListener('click', () => window.controlApi.cancelUpdateDownload());
  updateInstallNowBtn.addEventListener('click', () => window.controlApi.installUpdateNow());
  updateInstallLaterBtn.addEventListener('click', () => window.controlApi.installUpdateLater());
  updateRetryBtn.addEventListener('click', () => window.controlApi.checkForUpdates());

  viewSourceBtn.addEventListener('click', () => window.controlApi.openProjectLink('source'));
  viewReleasesBtn.addEventListener('click', () => window.controlApi.openProjectLink('releases'));
  reportIssueBtn.addEventListener('click', () => window.controlApi.openProjectLink('issues'));

  // --- Initial load & live sync ---
  window.controlApi.onStateSync((nextState) => {
    renderSyncedState(nextState);
  });

  window.controlApi.onUpdaterState((updaterState) => {
    renderUpdaterState(updaterState);
  });

  window.controlApi.onNavigatePage((pageId) => {
    if (pageId) {
      switchPage(pageId);
    }
  });

  const [initial, initialUpdater] = await Promise.all([
    window.controlApi.getControlState(),
    window.controlApi.getUpdaterState(),
  ]);
  renderSyncedState(initial);
  renderUpdaterState(initialUpdater);
})();
