# Developer Notes — Finance Tracker

## Why this design

Goal: a real installable Android app, completely free to build and run, with
data saved locally on the phone and **no database** (no SQLite, no Firebase,
no backend server, no paid services).

Chosen stack:

- **One native Activity** (`MainActivity.java`, plain Android SDK, no
  AndroidX/Kotlin/Gradle) hosting a WebView.
- **UI in `assets/`** — `index.html` + `style.css` + `app.js`, zero
  dependencies, works fully offline.
- **Storage bridge** — JavaScript calls `AndroidBridge.loadData()` /
  `saveData(json)`; Java persists one JSON file (`finance-data.json`) in
  app-private internal storage using an atomic write (temp file + fsync +
  rename), so a crash mid-save cannot corrupt existing data.
- **Backup export/restore** uses Android's Storage Access Framework
  (`ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT`), so the user chooses
  where the backup file goes (Drive, Files, etc.) and the app needs **no
  storage permission**.
- **No INTERNET permission** in the manifest — privacy is enforced by the OS,
  not just by policy.

This keeps the APK tiny (~29 KB), the build reproducible with only
`aapt2 + javac + d8 + zipalign + apksigner`, and the whole app auditable in
three asset files plus one Java file.

## Data model

```jsonc
{
  "version": 1,
  "currency": "₹",
  "accounts":     [{ "id", "name", "type", "opening" }],
  "transactions": [{ "id", "type": "expense|income|transfer", "amount",
                     "category", "accountId", "toAccountId", "date",
                     "note", "createdAt" }],
  "budgets":      { "overall": 0, "byCategory": { "Food": 3000 } },
  "goals":        [{ "id", "name", "target", "saved" }],
  "recurring":    [{ "id", "type", "amount", "category", "accountId",
                     "day", "note", "lastPosted" }],
  "customCategories": { "expense": [], "income": [] }
}
```

Rules enforced in code (and covered by `tests/core.test.js`):

- Amounts are rounded to 2 decimals; balances are always derived from
  opening balance + transactions, never stored separately.
- Transfers move money between accounts and are **excluded** from
  income/expense totals, so spending is never double-counted.
- `sanitizeData()` validates anything loaded from disk or a restored backup:
  unknown types, negative amounts, invalid dates and junk fields are dropped
  instead of crashing the app.
- An account with records cannot be deleted; at least one account always
  exists.

## Build & signing

`./build.sh` compiles resources with `aapt2`, Java with `javac`, dexes with
`d8`, aligns with `zipalign`, and signs with `apksigner` (v2+v3 schemes).

⚠️ **Signing key:** the release keystore lives outside this repo
(`~/workspace/tools/finance-release.keystore` on the build machine) and must
never be committed. Android only allows updates signed with the same key, so
back the keystore up privately. Losing it means users must uninstall (and
restore from a backup export) to install a future version.

GitHub Actions (`.github/workflows/ci.yml`) runs the logic tests and a full
APK build on every push as a compile check. Release APKs attached to GitHub
Releases are built and signed locally with the release key, so their
signature stays consistent across versions.

## Testing

- `node tests/core.test.js` — 7 test groups: balances, transfers excluded
  from totals, validation, backup sanitization, Indian number formatting,
  CSV escaping, month/date edge cases (leap year, year boundary).
- APK verified with `apksigner verify` and `aapt2 dump badging`
  (package `com.harsha.financetracker`, min SDK 26, target SDK 34,
  zero permissions).

## Known limitations (v1.0.0)

- Manual entry only — no bank sync or SMS auto-tracking (by design, for
  privacy and zero cost).
- No PIN/biometric app lock yet.
- Backup is manual export; there is no automatic cloud sync. Export a backup
  before changing or resetting your phone.
- Recurring entries are posted with one tap when due, not auto-posted in the
  background (no background services = no battery drain).

## Roadmap ideas

- PIN lock, home-screen widget, yearly report, split expenses with friends,
  multi-currency accounts, import from CSV.
