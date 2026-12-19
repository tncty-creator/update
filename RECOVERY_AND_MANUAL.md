# TENACITY Hostel (TNCTY) — Master Recovery Plan, Security Key & User Manual

> **KEEP THIS DOCUMENT PRIVATE & SECURE.**
> Store a printed copy in a locked physical safe and/or an encrypted USB drive. Do **not** upload this file to any public website, public GitHub repository, or shared folder.
>
> **Important Security Note:** For your protection, the source code does **not** contain your live personal password, your Authenticator App secret, or your Master Security Passphrase. Real secrets are stored only as one-way cryptographic hashes (or Base32 on your phone). Fill in the blank **Owner Private Vault** lines below *offline after printing* and never store them in plain text inside the app code.

---

## 1. Master Key & Credentials Reference Sheet

### A. Built-in Sample / Demo Credentials (Only active if "Load sample data" is used)
| Role | Username / Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Sample Administrator** | *(none required — select Admin tab)* | `admin123` | Active only when sample data is loaded into an empty/reset app. Replace immediately before real use. |
| **Sample Resident** | `TNC-0003` (or `yamikani@example.com` / `0998765432`) | `1234` | All 8 sample residents (`TNC-0001` through `TNC-0008`) use PIN `1234`. |

### B. Owner's Real Cloud & Hosting Identity
| Item | Value |
| :--- | :--- |
| **Authorized Cloud Owner Email** | `m.phixy@gmail.com` *(hardcoded owner rule in `firestore.rules` and `src/lib/firebase.ts`)* |
| **Firebase Project ID** | `velvety-conduit-qlhpf` |
| **Firestore Database ID** | `ai-studio-tenacityhostelre-0d2c8082-2f2d-4f63-a82c-b4e363eb86e2` |
| **Firebase Auth Domain** | `velvety-conduit-qlhpf.firebaseapp.com` |
| **Firebase Console URL** | `https://console.firebase.google.com/project/velvety-conduit-qlhpf/firestore/databases/ai-studio-tenacityhostelre-0d2c8082-2f2d-4f63-a82c-b4e363eb86e2/data` |
| **Browser Local Data Key** | `tncty_hostel_v2` |
| **14-Day Auto-Backup Key** | `tncty_hostel_bk_v2` |
| **Brute-Force Lockout Key** | `tncty_sec_lock_v1` |

### C. Owner Private Vault *(Print and write by hand — do NOT commit to code)*
- Local Admin Password: `______________________________`
- Factor 2 Authenticator Manual Setup Key (Base32): `______________________________`
- Factor 3 Master Security Passphrase: `______________________________`
- One-Time Emergency Recovery Codes (8 codes):
  1. `____-____`   2. `____-____`   3. `____-____`   4. `____-____`
  5. `____-____`   6. `____-____`   7. `____-____`   8. `____-____`
- Backup JSON file location (USB / encrypted drive): `______________________________`
- Hosting account email & password hint: `______________________________`

---

## 2. How the App Works (Architecture & Accounting Rules)

### System Layers
1. **Frontend (React 19 + TypeScript + Vite 8 + Tailwind CSS v4):** Runs completely inside the user's browser—fast, responsive on desktop and mobile.
2. **Offline-First App Shell (PWA via `vite-plugin-pwa`):** Caches all app code, icons, and fonts via a service worker so the app opens and works even with **zero internet** or when hosting servers are down.
3. **Triple-Layer Persistence:**
   - **Layer 1 (Immediate Local Autonomy):** Every action saves atomically to `localStorage` (`tncty_hostel_v2`) plus an automatic daily snapshot keeping the last **14 days** (`tncty_hostel_bk_v2`).
   - **Layer 2 (Cloud Database + Offline Cache):** When signed in with Google (`m.phixy@gmail.com` or a verified resident email), changes sync via **diff batches** (only modified documents) to **Firebase Firestore**, which also keeps an **IndexedDB multi-tab offline cache**.
   - **Layer 3 (Owner-Owned Backups):** Manual weekly **Export JSON** downloads a complete standalone copy of all hostel records you can restore on any browser, computer, or new server.

