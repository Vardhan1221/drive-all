import { formatBytes, getDrivePreviewUrl } from './config.js';
import { isTokenValid } from './auth.js';

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    if (key === 'className') {
      node.className = val;
    } else if (key === 'style' && typeof val === 'object') {
      Object.assign(node.style, val);
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key in node && key !== 'list') {
      node[key] = val;
    } else {
      node.setAttribute(key, String(val));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function getCategoryIcon(category) {
  switch (category) {
    case 'photo': return '🖼️';
    case 'video': return '🎬';
    case 'document': return '📄';
    case 'audio': return '🎵';
    case 'folder': return '📁';
    default: return '📦';
  }
}

function formatShortDate(timestamp) {
  if (!timestamp) return 'Unknown date';
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatMonthYear(timestamp) {
  if (!timestamp) return 'Undated';
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long'
  });
}

function formatDuration(ms) {
  const totalSec = Math.floor(Number(ms || 0) / 1000);
  if (!totalSec) return 'Video';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function showToast(container, message, variant = 'info') {
  const toast = el('div', { className: `toast ${variant}` }, message);
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4200);
}

export function renderAccountsBar({
  accounts,
  selectedAccountId,
  storageTextEl,
  storageFillEl,
  pillsEl,
  onSelectAccount
}) {
  const totalUsage = accounts.reduce((sum, a) => sum + Number(a.quota?.usage || 0), 0);
  const totalLimit = accounts.reduce((sum, a) => sum + Number(a.quota?.limit || 0), 0);
  const pct = totalLimit > 0 ? Math.min(100, Math.round((totalUsage / totalLimit) * 100)) : 0;

  storageTextEl.textContent = `${formatBytes(totalUsage)} / ${formatBytes(totalLimit)}`;
  storageFillEl.style.width = `${pct}%`;

  pillsEl.replaceChildren();

  const allPill = el(
    'button',
    {
      type: 'button',
      className: `account-pill ${selectedAccountId === 'all' ? 'active' : ''}`,
      onClick: () => onSelectAccount('all')
    },
    [
      el('span', { className: 'account-dot', style: { background: 'linear-gradient(135deg,#3b82f6,#10b981)' } }),
      el('span', {}, `All Drives (${accounts.length})`)
    ]
  );
  pillsEl.appendChild(allPill);

  for (const acc of accounts) {
    const expired = !acc.isDemo && !isTokenValid(acc);
    const usedText = formatBytes(acc.quota?.usage || 0);
    const limitText = formatBytes(acc.quota?.limit || 0);
    const pill = el(
      'button',
      {
        type: 'button',
        className: `account-pill ${selectedAccountId === acc.id ? 'active' : ''} ${expired ? 'expired' : ''}`,
        title: `${acc.email} — ${usedText} / ${limitText}${expired ? ' (Session expired — click Sync or Reconnect)' : ''}`,
        onClick: () => onSelectAccount(acc.id)
      },
      [
        el('span', { className: 'account-dot', style: { backgroundColor: acc.color } }),
        el('span', {}, acc.email),
        el('span', { className: 'account-pill-sub' }, expired ? '• Reconnect' : `• ${usedText}`)
      ]
    );
    pillsEl.appendChild(pill);
  }
}

function createThumbImg(file, account, onThumbFallback) {
  const src = file.demoDataUrl || getDrivePreviewUrl(file.thumbnailLink, 480);
  if (!src) return null;

  const img = el('img', {
    src,
    alt: file.name,
    loading: 'lazy',
    referrerPolicy: 'no-referrer'
  });

  img.addEventListener('error', () => {
    if (typeof onThumbFallback === 'function' && !img.dataset.retried) {
      img.dataset.retried = '1';
      onThumbFallback(file, account, img);
    } else {
      img.replaceWith(
        el('div', { className: 'photo-fallback' }, [
          el('span', {}, getCategoryIcon(file.category)),
          el('span', {}, file.name)
        ])
      );
    }
  });

  return img;
}

