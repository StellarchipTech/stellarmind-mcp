# Evidence: goose runs and checks (2026-12-08)

**Setup.** goose v1.61.1 on Windows 11, with the user's normal goose profile. The provider is openai,
the model gpt-6.2-sol. The extension is `stellarmind-yield` as installed in
`%APPDATA%\Block\goose\config\config.yaml` (see the README). The portal is the Stellar demo, signed in
as Kenneth in the dedicated Edge profile.

**Reading a transcript.** Every goose transcript below is the raw `goose run --output-format json`
capture. To summarise one:

```powershell
node scripts/goose-transcript.mjs data/goose/e2e-cli-2.json
```

## 0. End-to-end run in goose Desktop (the definition-of-done run)

**Setup.** goose Desktop was restarted so it picked up the extension. Its "Extensions for new chats"
list shows **Stellarmind Yield** switched on: [01-extension-enabled.jpg](goose-desktop/01-extension-enabled.jpg).

**The request.** A new chat was opened, and the request from section 1 was typed into it exactly, with
nothing else. goose named the session "ProductCS wafer yield analysis" (session id `20261208_6`).

**Proof that goose ran this project's server.** While the chat ran, `goose.exe` was the parent of
`node C:\Users\KennethTrongKhanhDao\Desktop\Stellarmind_GooseWithMCP\dist\server.js`. The run record
`data/runs/run_20261208-051220_38a70c/run.json` was written by that process.

**Where the run is recorded**
- Full session export: [goose-desktop/desktop-run.md](goose-desktop/desktop-run.md), with the raw JSON in
  [data/goose/desktop-run.json](../data/goose/desktop-run.json).
- Screenshots: the request and the empty-period notice in [02](goose-desktop/02-request-and-empty-period.jpg),
  goose's final answer in [03](goose-desktop/03-final-answer.jpg).

**The tool calls goose Desktop made, in order** (from the export):

| # | Tool call | What it returned |
|---|---|---|
| 1 | `yms_open_session` | ok |
| 2 | `yms_get_yield` | `no_recent_tests` |
| 3 | `yms_get_yield` | the historical window; run `run_20261208-051220_38a70c` |
| 4 | `yms_investigate_wafers` | 6 records: the 3 lowest per stage |
| 5 | `datapro_import` | `already_imported`: workbook **6809**. 0 of 216,879 cells differ. The ledger still has 4 entries, so nothing was uploaded. |
| 6 | `datapro_analyze` | cross-check ok |
| 7 | `report_create_pptx` | [ProductCS_yield_run_20261208-051220_38a70c.pptx](../data/reports/ProductCS_yield_run_20261208-051220_38a70c.pptx): 3 slides; check ok (35 figures, 24 chart values, 3 of 3 notes) |

**goose's answer** (screenshot 03):
- **The empty period first:** "No ProductCS CP1 or CP2 tests were available for November 9–December 8,
  2026." It then said it used the historical March 24 – June 21, 2023 export.
- **The trend:** CP1 has 1,387 records with a mean yield of 90.25%; CP2 has 1,226 records with a mean
  yield of 97.70%.
- **The worst wafer:** S9252022_16 on CP1 at **41.12%**, against 87.43% for its peers.
- **The cause:** "Probe contact is a leading hypothesis, not a confirmed cause."
- **The DataPro check:** "zero mismatches across 216,879 cells"; all 243 comparison values matched.

**Secrets:** `npm run check-secrets docs` scanned 74 files, including these exports, and found the token in none.

## 1. End-to-end run from the natural-language request (goose CLI)

- **Session:** `sm-e2e-productcs-2`. **Capture:** [data/goose/e2e-cli-2.json](../data/goose/e2e-cli-2.json).
  **Exit code:** 0.
- **Command:**

  ```powershell
  goose run -n sm-e2e-productcs-2 --max-turns 40 --output-format json -t "Show the recent ProductCS yield trend, investigate the lowest-yield wafers, compare them with their peers in DataPro Web, and generate a three-slide PowerPoint."
  ```

  The prompt names no tool, file or browser step.

goose picked and ordered the tools itself:

| # | Tool call (from goose) | Result |
|---|---|---|
| 1 | `yms_open_session {}` | `ok`: account Kenneth. Live YMSPro products: JSD01. DataPro Web reachable. |
| 2 | `yms_get_yield {product: "ProductCS"}` | `no_recent_tests`. Nothing tested 2026-11-09 to 2026-12-08. The export covers 2023-03-24 to 2023-06-21 (2,613 records). |
| 3 | `yms_get_yield {product, window: 2023-03-24..2023-06-21}` | `ok`: `run_20261208-035649_bad8ea`, dataset `ds_fcff5a6091c6`. Source stated: YMSPro export file, because live YMSPro has no ProductCS. |
| 4 | `yms_investigate_wafers {run_id, record_ids 1045306, 1046790, 1045199, 1046789}` | `ok`: peers are the same lot and stage; findings carry status `suspected`. |
| 5 | `datapro_import {run_id}` | `already_imported`: workbook **6809** `SM_ProductCS_ds_fcff5a6091c6`. Re-verified, 0 of 216,879 cells differ. No upload, no new workbook. |
| 6 | `datapro_analyze {run_id}` | `ok`: read back from DataPro Web; cross-check against the export identical (156 values). |
| 7 | `report_create_pptx {run_id}` | `ok`: 3 slides. Notes carry the run ID on all 3. 35 figures and 24 chart values checked. |

