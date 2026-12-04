import { categorizeMimeType, parseDriveDate } from './config.js';
import { fetchDriveAbout, isTokenValid } from './auth.js';

export class TokenExpiredError extends Error {
  constructor(accountEmail) {
    super(`Session expired for ${accountEmail}. Click Reconnect to refresh.`);
    this.name = 'TokenExpiredError';
  }
}

const DRIVE_FIELDS = [
  'nextPageToken',
  'files(id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,webViewLink,iconLink,parents,starred,shared,imageMediaMetadata(time,width,height,cameraMake,cameraModel),videoMediaMetadata(width,height,durationMillis))'
].join(',');

export function normalizeDriveFile(file, accountId) {
  return {
    uid: `${accountId}::${file.id}`,
    id: file.id,
    accountId,
    name: file.name || 'Untitled',
    mimeType: file.mimeType || 'application/octet-stream',
    category: categorizeMimeType(file.mimeType, file.name),
    sizeBytes: Number(file.size || 0),
    createdTime: file.createdTime || '',
    modifiedTime: file.modifiedTime || '',
    sortDate: parseDriveDate(file),
    thumbnailLink: file.thumbnailLink || '',
    webViewLink: file.webViewLink || '',
    iconLink: file.iconLink || '',
    parents: file.parents || [],
    starred: Boolean(file.starred),
    shared: Boolean(file.shared),
    imageMediaMetadata: file.imageMediaMetadata || null,
    videoMediaMetadata: file.videoMediaMetadata || null
  };
}

export async function syncAccountFiles(account, { maxPages = 20, onProgress } = {}) {
  if (account.isDemo) {
    return { account, files: null };
  }
  if (!isTokenValid(account)) {
    throw new TokenExpiredError(account.email);
  }

  const allFiles = [];
  let pageToken = '';
  let pageCount = 0;

  // Refresh storage quota alongside listing
  const aboutPromise = fetchDriveAbout(account.accessToken).catch(() => null);

  do {
    const params = new URLSearchParams({
      q: 'trashed = false',
      pageSize: '500',
      orderBy: 'modifiedTime desc',
      spaces: 'drive',
      fields: DRIVE_FIELDS
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    let res;
    try {
      res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${account.accessToken}`
        }
      });
    } catch (err) {
      throw new Error(`Drive file sync network error for ${account.email} (${err?.message || 'Failed to fetch'}).`);
    }

    if (res.status === 401) {
      throw new TokenExpiredError(account.email);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Drive API error (${res.status}) for ${account.email}: ${errText.slice(0, 140)}`);
    }

    const data = await res.json();
    const batch = (data.files || []).map((f) => normalizeDriveFile(f, account.id));
    allFiles.push(...batch);
    pageToken = data.nextPageToken || '';
    pageCount += 1;

    if (onProgress) {
      onProgress(allFiles.length, pageCount, Boolean(pageToken));
    }
  } while (pageToken && pageCount < maxPages);

  const about = await aboutPromise;
  const updatedAccount = {
    ...account,
    lastSyncedAt: Date.now(),
    quota: about?.storageQuota
      ? {
          usage: Number(about.storageQuota.usage || 0),
          usageInDrive: Number(about.storageQuota.usageInDrive || 0),
          limit: Number(about.storageQuota.limit || 15 * 1024 * 1024 * 1024)
        }
      : account.quota
  };

  return {
    account: updatedAccount,
    files: allFiles
  };
}

const GOOGLE_EXPORT_MAP = {
  'application/vnd.google-apps.document': {
    mime: 'application/pdf',
    ext: '.pdf'
  },
  'application/vnd.google-apps.spreadsheet': {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: '.xlsx'
  },
  'application/vnd.google-apps.presentation': {
    mime: 'application/pdf',
    ext: '.pdf'
  },
  'application/vnd.google-apps.drawing': {
    mime: 'image/png',
    ext: '.png'
  }
};

export async function fetchDriveFileBlob(file, account) {
  if (file.demoDataUrl) {
    const res = await fetch(file.demoDataUrl);
    return { blob: await res.blob(), filename: file.name };
  }

  if (!isTokenValid(account)) {
    throw new TokenExpiredError(account.email);
  }

  const exportSpec = GOOGLE_EXPORT_MAP[file.mimeType];
  let url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  let filename = file.name;

  if (exportSpec) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(exportSpec.mime)}`;
    if (!filename.toLowerCase().endsWith(exportSpec.ext)) {
      filename += exportSpec.ext;
    }
  }

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${account.accessToken}`
    }
  });

  if (res.status === 401) {
    throw new TokenExpiredError(account.email);
  }
  if (!res.ok) {
    throw new Error(`Could not load file (${res.status}).`);
  }

  return {
    blob: await res.blob(),
    filename
  };
}

export async function refreshFileThumbnail(file, account) {
  if (!account || account.isDemo || !isTokenValid(account)) {
    return '';
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?fields=thumbnailLink`,
    {
      headers: {
        Authorization: `Bearer ${account.accessToken}`
      }
    }
  );
  if (!res.ok) return '';
  const data = await res.json().catch(() => null);
  return data?.thumbnailLink || '';
}