export function renderPhotosView({
  container,
  items,
  accountMap,
  sortOrder,
  density = 'cozy',
  renderLimit,
  onOpenLightbox,
  onLoadMore,
  onThumbFallback
}) {
  container.replaceChildren();

  if (items.length === 0) {
    container.appendChild(
      el('div', { className: 'empty-state' }, [
        el('h3', {}, 'No photos or videos match your filters'),
        el('p', {}, 'Try clearing the search box, switching accounts, or clicking Sync.')
      ])
    );
    return;
  }

  const visible = items.slice(0, renderLimit);
  const groupByMonth = sortOrder === 'date-desc' || sortOrder === 'date-asc';
  const gridClass = `photo-grid density-${density}`;

  const makeTile = (file, indexInAll) => {
    const acc = accountMap.get(file.accountId);
    const thumb = createThumbImg(file, acc, onThumbFallback);

    return el(
      'button',
      {
        type: 'button',
        className: 'photo-tile',
        title: `${file.name} (${acc?.email || ''})`,
        onClick: () => onOpenLightbox(items, indexInAll)
      },
      [
        thumb ||
          el('div', { className: 'photo-fallback' }, [
            el('span', { style: { fontSize: '1.6rem' } }, getCategoryIcon(file.category)),
            el('span', { className: 'photo-name' }, file.name)
          ]),
        acc
          ? el('span', {
              className: 'account-badge-dot',
              style: { backgroundColor: acc.color },
              title: acc.email
            })
          : null,
        file.category === 'video'
          ? el('span', { className: 'video-badge' }, `▶ ${formatDuration(file.videoMediaMetadata?.durationMillis)}`)
          : null,
        el('div', { className: 'photo-overlay' }, [
          el('span', { className: 'photo-name' }, file.name)
        ])
      ]
    );
  };

  if (!groupByMonth) {
    const grid = el('div', { className: gridClass });
    visible.forEach((file, idx) => grid.appendChild(makeTile(file, idx)));
    container.appendChild(grid);
  } else {
    let currentLabel = '';
    let currentGrid = null;
    let currentCountEl = null;
    let groupCount = 0;

    visible.forEach((file, idx) => {
      const label = formatMonthYear(file.sortDate);
      if (label !== currentLabel) {
        currentLabel = label;
        groupCount = 0;
        currentCountEl = el('span', { className: 'timeline-count' }, '');
        currentGrid = el('div', { className: gridClass });
        const section = el('section', { className: 'timeline-group' }, [
          el('h2', { className: 'timeline-heading' }, [
            el('span', {}, label),
            currentCountEl
          ]),
          currentGrid
        ]);
        container.appendChild(section);
      }
      currentGrid.appendChild(makeTile(file, idx));
      groupCount += 1;
      currentCountEl.textContent = `${groupCount} item${groupCount === 1 ? '' : 's'}`;
    });
  }

  if (items.length > renderLimit) {
    container.appendChild(
      el('div', { className: 'load-more-wrap' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: onLoadMore
          },
          `Load more (${items.length - renderLimit} remaining)`
        )
      ])
    );
  }
}

