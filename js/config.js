export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile'
].join(' ');

export const STORAGE_KEYS = {
  CLIENT_ID: 'driveall_google_client_id',
  THEME: 'driveall_theme',
  DEMO_MODE: 'driveall_demo_mode'
};

export const ACCOUNT_COLORS = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#f97316', // Orange
  '#84cc16'  // Lime
];

export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export function categorizeMimeType(mimeType = '') {
  if (mimeType === FOLDER_MIME) return 'folder';
  if (mimeType.startsWith('image/')) return 'photo';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (
    mimeType.startsWith('application/vnd.google-apps.') ||
    mimeType.includes('pdf') ||
    mimeType.includes('document') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('presentation') ||
    mimeType.startsWith('text/')
  ) {
    return 'document';
  }
  return 'archive';
}

export function formatBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  const value = num / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(1) : value.toFixed(2)} ${units[idx]}`;
}

/**
 * Parse Google Drive EXIF time ("YYYY:MM:DD HH:MM:SS") or ISO timestamp.
 */
export function parseDriveDate(file) {
  const exif = file?.imageMediaMetadata?.time;
  if (typeof exif === 'string' && /^\d{4}:\d{2}:\d{2}\s+\d{2}:\d{2}:\d{2}/.test(exif)) {
    const normalized = exif.replace(/^(\d{4}):(\d{2}):(\d{2})\s+/, '$1-$2-$3T');
    const parsed = Date.parse(normalized);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const fallback = Date.parse(file?.modifiedTime || file?.createdTime || '');
  return Number.isNaN(fallback) ? 0 : fallback;
}