### Non-Negotiable Accounting Rules (Chart of Accounts `1000`–`5000`)
- **`Total Debits === Total Credits`:** Every financial mutation runs inside an atomic clone (`updateState()`). If a journal entry is unbalanced by more than `0.01`, posting **throws an error and refuses to save**.
- **Accounts:**
  - `1000` Cash & Mobile Money (Asset)
  - `1100` Rental Receivables (Asset)
  - `1200` Damage Receivables (Asset)
  - `2000` Advance Rental Payments (Liability — unearned rent paid ahead)
  - `2100` Refundable Security Deposits (Liability — holiday/short-stay deposits held in trust, **never** income)
  - `4000` Rental Income (Revenue)
  - `4100` Damage Recovery Income (Revenue)
  - `4200` Holiday & Short-Stay Income (Revenue)
  - `5000` Operating Expenses (Expense)
- **Strict Separation:**
  - **Damages are isolated from rentals.** Paying a damage charge never lowers rental balance.
  - **Pending payments are excluded from income and balances** until approved by the administrator.
  - **Overpayments never show as negative debt.** Excess payments display separately as **Advance / Credit Balance**.
  - **No hard deletes on money.** Approved payments, damages, expenses, and journal entries cannot be deleted; corrections post **append-only reversing journal entries**.

---

## 3. Complete How-To-Use Guide

### A. First-Time Administrator Setup
1. Open the app and select the **Administrator** tab.
2. Create your **Local Admin Password** (minimum 6 characters; use 12+ with numbers/symbols).
3. Click **Continue with Google** and sign in with `m.phixy@gmail.com` to enable cloud syncing.
4. Go to **Settings → Owner Security Center (3-Way Protection)**:
   - Turn on **Factor 2 (Authenticator App):** Scan the QR code with Google Authenticator, Authy, or Microsoft Authenticator, enter the 6-digit code to verify, and **immediately download & save your 8 recovery codes**.
   - Turn on **Factor 3 (Master Security Passphrase):** Create a separate secret passphrase (8+ characters). Stored as a 120,000-round salted PBKDF2-SHA-256 hash.
   - Set **Inactivity Auto-Lock** to **5** or **15 minutes**.
5. Go to **Rooms & Rental Rates** to confirm rooms, bed capacities, and semester/monthly rental rates (`rS`, `rD`, `rM`).
6. Go to **Settings** to customize payment instructions (Airtel Money / TNM Mpamba / bank details), payment methods, expense categories, receipt footer, and hostel rules.
7. Click **Settings → Push local data to cloud** once after setup if you already created records offline.

### B. Daily Administrator Workflows
- **Add a Resident:** Click **Add resident** (top bar). Pick room (rate auto-prefills), rental plan (`full`, `twice`, `monthly`, `strict`, or `special`), start date, and contact email (matching their Google email lets them sign in via Google!). Save to generate their username (`TNC-XXXX`) and a 7-day temporary password.
- **Verify Pending Payments:** Open **Payments → Pending**. Check the transaction ID against Airtel Money / Mpamba / bank statement. Click **Approve** (posts balanced journal entry + unique receipt `TNCTY-XXXXX`) or **Reject** (enter reason so resident sees why).
- **Record Direct Rental / Advance / Damage Payment:** Open resident profile → choose the exact button (**Receive rental**, **Advance rental**, **Add damage**, **Pay damage**, or **Record refund**).
- **Correct a Mistake:** Never edit a receipt amount directly. Open **Payments → Approved** and click **Reverse** with a clear reason. The app keeps the original record and posts a balanced counter-entry.
- **Holiday / Short Stays:** Open **Accounts → Holiday Stays**. Record accommodation income (`4200`) and refundable deposit (`2100`) separately. On check-out, record inspection note, verified damage deduction (moves from `2100` to `4100`), and refunded deposit amount.
- **Reconciliation & Reports:** Open **Accounts**. Check **Reconciliation** (all 8 checks should read green / **Balanced**, discrepancy `0`). Sign off periodically and export CSV or print summary reports.
- **Install Offline App (PWA):** Click **Install app (offline)** in the sidebar/settings (on iPhone Safari: **Share → Add to Home Screen**).

### C. Resident Portal Workflows
- Sign in using **username (`TNC-XXXX`) / phone / email + password**, OR **Continue with Google** (if the admin entered their email on their profile).
- On first login, residents must **change their temporary password** and **accept the latest Hostel Rules version**.
- If a resident has an unpaid damage charge, a reminder popup lets them click **Pay now** or **Pay later**.
- Residents can submit payment proofs (stays **Pending** until verified), download official PDF receipts, view isolated damage balances, request profile changes, upload their ID document, and submit a departure notice.