export function renderFilesView({
  container,
  items,
  accountMap,
  renderLimit,
  onOpenFile,
  onDownloadFile,
  onLoadMore,
  onThumbFallback
}) {
  container.replaceChildren();

  if (items.length === 0) {
    container.appendChild(
      el('div', { className: 'empty-state' }, [
        el('h3', {}, 'No files found'),
        el('p', {}, 'Try changing the file type filter or search query.')
      ])
    );
    return;
  }

  const totalSize = items.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
  container.appendChild(
    el('div', { className: 'files-summary-bar' }, [
      el('span', {}, `Showing ${Math.min(renderLimit, items.length)} of ${items.length} files`),
      el('span', {}, `Combined size: ${formatBytes(totalSize)}`)
    ])
  );

  const list = el('div', { className: 'files-list' });
  const visible = items.slice(0, renderLimit);

  visible.forEach((file, idx) => {
    const acc = accountMap.get(file.accountId);
    const thumb =
      file.category === 'photo' || file.category === 'video'
        ? createThumbImg(file, acc, onThumbFallback)
        : null;

    const row = el('div', { className: 'file-row' }, [
      el('div', { className: 'file-thumb-box' }, thumb || getCategoryIcon(file.category)),
      el(
        'div',
        {
          className: 'file-info',
          onClick: () => onOpenFile(items, idx)
        },
        [
          el('div', { className: 'file-name' }, file.name),
          el('div', { className: 'file-meta' }, [
            acc
              ? el('span', { className: 'file-account-tag' }, [
                  el('span', { className: 'account-dot', style: { backgroundColor: acc.color } }),
                  el('span', {}, acc.email)
                ])
              : null,
            el('span', {}, formatShortDate(file.sortDate)),
            file.sizeBytes ? el('span', {}, formatBytes(file.sizeBytes)) : null
          ])
        ]
      ),
      el('div', { className: 'file-actions' }, [
        file.category !== 'folder'
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => onOpenFile(items, idx)
              },
              'View'
            )
          : null,
        file.category !== 'folder'
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => onDownloadFile(file)
              },
              'Download'
            )
          : null,
        file.webViewLink
          ? el(
              'a',
              {
                className: 'btn btn-ghost btn-sm',
                href: file.webViewLink,
                target: '_blank',
                rel: 'noopener noreferrer'
              },
              'Drive ↗'
            )
          : null
      ])
    ]);

    list.appendChild(row);
  });

  container.appendChild(list);

  if (items.length > renderLimit) {
    container.appendChild(
      el('div', { className: 'load-more-wrap' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: onLoadMore
          },
          `Load more (${items.length - renderLimit} remaining)`
        )
      ])
    );
  }
}

export function renderAccountsView({
  container,
  accounts,
  allFiles,
  onConnectNew,
  onSyncAccount,
  onReconnectAccount,
  onDisconnectAccount,
  onFilterAccount
}) {
  container.replaceChildren();
  const grid = el('div', { className: 'accounts-grid' });

  for (const acc of accounts) {
    const accFiles = allFiles.filter((f) => f.accountId === acc.id);
    const photosCount = accFiles.filter((f) => f.category === 'photo').length;
    const videosCount = accFiles.filter((f) => f.category === 'video').length;
    const usage = Number(acc.quota?.usage || 0);
    const limit = Number(acc.quota?.limit || 15 * 1024 * 1024 * 1024);
    const pct = limit > 0 ? Math.min(100, Math.round((usage / limit) * 100)) : 0;
    const valid = acc.isDemo || isTokenValid(acc);

    const avatar = acc.picture
      ? el('img', {
          className: 'account-avatar',
          src: acc.picture,
          alt: acc.name || acc.email,
          referrerPolicy: 'no-referrer'
        })
      : el(
          'div',
          {
            className: 'account-avatar',
            style: { backgroundColor: acc.color, color: '#fff' }
          },
          (acc.email || '?')[0].toUpperCase()
        );

    const card = el('article', { className: 'account-card' }, [
      el('div', { className: 'account-card-head' }, [
        avatar,
        el('div', { style: { minWidth: 0, flex: 1 } }, [
          el('div', { className: 'account-card-title' }, acc.name || acc.email),
          el('div', { className: 'account-card-email' }, acc.email)
        ]),
        el('span', { className: 'account-dot', style: { backgroundColor: acc.color } })
      ]),
      el('div', {}, [
        el('div', { className: 'storage-summary-top' }, [
          el('span', { className: 'storage-title' }, acc.isDemo ? 'Demo Space' : valid ? 'Session Active' : 'Session Expired'),
          el('span', { className: 'storage-numbers' }, `${formatBytes(usage)} / ${formatBytes(limit)} (${pct}%)`)
        ]),
        el('div', { className: 'storage-track' }, [
          el('div', { className: 'storage-fill', style: { width: `${pct}%`, background: acc.color } })
        ])
      ]),
      el('div', { className: 'account-stats' }, [
        el('div', {}, [el('strong', {}, String(photosCount)), el('span', {}, 'Photos')]),
        el('div', {}, [el('strong', {}, String(videosCount)), el('span', {}, 'Videos')]),
        el('div', {}, [el('strong', {}, String(accFiles.length)), el('span', {}, 'Total Files')])
      ]),
      el('div', { className: 'account-card-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => onFilterAccount(acc.id)
          },
          'View Files'
        ),
        !acc.isDemo && valid
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                onClick: () => onSyncAccount(acc)
              },
              'Sync Now'
            )
          : null,
        !acc.isDemo && !valid
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-accent btn-sm',
                onClick: () => onReconnectAccount(acc)
              },
              'Reconnect'
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            onClick: () => onDisconnectAccount(acc)
          },
          'Disconnect'
        )
      ])
    ]);

    grid.appendChild(card);
  }

  const addCard = el(
    'article',
    {
      className: 'account-card',
      style: { justifyContent: 'center', alignItems: 'center', textAlign: 'center', minHeight: '210px' }
    },
    [
      el('h3', { style: { margin: '0 0 6px' } }, 'Add Another 15 GB Drive'),
      el('p', { style: { margin: '0 0 14px', color: 'var(--text-muted)', fontSize: '0.85rem' } },
        'Connect as many personal Google accounts as you want — all indexed privately on your device.'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          onClick: onConnectNew
        },
        '+ Connect Google Account'
      )
    ]
  );

  grid.appendChild(addCard);
  container.appendChild(grid);
}

