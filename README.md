# LedgerHome

LedgerHome keeps a personal or household finance workbook on the computer that runs it, so every device that opens it sees the same workbook. Create it once, then update your income, expenses, holdings and balances as they change. The app reopens the last workbook you used.

## Screenshots

![LedgerHome Overview showing monthly cash flow, net worth, spending and investment projections](docs/screenshots/overview.png)

Screenshots use a fictional household.

<details>
<summary>Budget</summary>

![Budget with household income, recurring expenses and spending by category](docs/screenshots/budget.png)

</details>

<details>
<summary>Balance sheet</summary>

![Balance sheet with assets, liabilities and cash by bank](docs/screenshots/balance-sheet.png)

</details>

<details>
<summary>Investment plan</summary>

![Investment plan with a portfolio projection, contribution schedule and holdings](docs/screenshots/portfolio.png)

</details>

<details>
<summary>Tax &amp; Super</summary>

![Tax and Super with member settings and the household tax and cash flow breakdown](docs/screenshots/tax.png)

</details>

<details>
<summary>Deductions</summary>

![Deductions ledger with claimable amounts and totals by person](docs/screenshots/deductions.png)

</details>

<details>
<summary>Analytics</summary>

![Analytics charts for cash flow, spending, tax, net worth and investments](docs/screenshots/graphs.png)

</details>

## Working across tax years

Use **Settings → Tax year** to change the rates and deductions used in estimates. Each year retains its own rates and receipts. A newly selected year starts with the rates you were viewing. Check those values in **Settings**. The included Australian preset is for 2026–27.

Your budget, people, assets, debts, currency and investment plan stay live across all years. Selecting an earlier year recalculates with today's finances. When you leave a tax year, linked deduction estimates become fixed amounts so later budget changes cannot rewrite them.

## Planning

- **Overview** and **Analytics** show cash flow, spending, taxes, net worth and projections.
- **Budget** and **Tax & Super** share the same editable annual salary for each person. Monthly salaries and linked deduction amounts are read-only. Track additional income and recurring expenses. Add your own categories and link deductible expenses to the selected tax year.
- **Balance sheet** tracks assets and liabilities by owner. Break down cash by bank and set the savings rate and emergency reserve in **Settings**.
- **Investment plan** shows today's holdings, the contribution mix and projected values together. Select a name to edit a holding or its return assumptions. Edit **New money** in the table to change the split of future contributions. Projections start with current values, apply returns after fees to linked holdings and add purchases after trade fees. Unlinked holdings stay flat.
- The workbook treats the balance sheet investment total as including itemised holdings. It uses the larger of that total and the sum of current holding values, so listing the same investments twice does not double their value. Any excess balance sheet value appears as other investments.
- **Tax & Super** reads the selected year’s **Deductions** ledger. For each person, the workbook uses the greater of $1,000 or their total after deductible percentages, including union fees. Unassigned items are excluded until assigned.

## Storage and backups

Changes are saved in `data/workbooks.json` in the project folder, on the computer that runs LedgerHome. Every browser and device that opens it sees the same workbooks, and each browser also keeps a copy so it can keep working if the connection drops for a moment. Each save keeps the previous version as `data/workbooks.json.bak`. To keep the file somewhere else, set the `LEDGERHOME_DATA_DIR` environment variable to a folder.

If two devices change the same workbook before either has seen the other's change, both versions are kept, and the second one is named with "(this device)" at the end.

LedgerHome checks that every workbook is complete before it saves them. If one is damaged, nothing is saved, the version saved before it stays, and a message at the top of the page says which item to fix. Imported files get the same check.

