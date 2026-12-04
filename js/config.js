export const DEFAULT_CLIENT_ID =
  '794092332466-4p2cou4a4ped4a3bvd4chu0ipsdmp73g.apps.googleusercontent.com';

export const UPLOAD_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  UPLOAD_SCOPE,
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

const PHOTO_EXT_RE = /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|tiff?|dng|cr2|nef|arw|raf|orf|sr2|svg)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|m4v|mkv|webm|avi|3gp)$/i;
const NATIVE_IMG_EXT_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg|ico)$/i;
const NON_NATIVE_IMG_MIME_RE = /heic|heif|tiff|dng|raw|cr2|nef|arw|photoshop|psd/i;

export function categorizeMimeType(mimeType = '', fileName = '') {
  if (mimeType === FOLDER_MIME) return 'folder';
  if (mimeType.startsWith('image/') || PHOTO_EXT_RE.test(fileName)) return 'photo';
  if (mimeType.startsWith('video/') || VIDEO_EXT_RE.test(fileName)) return 'video';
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

/**
 * Returns true only for formats browsers natively decode in <img> (JPEG, PNG, WebP, GIF, AVIF, etc.).
 * HEIC/HEIF/TIFF/RAW should use Google Drive's server-converted preview URL instead of raw alt=media blobs.
 */
export function isBrowserNativeImage(mimeType = '', fileName = '') {
  if (NON_NATIVE_IMG_MIME_RE.test(mimeType)) return false;
  if (/\.(heic|heif|tiff?|dng|cr2|nef|arw|raf|orf|sr2|psd)$/i.test(fileName)) return false;
  if (mimeType.startsWith('image/')) return true;
  return NATIVE_IMG_EXT_RE.test(fileName);
}

const EXT_MIME_MAP = {
  heic: 'image/heic',
  heif: 'image/heif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  dng: 'image/x-adobe-dng',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  webm: 'video/webm',
  pdf: 'application/pdf'
};

export function inferMimeType(file) {
  if (file?.type) return file.type;
  const ext = (file?.name || '').split('.').pop()?.toLowerCase() || '';
  return EXT_MIME_MAP[ext] || 'application/octet-stream';
}

/**
 * Upgrades Google Drive's thumbnailLink (=s220) to a sharper size (e.g. =s480 or =s2048).
 */
export function getDrivePreviewUrl(thumbnailLink = '', size = 480) {
  if (!thumbnailLink) return '';
  if (thumbnailLink.startsWith('data:') || thumbnailLink.startsWith('blob:')) {
    return thumbnailLink;
  }
  if (/=s\d+([^&]*)$/.test(thumbnailLink)) {
    return thumbnailLink.replace(/=s\d+([^&]*)$/, `=s${size}$1`);
  }
  if (/=[wh]\d+/.test(thumbnailLink)) {
    return thumbnailLink.replace(/=[wh]\d+[^&]*$/, `=s${size}`);
  }
  return thumbnailLink;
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