---

## 4. Emergency Recovery Plan (If You Forget Passwords or Get Locked Out)

### Scenario A: Forgot Local Admin Password
1. On the Sign-In screen, click **Continue with Google** using `m.phixy@gmail.com`.
   - Cloud admin access uses verified Google identity, **not** your local password (`ah`).
2. Once verified (and after passing Factor 2/3 if enabled), open **Settings → Administrator password** or reset local storage after backing up JSON.
3. **If you have no internet and forgot the local password:** Open browser DevTools (`F12` → Console) on the device where data lives and run:
   ```js
   const s = JSON.parse(localStorage.getItem('tncty_hostel_v2'));
   console.log('Backup saved:', !!s);
   ```
   To clear **only** the local admin password so the first-time setup form reappears (preserving **all** residents, payments, and ledger entries!):
   ```js
   const s = JSON.parse(localStorage.getItem('tncty_hostel_v2'));
   s.cfg.ah = '';
   localStorage.setItem('tncty_hostel_v2', JSON.stringify(s));
   location.reload();
   ```
   *(Important: This only works physically on your own device and does NOT bypass Firebase Cloud security rules!)*

### Scenario B: Locked Out by 5-Attempt Brute-Force Timer
- Wait **5 minutes** for the automatic countdown to finish.
- If you are the legitimate owner on your own physical device and need immediate local unlock: open DevTools Console (`F12`) and run:
  ```js
  localStorage.removeItem('tncty_sec_lock_v1');
  location.reload();
  ```

### Scenario C: Lost Phone / Broken Authenticator App (Factor 2)
1. Sign in with Factor 1 (Google or password).
2. At the Factor 2 screen, click **"Lost your phone? Use a one-time recovery code"**.
3. Enter one of your **8 emergency recovery codes** (printed in Section 1C). Each code works **once** and is immediately burned.
4. Immediately go to **Settings → Owner Security Center**, turn Factor 2 off and back on with your new phone, and download a fresh set of 8 recovery codes!

### Scenario D: Forgot Factor 3 Master Passphrase (or Lost All Recovery Codes)
Because `factor3Hash` is a salted 120,000-round PBKDF2-SHA-256 hash, it **cannot** be decrypted.
- **If you are signed into Firebase as `m.phixy@gmail.com`:**
  1. Open Firebase Console → Firestore Database (`velvety-conduit-qlhpf`).
  2. Delete the document inside `/security/<your-uid>` (you are the project owner in Google Cloud Console).
  3. On your local browser, run in DevTools Console:
     ```js
     const s = JSON.parse(localStorage.getItem('tncty_hostel_v2'));
     delete s.security;
     localStorage.setItem('tncty_hostel_v2', JSON.stringify(s));
     location.reload();
     ```
  4. Sign in with Google (`m.phixy@gmail.com`) and re-configure Factor 2 & Factor 3 cleanly in **Settings → Owner Security Center**.

### Scenario E: Resident Forgot Password or Temp Password Expired
- Temporary passwords expire after **7 days** (`tmpExp`).
- As Admin, open the resident's profile → click **Issue new temporary password** and send it securely via WhatsApp or email.
- *(Note: On-screen OTP codes in the resident Forgot Password modal are preview-mode only until a live email/SMS gateway is connected — see Section 6.)*

### Scenario F: Corrupted Data or Bad Transaction
1. **Bad payment or expense entry:** Use **Reverse** (never edit raw JSON unless necessary).
2. **Recover earlier day:** Go to **Settings → Backups & data recovery** and restore one of the automatic **14-day local snapshots**.
3. **Full recovery on a new browser/laptop:** Open the app → **Settings → Restore JSON** → upload your latest `tncty-hostel-backup-YYYY-MM-DD.json`.

### Scenario G: Browser Storage Full (`Storage limit reached`)
- Caused mainly by large uploaded ID photos (`idimg`).
- Immediately click **Settings → Export JSON** to secure all data first.
- Replace oversized photos or remove unneeded old snapshots from `tncty_hostel_bk_v2` in DevTools.

---

## 5. Server Switching & Disaster Failover Plan

You have **full autonomy**. If AI Studio, Firebase, or your current web host ever goes down:

