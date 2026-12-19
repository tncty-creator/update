# TENACITY Hostel (TNCTY) — Rental Management & Double-Entry Accounting

Production React 19 + TypeScript + Vite 8 + Tailwind CSS v4 application for **TENACITY Hostel** with:
- **Reconciled Double-Entry Ledger** (`Total Debits === Total Credits`, append-only reversals, isolated damages, pending payment exclusion, refundable security deposits as liability `2100`).
- **Online Multi-Device Cloud Sync (Free Firebase Tier)** using **Firestore** + **Google Sign-In** with hardened `firestore.rules` and `firebase-blueprint.json`.
- **Offline-First Installable PWA** (`vite-plugin-pwa` service worker + Firestore IndexedDB persistence + browser `localStorage` daily snapshots + JSON export/restore) so the hostel retains full access even if servers are down or internet drops.
- **Full Source Ownership** — editable React/TypeScript project you can deploy to any free static host (Firebase Hosting, Cloudflare Pages, Netlify, or Vercel).

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

Type-check and lint Firestore security rules:

```bash
npm run lint
npx eslint --no-warn-ignored firestore.rules
```

## Online Cloud Sync Setup (Firebase)

1. The project includes `firebase-applet-config.json`, `firebase-blueprint.json`, and `firestore.rules`.
2. In your Firebase project, enable **Authentication → Google Sign-In** and **Firestore Database**.
3. Deploy `firestore.rules` before sharing the app broadly, and review the rules to match your organization's administrator emails/roles.
4. Note: On the free Spark tier, Firestore provides generous daily quotas for small teams. Image data URLs (`idimg`) and the local administrator password hash (`ah`) are deliberately excluded from Firestore documents to protect security and stay well under the 1 MB document limit.

## Offline Autonomy & Backups

- **Install as an app (PWA):** Open in Chrome/Edge (Android/Desktop) and click **Install app (offline)**, or on iPhone Safari tap **Share → Add to Home Screen**.
- **Works when servers are down:**
  1. Static assets and fonts are cached by the Workbox service worker.
  2. Firestore keeps an IndexedDB offline cache across browser tabs.
  3. Every mutation persists immediately to `localStorage` with 14-day automatic daily snapshots.
  4. Local username/password sign-in always works without contacting any server.
- **Independent backups:** Use **Settings → Export JSON** weekly to keep an offline copy outside your browser and cloud provider.

## Key Directories

- `src/lib/ledger.ts` — Double-entry posting engine, rental schedule, occupancy, reconciliation checks.
- `src/lib/firebase.ts` — Firebase Auth & Firestore initialization, multi-tab offline cache, connection check, structured error handling, quota-friendly diff sync.
- `src/lib/storage.ts` — Local persistence, 14-day snapshots, balanced sample data seed, JSON import/export.
- `src/hooks/` — `usePWAInstall.ts`, `useOnlineStatus.ts`.
- `src/components/` — `LoginView`, `AdminPortal`, `ResidentPortal`, `AccountsView`, `SettingsPanel`, `FinancialModals`, `ReceiptModal`, `ResidentDetailModal`, `PWAControls`.
- `firestore.rules` & `firebase-blueprint.json` — Database schema and hardened access rules.