/**
 * Enhances a native <select> with a frosted-glass trigger button and popover menu
 * while keeping the native select value and change events synced.
 */
export function enhanceGlassSelect(selectEl, { fullWidth = false } = {}) {
  if (!selectEl) return { refresh() {} };

  const wrapper = el('div', {
    className: `glass-select${fullWidth ? ' glass-select-full' : ''}`
  });
  selectEl.parentNode.insertBefore(wrapper, selectEl);
  selectEl.classList.add('sr-only');
  selectEl.tabIndex = -1;
  wrapper.appendChild(selectEl);

  const labelSpan = el('span', { className: 'glass-select-label' }, '');
  const arrowSpan = el('span', { className: 'glass-select-arrow', 'aria-hidden': 'true' }, '▾');
  const trigger = el(
    'button',
    {
      type: 'button',
      className: 'glass-select-trigger',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false'
    },
    [labelSpan, arrowSpan]
  );

  const menu = el('div', { className: 'glass-select-menu hidden', role: 'listbox' });
  wrapper.appendChild(trigger);
  wrapper.appendChild(menu);

  function closeAllOthers() {
    document.querySelectorAll('.glass-select.open').forEach((node) => {
      if (node !== wrapper) {
        node.classList.remove('open');
        node.querySelector('.glass-select-menu')?.classList.add('hidden');
        node.querySelector('.glass-select-trigger')?.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function closeMenu() {
    wrapper.classList.remove('open');
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
  }

  function refresh() {
    const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
    labelSpan.textContent = selectedOpt ? selectedOpt.textContent : '';
    menu.replaceChildren();

    Array.from(selectEl.options).forEach((opt) => {
      const isSelected = opt.value === selectEl.value;
      const itemBtn = el(
        'button',
        {
          type: 'button',
          className: `glass-select-option${isSelected ? ' active' : ''}`,
          role: 'option',
          'aria-selected': String(isSelected),
          onClick: () => {
            if (selectEl.value !== opt.value) {
              selectEl.value = opt.value;
              selectEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
            refresh();
            closeMenu();
          }
        },
        [
          el('span', { className: 'glass-select-option-text' }, opt.textContent),
          isSelected ? el('span', { className: 'glass-select-check', 'aria-hidden': 'true' }, '✓') : null
        ]
      );
      menu.appendChild(itemBtn);
    });
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = wrapper.classList.contains('open');
    closeAllOthers();
    if (isOpen) {
      closeMenu();
    } else {
      refresh();
      wrapper.classList.add('open');
      menu.classList.remove('hidden');
      // Auto-align menu so it never overflows left or right edge on mobile screens
      menu.style.left = '';
      menu.style.right = '';
      const rect = trigger.getBoundingClientRect();
      if (rect.left < window.innerWidth / 2) {
        menu.style.left = '0';
        menu.style.right = 'auto';
      } else {
        menu.style.right = '0';
        menu.style.left = 'auto';
      }
      trigger.setAttribute('aria-expanded', 'true');
    }
  });

  document.addEventListener('click', (e) => {
    if (!wrapper.contains(e.target)) closeMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });

  selectEl.addEventListener('change', refresh);
  refresh();

  return { refresh, close: closeMenu };
}
