# DriveAll — All Your Google Drives in One Place

DriveAll is a **100% free, zero-server, installable Progressive Web App (PWA)** that lets you connect multiple 15 GB Google Drive accounts and view all your **photos, videos, and files** in one unified gallery.

## Why PWA Instead of a Traditional Server or Standalone APK?

- **Zero Server = Maximum Privacy**: Your browser communicates directly with Google Drive API over HTTPS. No backend server ever sees your OAuth tokens, photo list, or files.
- **Read-Only Security**: Requests only `drive.readonly` permission — the app cannot delete, rename, or alter any file in your drives.
- **Installs Like an App on Android, iPhone & Desktop**:
  - On **Android (Chrome)**: Open your hosted URL and tap **Install App** (Android builds a native-style WebAPK on your home screen with no browser bar).
  - On **iPhone (Safari)**: Tap **Share → Add to Home Screen**.
  - On **PC (Chrome/Edge)**: Click the install icon in the address bar.
- **100% Free Forever**: Host static files free on GitHub Pages, Cloudflare Pages, or Netlify.

---

## Quick Start (Test on Your PC Right Now)

Run a local web server in this folder using Python (no Node.js required):

```powershell
python -m http.server 8080
```

Then open `http://localhost:8080` in Chrome or Edge. You can click **Try Demo Mode** immediately to explore the UI!

---

## Free Hosting & Mobile Setup (5 Minutes)

1. **Host the app for free**:
   - Push this folder to a free **GitHub repository** and enable **GitHub Pages** (`https://<your-username>.github.io/<repo-name>/`), **or** deploy to **Cloudflare Pages** / **Netlify** (which also support private repos for free).
2. **Create your free Google Cloud OAuth Client ID** (no credit card needed):
   - Go to [Google Cloud Console](https://console.cloud.google.com/) → create a project (e.g., `DriveAll`).
   - Enable **Google Drive API** under **APIs & Services → Library**.
   - Open **Google Auth Platform / OAuth consent screen**:
     - Select **External** and leave the app in **Testing** mode (completely free, no verification needed).
     - Under **Test users**, add all of your Gmail addresses (up to 100 accounts).
     - Add scopes: `https://www.googleapis.com/auth/drive.readonly`, `userinfo.email`, `userinfo.profile`.
   - Under **Clients → Create Client → Web application**:
     - Add your **Authorized JavaScript origins**:
       - `http://localhost:8080` (for PC testing)
       - `https://<your-username>.github.io` (for your mobile PWA URL — origin only, no trailing path!)
   - Copy the **Client ID** (`...apps.googleusercontent.com`), click **? (Setup)** inside DriveAll, paste it, and save.
3. **Connect all your Google Drives**:
   - Click **+ Connect Drive** and sign into each of your 15 GB Google accounts one by one.
   - Note: Browser OAuth access tokens expire after ~1 hour for security. Your file index stays cached locally in IndexedDB, and clicking **Reconnect** (or **Sync**) refreshes an account in one tap.

## Optional: Want a Sideloadable `.apk` File Too?

Once your PWA is hosted on an `https://` URL (e.g., GitHub Pages or Cloudflare Pages), you can generate a signed Android `.apk` wrapping your PWA for free using [PWABuilder](https://www.pwabuilder.com/) without installing Android Studio.
