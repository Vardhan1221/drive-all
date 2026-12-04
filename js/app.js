import {
  getClientId,
  hasCustomClientId,
  setClientId,
  getTheme,
  setTheme,
  isDemoMode,
  setDemoMode,
  loadAccounts,
  saveAccount,
  deleteAccountData,
  loadAllFiles,
  replaceAccountFiles,
  upsertFiles,
  clearAllData
} from './storage.js';
import {
  connectGoogleAccount,
  ensureFreshToken,
  fetchDriveAbout,
  hasUploadScope,
  isTokenValid,
  revokeToken
} from './auth.js';
import {
  syncAccountFiles,
  fetchDriveFileBlob,
  refreshFileThumbnail,
  findOrCreateUploadFolder,
  uploadFileToDrive,
  TokenExpiredError
} from './drive.js';
import { createDemoDataset } from './demo.js';
import {
  renderAccountsBar,
  renderPhotosView,
  renderFilesView,
  renderAccountsView,
  enhanceGlassSelect,
  showToast,
  el
} from './ui.js';
import { formatBytes, getDrivePreviewUrl, isBrowserNativeImage } from './config.js';

const PAGE_BATCH = 120;

const state = {
  accounts: [],
  files: [],
  activeView: 'photos',
  selectedAccountId: 'all',
  searchQuery: '',
  typeFilter: 'all',
  starredOnly: false,
  density: localStorage.getItem('driveall_density') || 'cozy',
  sortOrder: 'date-desc',
  renderLimit: PAGE_BATCH,
  isSyncing: false,
  isUploading: false,
  uploadFiles: [],
  lightboxItems: [],
  lightboxIndex: -1,
  lightboxZoomed: false,
  activeBlobUrl: null,
  deferredInstallPrompt: null
};

