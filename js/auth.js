import { ACCOUNT_COLORS, DRIVE_SCOPES, UPLOAD_SCOPE } from './config.js';

function waitForGsi(timeoutMs = 8000) {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve(window.google.accounts.oauth2);
  }
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(timer);
        resolve(window.google.accounts.oauth2);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Google Sign-In library failed to load. Check your internet connection or ad-blocker.'));
      }
    }, 100);
  });
}

function requestAccessToken({ clientId, prompt = 'select_account', loginHint = '' }) {
  return waitForGsi().then(
    (oauth2) =>
      new Promise((resolve, reject) => {
        let settled = false;
        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPES,
          callback: (resp) => {
            if (settled) return;
            settled = true;
            if (resp?.error) {
              reject(new Error(resp.error_description || resp.error));
              return;
            }
            if (!resp?.access_token) {
              reject(new Error('No access token returned by Google.'));
              return;
            }
            resolve({
              accessToken: resp.access_token,
              scopes: resp.scope || DRIVE_SCOPES,
              expiresAt: Date.now() + Math.max(Number(resp.expires_in || 3600) - 60, 60) * 1000
            });
          },
          error_callback: (err) => {
            if (settled) return;
            settled = true;
            reject(new Error(err?.message || err?.type || 'Google authorization popup was cancelled or blocked.'));
          }
        });

        const opts = { prompt };
        if (loginHint) opts.login_hint = loginHint;
        client.requestAccessToken(opts);
      })
  );
}

async function safeApiFetch(url, accessToken, label) {
  try {
    return await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
  } catch (err) {
    throw new Error(`${label} network error (${err?.message || 'Failed to fetch'}). If using an embedded browser pane, try opening http://localhost:8080 in Chrome/Edge.`);
  }
}

async function fetchUserProfile(accessToken) {
  const res = await safeApiFetch(
    'https://www.googleapis.com/oauth2/v3/userinfo',
    accessToken,
    'Google profile lookup'
  );
  if (!res.ok) {
    throw new Error(`Failed to load Google profile (${res.status}).`);
  }
  return res.json();
}

export async function fetchDriveAbout(accessToken) {
  const res = await safeApiFetch(
    'https://www.googleapis.com/drive/v3/about?fields=user,storageQuota',
    accessToken,
    'Google Drive quota check'
  );
  if (!res.ok) {
    if (res.status === 401) throw new Error('Token expired');
    const detail = await res.text().catch(() => '');
    throw new Error(`Failed to fetch Drive storage quota (${res.status}): ${detail.slice(0, 120)}`);
  }
  return res.json();
}

export function isTokenValid(account) {
  return Boolean(account?.accessToken && Number(account.expiresAt || 0) > Date.now() + 30_000);
}

export function hasUploadScope(account) {
  return Boolean(account?.scopes && account.scopes.includes(UPLOAD_SCOPE));
}

export async function connectGoogleAccount(clientId, existingAccounts = [], loginHint = '') {
  if (!clientId) {
    throw new Error('Please add your Google OAuth Client ID in Setup first.');
  }

  const tokenData = await requestAccessToken({ clientId, prompt: 'select_account', loginHint });
  const about = await fetchDriveAbout(tokenData.accessToken);
  const profile = await fetchUserProfile(tokenData.accessToken).catch(() => ({}));

  const email = profile.email || about?.user?.emailAddress || 'unknown@gmail.com';
  const id = profile.sub || about?.user?.permissionId || email;
  const existing = existingAccounts.find((a) => a.id === id || a.email === email);
  const color = existing?.color || ACCOUNT_COLORS[existingAccounts.length % ACCOUNT_COLORS.length];

  return {
    id,
    email,
    name: profile.name || about?.user?.displayName || email,
    picture: profile.picture || about?.user?.photoLink || '',
    color,
    accessToken: tokenData.accessToken,
    scopes: tokenData.scopes || DRIVE_SCOPES,
    expiresAt: tokenData.expiresAt,
    quota: {
      usage: Number(about?.storageQuota?.usage || 0),
      usageInDrive: Number(about?.storageQuota?.usageInDrive || 0),
      limit: Number(about?.storageQuota?.limit || 15 * 1024 * 1024 * 1024)
    },
    lastSyncedAt: existing?.lastSyncedAt || 0,
    isDemo: false
  };
}

export async function ensureFreshToken(clientId, account, { interactive = true, forceConsent = false } = {}) {
  if (account?.isDemo) return account;
  if (!forceConsent && isTokenValid(account)) return account;

  if (!clientId) {
    throw new Error('Missing Google OAuth Client ID.');
  }

  // Try silent refresh first if not forcing interaction
  const tokenData = await requestAccessToken({
    clientId,
    prompt: forceConsent ? 'consent' : interactive ? 'select_account' : '',
    loginHint: account.email
  });
  const about = await fetchDriveAbout(tokenData.accessToken);
  return {
    ...account,
    accessToken: tokenData.accessToken,
    scopes: tokenData.scopes || account.scopes || DRIVE_SCOPES,
    expiresAt: tokenData.expiresAt,
    quota: {
      usage: Number(about?.storageQuota?.usage || account.quota?.usage || 0),
      usageInDrive: Number(about?.storageQuota?.usageInDrive || account.quota?.usageInDrive || 0),
      limit: Number(about?.storageQuota?.limit || account.quota?.limit || 15 * 1024 * 1024 * 1024)
    }
  };
}

export function revokeToken(accessToken) {
  if (!accessToken || !window.google?.accounts?.oauth2?.revoke) return;
  try {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  } catch {
    // Ignore revoke errors on already-expired tokens
  }
}
