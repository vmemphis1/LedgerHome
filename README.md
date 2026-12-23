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

### Scenario planner

Open **Scenarios** to compare paying cash or borrowing to buy now or in one, two or three years against continuing to rent. Start with the fictional figures or choose **Start from workbook**. That button resets the draft and copies opening cash, estimated monthly surplus recalculated without savings interest, and the emergency target. Enter the rent included in your budget, any deposit shares and your own cost and rate assumptions. No bank connections or transactions are involved.

- **Cash flow** shows cash needed to settle, spare cash after reserving emergency cash and an extra settlement buffer, and monthly surplus after replacing rent with ownership costs and loan repayments. Negative spare cash blocks a purchase projection. A reserve warning indicates a shortfall at some point in the model.
- **Outcomes** compares nominal cash, new ETFs and home value less the outstanding loan at the same horizon. Existing holdings and other debts are excluded. Waiting keeps all money in cash. The model holds expenses flat, compounds the home price annually and credits net cash interest monthly. Enter your own transfer duty and closing costs. Grants, sale costs, inflation and future tax changes are excluded.
- **Loans** compares level monthly principal and interest payments, with rates held constant at the base or stressed rate. Interest shown accrues only through the comparison horizon. No lending approval, fees or tax benefit is assumed.
- **ETFs** applies the allocation to spare cash on purchase and positive monthly surplus above reserves thereafter. With no purchase this starts today, keeping only the emergency reserve. The ETF shock is a single fall at the end. Combined stress also lowers the savings rate (minimum zero) and raises the loan rate from the outset. Enter net returns after tax and fees. No ETF sale funds a shortfall.
- **Cash deposit protection** groups opening deposits by owner and banking licence. Enter each joint owner's share separately and use consistent labels across brands. The default cap is zero. Unknown or unassigned amounts count as exposed. Verify the applicable scheme, eligibility, limits and shared licences independently.

Use **Save as new** to keep a named snapshot of the inputs. Select a saved plan for paired rows or **Load copy** to edit a draft, then save under a different name. Unsaved drafts are discarded on navigation. Saving changes only the workbook's scenario list and update time. Tax years, ledger entries, balances and investment settings stay separate. All projections are illustrative. The workbook's existing tax estimates, including its deduction assumptions, have not been independently verified for this planner.

## Storage and backups

LedgerHome stores all workbooks in `data/workbooks.json` on the host. Set `LEDGERHOME_DATA_DIR` to use a private directory outside the served project. Keep it out of `public/`, `dist/`, shared folders and source control. Anyone with access to the running app can see and change its workbooks. Restrict access to trusted devices. Browsers retain local copies, including offline edits. Concurrent edits can produce a second workbook marked “(this device)”.

### Make and verify an independent backup

1. Let edits sync. In **Settings → Back up all years**, download one JSON file per workbook. It includes saved scenarios, rates and deductions for all years. Excel is a report and omits saved scenarios.
2. The server files, browser data and downloads contain private financial information. Keep dated copies on encrypted storage away from the host. Encrypt before sending anything off device, keep the recovery key separately and protect or remove plaintext downloads. Avoid sending files to chat, email, issue trackers or public links. LedgerHome does not encrypt or upload backups for you.
3. Test the backup periodically on a trusted, isolated instance. Select **Import workbook** on setup or **Settings → Import .xlsx / .json**. Import creates a separate workbook with a new ID. Check balances, years, receipts and saved scenarios before retiring any older copy. The import size limit is 20 MB.

### Recover an earlier server save

Each successful replacement keeps the previous complete server file at `workbooks.json.bak` and retains up to ten prior versions under `.ledgerhome-history/` in the data directory, named by UTC time and revision. Frequent edits can cycle through these quickly. They can include deleted information. These are local recovery copies vulnerable to the same disk loss as the live file. If validation or backup creation fails, the server refuses the replacement.

1. Pause editing and close other clients. Preserve the original data directory and any unsynced browser changes first. Always work from a copy.
2. Copy the chosen history file or `.bak` into a new private, empty directory as `workbooks.json`. Server files contain multiple workbooks and cannot be imported as single-workbook JSON.
3. From a built checkout, run `LEDGERHOME_DATA_DIR="/path/to/recovery" npm run preview -- --host 127.0.0.1 --port 5187 --strictPort`. Use a fresh browser profile at `http://127.0.0.1:5187/` to avoid mixing cached workbooks with the recovery set. If validation fails or the server is offline, stop and try a different copy.
4. Check the selected version. Export the desired workbook via **Back up all years**, stop the recovery server, and import that file into the normal instance as a separate copy. Compare both versions before resuming edits. Safeguard recovery materials like other backups.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) `20+` and `npm`

### Run Locally

```bash
git clone https://github.com/vmemphis1/LedgerHome.git
cd LedgerHome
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
- The workbooks are in `data/workbooks.json` in the project folder on the Pi. Follow the encrypted off-device backup and restore instructions above.
- To see what the service is doing, run `journalctl -fu ledgerhome` on the Pi.
- To update, run `git pull` in the project folder, then `bash pi/install.sh` again.
- To stop it for good, run `sudo systemctl disable --now ledgerhome` and `sudo tailscale serve --tcp 5173 off`.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests for the financial engine and import/export utilities |
| `npm run test:ui` | Build and exercise the production entry point with a fresh profile and temporary fictional data. Free ports 5173 and 5187 first. Set `CHROMIUM_PATH` if the browser is outside `/usr/bin/chromium`. |
| `npm run test:watch` | Run Vitest in watch mode |

---

## Tech Stack & Structure

**Stack**: React 19 · TypeScript · Vite · Tailwind CSS v4 · Recharts · SheetJS (`xlsx`) · Lucide Icons · Vitest

```text
server/                   # Saves workbooks for every device (a Vite server plugin)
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