goose then reopened the deck in PowerPoint, rendered the three slides to images and inspected them.

**What goose told the engineer**, condensed:

1. **The empty period comes first.** "No ProductCS CP1 or CP2 tests were available for November 9 to
   December 8, 2026." It said the configured historical export (March 24 to June 21, 2023) was used,
   and that "the results below are historical, not a current yield assessment".
2. **The trend.** CP1: 1,387 records, mean 90.25%. CP2: 1,226 records, mean 97.70%. Weekly highs and lows given.
3. **The worst wafer.** S9252022_16 on CP1: **41.12% vs 87.43%** for 24 same-lot peers, a gap of 46.31 pp.
   The leading bins:

   | Bin | Excess over peer mean |
   |---|---|
   | VDD Contact | +19.44 pp |
   | Scan Shift | +13.85 pp |
   | Scan Logic | +12.18 pp |

   Three more low wafers were listed with their gaps.
4. **The cause stays a hypothesis.** "Probe contact is a leading hypothesis, not a confirmed cause."
   It then listed the evidence still needed: wafer map, probe-site rates, equipment and maintenance
   logs, re-probe result.
5. **Missing data is stated.** Wafer maps and tester, prober, probe-card, probe-site and facility
   details were unavailable.
6. **The DataPro Web checks.** All 2,613 records were re-verified with zero cell mismatches.
7. **The two outputs.** A link to the deck and a link to DataPro Web workbook 6809.

**Deck:** [data/reports/ProductCS_yield_run_20261208-035649_bad8ea.pptx](../data/reports/ProductCS_yield_run_20261208-035649_bad8ea.pptx)

| Slide | Content |
|---|---|
| 1 | Weekly trend by stage, stage table, scope and low-yield signals. Labelled "historical export". |
| 2 | Lowest-yield records against lot peers; excess fail-bin chart for S9252022_16. |
| 3 | DataPro Web reference and verification, the comparison table, observed loss, suspected cause (not confirmed) and evidence needed. |

**Acceptance checks.**

| Handoff requirement | Seen in this run |
|---|---|
| 2,613 records | 2,613: CP1 1,387, CP2 1,226 |
| CP1 yield of S9252022_16 | 41.12% vs 87.43% (n = 24) |
| Import into the intended web workspace, no duplicate on retry | Workbook 6809. The import ledger still has 4 entries, so nothing was uploaded. |
| Readable three-slide .pptx | 3 slides, checked by the server; rendered and read by goose in PowerPoint |
| No confirmed physical root cause | Findings are `suspected`; the deck and the answer both say so |

### An earlier run found one problem, now fixed

The first end-to-end run is in session `sm-e2e-productcs`, captured in
[data/goose/e2e-cli.json](../data/goose/e2e-cli.json). Its results were the same, with one difference.
goose passed its own `workbook_name`, and the importer then reused workbook **6810**, a duplicate left
over from development, instead of the original 6809. 6810 has since been deleted at the user's request.
6809 was then re-verified cell by cell (0 of 216,879 differ), and `npm run e2e` passed 15 of 15. It created nothing new, but it was not the
intended workbook.

The importer now prefers, in order: the requested name, then the original default name, then the newest
copy. When it ignores a requested name, it says why. `npm run e2e` gained a check for a retry under a
different name, and run 1 above confirms the fix through goose.

## 2. Recent-date test (a separate session)

- **Session:** `sm-recent-date-test`. **Capture:** [data/goose/recent-date-test.json](../data/goose/recent-date-test.json).
- **Prompt:** "Show the ProductCS yield trend for the last 30 days."
- **Tool calls:** `yms_open_session`, then `yms_get_yield {product: "ProductCS", window: {last_days: 30}}`, which returned `no_recent_tests`.
- **goose's answer:**
  - No ProductCS CP1 or CP2 tests were found for **November 9 to December 8, 2026**, "so there's no
    30-day yield trend to plot".
  - The configured export holds 2,613 historical records from March 24 to June 21, 2023. The latest
    30-day window with data is May 23 to June 21, 2023.
  - It offered that period rather than presenting it as recent. No historical data was substituted.

## 3. Extension command as typed into goose Desktop

- **Session:** `sm-cmd-string-test`, run with `--no-profile`. **Capture:** [data/goose/cmd-string-test.json](../data/goose/cmd-string-test.json).
- **What it tests:** the one-line command a user types into goose Desktop's Command field. goose parsed
  it as `--with-extension "node C:\Users\KennethTrongKhanhDao\Desktop\Stellarmind_GooseWithMCP\dist\server.js"`.
