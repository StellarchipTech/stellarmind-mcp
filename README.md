# stellarmind-mcp: Stellarmind Yield, DataPro Desktop and YMSPro MCP servers for goose

One package, `stellarmind-mcp` ([StellarchipTech/stellarmind-mcp](https://github.com/StellarchipTech/stellarmind-mcp)), with three local
stdio MCP servers, each added to goose as its own extension:

| Extension                   | Command                 | What goose can do with it                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stellarmind Yield** | `stellarmind-yield`   | Investigate CP wafer yield in **YMSPro**, compare the worst wafers with their peers in **DataPro Web**, and render a checked PowerPoint whose sections goose chooses.                                                                                                                                                                                                                                                |
| **DataPro Desktop**   | `datapro-desktop-mcp` | Work in the **DataPro Desktop** (APX-DataPro) window open on the PC, without the mouse, keyboard or screen and without bringing it to the front: import every file type, manage tables and rows, run DataPro's statistics, draw charts and semiconductor maps (with pictures), transform tables and add columns, build dashboards, export to PowerPoint, manage saved configurations and scripts, open and save workbooks. |
| **YMSPro**            | `ymspro-mcp`          | Operate **APX-YMSPro** in a hidden browser, read-only: open any page of any module, set filters, read tables and charts, CP, WAT and Metrology tools, the user manual, Export to PPT. Nothing appears on the engineer's screen.                                                                                                                                                                                            |

An engineer asks in plain language, without naming tools, files or browser steps, for example:

> Show the recent yield trend for my product, investigate the lowest-yield wafers, compare them with
> their peers in DataPro Desktop, and make a short PowerPoint with the trend and the findings.

Nothing in the package names a user, a PC path or a fixed slide count. Per-user settings and data live
in the user's own folders (see [Configuration](#configuration)).

## Install on a PC

Requirements: Windows 10/11, Node.js 20 or later on PATH, Microsoft Edge (for YMSPro / DataPro Web),
goose Desktop (tested with goose 1.62.0), and DataPro Desktop (APX-DataPro, tested with 4.3.2) for the
Desktop extension. The PC needs access to the npm registry (or the company's mirror) during install.

1. **Install the package** from the release file on the company share (or by name from a company npm
   registry, see [Distributing](#distributing)):

   ```powershell
   npm install -g \\server\share\stellarmind-mcp-0.3.0.tgz
   ```

   The release file holds the compiled code of the three servers, the default settings and this README.
   npm downloads the six libraries it uses (about 48 MB) during the install. It puts `stellarmind-mcp`
   (setup and sign-in) on PATH (`%APPDATA%\npm`), with the three servers goose starts on its own:
   `stellarmind-yield`, `datapro-desktop-mcp` and `ymspro-mcp`.

   The package used to be called `stellarmind-yield-mcp`. On a PC that has it, run
   `npm uninstall -g stellarmind-yield-mcp` first; goose settings, sign-ins and runs carry over.
2. **Add the extensions to goose:**

   ```powershell
   stellarmind-mcp setup
   ```

   This does two things, each after saving a backup of the file it changes:

   - adds **Stellarmind Yield**, **DataPro Desktop** and **YMSPro** to goose's config file
     (`%APPDATA%\Block\goose\config\config.yaml`, shared by goose Desktop and the goose CLI). Only those
     entries are added; every other line of the file stays as it was.
   - sets their 44 tools to **always allow** in goose's `permission.yaml`, next to it, so goose doesn't
     stop to ask before each one in its Manual or Smart approval modes. (In goose's Autonomous mode it
     asks for nothing anyway.) Other tools' permissions are untouched. Use `--ask-first` to skip this.

   Running it again changes nothing. An entry or tool permission you already set differently is left
   alone (exit code 3) unless you run `stellarmind-mcp setup --update`. `--dry-run` shows what would
   change. If goose Desktop is open, quit and reopen it.

   <details><summary>Adding the extensions by hand instead</summary>

   In goose Desktop: Settings → Extensions → Add custom extension, once for each:

   | Field                 | Stellarmind Yield     | DataPro Desktop         | YMSPro         |
   | --------------------- | --------------------- | ----------------------- | -------------- |
   | Type                  | STDIO                 | STDIO                   | STDIO          |
   | Command               | `stellarmind-yield` | `datapro-desktop-mcp` | `ymspro-mcp` |
   | Timeout (seconds)     | `900`               | `900`                 | `900`        |
   | Environment variables | none                  | none                    | none           |

   Keep the timeout at 900: a first import of a large export takes several minutes.


   </details>
3. **Sign in to YMSPro once** (Stellarmind Yield and YMSPro share this sign-in; DataPro Desktop needs none):

   ```powershell
   stellarmind-mcp login
   ```

   An Edge window opens on the portal's sign-in page; sign in there yourself. Afterwards the servers use
   the same profile in a hidden (headless) Edge that they share, so no browser window appears while goose
   works. When the sign-in expires, goose asks you to sign in again in a window like this one.

goose starts the extensions by command name, with no paths. Tested with goose 1.62.0: they load, and a
misspelt command shows "Failed to start extension".

**Update:** install the newer release the same way; the goose entries stay valid.
**Uninstall:** run `stellarmind-mcp setup --remove` first (removes our entries and their tool
permissions; backups kept), then
`npm uninstall -g stellarmind-mcp`.

### Distributing

- **Company portal.** The shipped `config/environments.json` points at the demo portal. Put the company's
  YMSPro / DataPro Web address in it before `npm pack`, so every install uses it with no further step. A
  single user can override it with `%APPDATA%\StellarmindYield\environments.json`.
- **Release file.** `npm pack --pack-destination release` builds and writes the `.tgz`; put it on a share.
- **Company npm registry** (Azure Artifacts, Artifactory, Nexus, GitHub Packages): remove `"private": true`
  from `package.json` and `npm publish` there. Each PC then needs the registry in its npm settings once
  (IT can push this), and installs with `npm install -g stellarmind-mcp` and updates with
  `npm update -g stellarmind-mcp`. Don't publish it to the public npm registry.

## Stellarmind Yield tools

goose passes IDs between tools, never rows, and uses only the steps a request needs.

| Tool                       | What it does                                                                                                                                                                                                           | Main output                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `yms_open_session`       | Reuses the signed-in dedicated profile. Checks the account, the products YMSPro shows and the free DataPro Web workspace slots.                                                                                        | account, products                                            |
| `yms_get_yield`          | Yield trend, record counts and low-yield records. Default window: last 30 days by test time; CP1 and CP2. Keeps the YMS low-yield flag apart from the P05 screen and sets no threshold when the baseline is too short. | `run_id`, `dataset_id`, `dataset_csv`, filters, counts |
| `yms_investigate_wafers` | Compares wafers with peers in the same lot and stage and ranks fail bins by excess percentage points. Findings keep observed loss, suspected cause and evidence needed apart.                                          | findings, missing evidence                                   |
| `datapro_import`         | DataPro **Web** only. Imports the exact export into a private workbook and verifies every cell. Idempotent by checksum; never overwrites a table or workbook.                                                    | workbook link, `table_id`, verification                    |
| `datapro_analyze`        | DataPro Web only. Reads the table back and runs the peer comparison, cross-checked against the export.                                                                                                                 | groups, cross-check                                          |
| `report_create_pptx`     | Renders the sections goose picks, in its order, from verified results only; then reopens the file and checks it.                                                                                                       | `.pptx` path, slide outline, check                         |

**Report sections** (one slide each; a section can repeat with another `record_id`):

| Section                | Shows                                                                                | Needs                                            |
| ---------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `title`              | Product, window, record counts, source                                               | yield                                            |
| `trend`              | Weekly mean yield by stage, counts, low-yield signals                                | yield                                            |
| `lowest_records`     | Lowest records per stage and their gap to lot peers                                  | yield                                            |
| `wafer_detail`       | One wafer vs its lot peers: excess fail bins and drilldown evidence                  | investigation                                    |
| `datapro_comparison` | The DataPro comparison with import verification (`source`: `web` or `desktop`) | verified DataPro import + cross-checked analysis |
| `findings`           | Observed loss, suspected cause (not confirmed), next checks                          | investigation                                    |

With no `sections`, the deck holds every section the run supports (title slide only when asked). A
section without verified data returns `not_ready` and nothing is written. Every figure comes from the
run record and is checked after writing; speaker notes carry the run ID, filters, yield definition and
DataPro table references. An existing file is never replaced unless goose passes `overwrite` after the
user agreed; default report names never collide.

## DataPro Desktop tools

DataPro Desktop is an Electron window over a local backend on `127.0.0.1` (no sign-in). Reads go to that
backend. Changes (load data, open, save) go through the app's own window over a local-only DevTools
port, so tables appear on screen and DataPro's unsaved-changes tracking stays correct.

**The engineer keeps the PC.** Every tool works through DataPro's own code, never the mouse, keyboard or
screen, and never brings DataPro to the front. DataPro can stay behind other windows (not minimized:
Windows stops drawing minimized windows, so pictures need it restored). `datapro_desktop_capture` gives
the agent a picture of what DataPro shows. Popups DataPro raises during a call are read, closed and
returned as `app_messages`; popups already open are listed by status and capture, never closed.

| Tool                                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `datapro_desktop_status`             | Installed / running / connectable, version, open workbook (path, unsaved changes), tables with row and column counts. `launch: true` starts DataPro Desktop with the connector.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `datapro_desktop_import`             | Loads CSV files (`file_paths`, one table) or a Stellarmind dataset (`run_id`) as a new table, then reads it back and verifies row count, columns and every cell. A duplicate name gets a suffix from DataPro; no table is ever replaced. A retry for the same run reuses the verified table. Other files go through DataPro's own loaders: TXT (separator detected), Excel (`sheets`, `merge_sheets`), AD3/AD5, STDF (`stdf_tables`), Klarf, Pin Board, WAT.lot, MDM, S-parameter and the installed plugin parsers (`parser`); each table's rows and columns are reported, and a failed load leaves no empty tables behind. |
| `datapro_desktop_read_rows`          | Up to 200 rows from a table, with column types.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `datapro_desktop_describe_table`     | Statistics from every row read back (n, mean, sd, min, P05, median, P95, max; distinct values for text), optionally per `group_by` group.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `datapro_desktop_analyze`            | For a run: the investigated wafers vs their lot peers from DataPro Desktop's values, cross-checked against the source. Enables the report's `datapro_comparison` section with `source: desktop`.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `datapro_desktop_open_workbook`      | Opens a `.dgz` / `.dgx` / `.dgs` workbook. With unsaved work it stops (`unsaved_changes`), or with `if_unsaved: "ask_in_app"` lets DataPro ask the user in its own Save / Don't save dialog. Never discards work.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `datapro_desktop_import_formats`     | The formats above, the STDF output tables, the plugin parsers installed in this DataPro, and DataPro's own Import menu for this version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `datapro_desktop_create_table`       | A new table from column names and rows of values; every cell read back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `datapro_desktop_table`              | Rename (refuses a name already open), duplicate, delete (`confirm` after the user agreed), freeze, unfreeze.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `datapro_desktop_edit_rows`          | Add empty rows; set columns to a value in chosen rows (read back); delete chosen rows (`confirm`). Rows by `indexes`, `ranges` or `where` conditions (eq, ne, lt, le, gt, ge, in, not_in, contains, empty, not_empty).                                                                                                                                                                                                                                                                                                                                                                                                          |
| `datapro_desktop_filter_rows`        | Filter Out / Filter In the chosen rows, or reset; returns how many rows are filtered out. Rows stay in the table.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `datapro_desktop_export_table`       | A table (or some columns) to CSV, Excel or HTML. Never replaces a file unless `overwrite`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `datapro_desktop_capture`            | A PNG of the DataPro window taken from the app itself (works behind other windows, ~150 ms), returned as an image and saved; lists open popups.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `datapro_desktop_statistics_catalog` | DataPro's statistical analyses (82: distribution, hypothesis tests, ANOVA, regression and ML models, clustering, PCA/PLS, ARIMA, curve fitting, CPK, SPC and attribute charts, gage studies, reliability, sample size) with each one's parameters, defaults, an example and result fields; status per analysis (68 verified on 4.3.2).                                                                                                                                                                                                                                                                                                  |
| `datapro_desktop_statistics`         | Runs one with DataPro's own engine on a table and returns the numbers; optional `rows` (index, range, where). Columns and parameter names are checked first, percent confidence becomes a fraction, unset settings take DataPro's usual values. Adds nothing to the workbook; long results are cut and saved in full to a file. Pareto is counted by the connector (DataPro has no backend call for it).                                                                                                                                                                                                                              |
| `datapro_desktop_chart_catalog`      | DataPro's 33 charts (scatter, scatter matrix, XXY/XYY, line, wide line, area, polar, box, simple box, violin, histogram, CDF, Q-Q, P-P, interval, bar, 3D bar, combination, pie, mosaic, 3D scatter, contour, surface, heat map, ternary, parallel, sankey, gantt, cross table) with their roles.                                                                                                                                                                                                                                                                                                                                       |
| `datapro_desktop_chart`              | Adds a chart sheet from a table the way the Graph menu does, lets DataPro draw it, and returns what DataPro plotted (per panel and series: points, ranges), axis ranges, legend, DataPro's own objection if any (`problem`), and a picture of the chart from the app. Roles by DataPro name or short name (x, y, y2, z, color, rows, columns, pages…); aggregated roles take `Mean(col)`, `Count(col)`…; columns and required roles are checked first. 29 charts verified on 4.3.2.                                                                                                                                             |
| `datapro_desktop_sheets`             | Lists the workbook's sheets with their chart type; pictures a sheet (shown inside DataPro, drawn, pictured from the app); renames; deletes (`confirm`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `datapro_desktop_transform`          | Creates a new table by pivot, unpivot, transpose, sort, filtered or sampled subset, join or append. Returns the table id, schema, row count and first five rows. The output name must be unique.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `datapro_desktop_columns`            | Applies formula, Box-Cox or Johnson SB normalization, grouping, model or lookup columns, or brings in rows. Formula references use brackets, e.g. `[V] * 2`. Renaming applies to source columns. Deleting columns requires `confirm: true`.                                                                                                                                                                                                                                                                                                                                                                                         |
| `datapro_desktop_map`                | Draws wafer, bin, site, reticle, defect, bin-percent and composite maps as native sheets. Choose X/Y columns and a measured value or bins. Composite maps take color, label and scatter layers with per-layer tables and explicit wafer geometry. The result includes the map picture and plotted-data file.                                                                                                                                                                                                                                                                                                                            |
| `datapro_desktop_dashboard`          | Creates a new Dashboard sheet laying out existing sheets and tables (grid, side by side or stacked). Sheet types DataPro's dashboard can't hold are refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `datapro_desktop_export_ppt`         | Exports chosen sheets, in order, to a .pptx with DataPro's own PowerPoint export and checks the file has slides. Never replaces an existing file unless `overwrite` after the user agreed.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `datapro_desktop_configuration`      | Lists, reads, saves and deletes DataPro's saved wafer geometry, wafer zone, color map, formula snippet, STDF loader and CP/FT loader configurations. Never replaces one without `overwrite`; delete needs `confirm`.                                                                                                                                                                                                                                                                                                                                                                                                                |
| `datapro_desktop_scripts`            | DataPro's local Python/R script library: list (with each script's sha256), create, run into new tables, delete (`confirm`). A run executes native Python/R with the Windows user's permissions, so it first returns `confirmation_required` and runs only with the approved script's sha256 and `confirm: true`; the script source never crosses MCP.                                                                                                                                                                                                                                                                             |
| `datapro_desktop_save_workbook`      | Saves the workbook (data embedded) as `.dgz`. Never replaces an existing file, the open workbook's own file included, unless `overwrite` after the user agreed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

**The connector port.** DataPro Desktop allows one running copy, and the DevTools port only exists when
that copy was started with it. `datapro_desktop_status` with `launch: true` starts DataPro with the port
(default 9335, local only). If DataPro is already open without it, the tool returns `restart_required`;
the user saves and closes DataPro, then goose launches it again. The server never closes DataPro. Any
local program can use that port while DataPro runs, so only use it on a personal PC.

DataPro Desktop is never a silent substitute for DataPro Web: goose uses it only when the user asks for
DataPro Desktop.

## YMSPro tools

The YMSPro extension provides 31 tools. It lets goose operate APX-YMSPro the way an engineer does, without using the
engineer's screen: every page runs in a hidden (headless) Edge that reuses the YMSPro sign-in. It is
**read-only**. Requests that would change YMSPro data are blocked before they leave the PC and reported
as `blocked_writes`. This covers settings, specs, comments, wafer tags, saved filters, and the page
layout and filter state YMSPro saves for your account.

**Any page** (all modules in YMSPro's menu: Summary, CP, FT, WAT, Metrology, Defect, WIP, FDC, RMA,
AOI, BUMP, Assembly, Special and Monitor Analysis, SLT, Config):

| Tool                      | What it does                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `ymspro_status`         | Account, read-only mode, open pages. `sign_in: true` opens the sign-in window and waits while the user signs in. |
| `ymspro_pages`          | Every page this account can open, live from YMSPro's menu (156 on the demo portal).                                |
| `ymspro_manual`         | Search and read the live APX-YMSPro user manual.                                                                   |
| `ymspro_open_page`      | Opens a page through YMSPro's menu and returns an accessibility snapshot with element refs.                        |
| `ymspro_snapshot`       | Reads the page again, or one part of it.                                                                           |
| `ymspro_act`            | Click, double/right click, hover, fill, press, select, check, scroll, drag (box selection), wait.                  |
| `ymspro_read_tables`    | The tables on the page, including YMSPro's own grids; scrolls to read every row; optional CSV.                     |
| `ymspro_capture`        | PNG of a chart, wafer map, table or the page; adds it to the picture cart.                                         |
| `ymspro_export_pptx`    | Picture cart to a new PowerPoint file (never overwrites).                                                          |
| `ymspro_page_api_calls` | The API calls behind the page and their full responses: the exact data behind each chart.                          |
| `ymspro_query_table`    | Every row of a YMSPro analysis table by its table id; CSV.                                                         |
| `ymspro_close_page`     | Closes a hidden page.                                                                                              |

**Typed CP tools** (same requests the pages send, so the numbers match YMSPro):

| Menu                   | Tools                                                                                                                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (any CP page's filter) | `ymspro_filter_values`: product families, test types, lots, any filter column.                                                                                                                                                                                 |
| CP > Single Product    | `ymspro_cp_yield_bin_pareto` (card, bin pareto, yield trend, lowest wafers, wafer table), `ymspro_cp_stacked_map` (die-level yield, radial and quadrant profile), `ymspro_cp_site_analysis`, `ymspro_cp_zonal_analysis`, `ymspro_cp_reticle_analysis`. |
| CP > Multi Products    | `ymspro_cp_multi_product_yield` (several products and test types), `ymspro_cp_yield_summary` (year/quarter/month/week), `ymspro_cp_wafer_bin_maps` (bin counts and ring yield per wafer, die file).                                                        |
| CP > SP/WS Analysis    | `ymspro_cp_sp_parameters` (overview with Cpk/Cp/Pp/Ppk), `ymspro_cp_sp_fail_pareto`, `ymspro_cp_sp_parameter_detail` (distribution by lot/wafer/tester, die-level map), `ymspro_cp_sp_by_site`.                                                          |
| CP > Test Check        | `ymspro_cp_test_performance` (retest and yield by facility/tester/probe card, tester usage), `ymspro_cp_retest` (retest analysis and retested dies).                                                                                                         |

**WAT and Metrology**

| Tool                        | Coverage                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ymspro_wat_trend`        | Parameter Overview, By Parameter, OOS Ratio, Cpk Trend and Drift Detection. Choose a WAT test type such as WAT1. Missing capability values are returned as null. |
| `ymspro_metrology_trend`  | Parameter Overview, By Parameter, Cpk Trend and Drift Detection. Use the parameter, step key and pad from the overview to select a measurement.                  |
| `ymspro_wat_impact`       | CP, CP SP/WS and FT at wafer, zone and site-zone level. The demo offers FT SP at wafer and site-zone level.                                                      |
| `ymspro_metrology_impact` | CP at wafer or zone level, SP/WS and WAT at wafer level. Returns the correlation rows and filter request when available.                                         |

Trend tools accept lot and date filters. Use `offset` and `limit` to page through results. Impact tools open the all-time wizard with its current selections. Set `configure_only` to adjust filters or parameters first. If YMSPro requests a selection, use the snapshot and `ymspro_act`, then resume with the same target, level and `page_id`. Close the page when finished.

Other pages (SP/WS Correlation, Parameter Gallery, P/F Map, Sensitivity, Compare to FT, Test
Commonality, and the other modules) get typed tools batch by batch. Until then goose uses them through
the page tools above.

Outputs go to `<data>\ymspro\` (`captures`, `tables`, `downloads`, `reports`).

## Configuration

**Folders**

| What                                                              | Where                                                            |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| User settings (override the shipped defaults)                     | `%APPDATA%\StellarmindYield\` (`STELLARMIND_CONFIG_DIR`)     |
| Runs, datasets, reports, browser profiles, staged Desktop imports | `%LOCALAPPDATA%\StellarmindYield\` (`STELLARMIND_STATE_DIR`) |
| Shipped defaults                                                  | `config/` inside the installed package                         |

**Settings files** (each looked up in the user settings folder first, then the shipped `config/`):

| File                        | Purpose                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `environments.json`       | Portal base URL, page paths, browser channel, profile folder (relative paths live under the state folder), local CDP port, `defaultEnvironment`.                             |
| `sources.json`            | Per product, a YMSPro export file used **only** when live YMSPro lacks that product; results and slides say when it was used. Template: `config/sources.example.json`. |
| `products/<product>.json` | Optional bin legend and categories; live YMSPro runs build one from the YMSPro bin legend.                                                                                     |
| `datapro-desktop.json`    | Optional: `{ "exe": "...", "debugPort": 9335, "launchTimeoutSeconds": 120 }`.                                                                                                |

**Environment variables (all optional)**

| Variable                                                                                              | Effect                                                                                                    |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `STELLARMIND_ENV`                                                                                   | Environment when a call names none (else `defaultEnvironment`).                                         |
| `STELLARMIND_ENV_FILE`, `STELLARMIND_SOURCES_FILE`                                                | Use these files instead of the lookup above.                                                              |
| `STELLARMIND_DATA_DIR`                                                                              | Runs, datasets and reports (default `<state folder>\data`).                                             |
| `STELLARMIND_BROWSER_PATH`                                                                          | Browser executable; default found from the Windows App Paths registration or the usual install folders.   |
| `STELLARMIND_HEADLESS`                                                                              | `0` to use a visible browser window instead of the shared hidden one (to watch the browser work).       |
| `DATAPRO_DESKTOP_EXE`                                                                               | APX-DataPro.exe; default found from its `datapro-app:` link registration, App Paths or install folders. |
| `DATAPRO_DESKTOP_DEBUG_PORT`, `DATAPRO_DESKTOP_LAUNCH_TIMEOUT_S`, `DATAPRO_DESKTOP_BACKEND_URL` | Connector port, launch wait, backend override.                                                            |

**Outputs**: decks in `<data>\reports\`, run records with every tool step in `<data>\runs\<run_id>\`,
DataPro Web import ledgers in `<data>\datasets\<dataset_id>\`.

## Credentials

No credentials pass through goose, the tools or the logs. The YMSPro / DataPro Web session lives in a
dedicated Edge profile under the state folder, not your everyday browser profile; the session cookie is
not returned, logged or written by this code. An expired session returns `login_required` (never "zero
wafers") and opens the sign-in page; sign in, then ask goose to continue. DataPro Desktop needs no
credentials.

## Development

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm pack --pack-destination release
```

| Command                                                       | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                                  | 90 tests: YMSPro WAT and Metrology filter shapes, grouped statistics, absent capability, ambiguous steps and impact responses, plus the YMSPro read-only guard, CP filters, bin pareto / stacked map / site / multi-product / bin map / SP fail pareto computations, snapshot cleanup, manual search and Export to PPT; the yield engine, the four failure cases (expired login, no recent data, missing drilldown fields, upload timeout without a second upload), report sections (any order and count, not_ready, no silent overwrite) and goose setup (adds only its three entries and its tools' permissions, never replaces what the user set unless asked, removes cleanly).; DataPro Desktop map options, dashboard layout, PowerPoint export (verified deck, no overwrite), script inputs and outputs, transforms, column operations, chart options (DataPro's item forms, roles, checks), statistics request building and catalog, row selection, run encoding and format detection; the yield engine, the four failure cases (expired login, no recent data, missing drilldown fields, upload timeout without a second upload), report sections (any order and count, not_ready, no silent overwrite) and goose setup (adds only its two entries and its tools' permissions, never replaces what the user set unless asked, removes cleanly). |
| `npm run e2e`                                               | The yield server over MCP against the live portal (needs a signed-in session): 2,613 records; S9252022_16 CP1 41.12% vs 87.43% for 24 lot peers; DataPro Web import verified; retries don't duplicate; default and agent-chosen decks open in python-pptx.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `npm run e2e:desktop -- <outDir> <csv> [run_id]`            | The Desktop server over MCP against the open DataPro Desktop: import and verify, rename instead of replace, describe, read, unsaved-work stop, run import (216,879 cells, 0 mismatched), cross-checked analysis, report with the Desktop comparison, save without silent overwrite, reopen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node scripts/desktop-batch1-e2e.mjs <outDir> [demoFolder]` | Desktop batch 1 over MCP against the open DataPro Desktop: CSV/TXT/Excel/STDF/S-parameter/MDM imports (Klarf, WAT.lot, AD3 when the demo folder has samples), wrong format refused, create/duplicate/rename/delete tables, set/add/delete rows, filter out/reset, CSV/Excel/HTML export without silent overwrite, off-screen picture; checks DataPro never came to the front, no popup left, and the workbook ends with the tables it started with. `demoFolder` is DataPro's Demo_Workbooks_2026.02 folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `node scripts/desktop-batch2-e2e.mjs <outDir>`              | Desktop batch 2 over MCP: one-way ANOVA F, two-sample t and linear-regression coefficients cross-checked against independent calculations; row selection; chi-square, Kruskal-Wallis, Mann-Whitney, proportions, logistic, tree, k-means, PCA, CPK, I-MR, P chart, Gage R&R, lifetime, Pareto, sample size; refusals for unknown columns/parameters; workbook unchanged, DataPro never brought to the front.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `node scripts/desktop-batch3-e2e.mjs <outDir>`              | Desktop batch 3 over MCP: every chart in the catalog drawn on a test table with its picture; the scatter's series, point count and X range checked against the table; role and column refusals; DataPro's own objection returned (gantt without time columns); sheets listed, renamed, pictured, deleted; workbook back to its tables and sheets, no popup left, DataPro never brought to the front.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `node scripts/desktop-batch4-e2e.mjs <outDir>`              | Checks all seven table transforms, formula values, grouping, Box-Cox round trip, lookup, appended rows, rename and confirmed deletion on disposable fixtures. Checks original table and sheet ids, popups and foreground transitions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `node scripts/desktop-batch5-e2e.mjs <outDir>`              | Draws and pictures all seven semiconductor maps, checks per-die values and bin fractions against fixture rows, and verifies original workbook table and sheet ids, popups and foreground transitions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `node scripts/desktop-batch6-e2e.mjs <outDir>`              | Saves, reads and deletes wafer, zone and color configurations; creates, runs (with the sha256 approval) and deletes a Python script and checks its output table; builds a dashboard from a chart and a table and exports it to PowerPoint, checking the slides and the overwrite refusal; workbook, script library and configurations back to where they started, DataPro never brought to the front. Needs DataPro's Python with pandas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run e2e:ymspro`                                        | The YMSPro server over MCP against the live portal (needs a signed-in session), 51 checks covering WAT and Metrology trends and impact wizards, plus catalog, manual, filter values, CP tools matching the page (78.39%, Pass 371,557, Cont_Fail 41,414), Multi Products / SP/WS / Test Check tools cross-checked against them and each other, hidden page driving, table reading, capture, Export to PPT, other modules opening, and the write block (typed and from a page).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `node scripts/stdio-check.mjs`                              | All three servers: stdout carries MCP messages only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run check-secrets`                                     | The session token appears in no goose log or session, nor in the data folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Known limits

- **DataPro Desktop 4.3.2 charts:** contour fails inside DataPro's drawing code in tests (invalid value: NaN); combination and interval plot kept loading in tests; gantt needs date/time start and end columns. A chart is drawn on its sheet's tab inside DataPro (the window is not brought to the front), so the sheet shown in DataPro changes. DataPro must not be minimized for charts to draw and be pictured (it can stay behind other windows).
- **DataPro Desktop 4.3.2 statistics:** distribution fit fails inside DataPro's own Python (missing module), and hierarchical clustering fails unless DataPro runs as administrator (it writes a log under Program Files). Variance Component has no backend call in 4.3.2; DOE design generators are not wired up yet. DataPro's Filter Out marks do not apply to statistics; use `rows`.
- **ProductCS isn't in the demo's live YMSPro.** For it the server uses the export file configured in
  `sources.json` and says so in every result and on every slide.
- **No wafer maps or probe-site data.** Investigations list them as missing evidence.
- **No native DataPro charts.** Comparisons are computed from values read back from DataPro and
  cross-checked; the charts are drawn in the deck.
- **DataPro Web allows 5 open workspaces per user.** The server closes every workspace it opens; if all 5
  are taken, the tools return `workspace_limit` and list them.
- **DataPro Desktop's own `datapro-app://addTableFromCSV` link fails in 4.3.2** (the backend rejects the
  table ID it sends), which is why the connector loads data through the app window instead.
- **The YMSPro extension provides read-only tools for CP, WAT and Metrology.** Other modules work
  through the page tools (open, act, read tables, capture); typed tools for them come batch by batch.
  Changing YMSPro data (settings, specs, comments, tags) is blocked until a later release adds it behind
  an explicit confirmation. Because YMSPro saves each page's layout and filters to your account, that
  save is blocked too, so pages the agent opens don't change what you see when you open them.
- **No zonal or reticle zone data on the demo portal.** Its zone definitions are empty, so those tools
  return YMSPro's own message ("The zonal information is empty") instead of numbers.