### Option 1: Keep Operating Immediately Offline (0 Minutes)
- Open the installed PWA app on your computer/phone (or open your last URL while cached).
- Sign in using your **local Admin password** (do not rely solely on Google Sign-In when offline).
- Record payments, rooms, and residents normally—everything saves to `localStorage` and daily snapshots.
- Export a **JSON backup** right away after making offline changes.

### Option 2: Move the Website to a Different Free Host (10 Minutes)
1. Retrieve your private **`tenacity-hostel-source.zip`** from **`private-backups/tenacity-hostel-source.zip`** in your private workspace (or download your repo/ZIP from your private GitHub backup) and unzip it.
2. Run:
   ```bash
   npm install
   npm run build
   ```
3. Upload the generated `dist/` folder (or connect the unzipped folder to a private GitHub repo) to ANY free static host:
   - **Cloudflare Pages** (free, unlimited bandwidth)
   - **Netlify** (drag-and-drop `dist/` folder)
   - **Vercel** (connect repo → Vite preset)
   - **Firebase Hosting** (`firebase init hosting` → deploy `dist/`)
   - **Your own offline laptop** (`npx vite preview`)
4. **Important for Google Sign-In on a new host URL:** Add your new domain (e.g., `your-hostel.netlify.app`) in **Firebase Console → Authentication → Settings → Authorized Domains**.