- **Result:** goose started the server and called `yms_open_session`. It answered that Kenneth is signed
  in and YMSPro shows JSD01.

## 4. Checks run without goose

| Check | Command | Result |
|---|---|---|
| Unit and failure tests | `npm test` | 17 of 17 pass |
| Full workflow over MCP, live portal | `npm run e2e` | 15 of 15 pass. Includes retries with the same name and a different name, both landing in workbook 6809. Written to [data/e2e-last.json](../data/e2e-last.json). |
| stdout is MCP only | `node scripts/stdio-check.mjs` | 6 tools; `yms_open_session` ok; 3 stdout lines, 0 not JSON-RPC; diagnostics on stderr |
| Session token stays out of logs | `npm run check-secrets` | 46 files scanned (goose logs and sessions, `data/`): token found in 0 |

## 5. Installed commands and DataPro Desktop (version 0.2.0, 10 December 2026)

| Check | Result |
|---|---|
| `npm pack --pack-destination release` | `release/stellarmind-yield-mcp-0.2.0.tgz`, 32 files: built code, default config, README. No browser profile, run data or credentials. |
| `npm install -g` of that file | `stellarmind-yield` and `datapro-desktop-mcp` on PATH (`%APPDATA%\npm`); `--version` prints 0.2.0 from any folder. |
| goose 1.62.0 starts them by name | `goose session --no-profile --with-extension "stellarmind-yield"` and the same for `datapro-desktop-mcp`: "extensions ready". A misspelt command shows "Failed to start extension … program not found". |
| goose config | `stellarmind-yield` now runs the installed command, and a `datapro-desktop` extension was added. Backup: `config.yaml.bak-20261210-152846`. |
| `node scripts/stdio-check.mjs` | Both servers: stdout 3 lines, 0 not JSON-RPC. `stellarmind-yield` 6 tools (`yms_open_session` → `login_required`: the profile under `%LOCALAPPDATA%` needs a fresh sign-in); `datapro-desktop` 7 tools (`datapro_desktop_status` → ok). |
| `npm test` | 31 of 31 pass, including report sections in any order and count, `not_ready`, no silent overwrite, and the goose setup edits (extensions and tool permissions). |
| `stellarmind-yield setup` | On this PC: both entries "already set up", the file unchanged and no backup written. On copies of this PC's earlier goose configs: both added to the config from before any Stellarmind entry; with the old `node.exe` entry, that entry was left as it was (exit code 3) and DataPro Desktop added, then `--update` replaced it; `--remove` removed exactly the two entries; a missing file was created. In every case the two entries came out identical to the ones goose loads here. |
| Always allow (`setup` writes goose's `permission.yaml`) | Tool names read from both servers over MCP: 13 tools, written as `<extension>__<tool>` under `user.always_allow`; other permissions untouched, a second run changes nothing. goose run in Manual mode (`GOOSE_MODE=approve`) calling `datapro_desktop_status`: **before**, "Tool approval required … with GooseMode::approve"; **after**, the tool ran without asking. |
| `npm run e2e:desktop` (before packaging) | 14 of 14 against the open DataPro Desktop, run `run_20261208-060546_952c50`. |
| `npm run e2e` (yield, live portal, after signing in again) | 16 of 16 pass, run `run_20261210-074326_96cd45`: 2,613 records; S9252022_16 CP1 41.12% vs 87.43% for 24 lot peers; DataPro Web import reused (workbook 6809, 0 of 216,879 cells differ), including a retry under another name; cross-check of 38 values; default deck of 5 sections (38 figures, 30 chart values) and a goose-ordered 2-section deck, both opened by python-pptx. |
| `npm run check-secrets` | 86 files scanned (goose logs and sessions, the data folder): session token found in 0. |

**goose run with both extensions** (`goose run`, default profile, prompt in plain language without tool names):
"For the Stellarmind run run_20261208-060546_952c50: load its dataset into DataPro Desktop, compare the
investigated wafer with its lot peers there, then make a two-slide PowerPoint with the DataPro Desktop
comparison first and the findings second."

- **Tools called:** `datapro_desktop_status` → `datapro_desktop_import` → `datapro_desktop_analyze` (DataPro Desktop), then
  `report_create_pptx` (Stellarmind Yield).
- **Import:** 216,879 cells matched the export (1,387 CP1 and 1,226 CP2 records).
- **Analysis:** 87 values read back from DataPro Desktop matched the export calculation; both investigated records agreed
  with the investigation. S9252022_16 CP1: 41.12% vs 87.43% for 24 lot peers.
- **Report:** two slides in the requested order, run ID in both notes, 9 figures and 6 chart values checked. The earlier report
  for the run was kept; the new one was written as `ProductCS_yield_run_20261208-060546_952c50_2.pptx`.
- **Afterwards:** goose rendered the slides with its own PowerPoint skill to look at them; it changed nothing in the file.
  The imported table stays open in DataPro Desktop, unsaved, as the tools never save without being asked.
