import { ACCOUNT_COLORS, categorizeMimeType } from './config.js';

function makeSvgPhoto(title, subtitle, c1, c2, sunColor = '#fbbf24') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <circle cx="620" cy="140" r="56" fill="${sunColor}" opacity="0.9"/>
    <path d="M0 450 L180 280 L340 400 L520 230 L800 440 L800 600 L0 600 Z" fill="#0f172a" opacity="0.35"/>
    <path d="M0 500 L240 330 L430 460 L640 310 L800 470 L800 600 L0 600 Z" fill="#0f172a" opacity="0.55"/>
    <text x="40" y="520" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="700">${title}</text>
    <text x="40" y="558" fill="#e2e8f0" font-family="sans-serif" font-size="22">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createDemoDataset() {
  const GB = 1024 * 1024 * 1024;
  const accounts = [
    {
      id: 'demo-acc-1',
      email: 'photos.backup1@gmail.com',
      name: 'Backup Drive 1 (2024)',
      picture: '',
      color: ACCOUNT_COLORS[0],
      accessToken: 'demo',
      expiresAt: Date.now() + 86_400_000,
      quota: { usage: 13.8 * GB, usageInDrive: 13.5 * GB, limit: 15 * GB },
      lastSyncedAt: Date.now(),
      isDemo: true
    },
    {
      id: 'demo-acc-2',
      email: 'travel.archive2@gmail.com',
      name: 'Travel & Trips Drive 2',
      picture: '',
      color: ACCOUNT_COLORS[1],
      accessToken: 'demo',
      expiresAt: Date.now() + 86_400_000,
      quota: { usage: 11.4 * GB, usageInDrive: 11.2 * GB, limit: 15 * GB },
      lastSyncedAt: Date.now(),
      isDemo: true
    },
    {
      id: 'demo-acc-3',
      email: 'family.media3@gmail.com',
      name: 'Family & Docs Drive 3',
      picture: '',
      color: ACCOUNT_COLORS[2],
      accessToken: 'demo',
      expiresAt: Date.now() + 86_400_000,
      quota: { usage: 8.9 * GB, usageInDrive: 8.5 * GB, limit: 15 * GB },
      lastSyncedAt: Date.now(),
      isDemo: true
    }
  ];

  const sampleItems = [
    ['demo-acc-1', 'Sunset_Goa_Beach.jpg', 'image/jpeg', 4_200_000, '2026-11-18T17:42:00Z', makeSvgPhoto('Goa Sunset', 'Backup Drive 1', '#f97316', '#7c2d12')],
    ['demo-acc-2', 'Himalaya_Sunrise_Ridge.jpg', 'image/jpeg', 5_840_000, '2026-11-12T06:15:00Z', makeSvgPhoto('Himalaya Sunrise', 'Travel Drive 2', '#2563eb', '#1e1b4b')],
    ['demo-acc-3', 'Diwali_Lights_Home.jpg', 'image/jpeg', 3_910_000, '2026-11-01T20:10:00Z', makeSvgPhoto('Diwali Evening', 'Family Drive 3', '#9333ea', '#312e81', '#fde047')],
    ['demo-acc-2', 'Kerala_Backwaters_Boat.jpg', 'image/jpeg', 4_750_000, '2026-10-21T16:30:00Z', makeSvgPhoto('Kerala Backwaters', 'Travel Drive 2', '#059669', '#064e3b')],
    ['demo-acc-1', 'Birthday_Cake_2026.jpg', 'image/jpeg', 3_120_000, '2026-10-08T19:05:00Z', makeSvgPhoto('Birthday Celebration', 'Backup Drive 1', '#db2777', '#500724')],
    ['demo-acc-3', 'Roadtrip_Highway_Clip.mp4', 'video/mp4', 84_500_000, '2026-09-24T11:20:00Z', makeSvgPhoto('Roadtrip Video Clip', '01:24 • Family Drive 3', '#0284c7', '#0f172a')],
    ['demo-acc-1', 'Munnar_Tea_Hills.jpg', 'image/jpeg', 6_100_000, '2026-09-14T08:40:00Z', makeSvgPhoto('Munnar Hills', 'Backup Drive 1', '#10b981', '#1e3a8a')],
    ['demo-acc-2', 'Jaipur_Palace_Evening.jpg', 'image/jpeg', 4_480_000, '2026-08-19T18:22:00Z', makeSvgPhoto('Jaipur Fort', 'Travel Drive 2', '#d97706', '#451a03')],
    ['demo-acc-3', 'Passport_and_Tickets_2026.pdf', 'application/pdf', 1_250_000, '2026-10-19T09:10:00Z', ''],
    ['demo-acc-1', 'College_Certificates_Scan.pdf', 'application/pdf', 3_420_000, '2026-07-04T14:00:00Z', ''],
    ['demo-acc-2', 'Trip_Expense_Tracker.xlsx', 'application/vnd.google-apps.spreadsheet', 420_000, '2026-10-25T21:15:00Z', ''],
    ['demo-acc-3', 'Wedding_Photos_Raw_Archive.zip', 'application/zip', 412_000_000, '2026-06-15T12:00:00Z', '']
  ];

  const files = sampleItems.map(([accountId, name, mimeType, sizeBytes, isoDate, dataUrl], idx) => ({
    uid: `${accountId}::demo-${idx}`,
    id: `demo-${idx}`,
    accountId,
    name,
    mimeType,
    category: categorizeMimeType(mimeType),
    sizeBytes,
    createdTime: isoDate,
    modifiedTime: isoDate,
    sortDate: Date.parse(isoDate),
    thumbnailLink: dataUrl,
    demoDataUrl: dataUrl,
    webViewLink: '',
    parents: [],
    starred: idx % 3 === 0,
    shared: false,
    imageMediaMetadata: mimeType.startsWith('image/') ? { width: 800, height: 600 } : null,
    videoMediaMetadata: mimeType.startsWith('video/') ? { width: 1920, height: 1080, durationMillis: 84000 } : null
  }));

  return { accounts, files };
}
