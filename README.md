# Finance Tracker — Android

A free, offline-first personal finance app for Android. Track income, expenses,
transfers, accounts, budgets, savings goals and recurring entries — with all
data stored **only on your phone**.

**No account. No server. No database. No internet permission. No cost.**

Built for students and anyone with variable monthly income who wants to know
where their money goes and stick to a monthly budget.

## Download

Get the APK from the [Releases](../../releases) page, open it on your Android
phone, and allow "Install unknown apps" for your browser/file manager when
Android asks. Minimum Android version: 8.0 (API 26).

## Features

- **Dashboard** — total balance across accounts, this month's income vs
  expenses, net, category breakdown, recent records
- **Records** — income, expense and transfer entries with category, account,
  date and note; search and filter; edit or delete any record
- **Accounts** — Cash, Bank/UPI, wallets, cards, savings — each with its own
  opening balance and live balance
- **Budgets** — one overall monthly budget plus per-category limits, progress
  bars, "safe to spend per day", over-budget warnings
- **Reports** — last 6 months income vs expenses chart, spending by category,
  income by source
- **Savings goals** — target, saved amount, progress
- **Recurring entries** — rent, recharge, subscriptions, pocket money; post
  each month in one tap when due
- **Backup & restore** — export everything to a JSON file (save it to Drive or
  Files), restore on a new phone; CSV export for Excel / Google Sheets
- **Custom categories** and currency symbol (₹ by default, Indian number
  formatting)

## Privacy

The app declares **no INTERNET permission**, so Android itself blocks it from
sending anything anywhere. Data lives in a single JSON file in the app's
private internal storage. The only way data leaves the phone is when *you*
export a backup or CSV file.

## Reference apps

Feature set inspired by the best manual trackers on the Play Store —
Money Manager (Realbyte) for accounts/records, Wallet by BudgetBakers for
budgets and reports, and Monefy for one-tap simplicity — without bank sync,
SMS reading, ads, or subscriptions.

## Build from source

Needs JDK 17 and Android SDK build-tools 34 + platform 34. No Gradle, no
Android Studio:

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
./build.sh
# -> build/FinanceTracker.apk (signed)
node tests/core.test.js   # core logic tests
```

See [docs/DEVELOPER_NOTES.md](docs/DEVELOPER_NOTES.md) for architecture,
storage design, signing, and known limitations.

## License

Personal project by Harsha Vardhan. Free to use and learn from.