### Option 3: Switch to a Brand-New Firebase Project / Database Server (15 Minutes)
1. Create a free Firebase project at `https://console.firebase.google.com`.
2. Enable **Authentication → Google Sign-In** and **Firestore Database**.
3. Replace the contents of `/firebase-applet-config.json` with your new Firebase web app config (keeping the key names identical, including `firestoreDatabaseId`: use `"(default)"` for a standard Firebase project).
4. In `firestore.rules` and `src/lib/firebase.ts`, confirm `ADMIN_BOOTSTRAP_EMAIL` matches your owner Gmail address.
5. Deploy `firestore.rules` via Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules
   ```
6. Rebuild (`npm run build`), redeploy, sign in with Google, and click **Settings → Restore JSON** (your latest backup) → **Push local data to cloud**.

### Option 4: Move Off Firebase Completely (Developer Handover)
- Because `src/lib/firebase.ts` is completely isolated from `src/lib/ledger.ts` and the UI, any developer can swap `src/lib/firebase.ts` to **Supabase**, **PostgreSQL**, **PocketBase**, or a self-hosted **Node.js + SQLite** API without touching the accounting engine or screens.

---

## 6. Complete Code-Audited Glitches, Edge Cases & Known Limitations

These are **real behaviors verified directly in the source code**:

| # | Area / File | Glitch / Limitation | Impact | Workaround / Future Fix |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Multi-device photo sync** (`src/lib/firebase.ts`) | Base64 ID document photos (`idimg`) are deliberately **not** uploaded to Firestore (to avoid 1 MB doc limit & free-tier bloat). | ID photos only show on the device where uploaded or restored from JSON backup. | Keep weekly JSON backups or add Firebase Storage for ID images later. |
| 2 | **Manual Pull vs Live Push** (`src/App.tsx`, `src/lib/firebase.ts`) | Cloud sync pulls on sign-in and pushes diffs on each save, **but** does not keep an always-on `onSnapshot` live listener between two open devices. | If two admins edit simultaneously, click **Pull latest from cloud** before approving payments. | Run one admin session at a time, or add `onSnapshot` listeners with conflict checks. |
| 3 | **Local vs Cloud Admin Password** (`src/lib/firebase.ts`) | `ah` (local password hash) is deliberately excluded from `/config/hostel` so residents cannot read it. | Setting a local password on Device A does **not** set it on Device B. | Set local password on each trusted device, or use Google Sign-In (`m.phixy@gmail.com`). |
| 4 | **Preview OTP Codes** (`src/components/LoginView.tsx`) | Public self-registration & resident Forgot Password show OTP codes on screen instead of emailing/WhatsApp-ing them. | Not true external channel verification without a backend SMS/email gateway. | Have Admin review every registration manually; connect Twilio/Resend/Cloud Functions in production. |
| 5 | **Client-Side Brute-Force Counter** (`src/lib/security.ts`) | Lockout state (`tncty_sec_lock_v1`) lives in browser `localStorage`. | Clearing browser site data resets the local 5-attempt timer. | Rely on Google Sign-In + Google 2-Step Verification + Authenticator App TOTP as the real outer wall. |
| 6 | **TOTP Phone Clock Sensitivity** (`src/lib/security.ts`) | RFC 6238 allows `±30s` clock drift. | If your phone clock drifts >1 minute, valid-looking 6-digit codes are rejected. | Enable **Automatic Date & Time** on your phone. |
| 7 | **PDF Receipt Characters & Length** (`src/lib/pdf.ts`) | Client-side PDF 1.4 builder is single-page (stops at `y < 48`) and replaces non-ASCII characters with `?`. | Very long allocation lists or accented names get cut or show `?`. | Use the **Print** button inside the receipt dialog for full browser PDF printing (`Save as PDF`). |
| 8 | **Semester Rollover & Advance Payments** (`src/lib/ledger.ts`) | `getResidentFinancials()` sums `rent`/`advance` for `p.sem === state.cfg.sid`, while `damagePaid` sums across all semesters. | Advance rental payments from a prior semester need checking during semester rollover. | Review Account `2000` (Advance Rentals) in **Accounts → Trial Balance** before advancing `sid`. |
| 9 | **Reconciliation Deposit `expected` vs `diff`** (`src/lib/ledger.ts`) | Line 615 sets `expected = Math.min(depositsHeld, expectedDepBalance)` while `diff = depositsHeld - ledgerDepositLiability`. | If a manual deduction mismatch ever occurred, `expected` could differ visually from `depositsHeld`. | Always check out stays via the built-in **Check out** dialog so `2100` stays exact. |
| 10 | **Bounded Cloud Queries** (`src/lib/firebase.ts`) | `loadAll` caps reads at `500` residents/payments/journal entries (`200` for pending/stays/requests/apps/regs). | If the hostel exceeds 500 journal entries over several years, older entries won't pull in a single query. | Archive closed semesters yearly or add paginated cursor queries (`startAfter`). |
| 11 | **Concurrent Offline Audit Log IDs** (`src/lib/firebase.ts`) | Audit doc IDs use `log_<timestamp>_<arrayIndex>`. | Two devices adding logs offline at the exact same array length and millisecond could collide. | Switch ID generation to a random UUID suffix if multiple admins work offline simultaneously. |
| 12 | **Clear All Data Scope** (`src/components/AdminPortal.tsx`) | Clicking **Settings → Clear all data** clears browser local state, **not** your cloud Firestore records. | Prevents accidental cloud wipe, but signing back into Google will pull cloud records back. | To wipe cloud data intentionally, delete collections inside Firebase Console. |
| 13 | **`localStorage` ~5 MB Limit** (`src/lib/storage.ts`) | Browsers limit `localStorage` to ~5 MB (shared between live state and 14-day snapshots). | Storing many ID images locally can fill quota (app skips daily snapshots first to protect primary saves). | Export JSON weekly and keep compressed photos. |
| 14 | **Source ZIP Updates** (`private-backups/tenacity-hostel-source.zip`) | The private backup ZIP is a static snapshot (removed from `public/` so strangers cannot download it). | Manual changes inside `localStorage` are in JSON backups, **not** in the ZIP. | Keep **both** the private source ZIP (code) and weekly JSON backups (data). |
| 15 | **Legacy `hashPw` for Local Passwords** (`src/lib/constants.ts`) | Local passwords (`ah` and resident `pin`) use a fast synchronous hash (DJB2), whereas Factor 3 uses strong PBKDF2-SHA-256 (120,000 rounds). | Weak local passwords could be guessed offline if someone steals your browser storage. | Use long unique passwords (12+ chars) and enable **Factor 2 + Factor 3** in Security Center. |

---

## 7. Weekly & End-of-Semester Maintenance Checklist

- **Weekly:**
  - Click **Accounts → Reconciliation** — verify **Balanced** (`Discrepancy = 0`).
  - Click **Settings → Export JSON** — save copy to external drive / private cloud folder.
  - Check **Payments → Pending** so no resident payment sits unverified.
- **Monthly:**
  - Click **Pull latest from cloud** before month-end reporting.
  - Download CSV Financial Report (`Accounts → Summary → Export CSV`).
- **End of Semester:**
  - Verify all strictly monthly charges, unpaid damages, and open holiday deposit refunds (`2100`).
  - Review **Trial Balance** and **Advance Rental Payments (`2000`)**.
  - Export final JSON backup labeled with semester name and year.
  - Confirm **Google 2-Step Verification** is active on `m.phixy@gmail.com`.
