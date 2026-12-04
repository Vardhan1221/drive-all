import { categorizeMimeType, FOLDER_MIME, parseDriveDate } from './config.js';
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

const SINGLE_FILE_FIELDS =
  'id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,webViewLink,iconLink,parents,starred,shared,imageMediaMetadata(time,width,height,cameraMake,cameraModel),videoMediaMetadata(width,height,durationMillis)';

export async function findOrCreateUploadFolder(account, folderName) {
  const cleaned = (folderName || '').trim();
  if (!cleaned) return '';

  const escaped = cleaned.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `name = '${escaped}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const searchParams = new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '1' });

  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${account.accessToken}` }
  });
  if (searchRes.status === 401) throw new TokenExpiredError(account.email);
  if (searchRes.ok) {
    const found = await searchRes.json();
    if (found?.files?.[0]?.id) return found.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${account.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ name: cleaned, mimeType: FOLDER_MIME })
  });
  if (createRes.status === 401) throw new TokenExpiredError(account.email);
  if (!createRes.ok) return '';
  const created = await createRes.json().catch(() => null);
  return created?.id || '';
}

function uploadMultipartXhr(file, metadata, accessToken, onProgress) {
  return new Promise((resolve, reject) => {
    const boundary = `driveall_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const mimeType = file.type || 'application/octet-stream';
    const metaPart =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`;
    const endPart = `\r\n--${boundary}--`;
    const body = new Blob([metaPart, file, endPart]);

    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${encodeURIComponent(SINGLE_FILE_FIELDS)}`
    );
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', `multipart/related; boundary=${boundary}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(e.loaded, e.total);
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid response from Google Drive upload.'));
        }
      } else {
        reject(new Error(`Upload failed (${xhr.status}): ${(xhr.responseText || '').slice(0, 140)}`));
      }
    };
    xhr.send(body);
  });
}

function uploadResumableXhr(file, metadata, accessToken, onProgress) {
  return new Promise((resolve, reject) => {
    const mimeType = file.type || 'application/octet-stream';
    const initXhr = new XMLHttpRequest();
    initXhr.open(
      'POST',
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${encodeURIComponent(SINGLE_FILE_FIELDS)}`
    );
    initXhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    initXhr.setRequestHeader('Content-Type', 'application/json; charset=UTF-8');
    initXhr.setRequestHeader('X-Upload-Content-Type', mimeType);
    initXhr.setRequestHeader('X-Upload-Content-Length', String(file.size));

    initXhr.onerror = () => reject(new Error('Network error starting resumable upload.'));
    initXhr.onload = () => {
      if (initXhr.status < 200 || initXhr.status >= 300) {
        reject(new Error(`Upload init failed (${initXhr.status}): ${(initXhr.responseText || '').slice(0, 140)}`));
        return;
      }
      const sessionUri = initXhr.getResponseHeader('Location');
      if (!sessionUri) {
        reject(new Error('Google Drive did not return a resumable upload URL.'));
        return;
      }

      const putXhr = new XMLHttpRequest();
      putXhr.open('PUT', sessionUri);
      putXhr.setRequestHeader('Content-Type', mimeType);
      putXhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(e.loaded, e.total);
        }
      };
      putXhr.onerror = () => reject(new Error('Network error uploading file data.'));
      putXhr.onload = () => {
        if (putXhr.status >= 200 && putXhr.status < 300) {
          try {
            resolve(JSON.parse(putXhr.responseText));
          } catch {
            reject(new Error('Invalid response from Google Drive upload.'));
          }
        } else {
          reject(new Error(`Upload failed (${putXhr.status}): ${(putXhr.responseText || '').slice(0, 140)}`));
        }
      };
      putXhr.send(file);
    };
    initXhr.send(JSON.stringify(metadata));
  });
}

export async function uploadFileToDrive({ file, account, folderId = '', onProgress }) {
  if (!account || account.isDemo) {
    throw new Error('Connect a real Google Drive account to upload files.');
  }
  if (!isTokenValid(account)) {
    throw new TokenExpiredError(account.email);
  }

  const metadata = {
    name: file.name,
    mimeType: file.type || 'application/octet-stream'
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const created =
    file.size <= 4 * 1024 * 1024
      ? await uploadMultipartXhr(file, metadata, account.accessToken, onProgress)
      : await uploadResumableXhr(file, metadata, account.accessToken, onProgress);

  return normalizeDriveFile(created, account.id);
}