Use **Settings → Back up all years** to keep a complete JSON backup somewhere else, such as another computer. A Raspberry Pi can also [back up by itself](#backups-off-the-pi). Excel exports are seven-sheet reports using the selected rates and include the deductions ledger. Compatible older Excel and JSON files are supported. Imports open a separate copy so existing data stays accessible through the workbook selector.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) `20+` and `npm`

### Run Locally

```bash
git clone https://github.com/<your-username>/my-personal-accountant.git
cd my-personal-accountant
npm install
npm run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your browser, then choose **Create workbook** or **Import workbook**.

### Mac app

To open LedgerHome like any other app, without keeping a Terminal window open, double-click `install-app.command` in the project folder once. It adds LedgerHome to the Applications folder in your home folder and opens it.

After that, open LedgerHome from Spotlight or the Dock. It starts in the background and opens [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your browser when it's ready. This is the same address `npm run dev` uses, so your workbooks are all still there. Click the Dock icon to bring the page back if you close it. When you're finished, right-click the Dock icon and choose **Quit**, and LedgerHome stops in the background too.

- The first start installs everything LedgerHome needs and builds it, which can take a few minutes. It builds again by itself after you update the code.
- If something goes wrong, LedgerHome shows a message with a **Show Log** button. The log is kept in `~/Library/Logs/LedgerHome.log`.
- The first time it opens, your Mac may ask whether LedgerHome can use the folder the project is in. Choose **Allow**.
- If you move or rename the project folder, double-click `install-app.command` again.
- `npm run dev` needs the same address, so quit the app before you start the development server.

### Raspberry Pi

You can run LedgerHome on a Raspberry Pi and use it from your other devices over [Tailscale](https://tailscale.com). It needs the 64-bit version of Raspberry Pi OS. On the Pi, open Terminal and run:

```bash
git clone https://github.com/vmemphis1/LedgerHome.git
cd LedgerHome
bash pi/install.sh
```

The script installs what LedgerHome needs and sets up Tailscale if it isn't there yet. If the Pi isn't signed in to Tailscale, it shows a link. Open the link on any device and sign in. Then it starts LedgerHome as a service that starts by itself whenever the Pi turns on, and shares port 5173 with your Tailscale network only. When it's finished, it shows the address to open, such as `http://raspberrypi:5173/`.

- Workbooks are saved on the Pi, so every device that opens the Pi's address sees the same ones. To bring your existing workbooks across, use **Settings → Back up all years** where they are now, then import the backup once at the Pi's address, from any device. If you have more than one workbook, do this for each one.
- The Mac app keeps its own workbooks on your Mac, separate from the Pi's. Once you've moved across, use the Pi's address on your Mac too.
- The workbooks are in `data/workbooks.json` in the project folder on the Pi. The Pi can keep [encrypted backups](#backups-off-the-pi) of them somewhere else.
- To see what the service is doing, run `journalctl -fu ledgerhome` on the Pi.
- To update, run `git pull` in the project folder, then `bash pi/install.sh` again.
- To stop it for good, run `sudo systemctl disable --now ledgerhome` and `sudo tailscale serve --tcp 5173 off`.

### Backups off the Pi

The Pi can keep encrypted backups of your workbooks somewhere else, so you still have them if the Pi is lost or stops working. Run this on the Pi, in the project folder:

```bash
bash pi/backup.sh setup
```

It asks where the backups should go. There are two choices:

- **Cloud storage that works with S3**, such as Cloudflare R2 or Backblaze B2. This is the better choice, because it's always on and it isn't in your home.
- **Another computer**, such as your Mac. First turn on **Remote Login** on the Mac, in System Settings under **General → Sharing**. The backups go in a folder called `ledgerhome-backup` in your home folder there. If the Mac is asleep when a backup is due, the Pi tries again an hour later.

Setup then shows a recovery key. Save it somewhere other than the Pi, such as your password manager. You need it to open the backups if the Pi is gone, and nobody can open them without it.

After that, the Pi checks every hour. It makes a backup if your workbooks have changed, and at least one a day. Each backup is encrypted before it leaves the Pi, then read back to make sure it arrived. As backups get older, the Pi thins them out. It keeps the newest one from each of the last 24 hours, 14 days, 8 weeks and 12 months that have one.

If backups haven't worked for two days, LedgerHome shows a notice at the top of the page until they work again.

| Command | Description |
| --- | --- |
| `bash pi/backup.sh now` | Make a backup now |
| `bash pi/backup.sh list` | Show the backups you have |
| `bash pi/backup.sh restore` | Put the latest backup back. To use an older one, add its ID from the list |
| `journalctl -u ledgerhome-backup` | Show how the hourly backups went |
| `sudo systemctl disable --now ledgerhome-backup.timer` | Stop the hourly backups. To start them again, run `bash pi/backup.sh schedule` |

- Before it changes anything, `restore` shows what's in the backup and what's on the Pi, and asks you to confirm. It keeps a copy of what it replaces. Use it instead of copying an older file into place yourself, because browsers would then keep both versions.
- To move to a new Pi, run `bash pi/install.sh` on it, then `bash pi/backup.sh setup` with the same answers. It asks for your recovery key and offers to put your workbooks back. If the old Pi still works, run `bash pi/backup.sh now` on it first and then turn it off, so it doesn't keep adding its own backups.

<details>
<summary>Setting up Cloudflare R2</summary>

1. In the Cloudflare dashboard, go to **Storage & databases → R2 → Overview**. If you haven't used R2 before, you go through a checkout first, which may ask for a payment method. Backups this small should stay within the free monthly amount.
2. Choose **Create bucket** and name it, for example `ledgerhome-backups`.
3. Back on the overview page, choose **Manage** next to **API Tokens** and create a token. Give it the **Object Read & Write** permission, and apply it to that bucket only.
4. The next page shows an endpoint, an access key ID and a secret access key. Copy them into `bash pi/backup.sh setup`. The secret access key is only shown once.

</details>

<details>
<summary>Opening a backup without a Pi</summary>

The backups are made with [restic](https://restic.net), so any computer that has restic can open them. For cloud storage, use your own endpoint and bucket in these commands. The last one asks for your recovery key, then puts `workbooks.json` in the folder you're in.

```bash
export AWS_ACCESS_KEY_ID=your-access-key-id
export AWS_SECRET_ACCESS_KEY=your-secret-access-key
restic -r s3:https://abc123.r2.cloudflarestorage.com/ledgerhome-backups/ledgerhome restore latest --target .
```

For backups on your Mac, you only need the last command, with `~/ledgerhome-backup` after `-r`. Then move the file into the `data` folder in the project folder, on the computer that will run LedgerHome.

</details>

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests for the financial engine and import/export utilities |
| `npm run test:watch` | Run Vitest in watch mode |

---

## Tech Stack & Structure

**Stack**: React 19 · TypeScript · Vite · Tailwind CSS v4 · Recharts · SheetJS (`xlsx`) · Lucide Icons · Vitest

```text
server/                   # Saves workbooks for every device (a Vite server plugin)
pi/                       # Raspberry Pi service and encrypted backups
src/
├── components/
│   ├── ui/               # Reusable cards, modals, buttons, segmented controls
│   ├── views/            # Overview, Graphs, Budget, Tax, Deductions, Balance Sheet, Portfolio, Rates
│   └── OnboardingView.tsx
├── data/                 # Default tax/super rates & blank household factory
├── engine/               # Pure financial calculation engine + Vitest suite
├── storage/              # Workbook syncing with the server, browser copy & theme
├── types/                # TypeScript domain models
└── utils/                # Formatting + JSON / 7-tab .xlsx import & export
```

---

## Disclaimer

LedgerHome is a personal planning and estimation tool. Tax brackets, thresholds, and superannuation rules change over time and vary by individual circumstances — always verify official figures against your local tax authority or a registered tax advisor.