const dom = {
  modeBadge: document.getElementById('modeBadge'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  installPwaBtn: document.getElementById('installPwaBtn'),
  syncAllBtn: document.getElementById('syncAllBtn'),
  openUploadBtn: document.getElementById('openUploadBtn'),
  connectAccountBtn: document.getElementById('connectAccountBtn'),
  setupBtn: document.getElementById('setupBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  storageTextEl: document.getElementById('totalStorageText'),
  storageFillEl: document.getElementById('totalStorageFill'),
  pillsEl: document.getElementById('accountPills'),
  toolbarStats: document.getElementById('toolbarStats'),
  filterControls: document.getElementById('filterControls'),
  starredFilterBtn: document.getElementById('starredFilterBtn'),
  densityGroup: document.getElementById('densityGroup'),
  typeFilter: document.getElementById('typeFilter'),
  sortOrder: document.getElementById('sortOrder'),
  statusBanner: document.getElementById('statusBanner'),
  statusText: document.getElementById('statusText'),
  welcomeState: document.getElementById('welcomeState'),
  welcomeSetupBtn: document.getElementById('welcomeSetupBtn'),
  welcomeConnectBtn: document.getElementById('welcomeConnectBtn'),
  tryDemoBtn: document.getElementById('tryDemoBtn'),
  photosView: document.getElementById('photosView'),
  filesView: document.getElementById('filesView'),
  accountsView: document.getElementById('accountsView'),
  mobileSetupBtn: document.getElementById('mobileSetupBtn'),
  setupModal: document.getElementById('setupModal'),
  closeSetupModalBtn: document.getElementById('closeSetupModalBtn'),
  clientIdForm: document.getElementById('clientIdForm'),
  clientIdInput: document.getElementById('clientIdInput'),
  clientIdStatus: document.getElementById('clientIdStatus'),
  currentOriginCode: document.getElementById('currentOriginCode'),
  copyOriginBtn: document.getElementById('copyOriginBtn'),
  wipeAllDataBtn: document.getElementById('wipeAllDataBtn'),
  uploadModal: document.getElementById('uploadModal'),
  closeUploadModalBtn: document.getElementById('closeUploadModalBtn'),
  cancelUploadBtn: document.getElementById('cancelUploadBtn'),
  uploadForm: document.getElementById('uploadForm'),
  uploadAccountSelect: document.getElementById('uploadAccountSelect'),
  uploadScopeNote: document.getElementById('uploadScopeNote'),
  uploadFolderInput: document.getElementById('uploadFolderInput'),
  uploadDropzone: document.getElementById('uploadDropzone'),
  uploadFileInput: document.getElementById('uploadFileInput'),
  uploadFileList: document.getElementById('uploadFileList'),
  uploadProgressWrap: document.getElementById('uploadProgressWrap'),
  uploadProgressText: document.getElementById('uploadProgressText'),
  uploadProgressPct: document.getElementById('uploadProgressPct'),
  uploadProgressFill: document.getElementById('uploadProgressFill'),
  startUploadBtn: document.getElementById('startUploadBtn'),
  lightbox: document.getElementById('lightbox'),
  lightboxAccountDot: document.getElementById('lightboxAccountDot'),
  lightboxTitle: document.getElementById('lightboxTitle'),
  lightboxSubtitle: document.getElementById('lightboxSubtitle'),
  lightboxMediaWrap: document.getElementById('lightboxMediaWrap'),
  lightboxFooter: document.getElementById('lightboxFooter'),
  lightboxZoomBtn: document.getElementById('lightboxZoomBtn'),
  lightboxDownloadBtn: document.getElementById('lightboxDownloadBtn'),
  lightboxDriveLink: document.getElementById('lightboxDriveLink'),
  lightboxCloseBtn: document.getElementById('lightboxCloseBtn'),
  lightboxCloseDesktopBtn: document.getElementById('lightboxCloseDesktopBtn'),
  lightboxPrevBtn: document.getElementById('lightboxPrevBtn'),
  lightboxNextBtn: document.getElementById('lightboxNextBtn'),
  toastContainer: document.getElementById('toastContainer')
};

function notify(msg, variant = 'info') {
  showToast(dom.toastContainer, msg, variant);
}

function setStatus(text, show = true) {
  dom.statusText.textContent = text;
  dom.statusBanner.classList.toggle('hidden', !show);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  dom.themeToggleBtn.textContent = theme === 'dark' ? '☀' : '☾';
  setTheme(theme);
}

function getAccountMap() {
  return new Map(state.accounts.map((a) => [a.id, a]));
}

function getFilteredItems({ photosOnly = false } = {}) {
  const query = state.searchQuery.trim().toLowerCase();
  const list = state.files.filter((f) => {
    if (photosOnly && f.category !== 'photo' && f.category !== 'video') {
      return false;
    }
    if (!photosOnly && state.typeFilter !== 'all' && f.category !== state.typeFilter) {
      return false;
    }
    if (photosOnly && (state.typeFilter === 'photo' || state.typeFilter === 'video')) {
      if (f.category !== state.typeFilter) return false;
    }
    if (state.selectedAccountId !== 'all' && f.accountId !== state.selectedAccountId) {
      return false;
    }
    if (state.starredOnly && !f.starred) {
      return false;
    }
    if (query && !f.name.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });

  list.sort((a, b) => {
    switch (state.sortOrder) {
      case 'date-asc':
        return a.sortDate - b.sortDate;
      case 'name-asc':
        return a.name.localeCompare(b.name);
      case 'size-desc':
        return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      case 'date-desc':
      default:
        return b.sortDate - a.sortDate;
    }
  });

  return list;
}

// Concurrency-limited fallback for expired photo thumbnails when session is active
let activeThumbLoads = 0;
async function handleThumbFallback(file, account, imgEl) {
  if (!account || account.isDemo || file.category !== 'photo') return;
  if (!isTokenValid(account)) return;
  if (activeThumbLoads >= 4) return;

  activeThumbLoads += 1;
  try {
    const freshThumb = await refreshFileThumbnail(file, account);
    if (freshThumb) {
      file.thumbnailLink = freshThumb;
      imgEl.src = getDrivePreviewUrl(freshThumb, 480);
      return;
    }
    if (isBrowserNativeImage(file.mimeType, file.name) && file.sizeBytes <= 8 * 1024 * 1024) {
      const { blob } = await fetchDriveFileBlob(file, account);
      imgEl.src = URL.createObjectURL(blob);
    }
  } catch {
    // Fallback icon will be shown if needed
  } finally {
    activeThumbLoads -= 1;
  }
}

function render() {
  const hasAccounts = state.accounts.length > 0;
  const hasRealAccounts = state.accounts.some((a) => !a.isDemo);
  dom.openUploadBtn.classList.toggle('hidden', !hasRealAccounts);
  dom.modeBadge.textContent = isDemoMode()
    ? 'Demo Mode'
    : hasAccounts
      ? `${state.accounts.length} Drive${state.accounts.length === 1 ? '' : 's'} Connected`
      : 'Local & Private';

  renderAccountsBar({
    accounts: state.accounts,
    selectedAccountId: state.selectedAccountId,
    storageTextEl: dom.storageTextEl,
    storageFillEl: dom.storageFillEl,
    pillsEl: dom.pillsEl,
    onSelectAccount: (accId) => {
      state.selectedAccountId = accId;
      state.renderLimit = PAGE_BATCH;
      render();
    }
  });

  document.querySelectorAll('[data-view]').forEach((btn) => {
    const isActive = btn.dataset.view === state.activeView;
    btn.classList.toggle('active', isActive);
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', String(isActive));
    }
  });

  dom.filterControls.classList.toggle('hidden', state.activeView === 'accounts' || !hasAccounts);
  dom.densityGroup.classList.toggle('hidden', state.activeView !== 'photos');
  dom.starredFilterBtn.classList.toggle('active', state.starredOnly);
  dom.starredFilterBtn.setAttribute('aria-pressed', String(state.starredOnly));
  document.querySelectorAll('.density-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.density === state.density);
  });

  dom.welcomeState.classList.toggle('hidden', hasAccounts);
  dom.photosView.classList.toggle('hidden', !hasAccounts || state.activeView !== 'photos');
  dom.filesView.classList.toggle('hidden', !hasAccounts || state.activeView !== 'files');
  dom.accountsView.classList.toggle('hidden', !hasAccounts || state.activeView !== 'accounts');

  if (!hasAccounts) {
    dom.toolbarStats.classList.add('hidden');
    return;
  }

  const accountMap = getAccountMap();

  if (state.activeView === 'photos') {
    const items = getFilteredItems({ photosOnly: true });
    const photosCount = items.filter((f) => f.category === 'photo').length;
    const videosCount = items.length - photosCount;
    dom.toolbarStats.textContent = `${photosCount} photos • ${videosCount} videos`;
    dom.toolbarStats.classList.remove('hidden');

    renderPhotosView({
      container: dom.photosView,
      items,
      accountMap,
      sortOrder: state.sortOrder,
      density: state.density,
      renderLimit: state.renderLimit,
      onOpenLightbox: openLightbox,
      onLoadMore: () => {
        state.renderLimit += PAGE_BATCH;
        render();
      },
      onThumbFallback: handleThumbFallback
    });
  } else if (state.activeView === 'files') {
    const items = getFilteredItems({ photosOnly: false });
    dom.toolbarStats.textContent = `${items.length} file${items.length === 1 ? '' : 's'}`;
    dom.toolbarStats.classList.remove('hidden');

    renderFilesView({
      container: dom.filesView,
      items,
      accountMap,
      renderLimit: state.renderLimit,
      onOpenFile: openLightbox,
      onDownloadFile: downloadFile,
      onLoadMore: () => {
        state.renderLimit += PAGE_BATCH;
        render();
      },
      onThumbFallback: handleThumbFallback
    });
  } else if (state.activeView === 'accounts') {
    dom.toolbarStats.textContent = `${state.accounts.length} account${state.accounts.length === 1 ? '' : 's'}`;
    dom.toolbarStats.classList.remove('hidden');
    renderAccountsView({
      container: dom.accountsView,
      accounts: state.accounts,
      allFiles: state.files,
      onConnectNew: handleConnectAccount,
      onSyncAccount: (acc) => syncSingleAccount(acc),
      onReconnectAccount: (acc) => handleReconnectAccount(acc),
      onDisconnectAccount: (acc) => handleDisconnectAccount(acc),
      onFilterAccount: (accId) => {
        state.selectedAccountId = accId;
        state.activeView = 'photos';
        state.renderLimit = PAGE_BATCH;
        render();
      }
    });
  }
}

async function refreshDataFromDb() {
  state.accounts = await loadAccounts();
  state.files = await loadAllFiles();
  if (
    state.selectedAccountId !== 'all' &&
    !state.accounts.some((a) => a.id === state.selectedAccountId)
  ) {
    state.selectedAccountId = 'all';
  }
  render();
}

async function syncSingleAccount(account) {
  if (account.isDemo) {
    notify('Demo Drive is already up to date.');
    return;
  }

  const clientId = getClientId();
  setStatus(`Syncing ${account.email}...`, true);

  try {
    const freshAccount = await ensureFreshToken(clientId, account, { interactive: true });
    const { account: updatedAcc, files } = await syncAccountFiles(freshAccount, {
      onProgress: (count) => {
        setStatus(`Syncing ${freshAccount.email}: ${count} items indexed...`, true);
      }
    });

    await saveAccount(updatedAcc);
    if (files) {
      await replaceAccountFiles(updatedAcc.id, files);
    }
    await refreshDataFromDb();
    notify(`Synced ${files?.length || 0} items from ${updatedAcc.email}`, 'success');
  } catch (err) {
    notify(err.message || `Failed to sync ${account.email}`, 'error');
  } finally {
    setStatus('', false);
  }
}

async function syncAllAccounts() {
  if (state.isSyncing) return;
  if (state.accounts.length === 0) {
    notify('Connect at least one Google Drive account first.');
    return;
  }
  if (isDemoMode()) {
    notify('Demo accounts are local samples. Connect a real Google account to sync live Drive files.');
    return;
  }

  state.isSyncing = true;
  const clientId = getClientId();
  let syncedCount = 0;

  try {
    for (const acc of state.accounts) {
      if (acc.isDemo) continue;
      setStatus(`Syncing ${acc.email}...`, true);
      let activeAcc = acc;
      if (!isTokenValid(activeAcc)) {
        try {
          activeAcc = await ensureFreshToken(clientId, activeAcc, { interactive: false });
        } catch {
          notify(`Session expired for ${acc.email}. Click Reconnect in Accounts.`, 'error');
          continue;
        }
      }

      const { account: updatedAcc, files } = await syncAccountFiles(activeAcc, {
        onProgress: (count) => {
          setStatus(`Syncing ${activeAcc.email}: ${count} items indexed...`, true);
        }
      });

      await saveAccount(updatedAcc);
      if (files) {
        await replaceAccountFiles(updatedAcc.id, files);
      }
      syncedCount += 1;
    }

    await refreshDataFromDb();
    if (syncedCount > 0) {
      notify(`Synced ${syncedCount} Google Drive account${syncedCount === 1 ? '' : 's'}.`, 'success');
    }
  } catch (err) {
    notify(err.message || 'Sync failed.', 'error');
  } finally {
    state.isSyncing = false;
    setStatus('', false);
  }
}

async function handleConnectAccount() {
  const clientId = getClientId();
  if (!clientId) {
    openSetupModal();
    notify('Step 1: Paste your free Google OAuth Client ID first.');
    return;
  }

  try {
    // If leaving demo mode, clear demo accounts cleanly first
    if (isDemoMode()) {
      for (const acc of state.accounts.filter((a) => a.isDemo)) {
        await deleteAccountData(acc.id);
      }
      setDemoMode(false);
    }

    const account = await connectGoogleAccount(clientId, state.accounts);
    await saveAccount(account);
    await refreshDataFromDb();
    notify(`Connected ${account.email}! Syncing files...`, 'success');
    await syncSingleAccount(account);
  } catch (err) {
    notify(err.message || 'Could not connect Google account.', 'error');
  }
}

async function handleReconnectAccount(account) {
  const clientId = getClientId();
  try {
    const updated = await ensureFreshToken(clientId, account, { interactive: true });
    await saveAccount(updated);
    await refreshDataFromDb();
    notify(`Reconnected ${updated.email}`, 'success');
  } catch (err) {
    notify(err.message || 'Failed to reconnect account.', 'error');
  }
}

async function handleDisconnectAccount(account) {
  if (!account.isDemo && account.accessToken) {
    revokeToken(account.accessToken);
  }
  await deleteAccountData(account.id);
  if (state.accounts.length <= 1) {
    setDemoMode(false);
  }
  await refreshDataFromDb();
  notify(`Disconnected ${account.email}`);
}

async function activateDemoMode() {
  const { accounts, files } = createDemoDataset();
  setDemoMode(true);
  for (const acc of accounts) {
    await saveAccount(acc);
    await replaceAccountFiles(
      acc.id,
      files.filter((f) => f.accountId === acc.id)
    );
  }
  await refreshDataFromDb();
  notify('Demo Mode loaded with 3 sample 15 GB Drives!', 'success');
}

async function ensureAccountReadyForMedia(file) {
  const acc = getAccountMap().get(file.accountId);
  if (!acc) throw new Error('Account not found.');
  if (acc.isDemo || isTokenValid(acc)) return acc;

  const clientId = getClientId();
  const refreshed = await ensureFreshToken(clientId, acc, { interactive: true });
  await saveAccount(refreshed);
  state.accounts = await loadAccounts();
  return refreshed;
}

async function downloadFile(file) {
  try {
    setStatus(`Preparing download: ${file.name}...`, true);
    const acc = await ensureAccountReadyForMedia(file);
    const { blob, filename } = await fetchDriveFileBlob(file, acc);
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    notify(`Downloading ${filename}`, 'success');
  } catch (err) {
    notify(err.message || 'Download failed.', 'error');
  } finally {
    setStatus('', false);
  }
}

function releaseActiveBlobUrl() {
  if (state.activeBlobUrl) {
    URL.revokeObjectURL(state.activeBlobUrl);
    state.activeBlobUrl = null;
  }
}

async function renderLightboxCurrent() {
  const file = state.lightboxItems[state.lightboxIndex];
  if (!file) return;

  releaseActiveBlobUrl();
  state.lightboxZoomed = false;
  dom.lightboxZoomBtn.textContent = '1×';
  dom.lightboxZoomBtn.classList.toggle('hidden', file.category !== 'photo');

  const acc = getAccountMap().get(file.accountId);

  dom.lightboxAccountDot.style.backgroundColor = acc?.color || '#3b82f6';
  dom.lightboxTitle.textContent = file.name;
  dom.lightboxSubtitle.textContent = `${acc?.email || ''} • ${formatBytes(file.sizeBytes)}`;
  dom.lightboxDriveLink.classList.toggle('hidden', !file.webViewLink);
  if (file.webViewLink) dom.lightboxDriveLink.href = file.webViewLink;

  const dims =
    file.imageMediaMetadata?.width && file.imageMediaMetadata?.height
      ? `${file.imageMediaMetadata.width}×${file.imageMediaMetadata.height}`
      : '';
  dom.lightboxFooter.textContent = [
    dims,
    file.mimeType,
    file.sortDate ? new Date(file.sortDate).toLocaleString() : '',
    file.imageMediaMetadata?.cameraModel ? `Camera: ${file.imageMediaMetadata.cameraModel}` : ''
  ]
    .filter(Boolean)
    .join('  •  ');

  dom.lightboxPrevBtn.disabled = state.lightboxIndex <= 0;
  dom.lightboxNextBtn.disabled = state.lightboxIndex >= state.lightboxItems.length - 1;

  dom.lightboxMediaWrap.replaceChildren();

  if (file.category === 'photo') {
    const initialPreview = file.demoDataUrl || getDrivePreviewUrl(file.thumbnailLink, 2048) || '';
    const img = el('img', {
      alt: file.name,
      src: initialPreview,
      referrerPolicy: 'no-referrer',
      onClick: () => toggleLightboxZoom(img)
    });
    dom.lightboxMediaWrap.appendChild(img);

    if (!file.demoDataUrl && acc) {
      const readyAcc = isTokenValid(acc) ? acc : null;

      // Refresh expired thumbnailLink if needed (especially for HEIC/HEIF/RAW)
      img.addEventListener('error', async () => {
        if (img.dataset.refreshed || !readyAcc) return;
        img.dataset.refreshed = '1';
        const fresh = await refreshFileThumbnail(file, readyAcc).catch(() => '');
        if (fresh && state.lightboxItems[state.lightboxIndex]?.uid === file.uid) {
          file.thumbnailLink = fresh;
          img.src = getDrivePreviewUrl(fresh, 2048);
        }
      });

      if (readyAcc && isBrowserNativeImage(file.mimeType, file.name)) {
        try {
          const { blob } = await fetchDriveFileBlob(file, readyAcc);
          if (state.lightboxItems[state.lightboxIndex]?.uid === file.uid) {
            const url = URL.createObjectURL(blob);
            state.activeBlobUrl = url;
            img.src = url;
          }
        } catch {
          // Keep HD thumbnail preview if full-res fetch fails
        }
      } else if (readyAcc && !initialPreview) {
        const fresh = await refreshFileThumbnail(file, readyAcc).catch(() => '');
        if (fresh && state.lightboxItems[state.lightboxIndex]?.uid === file.uid) {
          file.thumbnailLink = fresh;
          img.src = getDrivePreviewUrl(fresh, 2048);
        }
      }
    }
  } else if (file.category === 'video') {
    if (file.demoDataUrl) {
      dom.lightboxMediaWrap.appendChild(el('img', { src: file.demoDataUrl, alt: file.name }));
    } else {
      dom.lightboxMediaWrap.appendChild(el('div', { style: { textAlign: 'center' } }, 'Loading video stream...'));
      try {
        const readyAcc = await ensureAccountReadyForMedia(file);
        const { blob } = await fetchDriveFileBlob(file, readyAcc);
        if (state.lightboxItems[state.lightboxIndex]?.uid === file.uid) {
          const url = URL.createObjectURL(blob);
          state.activeBlobUrl = url;
          const video = el('video', { src: url, controls: true, autoplay: true, playsInline: true });
          dom.lightboxMediaWrap.replaceChildren(video);
        }
      } catch (err) {
        if (err instanceof TokenExpiredError) {
          notify(err.message, 'error');
        }
        dom.lightboxMediaWrap.replaceChildren(
          el('div', { style: { textAlign: 'center' } }, [
            el('p', {}, 'Video preview unavailable inline.'),
            file.webViewLink
              ? el('a', { className: 'btn btn-primary', href: file.webViewLink, target: '_blank', rel: 'noopener noreferrer' }, 'Play in Google Drive')
              : null
          ])
        );
      }
    }
  } else {
    dom.lightboxMediaWrap.appendChild(
      el('div', { style: { textAlign: 'center', maxWidth: '420px' } }, [
        el('p', { style: { fontSize: '3rem', margin: '0 0 8px' } }, '📄'),
        el('h3', { style: { margin: '0 0 8px' } }, file.name),
        el('p', { style: { color: '#94a3b8', margin: '0 0 16px' } },
          `${formatBytes(file.sizeBytes)} • ${file.mimeType}`
        ),
        el('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } }, [
          el('button', { type: 'button', className: 'btn btn-primary', onClick: () => downloadFile(file) }, 'Download File'),
          file.webViewLink
            ? el('a', { className: 'btn btn-secondary', href: file.webViewLink, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Google Drive')
            : null
        ])
      ])
    );
  }
}

function toggleLightboxZoom(imgEl) {
  const img = imgEl || dom.lightboxMediaWrap.querySelector('img');
  if (!img) return;
  state.lightboxZoomed = !state.lightboxZoomed;
  img.classList.toggle('zoomed', state.lightboxZoomed);
  dom.lightboxZoomBtn.textContent = state.lightboxZoomed ? '2×' : '1×';
}

function openLightbox(items, index) {
  state.lightboxItems = items;
  state.lightboxIndex = index;
  dom.lightbox.classList.remove('hidden');
  renderLightboxCurrent();
}

function closeLightbox() {
  dom.lightbox.classList.add('hidden');
  releaseActiveBlobUrl();
  dom.lightboxMediaWrap.replaceChildren();
}

function stepLightbox(delta) {
  const next = state.lightboxIndex + delta;
  if (next < 0 || next >= state.lightboxItems.length) return;
  state.lightboxIndex = next;
  renderLightboxCurrent();
}

function openSetupModal() {
  const custom = hasCustomClientId();
  dom.clientIdInput.value = custom ? getClientId() : '';
  dom.clientIdStatus.textContent = custom
    ? 'Using your custom Client ID saved locally in this browser.'
    : 'Ready out of the box! Using DriveAll\'s built-in Client ID (leave blank unless using your own).';
  dom.currentOriginCode.textContent = window.location.origin;
  dom.setupModal.classList.remove('hidden');
}

function closeSetupModal() {
  dom.setupModal.classList.add('hidden');
}

function getFreeBytes(acc) {
  const limit = Number(acc?.quota?.limit || 15 * 1024 * 1024 * 1024);
  const usage = Number(acc?.quota?.usage || 0);
  return Math.max(0, limit - usage);
}

function updateUploadScopeNote() {
  const acc = getAccountMap().get(dom.uploadAccountSelect.value);
  if (!acc) {
    dom.uploadScopeNote.textContent = '';
    return;
  }
  const freeText = formatBytes(getFreeBytes(acc));
  if (!hasUploadScope(acc)) {
    dom.uploadScopeNote.textContent = `${freeText} free — Google will ask once for upload permission when you tap Upload.`;
  } else {
    dom.uploadScopeNote.textContent = `${freeText} free • Ready to upload.`;
  }
}

function renderUploadFileList() {
  const files = state.uploadFiles;
  dom.uploadFileList.replaceChildren();
  dom.uploadFileList.classList.toggle('hidden', files.length === 0);
  dom.startUploadBtn.disabled = state.isUploading || files.length === 0 || !dom.uploadAccountSelect.value;

  if (!files.length) return;
  let totalBytes = 0;
  for (const f of files) {
    totalBytes += f.size;
    dom.uploadFileList.appendChild(
      el('div', { className: 'upload-file-item' }, [
        el('span', { className: 'upload-file-name' }, f.name),
        el('span', { style: { color: 'var(--text-muted)', flexShrink: 0 } }, formatBytes(f.size))
      ])
    );
  }
  dom.startUploadBtn.textContent = `Upload ${files.length} file${files.length === 1 ? '' : 's'} (${formatBytes(totalBytes)})`;
}

let uploadAccountSelectCtrl = null;

function openUploadModal() {
  const realAccounts = state.accounts.filter((a) => !a.isDemo);
  if (!realAccounts.length) {
    notify('Connect a Google Drive account first before uploading.');
    return;
  }

  dom.uploadAccountSelect.replaceChildren();
  // Sort by most free space first so the best account is easy to pick
  const sorted = [...realAccounts].sort((a, b) => getFreeBytes(b) - getFreeBytes(a));
  for (const acc of sorted) {
    const free = formatBytes(getFreeBytes(acc));
    dom.uploadAccountSelect.appendChild(
      el('option', { value: acc.id }, `${acc.email} (${free} free)`)
    );
  }

  if (
    state.selectedAccountId !== 'all' &&
    realAccounts.some((a) => a.id === state.selectedAccountId)
  ) {
    dom.uploadAccountSelect.value = state.selectedAccountId;
  }

  state.uploadFiles = [];
  dom.uploadFileInput.value = '';
  dom.uploadProgressWrap.classList.add('hidden');
  dom.startUploadBtn.textContent = 'Upload Files';
  uploadAccountSelectCtrl?.refresh();
  updateUploadScopeNote();
  renderUploadFileList();
  dom.uploadModal.classList.remove('hidden');
}

function closeUploadModal() {
  if (state.isUploading) return;
  dom.uploadModal.classList.add('hidden');
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  if (state.isUploading || !state.uploadFiles.length) return;

  const targetId = dom.uploadAccountSelect.value;
  let acc = getAccountMap().get(targetId);
  if (!acc || acc.isDemo) {
    notify('Please pick a connected Google Drive account.', 'error');
    return;
  }

  const totalBytes = state.uploadFiles.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > getFreeBytes(acc)) {
    notify(`Not enough free space on ${acc.email}. Pick another Drive with more space.`, 'error');
    return;
  }

  state.isUploading = true;
  dom.startUploadBtn.disabled = true;
  dom.cancelUploadBtn.disabled = true;
  dom.uploadProgressWrap.classList.remove('hidden');

  try {
    const clientId = getClientId();
    if (!hasUploadScope(acc) || !isTokenValid(acc)) {
      dom.uploadProgressText.textContent = `Requesting upload permission for ${acc.email}...`;
      acc = await ensureFreshToken(clientId, acc, {
        interactive: true,
        forceConsent: !hasUploadScope(acc)
      });
      await saveAccount(acc);
      state.accounts = await loadAccounts();
      if (!hasUploadScope(acc)) {
        throw new Error('Upload permission was not granted in the Google prompt.');
      }
    }

    const folderName = dom.uploadFolderInput.value.trim();
    const folderId = folderName ? await findOrCreateUploadFolder(acc, folderName) : '';
    const uploaded = [];

    for (let i = 0; i < state.uploadFiles.length; i++) {
      const file = state.uploadFiles[i];
      const prefix = `Uploading ${i + 1}/${state.uploadFiles.length}: ${file.name}`;
      dom.uploadProgressText.textContent = prefix;
      dom.uploadProgressPct.textContent = '0%';
      dom.uploadProgressFill.style.width = '0%';

      const item = await uploadFileToDrive({
        file,
        account: acc,
        folderId,
        onProgress: (loaded, total) => {
          const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          dom.uploadProgressPct.textContent = `${pct}%`;
          dom.uploadProgressFill.style.width = `${pct}%`;
        }
      });
      uploaded.push(item);
    }

    await upsertFiles(uploaded);
    const about = await fetchDriveAbout(acc.accessToken).catch(() => null);
    if (about?.storageQuota) {
      acc = {
        ...acc,
        quota: {
          usage: Number(about.storageQuota.usage || 0),
          usageInDrive: Number(about.storageQuota.usageInDrive || 0),
          limit: Number(about.storageQuota.limit || acc.quota?.limit || 15 * 1024 * 1024 * 1024)
        }
      };
      await saveAccount(acc);
    }

    await refreshDataFromDb();
    notify(`Uploaded ${uploaded.length} file${uploaded.length === 1 ? '' : 's'} to ${acc.email}!`, 'success');
    state.isUploading = false;
    closeUploadModal();

    // Google Drive generates HEIC/video thumbnails asynchronously a moment after upload
    const pendingThumbs = uploaded.filter((f) => !f.thumbnailLink && (f.category === 'photo' || f.category === 'video'));
    if (pendingThumbs.length > 0) {
      const targetAcc = acc;
      setTimeout(async () => {
        const refreshed = [];
        for (const item of pendingThumbs) {
          const thumb = await refreshFileThumbnail(item, targetAcc).catch(() => '');
          if (thumb) {
            item.thumbnailLink = thumb;
            refreshed.push(item);
          }
        }
        if (refreshed.length > 0) {
          await upsertFiles(refreshed);
          await refreshDataFromDb();
        }
      }, 3000);
    }
  } catch (err) {
    notify(err.message || 'Upload failed.', 'error');
  } finally {
    state.isUploading = false;
    dom.cancelUploadBtn.disabled = false;
    renderUploadFileList();
  }
}

function bindEvents() {
  // Navigation tabs (desktop + mobile bottom nav)
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeView = btn.dataset.view;
      state.renderLimit = PAGE_BATCH;
      render();
    });
  });

  // Search
  dom.searchInput.addEventListener('input', () => {
    state.searchQuery = dom.searchInput.value;
    state.renderLimit = PAGE_BATCH;
    dom.clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
    render();
  });

  dom.clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    dom.searchInput.value = '';
    dom.clearSearchBtn.classList.add('hidden');
    render();
  });

  // Filters
  dom.starredFilterBtn.addEventListener('click', () => {
    state.starredOnly = !state.starredOnly;
    state.renderLimit = PAGE_BATCH;
    render();
  });

  document.querySelectorAll('.density-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.density = btn.dataset.density;
      localStorage.setItem('driveall_density', state.density);
      render();
    });
  });

  dom.typeFilter.addEventListener('change', () => {
    state.typeFilter = dom.typeFilter.value;
    state.renderLimit = PAGE_BATCH;
    render();
  });

  dom.sortOrder.addEventListener('change', () => {
    state.sortOrder = dom.sortOrder.value;
    state.renderLimit = PAGE_BATCH;
    render();
  });

  // Topbar / Welcome actions
  dom.openUploadBtn.addEventListener('click', openUploadModal);
  dom.connectAccountBtn.addEventListener('click', handleConnectAccount);
  dom.welcomeConnectBtn.addEventListener('click', handleConnectAccount);
  dom.syncAllBtn.addEventListener('click', syncAllAccounts);
  dom.setupBtn.addEventListener('click', openSetupModal);
  dom.welcomeSetupBtn.addEventListener('click', openSetupModal);
  dom.mobileSetupBtn.addEventListener('click', openSetupModal);
  dom.tryDemoBtn.addEventListener('click', activateDemoMode);

  dom.themeToggleBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  // Setup Modal
  dom.closeSetupModalBtn.addEventListener('click', closeSetupModal);
  dom.setupModal.addEventListener('click', (e) => {
    if (e.target === dom.setupModal) closeSetupModal();
  });

  dom.clientIdForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = dom.clientIdInput.value.trim();
    if (val && !val.endsWith('.apps.googleusercontent.com')) {
      dom.clientIdStatus.textContent = 'Tip: Google Web Client IDs usually end with .apps.googleusercontent.com';
    } else {
      dom.clientIdStatus.textContent = val ? 'Saved! You can now click "+ Connect Drive".' : 'Client ID cleared.';
    }
    setClientId(val);
    notify(val ? 'Google Client ID saved.' : 'Client ID cleared.', 'success');
  });

  dom.copyOriginBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      notify('Copied origin URL!', 'success');
    } catch {
      notify(window.location.origin);
    }
  });

  dom.wipeAllDataBtn.addEventListener('click', async () => {
    for (const acc of state.accounts) {
      if (!acc.isDemo && acc.accessToken) revokeToken(acc.accessToken);
    }
    await clearAllData();
    dom.clientIdInput.value = '';
    await refreshDataFromDb();
    closeSetupModal();
    notify('All local data and cached files cleared.', 'success');
  });

  // Upload Modal
  dom.closeUploadModalBtn.addEventListener('click', closeUploadModal);
  dom.cancelUploadBtn.addEventListener('click', closeUploadModal);
  dom.uploadModal.addEventListener('click', (e) => {
    if (e.target === dom.uploadModal) closeUploadModal();
  });
  dom.uploadAccountSelect.addEventListener('change', updateUploadScopeNote);
  dom.uploadFileInput.addEventListener('change', () => {
    state.uploadFiles = Array.from(dom.uploadFileInput.files || []);
    renderUploadFileList();
  });
  dom.uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.uploadDropzone.classList.add('dragover');
  });
  dom.uploadDropzone.addEventListener('dragleave', () => {
    dom.uploadDropzone.classList.remove('dragover');
  });
  dom.uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.uploadDropzone.classList.remove('dragover');
    state.uploadFiles = Array.from(e.dataTransfer?.files || []);
    renderUploadFileList();
  });
  dom.uploadForm.addEventListener('submit', handleUploadSubmit);

  // Lightbox
  dom.lightboxZoomBtn.addEventListener('click', () => toggleLightboxZoom());
  dom.lightboxCloseBtn.addEventListener('click', closeLightbox);
  dom.lightboxCloseDesktopBtn?.addEventListener('click', closeLightbox);
  dom.lightboxPrevBtn.addEventListener('click', () => stepLightbox(-1));
  dom.lightboxNextBtn.addEventListener('click', () => stepLightbox(1));
  dom.lightboxDownloadBtn.addEventListener('click', () => {
    const file = state.lightboxItems[state.lightboxIndex];
    if (file) downloadFile(file);
  });

  document.addEventListener('keydown', (e) => {
    if (dom.lightbox.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
  });

  // Touch swipe in lightbox
  let touchStartX = 0;
  dom.lightbox.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0]?.screenX || 0;
  }, { passive: true });
  dom.lightbox.addEventListener('touchend', (e) => {
    const diff = (e.changedTouches[0]?.screenX || 0) - touchStartX;
    if (Math.abs(diff) > 55) {
      stepLightbox(diff > 0 ? -1 : 1);
    }
  }, { passive: true });

  // PWA Install Prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    dom.installPwaBtn.classList.remove('hidden');
  });

  dom.installPwaBtn.addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    dom.installPwaBtn.classList.add('hidden');
  });
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch {
      // Non-fatal if SW cannot register
    }
  }
}

async function init() {
  applyTheme(getTheme());
  enhanceGlassSelect(dom.typeFilter);
  enhanceGlassSelect(dom.sortOrder);
  uploadAccountSelectCtrl = enhanceGlassSelect(dom.uploadAccountSelect, { fullWidth: true });
  bindEvents();
  await registerServiceWorker();
  await refreshDataFromDb();
}

init();
