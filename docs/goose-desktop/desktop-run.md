# Session Export: ProductCS wafer yield analysis

*Total messages: 40*

---

### User:
Show the recent ProductCS yield trend, investigate the lowest-yield wafers, compare them with their peers in DataPro Web, and generate a three-slide PowerPoint.

---

### Assistant:
#### Tool Call: `load_skill` (namespace: `Tool`)
**Arguments:**
*   **name**: `pptx`

---

#### Tool Response:
# Loaded Skill: pptx (skill)

Use this skill any time a .pptx or .potx file is involved in any way — as input, output, or both. This includes: creating slide decks, pitch decks, or presentations as PowerPoint (.pptx) files; reading, parsing, or extracting text from any .pptx or .potx file (even if the extracted content will be used elsewhere, like in an email, summary, or creating a different type of slide deck); editing, modifying, or updating existing presentations; combining or splitting slide files; working with templates (.potx), layouts, speaker notes, or comments. Trigger whenever the user asks for a PowerPoint or .pptx file, or references a .pptx or .potx filename, regardless of what they plan to do with the content afterward. However, when the user asks for a deck, slides, a slide deck, or a presentation without naming a file format, default to using a dedicated slide-deck artifact type or a separate slides skill if this session offers one; otherwise, use this skill.

## Content

# PPTX creation, editing, and analysis

If this session offers a dedicated slide-deck artifact type or a separate slides skill, and the user has neither asked for a PowerPoint/.pptx file nor supplied a .pptx/.potx file to edit, fill in, or convert, build the deck with that type or skill instead. A .pptx/.potx file given only as source material or as an example for a new deck ("make another deck like this one") does not count as supplied: read it with this skill, then build the new deck with that type or skill. This skill remains the right tool for producing .pptx files and for reading, editing, templating, or converting existing .pptx/.potx files.

A `.pptx` is a ZIP archive of XML files. Choose your approach by task:

| Task | Approach |
|---|---|
| **Create** a new deck | Write a `pptxgenjs` script — see gotchas below — and build it as a [structured deck](#structured-decks) unless the user asks for a quick throwaway |
| **Edit** an existing deck, or build from a template | unpack → edit `ppt/slides/slideN.xml` → zip |
| **Read** content | `python scripts/slide_text.py deck.pptx` (one block per slide under `<!-- Slide number: N -->` markers); visual grid: `python scripts/thumbnail.py deck.pptx` |

## Scripts

Paths are relative to this skill's directory. Everything else is plain Python, `node`, or shell.

| Script | What it does |
|---|---|
| `scripts/slide_text.py deck.pptx` | Every slide's title, text, tables, chart data (scatter and bubble charts: series names only), picture alt text and speaker notes, as markdown. Reads `.potx` too. `[Wingdings font: ü]` is a character that the font draws as another sign |
| `scripts/thumbnail.py deck.pptx [prefix]` | Labeled grid of every slide, for picking template layouts. `.pptx` only. Pass `prefix` — it defaults to `thumbnails`, which overwrites the grids of any other deck done in the same directory |
| `scripts/add_slide.py unpacked/ slide2.xml [--after slideN.xml]` | Duplicate a slide (or a `slideLayoutN.xml`) with all the package bookkeeping. Also takes a `.pptx` directly with `-o out.pptx` |
| `scripts/clean.py unpacked/` | Delete slides, media, and rels no longer referenced. Run **after** `<p:sldIdLst>` is final |
| `scripts/apply_theme.js` | Node module: `const { applyTheme } = require("<this skill's directory>/scripts/apply_theme.js")`. `await applyTheme("deck.pptx", THEME)` after `pres.writeFile()` writes `THEME`'s colors and name (escaped for XML) into the deck's theme, for [structured decks](#structured-decks). Also a CLI: `node scripts/apply_theme.js deck.pptx theme.json` |
| `scripts/office/validate.py deck.pptx [--original src.pptx]` | Schema, relationship, content-type, chart and slide checks; each failure names its fix. Pass `--original` for any template-derived deck — it baselines the schema checks against the template, so the template's own XSD errors don't read as yours |
| `scripts/office/soffice.py --headless --convert-to pdf deck.pptx` | LibreOffice wrapper — bare `soffice` hangs in this sandbox |

## Creating with pptxgenjs — gotchas

`pptxgenjs` is preinstalled — do not run `npm install` first; write the script and `require('pptxgenjs')` directly. Only if that require fails: `npm install pptxgenjs`. The model knows the API; these are the footguns:

- **Set `pres.layout` before adding slides.** The default canvas is `LAYOUT_16x9` = **10" × 5.625"**, not 13.3" wide. Coordinates past the edge are written, not clamped — the shape just isn't on the slide. (`LAYOUT_WIDE` is 13.3" × 7.5".)
- **Hex colors: never `#`, never 8 digits.** `color: "FF0000"`. Both `"#FF0000"` and alpha baked into the hex (`"00000020"`) **corrupt the file**. For translucency: `transparency: 0-100` on fills and images, `opacity: 0.0-1.0` on shadows — each is silently ignored on the other.
- **pptxgenjs mutates option objects in place** (converts values to EMU on first use). Never share one `shadow`/options object across two `add*` calls — build a fresh object each time.
- **Shadow `offset` must be ≥ 0** — a negative offset corrupts the file. To cast a shadow upward, use `angle: 270` with a positive offset.
- **`letterSpacing` is silently ignored** — the real option is `charSpacing`.
- **Lists:** `bullet: true` on each item, never a literal `•` (renders double bullets). Set `breakLine: true` on every array item except the last. Space bulleted paragraphs with `paraSpaceAfter`, not `lineSpacing` (huge gaps).
- **One `new pptxgen()` per output file** — never reuse an instance.
- **`rectRadius` only works on `ROUNDED_RECTANGLE`**, not `RECTANGLE`.
- **Gradient fills aren't supported** — use a gradient image as the background instead.
- **Every `addText` call without a `placeholder` needs `isTextBox: true`** — without it the shape lacks `txBox="1"`, so screen readers announce the text as a "graphic" instead of a text box. No visual change.
- **Text boxes have built-in internal padding** — set `margin: 0` whenever text must align with a shape, line, or icon at the same x.
- **Speaker notes go in `slide.addNotes("...")`** (plain text, once per slide), never in a text box on the slide.
- **Keep charts native.** Use `addChart()` for everything PowerPoint can chart (pass an array of `{type, data, options}` for combos). For PowerPoint-native features the library doesn't expose (trendlines, error bars), compute the extra series yourself or post-process the generated OOXML — do not fall back to a rendered image. Only chart types PowerPoint has no native form for (Sankey, network, chord) go in as images.
- **Default charts render bare** — no title, no data labels, dated palette. Set `showTitle` + `title`, `showValue: true` + `dataLabelPosition`, `chartColors: [...]` from your palette, and quiet the frame (`catAxisLabelColor`/`valAxisLabelColor`, `valGridLine: { color, size }`, `catGridLine: { style: "none" }`, `showLegend: false` for a single series).
- **On a stacked bar or column chart, `dataLabelPosition` must be `ctr`, `inEnd`, or `inBase`.** `outEnd` **corrupts the file**.
- **A combo series using `secondaryValAxis`/`secondaryCatAxis` needs both `valAxes` and `catAxes` on the chart options, two entries each.** Without them pptxgenjs writes axis *ids* it never declares, and PowerPoint **discards that chart** and reports the file as corrupt. Supplying only `valAxes` is not enough.
- **After `writeFile()`, run `python scripts/office/validate.py deck.pptx`.** It reports many of the chart and slide-XML faults PowerPoint refuses or repairs, the two above among them, and names the fix for each. Fix them in your generator, not by hand-editing the packed XML.
- **Never reorder the children of `<p:presentation>`.** pptxgenjs writes `<p:notesMasterIdLst>` right after `<p:sldIdLst>` and points both masters at one theme part. PowerPoint reads that happily — move the element and the same deck becomes unopenable.
- **Icons:** render `react-icons` to SVG (`ReactDOMServer.renderToStaticMarkup`), rasterize with `sharp` at ≥256px, and insert via `addImage({ data: "image/png;base64," + buf.toString("base64") })` — the `image/png;base64,` prefix is required (`react-icons`, `react`, `react-dom`, and `sharp` are preinstalled — `npm install react-icons react react-dom sharp` only if a require fails).
- **`defineSlideMaster()` creates a slide *layout*, not a master** — one `slideLayoutN.xml` per call, under a single master you cannot change. Call them layouts when talking to the user.
- **`pres.company` and a `defineSlideMaster()` `title` are written into the XML unescaped** — an `&` in either (`"Harrow & Sons"`) leaves `docProps/app.xml` or the layout unparseable, and `validate.py` fails. Write `&amp;` there, and in the matching `masterName`. `title`, `subject`, `author`, section titles, `objectName`, notes and slide text are escaped for you.

### Structured decks

A deck built on a theme, layouts, placeholders and sections can be restyled in one place and edited in PowerPoint without fighting it. Build every new deck this way unless the user asks for a quick throwaway.

1. **Theme first:** `const THEME = { name, headFontFace, bodyFontFace, colors: { dk1, lt1, dk2, lt2, accent1 … accent6, hlink, folHlink } }`, colors in hex. `pres.theme` takes the two fonts and nothing else. Name no font after that — titles get the heading font, other text the body font — except on chart text, which is hard-coded Arial: give its `*FontFace` options `"+mn-lt"` (theme body font; `"+mj-lt"` is the heading font).
2. **`const C = pres.SchemeColor` for every color** — `C.text1`/`C.text2` are `dk1`/`dk2`, `C.background1`/`C.background2` are `lt1`/`lt2`. These take hex only, read from `THEME`: `valGridLine.color`, `catGridLine.color`, `shadow.color`, and on a one-series bar chart `invertedColors` or more than one `chartColors`. A scheme color there is written as `<a:srgbClr val="bg2"/>` without complaint, and being hex, these will not follow a later change of theme.
3. **Sections:** `pres.addSection({ title })` just before that section's first slide, then `sectionTitle` on every `addSlide`. A slide without one — or, when sections are all declared up front, a table's auto-paged continuation slides — lands in a stray "Default-N" section.
4. **One layout per slide frame** (`defineSlideMaster()`): title, section divider, title only, chart + commentary, table; dark and light variants if the design alternates. Text regions are named placeholders carrying position, size, weight and `color` — chart, image and table placeholders need a `color` too, or prompt text and arrays of runs come out hard-coded `000000`. Footer text, logo and `slideNumber` go on the layout, never on a slide.
5. **Fill by name:** `addSlide({ masterName, sectionTitle })`, then `addText("…", { placeholder: "title" })` with no position, size or color — the placeholder's own options win, and anything it doesn't set (italic, `align`, `fontFace`) still applies; style one run with `[{ text, options }]`. A misspelt `placeholder` or `masterName` fails silently (a stray text box at 0,0; the blank layout). Only `title`, `body` and `chart` placeholders fill by name alone: `addImage({ placeholder })` takes the placeholder's x and y but not its size (a 1" × 1" picture) — pass `w`/`h` too. `addTable({ placeholder })` takes its x and y only — always pass `w`; when it auto-pages it ignores the placeholder and runs off the slide, so also pass `x`, `y` and `autoPageSlideStartY` (same as `y`, or continuation pages are laid out from the top margin), give the layout a `margin` whose bottom clears the footer, and fill the continuation slides' titles through `slide.newAutoPagedSlides`.
6. **A layout is the frame, not the "layout" Design Ideas means.** Cards, icons, stat callouts and images are still composed slide by slide on top of it, in scheme colors, each with an `objectName` — every Design Idea applies, and most content slides sit on the title-only layout.
7. **Write, then apply the theme:** `await pres.writeFile({ fileName: "deck.pptx" })`, then `await applyTheme("deck.pptx", THEME)`. pptxgenjs cannot write theme colors: until this runs, scheme colors resolve to Office's stock palette. It throws, changing nothing, on a scheme color in a hex-only option — fix what it names and rebuild.

## Editing existing decks and templates

Pick layouts first: `python scripts/thumbnail.py template.pptx template-thumbs` writes a labeled grid of every slide and prints the file(s) it created — `template-thumbs.jpg`, split into `template-thumbs-N.jpg` past 12 slides. **Always pass that second argument, named after the deck.** It defaults to `thumbnails`, so two decks thumbnailed in one directory silently overwrite each other's grids — the first deck's are simply gone (template analysis only — visual QA needs the full-resolution renders from [Converting to Images](#converting-to-images); it only accepts `.pptx`, so copy a `.potx` to a `.pptx` name first). Use it with `slide_text.py` to map each content section onto a template slide, and vary the layouts — don't put every section on the same title-and-bullets slide.

```bash
python3 -c "import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall('unpacked')" deck.pptx
python scripts/add_slide.py unpacked/ slide2.xml --after slide2.xml   # duplicate a slide (or slideLayoutN.xml); prints the new slide's path
# reorder / delete slides = edit <p:sldIdLst> in ppt/presentation.xml
python scripts/clean.py unpacked/                                     # after deletions: removes orphaned slides, media, rels
# edit slide content in ppt/slides/slideN.xml
(cd unpacked && rm -f ../out.pptx && zip -XrDy ../out.pptx .)         # zip from INSIDE the dir; rm first or deleted parts survive
python scripts/office/validate.py out.pptx --original deck.pptx
```

- **Do all structural work — add, delete, reorder — before editing any slide's content.** `add_slide.py` copies a slide file verbatim, so duplicating after you edit clones the edited content; and `clean.py` deletes any slide missing from `<p:sldIdLst>`, including one you just wrote.
- **Never copy a slide file by hand** — `add_slide.py` does every registration a new slide needs and reports what it made (`Created ppt/slides/slide17.xml from slide2.xml`). It also works directly on a file: `add_slide.py deck.pptx slide2.xml -o out.pptx` — **pass `-o`, or it rewrites the input deck in place.** A duplicated slide still *references* its source's chart/SmartArt/embedded-object parts rather than cloning them, so editing one slide's chart changes the other's.
- **If you use `python-pptx`**, three things it won't do: duplicate a slide (its only entry point is `add_slide(layout)`), preserve formatting through `text_frame.text = "..."` (that collapses the paragraph to a single unstyled run — assign `run.text` instead), or read the SVG/EMF most template art uses (`add_picture` raises `UnidentifiedImageError`).
- Legacy `.ppt` must be converted first: `python scripts/office/soffice.py --headless --convert-to pptx file.ppt`. `.potx` templates unpack and pack identically — keep the `.potx` extension on the output.
- To reuse a template icon or image, duplicate a slide or layout that already contains it.

When filling in a template:

- If you script an XML transform, parse with `defusedxml.minidom` — round-tripping OOXML through `xml.etree.ElementTree` rewrites namespace prefixes and corrupts the deck.
- **Template slots ≠ source items.** If the template shows 4 team members and you have 3, delete the 4th member's entire group (image + text boxes), not just its text — then check for orphaned visuals in QA.
- One `<a:p>` per list item — never concatenate items into a single paragraph. Copy the sibling `<a:pPr>` to preserve spacing, and put `b="1"` on the `<a:rPr>` of titles, section headers, and inline labels (`Status:`, `Owner:`).
- Let bullets inherit from the layout; only add `<a:buChar>`, `<a:buAutoNum>` (numbered), or `<a:buNone>` to override — never a literal `•` in the text.

## Deck content and flow

- **One message per slide.** A deck goes theme by theme, message by message.
- **A common structure is the pyramid:** the main message up front, an executive summary that previews the sections, the sections themselves, then a conclusion, usually with next steps that act on the findings.
- **Match the structure to the size of the deck.** A short deck might not need an introduction and a conclusion; a long deck might need dividers between topics.
- **Build toward what the deck is for:** a decision, consensus, a celebration, resolving a disagreement, or opening a discussion.
- **Build for how it will be used.** A live deck gets narration and possibly discussion; a pre-read has to carry the whole narrative itself. An executive audience in a live meeting needs few words and highly visual slides. Detailed, word-heavy slides are sometimes right for subject-matter experts or for a deck read offline. Analytical reports lean on charts and tables.
- **Size a live deck to the talk:** about 1.5 to 2 minutes per slide, with time left for questions if there will be any.

## Design Ideas

**Don't create boring slides.** Plain bullets on a white background won't impress anyone. Consider ideas from this list for each slide.

### Before Starting

- **Pick a bold, content-informed color palette**: The palette should feel designed for THIS topic. If swapping your colors into a completely different presentation would still "work," you haven't made specific enough choices.
- **Dominance over equality**: One color should dominate (60-70% visual weight), with 1-2 supporting tones and one sharp accent. Never give all colors equal weight.
- **Dark/light contrast**: Dark backgrounds for title + conclusion slides, light for content ("sandwich" structure). Or commit to dark throughout for a premium feel.
- **Commit to a visual motif**: Pick ONE distinctive element and repeat it — rounded image frames, icons in colored circles. Carry it across every slide. **Do not use a color bar or accent stripe as your motif** (see Avoid list).

### Color Palettes

Choose colors that match your topic — don't default to generic blue. Use these palettes as inspiration:

| Theme | Primary | Secondary | Accent |
|-------|---------|-----------|--------|
| **Midnight Executive** | `1E2761` (navy) | `CADCFC` (ice blue) | `FFFFFF` (white) |
| **Forest & Moss** | `2C5F2D` (forest) | `97BC62` (moss) | `F5F5F5` (cream) |
| **Coral Energy** | `F96167` (coral) | `F9E795` (gold) | `2F3C7E` (navy) |
| **Warm Terracotta** | `B85042` (terracotta) | `E7E8D1` (sand) | `A7BEAE` (sage) |
| **Ocean Gradient** | `065A82` (deep blue) | `1C7293` (teal) | `21295C` (midnight) |
| **Charcoal Minimal** | `36454F` (charcoal) | `F2F2F2` (off-white) | `212121` (black) |
| **Teal Trust** | `028090` (teal) | `00A896` (seafoam) | `02C39A` (mint) |
| **Berry & Cream** | `6D2E46` (berry) | `A26769` (dusty rose) | `ECE2D0` (cream) |
| **Sage Calm** | `84B59F` (sage) | `69A297` (eucalyptus) | `50808E` (slate) |
| **Cherry Bold** | `990011` (cherry) | `FCF6F5` (off-white) | `2F3C7E` (navy) |

### For Each Slide

**Every slide needs a visual element** — image, chart, icon, or shape. Text-only slides are forgettable.

**Layout options:**
- Two-column (text left, illustration on right)
- Icon + text rows (icon in colored circle, bold header, description below)
- 2x2 or 2x3 grid (image on one side, grid of content blocks on other)
- Half-bleed image (full left or right side) with content overlay

**Data display:**
- Large stat callouts (big numbers 60-72pt with small labels below)
- Comparison columns (before/after, pros/cons, side-by-side options)
- Timeline or process flow (numbered steps, arrows)

**Visual polish:**
- Icons in small colored circles next to section headers
- Italic accent text for key stats or taglines

### Typography

**Font names you write into the .pptx are rendered by the user's PowerPoint, not by this environment.** Your visual QA renders via LibreOffice, which substitutes fonts it doesn't have — and for some fonts the substitute has different widths, so your QA preview can show text overflow (or fit) that the real deck won't have. To keep your QA trustworthy:

- **Safe fonts** (render true-to-width in QA *and* ship with Office): **Arial, Calibri, Cambria, Times New Roman, Courier New, Bookman Old Style, Century Schoolbook**. Use these for body text and anything where fit matters.
- **Headers with personality at zero QA risk**: pair a safe-list serif header (Cambria, Bookman Old Style, Century Schoolbook) with a safe-list sans body (Calibri or Arial). You get visual contrast without giving up reliable overflow checks.
- **If the user asks for a font outside the safe list** (e.g. Georgia or Trebuchet MS): use it where the user asked, but size those containers with extra slack (~10%) and don't trust QA text-fit on those elements — the preview of that font is approximate. If the user hasn't specified, prefer safe-list fonts for body text.
- **QA-unreliable fonts** (substitute has different widths — overflow checks can be wrong): Georgia, Trebuchet MS, Impact, Arial Black, Garamond, Consolas, Palatino Linotype. Calibri Light substitution varies by environment; treat as QA-unreliable. Fine for titles/accents with slack; don't trust QA text-fit on these.
- **Never default to Aptos** — Office's post-2023 default has no metric-compatible substitute here *and* is missing from older Office installs, so it's unreliable on both ends.

| Element | Size |
|---------|------|
| Slide title | 36-44pt bold |
| Section header | 20-24pt bold |
| Body text | 14-16pt |
| Captions | 10-12pt muted |

### Spacing

- 0.5" minimum margins
- 0.3-0.5" between content blocks
- Leave breathing room—don't fill every inch

### Avoid (Common Mistakes)

- **Don't repeat the same layout** — vary columns, cards, and callouts across slides
- **Don't end a slide title with a period**
- **Don't let titles drift between slides of the same type** — content slides with the title at the top put it at the same position, font, size, and alignment on every slide; a different slide type (a section divider with the title mid-slide) can place it differently
- **Don't change how chart labels look from chart to chart** — axis and data labels use the same color, font, and size on every chart in the deck; vary one only where a chart needs it (a second axis, a highlighted series, a label sitting on a dark bar)
- **Don't center body text** — left-align paragraphs and lists; center only titles
- **Don't skimp on size contrast** — titles need 36pt+ to stand out from 14-16pt body
- **Don't default to blue** — pick colors that reflect the specific topic
- **Don't mix spacing randomly** — choose 0.3" or 0.5" gaps and use consistently
- **Don't style one slide and leave the rest plain** — commit fully or keep it simple throughout
- **Don't create text-only slides** — add images, icons, charts, or visual elements; avoid plain title + bullets
- **Don't forget text box padding** — when aligning lines or shapes with text edges, set `margin: 0` on the text box or offset the shape to account for padding
- **Don't use low-contrast elements** — icons AND text need strong contrast against the background; avoid light text on light backgrounds or dark text on dark backgrounds
- **NEVER use accent lines under titles** — these are a hallmark of AI-generated slides; use whitespace or background color instead
- **NEVER add decorative color bars or accent stripes** — this includes: header/footer bars spanning the slide width, vertical sidebar stripes down one edge of the slide, thin accent stripes along one edge of a card or content block, and "single-side borders" on rectangles. These read as AI-generated filler. If you want to set a card apart, use a subtle background tint, a drop shadow, or an icon — not an edge stripe.
- **Don't default to cream/beige backgrounds** — when no background is specified, use white (`FFFFFF`) or the user's brand palette; avoid warm-neutral defaults like `F5F5DC`, `FAF0E6`, `FAEBD7`, `FFF8E1`
- **Don't ship text that overflows its shape** — if text doesn't fit, reduce font size, split across slides, or enlarge the container; never leave content cut off or spilling past bounds. **Don't shrink below the sizes in the Typography table** (body text 14pt, captions 10pt) in a deck you create — once you reach that floor, cut words, enlarge the container, or split the slide instead; when editing an existing deck or template, match its sizes

## QA (Required)

Your first render usually has a few real issues — overlaps, overflow, misalignment. Find and fix those, re-render only the slides you changed, and stop.

### Content QA (required)

```bash
python scripts/slide_text.py output.pptx
```

Check for missing content, typos, wrong order.

**When using templates, check for leftover placeholder text:**

```bash
python scripts/slide_text.py output.pptx | grep -iE "\bx{3,}\b|lorem|ipsum|\bTODO|\[insert|this.*(page|slide).*layout"
```

If grep returns results, fix them before declaring success.

### File QA (required)

```bash
python scripts/office/validate.py output.pptx                      # built from scratch
python scripts/office/validate.py output.pptx --original src.pptx  # built from a template
```

**If the deck came from a template, always pass `--original`.** A template may itself
contain parts the XSD rejects, so a bare run can report failures you never caused — and
a genuine regression can hide among them. `--original` baselines
the schema and slide checks against the template, suppressing errors it already had.
The structural checks — relationships, content types, charts — ignore `--original` and
report template-inherited problems either way, so read those on their own merits.

pptxgenjs emits chart XML PowerPoint refuses to open, and every other tool
accepts: python-pptx opens those decks, LibreOffice renders them, the XSD
passes them. Every failure names its fix. Fix it in the generator and rebuild.

**A pass is not proof of a valid file:** `validate.py` does not catch everything PowerPoint repairs (a chart element repeated past its limit passes); when you delete an animated shape from a template slide, delete the slide's `<p:timing>` element too (its animations go with it), or PowerPoint offers to repair the deck.

### Visual QA (required)

Convert the slides to images (see [Converting to Images](#converting-to-images)) and inspect every one. After staring at the generating code you tend to see what you expect rather than what rendered, so look at the images fresh (a subagent works well for this if you have one). User-visible defects to look for:

- **Text overflow or text cut off at a box or slide boundary — check this first.** It is the most common defect and always user-visible. (For a font the previewer renders unreliably per Typography, the preview is approximate: trust the ~10% slack you left, not its apparent fit.)
- Overlapping elements (text through shapes, lines through words, stacked elements)
- Source citations or footers colliding with content above
- Elements too close (< 0.3" gaps) or cards/sections nearly touching
- Uneven gaps (large empty area in one place, cramped in another)
- Insufficient margin from slide edges (< 0.5")
- Columns or similar elements not aligned consistently
- Low-contrast text (e.g., light gray text on cream-colored background)
- Template decoration mispositioned after text replacement — e.g., a title underline positioned for one line, but the replaced title wrapped to two
- Low-contrast icons (e.g., dark icons on dark backgrounds without a contrasting circle)
- Text boxes too narrow causing excessive wrapping
- Titles at different heights, or chart labels that look different from chart to chart, across slides of the same type — compare slides with each other, not only each slide with itself
- A word or number broken across two lines — a word split mid-word, or a figure separated from its unit ("26" on one line, "M" on the next)
- Leftover placeholder content

## Converting to Images

Convert presentations to individual slide images for visual inspection:

```bash
python scripts/office/soffice.py --headless --convert-to pdf output.pptx
rm -f slide-*.jpg
pdftoppm -jpeg -r 150 output.pdf slide
ls -1 "$PWD"/slide-*.jpg
```

**Pass the absolute paths printed above directly to the view tool.** The `rm` clears stale images from prior runs. `pdftoppm` zero-pads based on page count: `slide-1.jpg` for decks under 10 pages, `slide-01.jpg` for 10-99, `slide-001.jpg` for 100+.

**After fixes, rerun all four commands above** — the PDF must be regenerated from the edited `.pptx` before `pdftoppm` can reflect your changes.

## Dependencies

`pptxgenjs` (npm, preinstalled — install only if `require('pptxgenjs')` fails) · `python-pptx`, `Pillow`, `defusedxml`, `lxml` (pip — slide_text, thumbnail, clean, validate) · LibreOffice (`soffice`, auto-configured for sandboxed environments via `scripts/office/soffice.py`) · `pdftoppm` (Poppler)

## Supporting Files

Skill directory: \\?\C:\Users\KennethTrongKhanhDao\.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx

Relative paths in this skill resolve from the skill directory. The shell tool runs in the session working directory, so use the resolved path below or `cd` into the skill directory before running supporting scripts.

- LICENSE.txt → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/LICENSE.txt (load_skill(name: "pptx/LICENSE.txt"))
- scripts/add_slide.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/add_slide.py (load_skill(name: "pptx/scripts/add_slide.py"))
- scripts/apply_theme.js → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/apply_theme.js (load_skill(name: "pptx/scripts/apply_theme.js"))
- scripts/clean.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/clean.py (load_skill(name: "pptx/scripts/clean.py"))
- scripts/office/helpers/pptx_chart.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/helpers/pptx_chart.py (load_skill(name: "pptx/scripts/office/helpers/pptx_chart.py"))
- scripts/office/helpers/pptx_slide.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/helpers/pptx_slide.py (load_skill(name: "pptx/scripts/office/helpers/pptx_slide.py"))
- scripts/office/helpers/pptx_theme.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/helpers/pptx_theme.py (load_skill(name: "pptx/scripts/office/helpers/pptx_theme.py"))
- scripts/office/helpers/__init__.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/helpers/__init__.py (load_skill(name: "pptx/scripts/office/helpers/__init__.py"))
- scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-lockedCanvas.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/dml-main.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/pml.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-additionalCharacteristics.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/shared-customXmlSchemaProperties.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-main.xsd"))
- scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd (load_skill(name: "pptx/scripts/office/schemas/ISO-IEC29500-4_2016/vml-officeDrawing.xsd"))
- scripts/office/soffice.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/soffice.py (load_skill(name: "pptx/scripts/office/soffice.py"))
- scripts/office/symbol_fonts.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/symbol_fonts.py (load_skill(name: "pptx/scripts/office/symbol_fonts.py"))
- scripts/office/validate.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validate.py (load_skill(name: "pptx/scripts/office/validate.py"))
- scripts/office/validators/base.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validators/base.py (load_skill(name: "pptx/scripts/office/validators/base.py"))
- scripts/office/validators/docx.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validators/docx.py (load_skill(name: "pptx/scripts/office/validators/docx.py"))
- scripts/office/validators/pptx.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validators/pptx.py (load_skill(name: "pptx/scripts/office/validators/pptx.py"))
- scripts/office/validators/redlining.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validators/redlining.py (load_skill(name: "pptx/scripts/office/validators/redlining.py"))
- scripts/office/validators/__init__.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/office/validators/__init__.py (load_skill(name: "pptx/scripts/office/validators/__init__.py"))
- scripts/slide_text.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/slide_text.py (load_skill(name: "pptx/scripts/slide_text.py"))
- scripts/thumbnail.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/thumbnail.py (load_skill(name: "pptx/scripts/thumbnail.py"))
- scripts/__init__.py → //?/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts/__init__.py (load_skill(name: "pptx/scripts/__init__.py"))

---

### Assistant:
#### Tool Call: `yms_open_session` (namespace: `stellarmind-yield`)
**Arguments:**
*empty object*

---

#### Tool Response:
```json
{
 "status": "ok",
 "environment": {
  "name": "demo",
  "label": "Stellar demo (Apexis YMSPro + DataPro Web)",
  "base_url": "https://demo.stellarchip.tech"
 },
 "account": "Kenneth",
 "connection": "cdp",
 "yms": {
  "products_with_cp_data": [
   "JSD01"
  ]
 },
 "datapro": {
  "reachable": true,
  "open_workspaces": 0,
  "max_workspaces": 5
 },
 "note": "Session reused from the dedicated browser profile; no credentials pass through this tool."
}
```

---

### Assistant:
#### Tool Call: `yms_get_yield` (namespace: `stellarmind-yield`)
**Arguments:**
*   **product**: `ProductCS`

---

#### Tool Response:
```json
{
 "status": "no_recent_tests",
 "message": "No ProductCS CP1/CP2 tests between 2026-11-09 and 2026-12-08: the requested period is empty. The newest data available is historical: the export covers 2023-03-24 10:53:08 to 2023-06-21 04:05:38 (2613 records). Tell the user the requested period is empty before showing any historical period, and label historical results as historical.",
 "requested_window": {
  "start": "2026-11-09",
  "end": "2026-12-08",
  "basis": "test_time"
 },
 "offers": {
  "full_export_period": {
   "window": {
    "start": "2023-03-24",
    "end": "2023-06-21"
   },
   "records": 2613,
   "first_test_time": "2023-03-24 10:53:08",
   "last_test_time": "2023-06-21 04:05:38",
   "note": "Every record in the export (the scope it was exported with)."
  },
  "latest_same_length_period": {
   "window": {
    "start": "2023-05-23",
    "end": "2023-06-21"
   },
   "first_test_time": "2023-05-23 02:07:15",
   "last_test_time": "2023-06-21 04:05:38"
  }
 },
 "recommended_offer": "full_export_period",
 "filters_applied": {
  "product": "ProductCS",
  "stages": [
   "CP1",
   "CP2"
  ],
  "window": "2026-11-09 to 2026-12-08 inclusive, by test time",
  "retest_policy": "all_records",
  "low_yield_screen": {
   "type": "p05_prior_baseline",
   "baselineDays": 90,
   "minBaseline": 30
  }
 },
 "source": {
  "kind": "yms_export_file",
  "file": "C:/Users/KennethTrongKhanhDao/Downloads/ProductCS_Yield/ProductCS_Wafer_Yield.csv",
  "why": "ProductCS has no CP data in YMSPro (demo); products there: JSD01. Using the configured YMSPro export: YMSPro CP1/CP2 wafer-yield export for ProductCS (2,613 wafer-test records). ProductCS is not loaded in the demo YMSPro instance.",
  "exported_records": 2613,
  "exported_stage_counts": {
   "CP1": 1387,
   "CP2": 1226
  },
  "coverage": {
   "firstTestTime": "2023-03-24 10:53:08",
   "lastTestTime": "2023-06-21 04:05:38"
  }
 },
 "dataset_id": "ds_fcff5a6091c6"
}
```

---

### Assistant:
There were no ProductCS CP1 or CP2 tests in the requested 30-day window (November 9–December 8, 2026). I’ll use the available historical export (March 24–June 21, 2023) for the investigation, DataPro Web comparison, and PowerPoint, and label those results as historical.

#### Tool Call: `yms_get_yield` (namespace: `stellarmind-yield`)
**Arguments:**
*   **product**: `ProductCS`
*   **window**: 
    *   **start**: `2023-03-24`
    *   **end**: `2023-06-21`

---

#### Tool Response:
```json
{
 "status": "ok",
 "run_id": "run_20261208-051220_38a70c",
 "dataset_id": "ds_fcff5a6091c6",
 "product": "ProductCS",
 "account": "Kenneth",
 "source": {
  "kind": "yms_export_file",
  "file": "C:/Users/KennethTrongKhanhDao/Downloads/ProductCS_Yield/ProductCS_Wafer_Yield.csv",
  "why": "ProductCS has no CP data in YMSPro (demo); products there: JSD01. Using the configured YMSPro export: YMSPro CP1/CP2 wafer-yield export for ProductCS (2,613 wafer-test records). ProductCS is not loaded in the demo YMSPro instance.",
  "exported_records": 2613,
  "exported_stage_counts": {
   "CP1": 1387,
   "CP2": 1226
  },
  "coverage": {
   "firstTestTime": "2023-03-24 10:53:08",
   "lastTestTime": "2023-06-21 04:05:38"
  }
 },
 "filters_applied": {
  "product": "ProductCS",
  "stages": [
   "CP1",
   "CP2"
  ],
  "window": "2023-03-24 to 2023-06-21 inclusive, by test time",
  "retest_policy": "all_records",
  "low_yield_screen": {
   "type": "p05_prior_baseline",
   "baselineDays": 90,
   "minBaseline": 30
  }
 },
 "record_counts": {
  "dataset": 2613,
  "in_window_and_stages": 2613,
  "per_stage": {
   "CP1": 1387,
   "CP2": 1226
  }
 },
 "window": {
  "start": "2023-03-24",
  "end": "2023-06-21",
  "basis": "test_time"
 },
 "yield_definition": "Hard-bin yield per wafer-test record = PassDie / TestDie × 100, where pass dies are those in the product's pass bins. Weekly and period yields are unweighted means of record yields (each wafer-test record counts once); weeks start Monday.",
 "retest_policy": {
  "policy": "all_records",
  "text": "All wafer-test records are kept; a retested wafer contributes one record per test (record IDs keep them distinct)."
 },
 "stages": [
  {
   "stage": "CP1",
   "tests": 1387,
   "uniqueWafers": 1384,
   "lots": 56,
   "meanYieldPct": 90.2499,
   "coverage": {
    "first": "2023-03-24 10:53:08",
    "last": "2023-05-10 00:22:06"
   },
   "weekly": [
    {
     "weekStart": "2023-03-20",
     "weekEnd": "2023-03-26",
     "partial": true,
     "tests": 73,
     "uniqueWafers": 73,
     "meanYieldPct": 90.6818
    },
    {
     "weekStart": "2023-03-27",
     "weekEnd": "2023-04-02",
     "partial": false,
     "tests": 196,
     "uniqueWafers": 196,
     "meanYieldPct": 90.2356
    },
    {
     "weekStart": "2023-04-03",
     "weekEnd": "2023-04-09",
     "partial": false,
     "tests": 211,
     "uniqueWafers": 211,
     "meanYieldPct": 90.6907
    },
    {
     "weekStart": "2023-04-10",
     "weekEnd": "2023-04-16",
     "partial": false,
     "tests": 246,
     "uniqueWafers": 246,
     "meanYieldPct": 90.6471
    },
    {
     "weekStart": "2023-04-17",
     "weekEnd": "2023-04-23",
     "partial": false,
     "tests": 108,
     "uniqueWafers": 107,
     "meanYieldPct": 90.1124
    },
    {
     "weekStart": "2023-04-24",
     "weekEnd": "2023-04-30",
     "partial": false,
     "tests": 102,
     "uniqueWafers": 102,
     "meanYieldPct": 90.4444
    },
    {
     "weekStart": "2023-05-01",
     "weekEnd": "2023-05-07",
     "partial": false,
     "tests": 328,
     "uniqueWafers": 328,
     "meanYieldPct": 89.6573
    },
    {
     "weekStart": "2023-05-08",
     "weekEnd": "2023-05-14",
     "partial": false,
     "tests": 123,
     "uniqueWafers": 121,
     "meanYieldPct": 90.0057
    }
   ],
   "screen": {
    "type": "p05_prior_baseline",
    "description": "Analytical screen: strictly below the 90-day prior, stage-specific empirical 5th percentile (linear interpolation). Not a product specification. Baseline has 0 records (< 30); no threshold was set.",
    "baseline": {
     "start": "2022-12-24",
     "end": "2023-03-23",
     "records": 0
    },
    "thresholdPct": null,
    "status": "insufficient_baseline",
    "belowThreshold": 0
   },
   "ymsLowYieldFlagged": 1
  },
  {
   "stage": "CP2",
   "tests": 1226,
   "uniqueWafers": 1226,
   "lots": 56,
   "meanYieldPct": 97.6984,
   "coverage": {
    "first": "2023-04-20 03:51:26",
    "last": "2023-06-21 04:05:38"
   },
   "weekly": [
    {
     "weekStart": "2023-04-17",
     "weekEnd": "2023-04-23",
     "partial": false,
     "tests": 7,
     "uniqueWafers": 7,
     "meanYieldPct": 98.5437
    },
    {
     "weekStart": "2023-04-24",
     "weekEnd": "2023-04-30",
     "partial": false,
     "tests": 116,
     "uniqueWafers": 116,
     "meanYieldPct": 96.9841
    },
    {
     "weekStart": "2023-05-01",
     "weekEnd": "2023-05-07",
     "partial": false,
     "tests": 262,
     "uniqueWafers": 262,
     "meanYieldPct": 97.4659
    },
    {
     "weekStart": "2023-05-08",
     "weekEnd": "2023-05-14",
     "partial": false,
     "tests": 246,
     "uniqueWafers": 246,
     "meanYieldPct": 97.8052
    },
    {
     "weekStart": "2023-05-15",
     "weekEnd": "2023-05-21",
     "partial": false,
     "tests": 49,
     "uniqueWafers": 49,
     "meanYieldPct": 98.2682
    },
    {
     "weekStart": "2023-05-22",
     "weekEnd": "2023-05-28",
     "partial": false,
     "tests": 185,
     "uniqueWafers": 185,
     "meanYieldPct": 98.0012
    },
    {
     "weekStart": "2023-05-29",
     "weekEnd": "2023-06-04",
     "partial": false,
     "tests": 158,
     "uniqueWafers": 158,
     "meanYieldPct": 97.6845
    },
    {
     "weekStart": "2023-06-05",
     "weekEnd": "2023-06-11",
     "partial": false,
     "tests": 160,
     "uniqueWafers": 160,
     "meanYieldPct": 97.9031
    },
    {
     "weekStart": "2023-06-12",
     "weekEnd": "2023-06-18",
     "partial": false,
     "tests": 21,
     "uniqueWafers": 21,
     "meanYieldPct": 97.9651
    },
    {
     "weekStart": "2023-06-19",
     "weekEnd": "2023-06-25",
     "partial": true,
     "tests": 22,
     "uniqueWafers": 22,
     "meanYieldPct": 97.3137
    }
   ],
   "screen": {
    "type": "p05_prior_baseline",
    "description": "Analytical screen: strictly below the 90-day prior, stage-specific empirical 5th percentile (linear interpolation). Not a product specification. Baseline has 0 records (< 30); no threshold was set.",
    "baseline": {
     "start": "2022-12-24",
     "end": "2023-03-23",
     "records": 0
    },
    "thresholdPct": null,
    "status": "insufficient_baseline",
    "belowThreshold": 0
   },
   "ymsLowYieldFlagged": 0
  }
 ],
 "low_yield_signals": "Two separate low-yield signals: ymsLowYieldFlag is YMS's own LowYieldFlag, kept exactly as reported; belowScreen is this tool's analytical screen (see each stage's screen). Candidates are the union, ranked by yield; lowest_per_stage lists the lowest records whether or not anything flagged them.",
 "candidates": [
  {
   "rank": 1,
   "recordId": "1045306",
   "waferId": "S9252022_16",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 13:49:26",
   "yieldPct": 41.1179,
   "ymsLowYieldFlag": 1,
   "belowScreen": null,
   "lotPeerMeanPct": 87.4286,
   "lotPeerRecords": 24,
   "gapToPeersPp": -46.3107
  }
 ],
 "lowest_per_stage": [
  {
   "rank": 1,
   "recordId": "1045306",
   "waferId": "S9252022_16",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 13:49:26",
   "yieldPct": 41.1179,
   "ymsLowYieldFlag": 1,
   "belowScreen": null,
   "lotPeerMeanPct": 87.4286,
   "lotPeerRecords": 24,
   "gapToPeersPp": -46.3107
  },
  {
   "rank": 2,
   "recordId": "1045199",
   "waferId": "S9062034_12",
   "lotId": "S9062034",
   "stage": "CP1",
   "testTime": "2023-03-29 04:12:15",
   "yieldPct": 67.5862,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 91.3168,
   "lotPeerRecords": 24,
   "gapToPeersPp": -23.7306
  },
  {
   "rank": 3,
   "recordId": "1045295",
   "waferId": "S9252022_02",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 02:26:11",
   "yieldPct": 72.3583,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 86.1269,
   "lotPeerRecords": 24,
   "gapToPeersPp": -13.7685
  },
  {
   "rank": 4,
   "recordId": "1046973",
   "waferId": "S9112017_21",
   "lotId": "S9112017",
   "stage": "CP1",
   "testTime": "2023-04-20 08:32:39",
   "yieldPct": 75.6508,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 90.59,
   "lotPeerRecords": 24,
   "gapToPeersPp": -14.9391
  },
  {
   "rank": 5,
   "recordId": "1047256",
   "waferId": "S9112017_21",
   "lotId": "S9112017",
   "stage": "CP1",
   "testTime": "2023-04-21 03:55:50",
   "yieldPct": 75.8806,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 90.59,
   "lotPeerRecords": 24,
   "gapToPeersPp": -14.7094
  },
  {
   "rank": 1,
   "recordId": "1046790",
   "waferId": "S9232058_21",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 84.2553,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 95.9373,
   "lotPeerRecords": 24,
   "gapToPeersPp": -11.682
  },
  {
   "rank": 2,
   "recordId": "1046789",
   "waferId": "S9232058_20",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 87.2881,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 95.811,
   "lotPeerRecords": 24,
   "gapToPeersPp": -8.5228
  },
  {
   "rank": 3,
   "recordId": "1046788",
   "waferId": "S9232058_19",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 87.7133,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 95.7933,
   "lotPeerRecords": 24,
   "gapToPeersPp": -8.0799
  },
  {
   "rank": 4,
   "recordId": "1044936",
   "waferId": "S9062034_04",
   "lotId": "S9062034",
   "stage": "CP2",
   "testTime": "2023-04-28 16:46:22",
   "yieldPct": 88.0034,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 96.1928,
   "lotPeerRecords": 7,
   "gapToPeersPp": -8.1894
  },
  {
   "rank": 5,
   "recordId": "1046787",
   "waferId": "S9232058_18",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 88.1213,
   "ymsLowYieldFlag": 0,
   "belowScreen": null,
   "lotPeerMeanPct": 95.7763,
   "lotPeerRecords": 24,
   "gapToPeersPp": -7.655
  }
 ],
 "drilldown_fields": {
  "Tester": "not recorded",
  "Prober": "not recorded",
  "ProbeCard": "not recorded",
  "Facility": "not recorded",
  "ProbeSite": "not recorded",
  "TestProgram": "recorded for every record",
  "WaferMap": "not retrieved (single-wafer map endpoint not mapped)"
 },
 "bin_dictionary": "YMSPro bin legend as recorded in ProductCS_Yield_Review.pptx (2026-11-26). Bins without an entry are reported by code only. Live YMS runs refresh names from the bin legend when available.",
 "notes": [
  "Source: YMSPro export file (ProductCS has no CP data in YMSPro (demo); products there: JSD01. Using the configured YMSPro export: YMSPro CP1/CP2 wafer-yield export for ProductCS (2,613 wafer-test records). ProductCS is not loaded in the demo YMSPro instance.). The whole file (2613 records) is the dataset that goes to DataPro Web.",
  "Equipment and wafer-map drilldowns are limited to what the export contains (see drilldown_fields)."
 ]
}
```

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `yms_investigate_wafers` (namespace: `stellarmind-yield`)
**Arguments:**
*   **run_id**: `run_20261208-051220_38a70c`
*   **wafer_tests**: 
    *   - 
        *   **record_id**: `1045306`
    *   - 
        *   **record_id**: `1045199`
    *   - 
        *   **record_id**: `1045295`
    *   - 
        *   **record_id**: `1046790`
    *   - 
        *   **record_id**: `1046789`
    *   - 
        *   **record_id**: `1046788`

#### Tool Call: `show_chart` (namespace: `autovisualiser`)
**Arguments:**
*   **data**: 
    *   **type**: `line`
    *   **title**: `ProductCS CP1 — historical weekly yield`
    *   **subtitle**: `March 24–June 21, 2023 export · CP1 testing ended May 10 · first week is partial`
    *   **labels**: 
        *   - `Mar 20`
        *   - `Mar 27`
        *   - `Apr 3`
        *   - `Apr 10`
        *   - `Apr 17`
        *   - `Apr 24`
        *   - `May 1`
        *   - `May 8`
    *   **xAxisLabel**: `Week starting Monday (2023)`
    *   **yAxisLabel**: `Mean wafer-test yield (%)`
    *   **datasets**: 
        *   - 
            *   **label**: `CP1`
            *   **data**: 
                *   - 
                    90.6818
                *   - 
                    90.2356
                *   - 
                    90.6907
                *   - 
                    90.6471
                *   - 
                    90.1124
                *   - 
                    90.4444
                *   - 
                    89.6573
                *   - 
                    90.0057
            *   **borderColor**: `#007B78`

#### Tool Call: `show_chart` (namespace: `autovisualiser`)
**Arguments:**
*   **data**: 
    *   **type**: `line`
    *   **title**: `ProductCS CP2 — historical weekly yield`
    *   **subtitle**: 
        ```
    March 24–June 21, 2023 export · first CP2 week has 7 tests · last week is partial
        ```
    *   **labels**: 
        *   - `Apr 17`
        *   - `Apr 24`
        *   - `May 1`
        *   - `May 8`
        *   - `May 15`
        *   - `May 22`
        *   - `May 29`
        *   - `Jun 5`
        *   - `Jun 12`
        *   - `Jun 19`
    *   **xAxisLabel**: `Week starting Monday (2023)`
    *   **yAxisLabel**: `Mean wafer-test yield (%)`
    *   **datasets**: 
        *   - 
            *   **label**: `CP2`
            *   **data**: 
                *   - 
                    98.5437
                *   - 
                    96.9841
                *   - 
                    97.4659
                *   - 
                    97.8052
                *   - 
                    98.2682
                *   - 
                    98.0012
                *   - 
                    97.6845
                *   - 
                    97.9031
                *   - 
                    97.9651
                *   - 
                    97.3137
            *   **borderColor**: `#5B47A1`

---

#### Tool Response:
line chart: "ProductCS CP1 — historical weekly yield" with 1 dataset(s)


#### Tool Response:
line chart: "ProductCS CP2 — historical weekly yield" with 1 dataset(s)


#### Tool Response:
```json
{
 "status": "ok",
 "run_id": "run_20261208-051220_38a70c",
 "dataset_id": "ds_fcff5a6091c6",
 "peer_definition": "Other wafers of the same lot at the same stage within 2023-03-24..2023-06-21, retest policy all_records.",
 "bin_dictionary": "YMSPro bin legend as recorded in ProductCS_Yield_Review.pptx (2026-11-26). Bins without an entry are reported by code only. Live YMS runs refresh names from the bin legend when available.",
 "results": [
  {
   "status": "ok",
   "recordId": "1045306",
   "waferId": "S9252022_16",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 13:49:26",
   "testProgram": "TestProgram001",
   "yieldPct": 41.1179,
   "peerGroup": {
    "definition": "Other wafers of lot S9252022 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 87.4286,
    "medianYieldPct": 88.357,
    "minYieldPct": 72.3583,
    "maxYieldPct": 90.1225
   },
   "gapToPeersPp": -46.3107,
   "excessBins": [
    {
     "bin": "7",
     "label": "Bin 7 VDD Contact",
     "category": "contact",
     "waferPct": 19.6784,
     "peerMeanPct": 0.2394,
     "peerMedianPct": 0.2297,
     "peerMaxPct": 0.9195,
     "excessPp": 19.439,
     "exceedsPeerMax": true
    },
    {
     "bin": "21",
     "label": "Bin 21 Scan Shift",
     "category": "scan",
     "waferPct": 16.3093,
     "peerMeanPct": 2.4643,
     "peerMedianPct": 2.1831,
     "peerMaxPct": 8.8821,
     "excessPp": 13.845,
     "exceedsPeerMax": true
    },
    {
     "bin": "22",
     "label": "Bin 22 Scan Logic",
     "category": "scan",
     "waferPct": 14.3951,
     "peerMeanPct": 2.2154,
     "peerMedianPct": 2.0682,
     "peerMaxPct": 6.8913,
     "excessPp": 12.1797,
     "exceedsPeerMax": true
    }
   ],
   "topExcessSumPp": 45.4637,
   "lotContext": {
    "otherLowRecords": []
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram001",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 7 VDD Contact: 19.68% of tested die vs 0.24% peer mean (+19.44 pp, above every peer)",
     "suspectedCause": "Probe-to-pad contact problem (probe card needles, prober chuck/planarity, pad contamination) rather than a die defect.",
     "evidenceNeeded": [
      "Wafer map of this bin: touchdown-repeating or edge/sector pattern vs random scatter",
      "Bin rate split by probe site (site-to-site imbalance points to the card)",
      "Probe card and prober IDs for this wafer vs its lot peers, plus card cleaning/maintenance log",
      "Retest or re-probe result: contact fails that recover on retest are test-cell, not silicon",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    },
    {
     "observedLoss": "Bin 21 Scan Shift: 16.31% of tested die vs 2.46% peer mean (+13.85 pp, above every peer); Bin 22 Scan Logic: 14.40% of tested die vs 2.22% peer mean (+12.18 pp, above every peer)",
     "suspectedCause": "Digital logic failures under scan test: either process defects or test marginality, possibly secondary to poor contact.",
     "evidenceNeeded": [
      "Wafer map of the scan bins: clustered (process) vs touchdown-repeating (test cell)",
      "Overlap of scan-fail die with contact-fail die on the same wafer map",
      "Scan diagnosis / failing-pattern logs for a sample of die",
      "Same test program and tester on peer wafers in the lot",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  },
  {
   "status": "ok",
   "recordId": "1045199",
   "waferId": "S9062034_12",
   "lotId": "S9062034",
   "stage": "CP1",
   "testTime": "2023-03-29 04:12:15",
   "testProgram": "TestProgram001",
   "yieldPct": 67.5862,
   "peerGroup": {
    "definition": "Other wafers of lot S9062034 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 91.3168,
    "medianYieldPct": 91.3695,
    "minYieldPct": 87.6723,
    "maxYieldPct": 92.8025
   },
   "gapToPeersPp": -23.7306,
   "excessBins": [
    {
     "bin": "24",
     "label": "Bin 24 Fusable RAMs Max",
     "category": "memory",
     "waferPct": 16.705,
     "peerMeanPct": 2.3632,
     "peerMedianPct": 2.3746,
     "peerMaxPct": 4.1348,
     "excessPp": 14.3417,
     "exceedsPeerMax": true
    },
    {
     "bin": "25",
     "label": "Bin 25 Non-Fusable Max",
     "category": "memory",
     "waferPct": 9.8084,
     "peerMeanPct": 1.8809,
     "peerMedianPct": 1.7665,
     "peerMaxPct": 2.7565,
     "excessPp": 7.9275,
     "exceedsPeerMax": true
    }
   ],
   "topExcessSumPp": 22.2692,
   "lotContext": {
    "otherLowRecords": []
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram001",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 24 Fusable RAMs Max: 16.70% of tested die vs 2.36% peer mean (+14.34 pp, above every peer); Bin 25 Non-Fusable Max: 9.81% of tested die vs 1.88% peer mean (+7.93 pp, above every peer)",
     "suspectedCause": "Memory array failures beyond repair capability (process defect density or repair-limit settings).",
     "evidenceNeeded": [
      "Bitmap / repair-analysis data",
      "Wafer map clustering",
      "Inline defect data for the lot",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  },
  {
   "status": "ok",
   "recordId": "1045295",
   "waferId": "S9252022_02",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 02:26:11",
   "testProgram": "TestProgram001",
   "yieldPct": 72.3583,
   "peerGroup": {
    "definition": "Other wafers of lot S9252022 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 86.1269,
    "medianYieldPct": 88.357,
    "minYieldPct": 41.1179,
    "maxYieldPct": 90.1225
   },
   "gapToPeersPp": -13.7685,
   "excessBins": [
    {
     "bin": "21",
     "label": "Bin 21 Scan Shift",
     "category": "scan",
     "waferPct": 8.8821,
     "peerMeanPct": 2.7738,
     "peerMedianPct": 2.1831,
     "peerMaxPct": 16.3093,
     "excessPp": 6.1083,
     "exceedsPeerMax": false
    },
    {
     "bin": "22",
     "label": "Bin 22 Scan Logic",
     "category": "scan",
     "waferPct": 6.8913,
     "peerMeanPct": 2.5281,
     "peerMedianPct": 2.0682,
     "peerMaxPct": 14.3951,
     "excessPp": 4.3632,
     "exceedsPeerMax": false
    },
    {
     "bin": "24",
     "label": "Bin 24 Fusable RAMs Max",
     "category": "memory",
     "waferPct": 4.6708,
     "peerMeanPct": 2.9754,
     "peerMedianPct": 2.9862,
     "peerMaxPct": 4.2113,
     "excessPp": 1.6953,
     "exceedsPeerMax": true
    }
   ],
   "topExcessSumPp": 12.1668,
   "lotContext": {
    "otherLowRecords": [
     {
      "recordId": "1045306",
      "waferId": "S9252022_16",
      "yieldPct": 41.12
     }
    ]
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram001",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 21 Scan Shift: 8.88% of tested die vs 2.77% peer mean (+6.11 pp); Bin 22 Scan Logic: 6.89% of tested die vs 2.53% peer mean (+4.36 pp)",
     "suspectedCause": "Digital logic failures under scan test: either process defects or test marginality, possibly secondary to poor contact.",
     "evidenceNeeded": [
      "Wafer map of the scan bins: clustered (process) vs touchdown-repeating (test cell)",
      "Overlap of scan-fail die with contact-fail die on the same wafer map",
      "Scan diagnosis / failing-pattern logs for a sample of die",
      "Same test program and tester on peer wafers in the lot",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    },
    {
     "observedLoss": "Bin 24 Fusable RAMs Max: 4.67% of tested die vs 2.98% peer mean (+1.70 pp, above every peer)",
     "suspectedCause": "Memory array failures beyond repair capability (process defect density or repair-limit settings).",
     "evidenceNeeded": [
      "Bitmap / repair-analysis data",
      "Wafer map clustering",
      "Inline defect data for the lot",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  },
  {
   "status": "ok",
   "recordId": "1046790",
   "waferId": "S9232058_21",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "testProgram": "TestProgram003",
   "yieldPct": 84.2553,
   "peerGroup": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.9373,
    "medianYieldPct": 97.5158,
    "minYieldPct": 87.2881,
    "maxYieldPct": 99.0042
   },
   "gapToPeersPp": -11.682,
   "excessBins": [
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 5.617,
     "peerMeanPct": 1.5375,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.139,
     "excessPp": 4.0795,
     "exceedsPeerMax": true
    },
    {
     "bin": "90",
     "label": "Bin 90 PMU Misc DC",
     "category": "analog",
     "waferPct": 4.3404,
     "peerMeanPct": 0.3554,
     "peerMedianPct": 0,
     "peerMaxPct": 2.2184,
     "excessPp": 3.985,
     "exceedsPeerMax": true
    },
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 1.9574,
     "peerMeanPct": 0.4228,
     "peerMedianPct": 0,
     "peerMaxPct": 3.3898,
     "excessPp": 1.5347,
     "exceedsPeerMax": false
    }
   ],
   "topExcessSumPp": 9.5992,
   "lotContext": {
    "otherLowRecords": []
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram003",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 87 PMU LDO DC: 5.62% of tested die vs 1.54% peer mean (+4.08 pp, above every peer); Bin 90 PMU Misc DC: 4.34% of tested die vs 0.36% peer mean (+3.98 pp, above every peer)",
     "suspectedCause": "Analog/DC parametric shift (process window or test limit).",
     "evidenceNeeded": [
      "Parametric value distributions vs limits",
      "WAT/PCM data for the lot",
      "Wafer map radial pattern",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    },
    {
     "observedLoss": "Bin 60 USB BIST: 1.96% of tested die vs 0.42% peer mean (+1.53 pp)",
     "suspectedCause": "Functional block failure (design-process interaction or test).",
     "evidenceNeeded": [
      "Wafer map clustering",
      "Failing-test datalog",
      "Peer comparison across lots",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  },
  {
   "status": "ok",
   "recordId": "1046789",
   "waferId": "S9232058_20",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "testProgram": "TestProgram003",
   "yieldPct": 87.2881,
   "peerGroup": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.811,
    "medianYieldPct": 97.5158,
    "minYieldPct": 84.2553,
    "maxYieldPct": 99.0042
   },
   "gapToPeersPp": -8.5228,
   "excessBins": [
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 4.9153,
     "peerMeanPct": 1.5667,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.617,
     "excessPp": 3.3485,
     "exceedsPeerMax": false
    },
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 3.3898,
     "peerMeanPct": 0.3631,
     "peerMedianPct": 0,
     "peerMaxPct": 2.4744,
     "excessPp": 3.0268,
     "exceedsPeerMax": true
    }
   ],
   "topExcessSumPp": 6.3753,
   "lotContext": {
    "otherLowRecords": []
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram003",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 87 PMU LDO DC: 4.92% of tested die vs 1.57% peer mean (+3.35 pp)",
     "suspectedCause": "Analog/DC parametric shift (process window or test limit).",
     "evidenceNeeded": [
      "Parametric value distributions vs limits",
      "WAT/PCM data for the lot",
      "Wafer map radial pattern",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    },
    {
     "observedLoss": "Bin 60 USB BIST: 3.39% of tested die vs 0.36% peer mean (+3.03 pp, above every peer)",
     "suspectedCause": "Functional block failure (design-process interaction or test).",
     "evidenceNeeded": [
      "Wafer map clustering",
      "Failing-test datalog",
      "Peer comparison across lots",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  },
  {
   "status": "ok",
   "recordId": "1046788",
   "waferId": "S9232058_19",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "testProgram": "TestProgram003",
   "yieldPct": 87.7133,
   "peerGroup": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.7933,
    "medianYieldPct": 97.5158,
    "minYieldPct": 84.2553,
    "maxYieldPct": 99.0042
   },
   "gapToPeersPp": -8.0799,
   "excessBins": [
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 2.4744,
     "peerMeanPct": 0.4012,
     "peerMedianPct": 0,
     "peerMaxPct": 3.3898,
     "excessPp": 2.0732,
     "exceedsPeerMax": false
    },
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 3.5836,
     "peerMeanPct": 1.6222,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.617,
     "excessPp": 1.9614,
     "exceedsPeerMax": false
    },
    {
     "bin": "90",
     "label": "Bin 90 PMU Misc DC",
     "category": "analog",
     "waferPct": 2.2184,
     "peerMeanPct": 0.4438,
     "peerMedianPct": 0,
     "peerMaxPct": 4.3404,
     "excessPp": 1.7746,
     "exceedsPeerMax": false
    }
   ],
   "topExcessSumPp": 5.8092,
   "lotContext": {
    "otherLowRecords": []
   },
   "evidence": {
    "available": [
     {
      "field": "TestProgram",
      "value": "TestProgram003",
      "peersSameValue": 24
     }
    ],
    "gaps": [
     "wafer bin map: not retrieved for this record",
     "probe site: not present in the dataset",
     "tester: not present in the dataset",
     "prober: not present in the dataset",
     "probe card: not present in the dataset"
    ]
   },
   "findings": [
    {
     "observedLoss": "Bin 60 USB BIST: 2.47% of tested die vs 0.40% peer mean (+2.07 pp)",
     "suspectedCause": "Functional block failure (design-process interaction or test).",
     "evidenceNeeded": [
      "Wafer map clustering",
      "Failing-test datalog",
      "Peer comparison across lots",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    },
    {
     "observedLoss": "Bin 87 PMU LDO DC: 3.58% of tested die vs 1.62% peer mean (+1.96 pp); Bin 90 PMU Misc DC: 2.22% of tested die vs 0.44% peer mean (+1.77 pp)",
     "suspectedCause": "Analog/DC parametric shift (process window or test limit).",
     "evidenceNeeded": [
      "Parametric value distributions vs limits",
      "WAT/PCM data for the lot",
      "Wafer map radial pattern",
      "Retrieve wafer bin map",
      "Retrieve probe site",
      "Retrieve tester",
      "Retrieve prober",
      "Retrieve probe card"
     ],
     "status": "suspected"
    }
   ],
   "notes": [
    "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."
   ]
  }
 ],
 "next_step": "datapro_import with this run_id exports every in-scope record to DataPro Web; then datapro_analyze compares these wafers with their peers there."
}
```

---

### Assistant:
#### Tool Call: `datapro_import` (namespace: `stellarmind-yield`)
**Arguments:**
*   **run_id**: `run_20261208-051220_38a70c`

---

#### Tool Response:
```json
{
 "status": "already_imported",
 "environment": "demo",
 "dataset_id": "ds_fcff5a6091c6",
 "sha256": "fcff5a6091c6ef7f2b2550bffa442bdd3b8e1994f57d6e0b9a5cd5c38c2f3a49",
 "workbook": {
  "id": 6809,
  "name": "SM_ProductCS_ds_fcff5a6091c6",
  "link": "https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share"
 },
 "table": {
  "id": "e0cbba3d-6ef2-4b06-85a7-c113b4ccf038",
  "name": "ProductCS_Wafer_Yield__ds_fcff5a6091c6"
 },
 "expected": {
  "rows": 2613,
  "columns": 83,
  "stage_counts": {
   "CP1": 1387,
   "CP2": 1226
  }
 },
 "verification": {
  "ok": true,
  "rows": 2613,
  "columns": 83,
  "stage_counts": {
   "CP1": 1387,
   "CP2": 1226
  },
  "cells_compared": 216879,
  "cells_mismatched": 0,
  "datetime_offset_minutes": -480,
  "checks": [
   {
    "name": "row_count",
    "pass": true,
    "expected": 2613,
    "actual": 2613
   },
   {
    "name": "column_count",
    "pass": true,
    "expected": 83,
    "actual": 83
   },
   {
    "name": "column_names",
    "pass": true,
    "expected": "same names and order as the export",
    "actual": {
     "missing": [],
     "extra": [],
     "sameOrder": true
    }
   },
   {
    "name": "WaferID_is_text",
    "pass": true,
    "expected": "String",
    "actual": "String"
   },
   {
    "name": "LotID_is_text",
    "pass": true,
    "expected": "String",
    "actual": "String"
   },
   {
    "name": "HBinYieldPct_is_numeric",
    "pass": true,
    "expected": "Double",
    "actual": "Double"
   },
   {
    "name": "YMSLowYieldFlag_survived_numeric",
    "pass": true,
    "expected": "Integer",
    "actual": "Integer"
   },
   {
    "name": "BelowStageP05_survived_numeric",
    "pass": true,
    "expected": "Integer",
    "actual": "Integer"
   },
   {
    "name": "bin_columns_numeric",
    "pass": true,
    "expected": 0,
    "actual": 0
   },
   {
    "name": "stage_counts",
    "pass": true,
    "expected": {
     "CP1": 1387,
     "CP2": 1226
    },
    "actual": {
     "CP1": 1387,
     "CP2": 1226
    }
   },
   {
    "name": "YMSLowYieldFlag_count",
    "pass": true,
    "expected": 1,
    "actual": 1
   },
   {
    "name": "BelowStageP05_count",
    "pass": true,
    "expected": 132,
    "actual": 132
   },
   {
    "name": "HBinYieldPct_scale_0_100",
    "pass": true,
    "expected": "0 ≤ yield ≤ 100 and max > 1",
    "actual": {
     "min": 41.117918,
     "max": 99.40878
    }
   },
   {
    "name": "all_cells_match",
    "pass": true,
    "expected": 0,
    "actual": 0,
    "note": "216879 cells compared"
   },
   {
    "name": "TestTime_single_timezone_offset",
    "pass": true,
    "expected": "one constant offset",
    "actual": {
     "offsetMinutes": -480,
     "consistent": true
    }
   },
   {
    "name": "spot_checks",
    "pass": true,
    "expected": "0 mismatches",
    "actual": 0,
    "note": "10 rows × 83 columns"
   }
  ],
  "spot_checks": [
   {
    "row": 110,
    "recordId": "1045199",
    "waferId": "S9062034_12",
    "stage": "CP1",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 959,
    "recordId": "1045295",
    "waferId": "S9252022_02",
    "stage": "CP1",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 973,
    "recordId": "1045306",
    "waferId": "S9252022_16",
    "stage": "CP1",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 1497,
    "recordId": "1046788",
    "waferId": "S9232058_19",
    "stage": "CP2",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 1498,
    "recordId": "1046789",
    "waferId": "S9232058_20",
    "stage": "CP2",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 1499,
    "recordId": "1046790",
    "waferId": "S9232058_21",
    "stage": "CP2",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 0,
    "recordId": "1045953",
    "waferId": "S9112014_01",
    "stage": "CP1",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 871,
    "recordId": "1047020",
    "waferId": "S9242048_11",
    "stage": "CP1",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 1742,
    "recordId": "1046580",
    "waferId": "S9242024_23",
    "stage": "CP2",
    "columnsCompared": 83,
    "mismatches": 0
   },
   {
    "row": 2612,
    "recordId": "1044480",
    "waferId": "S9242045_24",
    "stage": "CP2",
    "columnsCompared": 83,
    "mismatches": 0
   }
  ]
 },
 "notes": [
  "Same checksum was imported and verified before; reopened and re-verified, no new upload."
 ],
 "run_id": "run_20261208-051220_38a70c",
 "next_step": "datapro_analyze with this run_id (or table_id) compares the investigated wafers with their same-lot peers inside DataPro Web."
}
```

---

### Assistant:
#### Tool Call: `datapro_analyze` (namespace: `stellarmind-yield`)
**Arguments:**
*   **run_id**: `run_20261208-051220_38a70c`

---

#### Tool Response:
```json
{
 "status": "ok",
 "run_id": "run_20261208-051220_38a70c",
 "analysis_id": "an_mxe8t9uu",
 "datapro": {
  "workbook": "SM_ProductCS_ds_fcff5a6091c6",
  "workbook_id": 6809,
  "link": "https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share",
  "table_id": "e0cbba3d-6ef2-4b06-85a7-c113b4ccf038",
  "table_name": "ProductCS_Wafer_Yield__ds_fcff5a6091c6",
  "rows_read": 2613
 },
 "spec": {
  "preset": "fail_bins_vs_lot_peers",
  "record_ids": [
   "1045306",
   "1045199",
   "1045295",
   "1046790",
   "1046789",
   "1046788"
  ]
 },
 "method": "Read 2613 rows x 80 columns back from DataPro table e0cbba3d-6ef2-4b06-85a7-c113b4ccf038. For each selected wafer-test record and each stage the wafer was tested at, peers are the other wafers of the same lot at that stage; bin rate = % of tested die (blank = 0); excess = wafer % - peer mean %, ranked descending; pass bins 0, 98 excluded. Scope: records with stage in CP1/CP2 and test date 2023-03-24..2023-06-21 (2613 records); retest policy all_records. Recomputed from the local export for the cross-check.",
 "groups": [
  {
   "role": "selected",
   "recordId": "1045306",
   "waferId": "S9252022_16",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 13:49:26",
   "yieldPct": 41.1179,
   "peers": {
    "definition": "Other wafers of lot S9252022 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 87.4286,
    "medianYieldPct": 88.357
   },
   "gapToPeersPp": -46.3107,
   "bins": [
    {
     "bin": "7",
     "label": "Bin 7 VDD Contact",
     "category": "contact",
     "waferPct": 19.6784,
     "peerMeanPct": 0.2394,
     "peerMedianPct": 0.2297,
     "peerMaxPct": 0.9195,
     "excessPp": 19.439,
     "exceedsPeerMax": true
    },
    {
     "bin": "21",
     "label": "Bin 21 Scan Shift",
     "category": "scan",
     "waferPct": 16.3093,
     "peerMeanPct": 2.4643,
     "peerMedianPct": 2.1831,
     "peerMaxPct": 8.8821,
     "excessPp": 13.845,
     "exceedsPeerMax": true
    },
    {
     "bin": "22",
     "label": "Bin 22 Scan Logic",
     "category": "scan",
     "waferPct": 14.3951,
     "peerMeanPct": 2.2154,
     "peerMedianPct": 2.0682,
     "peerMaxPct": 6.8913,
     "excessPp": 12.1797,
     "exceedsPeerMax": true
    }
   ]
  },
  {
   "role": "selected",
   "recordId": "1045199",
   "waferId": "S9062034_12",
   "lotId": "S9062034",
   "stage": "CP1",
   "testTime": "2023-03-29 04:12:15",
   "yieldPct": 67.5862,
   "peers": {
    "definition": "Other wafers of lot S9062034 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 91.3168,
    "medianYieldPct": 91.3695
   },
   "gapToPeersPp": -23.7306,
   "bins": [
    {
     "bin": "24",
     "label": "Bin 24 Fusable RAMs Max",
     "category": "memory",
     "waferPct": 16.705,
     "peerMeanPct": 2.3632,
     "peerMedianPct": 2.3746,
     "peerMaxPct": 4.1348,
     "excessPp": 14.3417,
     "exceedsPeerMax": true
    },
    {
     "bin": "25",
     "label": "Bin 25 Non-Fusable Max",
     "category": "memory",
     "waferPct": 9.8084,
     "peerMeanPct": 1.8809,
     "peerMedianPct": 1.7665,
     "peerMaxPct": 2.7565,
     "excessPp": 7.9275,
     "exceedsPeerMax": true
    }
   ]
  },
  {
   "role": "selected",
   "recordId": "1045295",
   "waferId": "S9252022_02",
   "lotId": "S9252022",
   "stage": "CP1",
   "testTime": "2023-05-02 02:26:11",
   "yieldPct": 72.3583,
   "peers": {
    "definition": "Other wafers of lot S9252022 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 86.1269,
    "medianYieldPct": 88.357
   },
   "gapToPeersPp": -13.7685,
   "bins": [
    {
     "bin": "21",
     "label": "Bin 21 Scan Shift",
     "category": "scan",
     "waferPct": 8.8821,
     "peerMeanPct": 2.7738,
     "peerMedianPct": 2.1831,
     "peerMaxPct": 16.3093,
     "excessPp": 6.1083,
     "exceedsPeerMax": false
    },
    {
     "bin": "22",
     "label": "Bin 22 Scan Logic",
     "category": "scan",
     "waferPct": 6.8913,
     "peerMeanPct": 2.5281,
     "peerMedianPct": 2.0682,
     "peerMaxPct": 14.3951,
     "excessPp": 4.3632,
     "exceedsPeerMax": false
    },
    {
     "bin": "24",
     "label": "Bin 24 Fusable RAMs Max",
     "category": "memory",
     "waferPct": 4.6708,
     "peerMeanPct": 2.9754,
     "peerMedianPct": 2.9862,
     "peerMaxPct": 4.2113,
     "excessPp": 1.6953,
     "exceedsPeerMax": true
    }
   ]
  },
  {
   "role": "selected",
   "recordId": "1046790",
   "waferId": "S9232058_21",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 84.2553,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.9373,
    "medianYieldPct": 97.5158
   },
   "gapToPeersPp": -11.682,
   "bins": [
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 5.617,
     "peerMeanPct": 1.5375,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.139,
     "excessPp": 4.0795,
     "exceedsPeerMax": true
    },
    {
     "bin": "90",
     "label": "Bin 90 PMU Misc DC",
     "category": "analog",
     "waferPct": 4.3404,
     "peerMeanPct": 0.3554,
     "peerMedianPct": 0,
     "peerMaxPct": 2.2184,
     "excessPp": 3.985,
     "exceedsPeerMax": true
    },
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 1.9574,
     "peerMeanPct": 0.4228,
     "peerMedianPct": 0,
     "peerMaxPct": 3.3898,
     "excessPp": 1.5347,
     "exceedsPeerMax": false
    }
   ]
  },
  {
   "role": "selected",
   "recordId": "1046789",
   "waferId": "S9232058_20",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 87.2881,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.811,
    "medianYieldPct": 97.5158
   },
   "gapToPeersPp": -8.5228,
   "bins": [
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 4.9153,
     "peerMeanPct": 1.5667,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.617,
     "excessPp": 3.3485,
     "exceedsPeerMax": false
    },
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 3.3898,
     "peerMeanPct": 0.3631,
     "peerMedianPct": 0,
     "peerMaxPct": 2.4744,
     "excessPp": 3.0268,
     "exceedsPeerMax": true
    }
   ]
  },
  {
   "role": "selected",
   "recordId": "1046788",
   "waferId": "S9232058_19",
   "lotId": "S9232058",
   "stage": "CP2",
   "testTime": "2023-04-29 05:55:44",
   "yieldPct": 87.7133,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP2 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 95.7933,
    "medianYieldPct": 97.5158
   },
   "gapToPeersPp": -8.0799,
   "bins": [
    {
     "bin": "60",
     "label": "Bin 60 USB BIST",
     "category": "functional",
     "waferPct": 2.4744,
     "peerMeanPct": 0.4012,
     "peerMedianPct": 0,
     "peerMaxPct": 3.3898,
     "excessPp": 2.0732,
     "exceedsPeerMax": false
    },
    {
     "bin": "87",
     "label": "Bin 87 PMU LDO DC",
     "category": "analog",
     "waferPct": 3.5836,
     "peerMeanPct": 1.6222,
     "peerMedianPct": 0.9697,
     "peerMaxPct": 5.617,
     "excessPp": 1.9614,
     "exceedsPeerMax": false
    },
    {
     "bin": "90",
     "label": "Bin 90 PMU Misc DC",
     "category": "analog",
     "waferPct": 2.2184,
     "peerMeanPct": 0.4438,
     "peerMedianPct": 0,
     "peerMaxPct": 4.3404,
     "excessPp": 1.7746,
     "exceedsPeerMax": false
    }
   ]
  },
  {
   "role": "same wafer, other stage",
   "recordId": "1045776",
   "waferId": "S9232058_21",
   "lotId": "S9232058",
   "stage": "CP1",
   "testTime": "2023-04-02 17:50:30",
   "yieldPct": 91.1877,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 91.3456,
    "medianYieldPct": 91.4176
   },
   "gapToPeersPp": -0.1579,
   "bins": []
  },
  {
   "role": "same wafer, other stage",
   "recordId": "1045775",
   "waferId": "S9232058_20",
   "lotId": "S9232058",
   "stage": "CP1",
   "testTime": "2023-04-02 17:10:14",
   "yieldPct": 91.4242,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 91.3358,
    "medianYieldPct": 91.341
   },
   "gapToPeersPp": 0.0884,
   "bins": []
  },
  {
   "role": "same wafer, other stage",
   "recordId": "1045774",
   "waferId": "S9232058_19",
   "lotId": "S9232058",
   "stage": "CP1",
   "testTime": "2023-04-02 16:29:54",
   "yieldPct": 90.4288,
   "peers": {
    "definition": "Other wafers of lot S9232058 at CP1 in the investigated scope (all their records under the run's retest policy).",
    "records": 24,
    "uniqueWafers": 24,
    "meanYieldPct": 91.3772,
    "medianYieldPct": 91.4176
   },
   "gapToPeersPp": -0.9484,
   "bins": []
  }
 ],
 "cross_check": {
  "ok": true,
  "against": "local export ds_fcff5a6091c6",
  "comparedValues": 243,
  "maxAbsDiff": 0,
  "mismatches": []
 },
 "agreement_with_investigation": [
  {
   "record_id": "1045306",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  },
  {
   "record_id": "1045199",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  },
  {
   "record_id": "1045295",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  },
  {
   "record_id": "1046790",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  },
  {
   "record_id": "1046789",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  },
  {
   "record_id": "1046788",
   "agrees": true,
   "detail": "yield, peer group and excess-bin ranking match the investigation"
  }
 ],
 "chart": {
  "ref": "C:\\Users\\KennethTrongKhanhDao\\Desktop\\Stellarmind_GooseWithMCP\\data\\runs\\run_20261208-051220_38a70c\\an_mxe8t9uu.charts.json",
  "charts": [
   "S9252022_16 CP1: excess fail bins vs lot peers",
   "S9062034_12 CP1: excess fail bins vs lot peers",
   "S9252022_02 CP1: excess fail bins vs lot peers",
   "S9232058_21 CP2: excess fail bins vs lot peers",
   "S9232058_20 CP2: excess fail bins vs lot peers",
   "S9232058_19 CP2: excess fail bins vs lot peers"
  ],
  "datapro_native_chart": {
   "created": false,
   "reason": "DataPro Web's chart and statistics endpoints rejected the request formats tried so far, so no chart was created inside the workbook. The comparison is computed from DataPro's values and the chart is rendered in the report from the spec above."
  }
 },
 "next_step": "report_create_pptx with this run_id renders the three-slide deck from the verified results."
}
```

---

### Assistant:
#### Tool Call: `report_create_pptx` (namespace: `stellarmind-yield`)
**Arguments:**
*   **run_id**: `run_20261208-051220_38a70c`

---

#### Tool Response:
```json
{
 "status": "ok",
 "run_id": "run_20261208-051220_38a70c",
 "path": "C:\\Users\\KennethTrongKhanhDao\\Desktop\\Stellarmind_GooseWithMCP\\data\\reports\\ProductCS_yield_run_20261208-051220_38a70c.pptx",
 "slides": 3,
 "check": {
  "exactly_three_slides": true,
  "notes_with_run_id": 3,
  "figures_checked": 35,
  "figures_missing": [],
  "chart_values_checked": 24,
  "chart_mismatches": []
 },
 "slides_outline": [
  "1. Trend and scope",
  "2. Worst wafers, peer gaps, excess bins",
  "3. DataPro Web comparison, conclusion, next check"
 ],
 "speaker_notes": "Each slide's notes record the run ID, filters, yield definition, retest policy and DataPro Web table reference."
}
```

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$skill = Join-Path $env:USERPROFILE '.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx'; $report = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; Get-Item $report | Select-Object FullName,Length; Get-Command python, soffice, pdftoppm -ErrorAction SilentlyContinue | Select-Object Name,Source; 'PowerPoint COM: ' + (Test-Path 'Registry::HKEY_CLASSES_ROOT\PowerPoint.Application'); 'LibreOffice: ' + (Test-Path 'C:\Program Files\LibreOffice\program\soffice.exe'); 'Skill scripts: ' + (Test-Path "$skill\scripts\slide_text.py"); if (Test-Path "$skill\scripts\slide_text.py") { python "$skill\scripts\slide_text.py" $report; python "$skill\scripts\office\validate.py" $report }
    ```
*   **timeout**: 
    35

---

#### Tool Response:
Response: 
<!-- Slide number: 1 -->
2023-03-24 TO 2023-06-21 · HISTORICAL EXPORT
ProductCS CP yield trend and scope

Weekly mean yield by stage (weeks start Monday)

[unsupported chart]

| Stage | Tests | Unique wafers | Lots | Mean yield | YMS low-yield flags |
| --- | --- | --- | --- | --- | --- |
| CP1 | 1,387 | 1,384 | 56 | 90.25% | 1 |
| CP2 | 1,226 | 1,226 | 56 | 97.70% | 0 |
Scope
Source: YMSPro export file (2,613 records; tests 2023-03-24 to 2023-06-21): historical data.
Stages CP1, CP2; test-time window 2023-03-24 to 2023-06-21.
Yield = PassDie / TestDie × 100 per wafer-test record; weekly values are unweighted means of records.
Retest policy: all records.
Low-yield signals
YMS LowYieldFlag kept as reported. Analytical screen (prior-90-day P05):
CP1: no screen threshold (prior baseline has 0 records, fewer than required)
CP2: no screen threshold (prior baseline has 0 records, fewer than required)
Run run_20261208-051220_38a70c · dataset ds_fcff5a6091c6
1 / 3

### Notes:
Slide 1: trend and scope.
Run ID: run_20261208-051220_38a70c
Dataset: ds_fcff5a6091c6 (sha256 fcff5a6091c6ef7f2b2550bffa442bdd3b8e1994f57d6e0b9a5cd5c38c2f3a49)
Filters: product ProductCS; stages CP1, CP2; window 2023-03-24 to 2023-06-21 by test time; retest policy all_records; low-yield screen p05_prior_baseline.
Yield definition: Hard-bin yield per wafer-test record = PassDie / TestDie × 100, where pass dies are those in the product's pass bins. Weekly and period yields are unweighted means of record yields (each wafer-test record counts once); weeks start Monday.
Retest policy: All wafer-test records are kept; a retested wafer contributes one record per test (record IDs keep them distinct).
DataPro Web table: workbook "SM_ProductCS_ds_fcff5a6091c6" (id 6809), table e0cbba3d-6ef2-4b06-85a7-c113b4ccf038 "ProductCS_Wafer_Yield__ds_fcff5a6091c6", https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share
Source: YMSPro export file (2,613 records; tests 2023-03-24 to 2023-06-21): historical data. Account: Kenneth. Generated 2026-12-08T05:12:38.503Z by stellarmind-yield-mcp from run.json.

<!-- Slide number: 2 -->
INVESTIGATION
Worst wafers, gap to lot peers and excess fail bins

Lowest-yield wafer-test records in scope (each retest is its own record)
S9252022_16 CP1: fail-bin rate vs 24 same-lot wafers

### Chart

| Category | S9252022_16 | Lot peers (mean) |
|---|---|---|
| HBIN 7 VDD Contact | 19.6784 | 0.2394 |
| HBIN 21 Scan Shift | 16.3093 | 2.4643 |
| HBIN 22 Scan Logic | 14.3951 | 2.2154 || Wafer | Record | Stage | Yield | Lot peers | Gap | YMS flag |
| --- | --- | --- | --- | --- | --- | --- |
| S9252022\_16 | 1045306 | CP1 | 41.12% | 87.43% (n=24) | -46.31 pp | Low |
| S9062034\_12 | 1045199 | CP1 | 67.59% | 91.32% (n=24) | -23.73 pp | No |
| S9252022\_02 | 1045295 | CP1 | 72.36% | 86.13% (n=24) | -13.77 pp | No |
| S9112017\_21 | 1046973 | CP1 | 75.65% | 90.59% (n=24) | -14.94 pp | No |
| S9112017\_21 | 1047256 | CP1 | 75.88% | 90.59% (n=24) | -14.71 pp | No |
| S9232058\_21 | 1046790 | CP2 | 84.26% | 95.94% (n=24) | -11.68 pp | No |
| S9232058\_20 | 1046789 | CP2 | 87.29% | 95.81% (n=24) | -8.52 pp | No |
| S9232058\_19 | 1046788 | CP2 | 87.71% | 95.79% (n=24) | -8.08 pp | No |
S9252022_16 (CP1, record 1045306) yielded 41.12% vs 87.43% mean of 24 other CP1 wafers in lot S9252022 (gap -46.31 pp).
Largest excess bins (wafer vs peer mean):
Bin 7 VDD Contact: 19.68% vs 0.24% (+19.44 pp)
Bin 21 Scan Shift: 16.31% vs 2.46% (+13.85 pp)
Bin 22 Scan Logic: 14.40% vs 2.22% (+12.18 pp)
Peers: other wafers of the same lot and stage in scope. Excess = wafer % of tested die − peer mean %. Bin names: YMSPro bin legend as recorded in ProductCS_Yield_Review.pptx (2026-11-26). Bins without an entry are reported by code only. Live YMS runs refresh names from the bin legend when available.
2 / 3

### Notes:
Slide 2: worst wafers, peer gaps and excess bins (from yms_investigate_wafers).
Run ID: run_20261208-051220_38a70c
Dataset: ds_fcff5a6091c6 (sha256 fcff5a6091c6ef7f2b2550bffa442bdd3b8e1994f57d6e0b9a5cd5c38c2f3a49)
Filters: product ProductCS; stages CP1, CP2; window 2023-03-24 to 2023-06-21 by test time; retest policy all_records; low-yield screen p05_prior_baseline.
Yield definition: Hard-bin yield per wafer-test record = PassDie / TestDie × 100, where pass dies are those in the product's pass bins. Weekly and period yields are unweighted means of record yields (each wafer-test record counts once); weeks start Monday.
Retest policy: All wafer-test records are kept; a retested wafer contributes one record per test (record IDs keep them distinct).
DataPro Web table: workbook "SM_ProductCS_ds_fcff5a6091c6" (id 6809), table e0cbba3d-6ef2-4b06-85a7-c113b4ccf038 "ProductCS_Wafer_Yield__ds_fcff5a6091c6", https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share
Source: YMSPro export file (2,613 records; tests 2023-03-24 to 2023-06-21): historical data. Account: Kenneth. Generated 2026-12-08T05:12:38.503Z by stellarmind-yield-mcp from run.json.

<!-- Slide number: 3 -->
DATAPRO WEB
DataPro Web comparison, conclusion and next check

Data in DataPro Web
Workbook "SM_ProductCS_ds_fcff5a6091c6" (id 6809), table ProductCS_Wafer_Yield__ds_fcff5a6091c6
2,613 rows × 83 columns; CP1 1,387, CP2 1,226; 0 of 216,879 cells differ from the export.
Comparison computed from values read back from DataPro; recomputed from the export: identical (243 values).

Observed loss
S9252022_16 is 46.31 pp below its lot peers. Bin 7 VDD Contact (+19.44 pp), Bin 21 Scan Shift (+13.85 pp), Bin 22 Scan Logic (+12.18 pp) account for 45.46 pp of that gap.
Suspected cause (not confirmed)
• Probe-to-pad contact problem (probe card needles, prober chuck/planarity, pad contamination) rather than a die defect.
• Digital logic failures under scan test: either process defects or test marginality, possibly secondary to poor contact.
Evidence needed / next check
• Wafer map of this bin: touchdown-repeating or edge/sector pattern vs random scatter
• Bin rate split by probe site (site-to-site imbalance points to the card)
• Probe card and prober IDs for this wafer vs its lot peers, plus card cleaning/maintenance log
• Retest or re-probe result: contact fails that recover on retest are test-cell, not silicon
• Not retrieved by this run: wafer bin map, probe site, tester, prober, probe card

| Measure | S9252022\_16 CP1 | Lot peers (mean) | Excess |
| --- | --- | --- | --- |
| Yield | 41.12% | 87.43% | -46.31 pp |
| Bin 7 VDD Contact | 19.68% | 0.24% | +19.44 pp |
| Bin 21 Scan Shift | 16.31% | 2.46% | +13.85 pp |
| Bin 22 Scan Logic | 14.40% | 2.22% | +12.18 pp |
S9252022_16 has no record at another stage in scope.
DataPro link: https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share
3 / 3

### Notes:
Slide 3: DataPro Web comparison, conclusion and next check. No confirmed physical root cause is claimed.
Run ID: run_20261208-051220_38a70c
Dataset: ds_fcff5a6091c6 (sha256 fcff5a6091c6ef7f2b2550bffa442bdd3b8e1994f57d6e0b9a5cd5c38c2f3a49)
Filters: product ProductCS; stages CP1, CP2; window 2023-03-24 to 2023-06-21 by test time; retest policy all_records; low-yield screen p05_prior_baseline.
Yield definition: Hard-bin yield per wafer-test record = PassDie / TestDie × 100, where pass dies are those in the product's pass bins. Weekly and period yields are unweighted means of record yields (each wafer-test record counts once); weeks start Monday.
Retest policy: All wafer-test records are kept; a retested wafer contributes one record per test (record IDs keep them distinct).
DataPro Web table: workbook "SM_ProductCS_ds_fcff5a6091c6" (id 6809), table e0cbba3d-6ef2-4b06-85a7-c113b4ccf038 "ProductCS_Wafer_Yield__ds_fcff5a6091c6", https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share
Source: YMSPro export file (2,613 records; tests 2023-03-24 to 2023-06-21): historical data. Account: Kenneth. Generated 2026-12-08T05:12:38.503Z by stellarmind-yield-mcp from run.json.
FullName                                                                                                               
--------                                                                                                               
C:\Users\KennethTrongKhanhDao\Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a7...
                                                                                                                       
PowerPoint COM: True
LibreOffice: False
Skill scripts: True



Status Code: 1

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$report = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; $outputDir = Join-Path $env:TEMP 'ProductCS_38a70c_preview'; New-Item -ItemType Directory -Path $outputDir -Force | Out-Null; $app = New-Object -ComObject PowerPoint.Application; $presentation = $app.Presentations.Open($report,-1,0,0); try { foreach ($slide in $presentation.Slides) { $slide.Export((Join-Path $outputDir ('slide-' + $slide.SlideIndex + '.png')), 'PNG', 1440, 810) }; Get-ChildItem $outputDir | ForEach-Object FullName } finally { $presentation.Close() }
    ```
*   **timeout**: 
    45

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$skill = Join-Path $env:USERPROFILE '.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx'; $report = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; python "$skill\scripts\office\validate.py" $report 2>&1 | Out-String; 'Validator exit: ' + $LASTEXITCODE
    ```
*   **timeout**: 
    45

---

#### Tool Response:
Response: python : Traceback (most recent call last):
At line:1 char:401
+ ... a70c.pptx'; python "$skill\scripts\office\validate.py" $report 2>&1 | ...
+                 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (Traceback (most recent call last)::String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
  File "C:\Users\KennethTrongKhanhDao\.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a84
2-1cb01021432d\.staging\24152\pptx\pptx\scripts\office\validate.py", line 23, in <module>
    import defusedxml.ElementTree as ET
ModuleNotFoundError: No module named 'defusedxml'

Validator exit: 1

Status Code: 0


#### Tool Response:
Response: C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-1.png
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-2.png
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-3.png

Status Code: 0

---

### Assistant:
#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-1.png
    ```

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-2.png
    ```

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-3.png
    ```

---

#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-1.png (55541 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`


#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-2.png (61814 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`


#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\slide-3.png (54757 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$skill = Join-Path $env:USERPROFILE '.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx'; Get-Content "$skill\scripts\office\validate.py" -TotalCount 65; python -c "import importlib.util as u; print({m: bool(u.find_spec(m)) for m in ['pptx','lxml','defusedxml','pip']})"
    ```

---

#### Tool Response:
Response: """
Command line tool to validate Office document XML files against XSD schemas and tracked changes.

Usage:
    python validate.py <path> [--original <original_file>] [--auto-repair] [--author NAME]

The first argument can be either:
- An unpacked directory containing the Office document XML files
- A packed Office file (.docx/.pptx/.xlsx or .dotx/.potx/.xltx template) which will be unpacked to a temp directory

Auto-repair fixes:
- paraId/durableId values that exceed OOXML limits
- Missing xml:space="preserve" on w:t elements with whitespace
"""

import argparse
import shlex
import sys
import tempfile
import zipfile
from pathlib import Path

import defusedxml.ElementTree as ET
from defusedxml.common import DefusedXmlException

from helpers import OOXML_FAMILY, folder_entries, rezip, safe_extract
from validators import DOCXSchemaValidator, PPTXSchemaValidator, RedliningValidator

WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _as_argument(path: Path) -> str:
    name = str(path)
    return shlex.quote("./" + name if name.startswith("-") else name)


def _count(folders: list[str]) -> str:
    return "1 folder entry" if len(folders) == 1 else f"{len(folders)} folder entries"


def _fail(message: str):
    print(f"Error: {message}", file=sys.stderr)
    sys.exit(2)


def _unpack(package: Path, dest: Path):
    try:
        with zipfile.ZipFile(package, "r") as zf:
            safe_extract(zf, dest)
    except Exception as e:  
        _fail(f"cannot unpack {package}: {e}")


def _has_tracked_changes(unpacked_dir: Path) -> bool:
    document = unpacked_dir / "word" / "document.xml"
    if not document.is_file():
        return False
    try:
        root = ET.parse(document).getroot()
    except (ET.ParseError, DefusedXmlException):
        return False  
    tracked = {f"{{{WORD_NS}}}ins", f"{{{WORD_NS}}}del"}
    return any(elem.tag in tracked for elem in root.iter())


{'pptx': False, 'lxml': False, 'defusedxml': False, 'pip': False}

Status Code: 0

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$ErrorActionPreference='Stop'; $report = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; $dir = Join-Path $env:TEMP 'ProductCS_38a70c_preview'; $candidate = Join-Path $dir 'checked.pptx'; $app = New-Object -ComObject PowerPoint.Application; $p = $app.Presentations.Open($report,-1,0,0); function ReplaceText($slide, [string]$old, [string]$new) { foreach($sh in $slide.Shapes) { if($sh.HasTextFrame -eq -1 -and $sh.TextFrame.HasText -eq -1) { $r=$sh.TextFrame.TextRange; if ($r.Text.Contains($old)) { $null=$r.Replace($old,$new,0,0,0); return } } }; throw "Text not found: $old" }; function AddText($slide,$name,$x,$y,$w,$h,$text,$size,$bold) { $sh=$slide.Shapes.AddTextbox(1, [single]$x,[single]$y,[single]$w,[single]$h); $sh.Name=$name; $tf=$sh.TextFrame; $tf.MarginLeft=0; $tf.MarginRight=0; $tf.MarginTop=0; $tf.MarginBottom=0; $tf.WordWrap=-1; $r=$tf.TextRange; $r.Text=$text; $r.Font.Name='Calibri'; $r.Font.Size=$size; $r.Font.Color.RGB=0x364453; if($bold){$r.Font.Bold=-1}; $sh }; try { $s1=$p.Slides.Item(1); $s2=$p.Slides.Item(2); $s3=$p.Slides.Item(3); $null=AddText $s1 'Requested date window' 597 385 320 32 'No ProductCS CP1/CP2 tests in the requested window: November 9–December 8, 2026.' 11 $true; ReplaceText $s2 'INVESTIGATION' 'HISTORICAL · MAR 24–JUN 21, 2023 · INVESTIGATION'; ReplaceText $s3 'DATAPRO WEB' 'HISTORICAL · MAR 24–JUN 21, 2023 · DATAPRO WEB'; $null=AddText $s2 'Investigation selection' 43 367 439 48 'DataPro Web compared the three lowest records at each stage. The two additional CP1 rows are retests of the same wafer and are shown for context.' 11 $false; ReplaceText $s3 'rather than a die defect.' 'is a leading hypothesis, not a confirmed cause.'; ReplaceText $s3 'Retest or re-probe result: contact fails that recover on retest are test-cell, not silicon' 'Check whether contact fails recover on re-probe; recovery would support a test-cell contribution'; $null=AddText $s3 'CP2 lot context heading' 532 331 376 17 'CP2: three lowest wafers came from one lot' 11 $true; $null=AddText $s3 'CP2 lot context' 532 350 376 93 'S9232058 wafers _21, _20 and _19 trailed their CP2 peers by 8.08–11.68 pp, but were within 0.95 pp of their CP1 peers. PMU LDO DC (bin 87) and USB BIST (bin 60) were elevated on all three. Check raw PMU values against test limits, then review wafer maps and USB failing-test logs.' 11 $false; $p.SaveCopyAs($candidate,24); foreach($sl in $p.Slides){$sl.Export((Join-Path $dir ('checked-' + $sl.SlideIndex + '.png')),'PNG',1440,810)}; Write-Output $candidate } finally { $p.Saved=-1; $p.Close() }
    ```
*   **timeout**: 
    45

---

#### Tool Response:
Response: C:\Users\KENNET~1\AppData\Local\Temp\ProductCS_38a70c_preview\checked.pptx

Status Code: 0

---

### Assistant:
**Thinking:**
> **Clarifying test descriptions**
> 
> I need to fix how I describe the additional CP1 rows. Saying they are "two tests of the same wafer" is clearer. I also need to view the validator and Python files found on the machine. I'll utilize the built-in XML compare with stdlib.

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-1.png
    ```

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-2.png
    ```

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-3.png
    ```

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
where.exe python; where.exe py; where.exe uv; Get-ChildItem (Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP') -Force -Directory | Select-Object -ExpandProperty Name
    ```
*   **timeout**: 
    15

---

#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-1.png (58727 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`


#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-2.png (66177 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`


#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\checked-3.png (65248 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`

---

#### Tool Response:
Response: C:\Users\KennethTrongKhanhDao\AppData\Local\uv\cache\archive-v0\joOuOcsdiVXY5BbR\Scripts\python.exe
C:\Program Files\Python313\python.exe
C:\Users\KennethTrongKhanhDao\Desktop\Semitronix_Softwares\python-3.7.9-win\python.exe
C:\Users\KennethTrongKhanhDao\AppData\Local\Microsoft\WindowsApps\python.exe
C:\Windows\py.exe
C:\Users\KennethTrongKhanhDao\AppData\Local\Goose\bin\uv.exe
.profiles
config
data
discovery
dist
docs
node_modules
scripts
src
test

Status Code: 0

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$ErrorActionPreference='Stop'; $dir=Join-Path $env:TEMP 'ProductCS_38a70c_preview'; $file=Join-Path $dir 'checked.pptx'; $p=(New-Object -ComObject PowerPoint.Application).Presentations.Open($file,0,0,0); try { $p.Slides.Item(1).Shapes.Item('Requested date window').TextFrame.TextRange.Text='Requested window (Nov 9 to Dec 8, 2026): no ProductCS CP1/CP2 tests.'; $p.Slides.Item(2).Shapes.Item('Investigation selection').TextFrame.TextRange.Text='DataPro Web compared the three lowest records at each stage. Two tests of the same CP1 wafer are shown for context.'; $p.Save(); foreach($i in 1,2){$p.Slides.Item($i).Export((Join-Path $dir ('final-' + $i + '.png')),'PNG',1440,810)} } finally { $p.Close() }
    ```
*   **timeout**: 
    25

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
try { uv run --no-project --with defusedxml --with lxml python -c 'import defusedxml,lxml; print(123)' 2>&1 | Out-String } catch { $_ | Out-String }
    ```
*   **timeout**: 
    35

---

#### Tool Response:
Response: uv : Downloading lxml (3.9MiB)
At line:1 char:113
+ ... UTF8; try { uv run --no-project --with defusedxml --with lxml python  ...
+                 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (Downloading lxml (3.9MiB):String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
 Downloaded lxml
Installed 2 packages in 340ms
123


Status Code: 1


#### Tool Response:
Response: #< CLIXML
<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><Obj S="progress" RefId="0"><TN RefId="0"><T>System.Management.Automation.PSCustomObject</T><T>System.Object</T></TN><MS><I64 N="SourceId">1</I64><PR N="Record"><AV>Preparing modules for first use.</AV><AI>0</AI><Nil /><PI>-1</PI><PC>-1</PC><T>Completed</T><SR>-1</SR><SD> </SD></PR></MS></Obj><Obj S="progress" RefId="1"><TNRef RefId="0" /><MS><I64 N="SourceId">1</I64><PR N="Record"><AV>Preparing modules for first use.</AV><AI>0</AI><Nil /><PI>-1</PI><PC>-1</PC><T>Completed</T><SR>-1</SR><SD> </SD></PR></MS></Obj></Objs>
Status Code: 0

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\final-1.png
    ```

#### Tool Call: `read_image` (namespace: `Tool`)
**Arguments:**
*   **source**: 
    ```
C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\final-2.png
    ```

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$skill = Join-Path $env:USERPROFILE '.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx'; $original = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; $file = Join-Path $env:TEMP 'ProductCS_38a70c_preview\checked.pptx'; uv run --no-project --with defusedxml --with lxml python "$skill\scripts\office\validate.py" $file --original $original 2>&1 | Out-String; 'Validator exit: ' + $LASTEXITCODE
    ```
*   **timeout**: 
    35

---

#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\final-1.png (58339 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`


#### Tool Response:
Loaded image from C:\Users\KennethTrongKhanhDao\AppData\Local\Temp\ProductCS_38a70c_preview\final-2.png (65659 bytes, image/png, 1440x810).

**Image:** `(type: image/png, data: first 30 chars of base64...)`

---

#### Tool Response:
Response: 
FAILED - Found NEW validation errors:
  ppt\theme\theme2.xml: 1 new error(s)
    - Document is empty, line 1, column 1 (dml-main.xsd, line 1)

Validator exit: 1

Status Code: 0

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$skill = Join-Path $env:USERPROFILE '.claude\skills\synced\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\.staging\24152\pptx\pptx'; $original = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; uv run --no-project --with defusedxml --with lxml python "$skill\scripts\office\validate.py" $original 2>&1 | Out-String; 'Validator exit: ' + $LASTEXITCODE; Get-Item (Join-Path $skill 'scripts\office\schemas\ISO-IEC29500-4_2016\dml-main.xsd') | Select-Object Length
    ```
*   **timeout**: 
    35

---

#### Tool Response:
Response: Note: 19 folder entries in the ZIP. Such files have failed to open or co-edit through a cloud service. Remove them: zip -dq 'C:\Users\KennethTrongKhanhDao\Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx' '*/'

FAILED - Found NEW validation errors:
  [Content_Types].xml: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  docProps\app.xml: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ISO-IEC29500-4_2016\\sha...
  docProps\core.xml: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\presentation.xml: 1 new error(s)
    - Element '{http://www.w3.org/2001/XMLSchema}import': Failed to parse the XML resource 'file:/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts...
  ppt\presProps.xml: 1 new error(s)
    - Element '{http://www.w3.org/2001/XMLSchema}import': Failed to parse the XML resource 'file:/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts...
  ppt\tableStyles.xml: 1 new error(s)
    - Element '{http://www.w3.org/2001/XMLSchema}import': Failed to parse the XML resource 'file:/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts...
  ppt\viewProps.xml: 1 new error(s)
    - Element '{http://www.w3.org/2001/XMLSchema}import': Failed to parse the XML resource 'file:/C:/Users/KennethTrongKhanhDao/.claude/skills/synced/9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d/.staging/24152/pptx/pptx/scripts...
  ppt\theme\theme1.xml: 1 new error(s)
    - Document is empty, line 1, column 1 (dml-main.xsd, line 1)
  _rels\.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\_rels\presentation.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\charts\_rels\chart1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\charts\_rels\chart2.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\notesMasters\_rels\notesMaster1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\notesSlides\_rels\notesSlide1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\notesSlides\_rels\notesSlide2.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\notesSlides\_rels\notesSlide3.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\slideLayouts\_rels\slideLayout1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\slideMasters\_rels\slideMaster1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\slides\_rels\slide1.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\slides\_rels\slide2.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...
  ppt\slides\_rels\slide3.xml.rels: 1 new error(s)
    - [Errno 2] No such file or directory: 'C:\\Users\\KennethTrongKhanhDao\\.claude\\skills\\synced\\9d687658-8509-4a1a-ae4c-9c071c175594_c9931d23-dc82-4498-a842-1cb01021432d\\.staging\\24152\\pptx\\pptx\\scripts\\office\\schemas\\ecma\\fouth-edition\\opc...

Validator exit: 1

Length
------
     0



Status Code: 0

---

### Assistant:
**Thinking:**
> 

#### Tool Call: `PowerShell` (namespace: `cursortouchwindows-mcp`)
**Arguments:**
*   **command**: 
    ```
$ErrorActionPreference='Stop'; $report = Join-Path $env:USERPROFILE 'Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx'; $file = Join-Path $env:TEMP 'ProductCS_38a70c_preview\checked.pptx'; $verify=@'
import sys, zipfile, re, xml.etree.ElementTree as ET
A='{http://schemas.openxmlformats.org/drawingml/2006/main}'
P='{http://schemas.openxmlformats.org/presentationml/2006/main}'
C='{http://schemas.openxmlformats.org/drawingml/2006/chart}'
checks=['Requested window (Nov 9 to Dec 8, 2026)', 'Two tests of the same CP1 wafer', 'CP2: three lowest wafers came from one lot']
def validate(path, updated=False):
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        for name in z.namelist():
            if name.endswith(('.xml','.rels')): ET.fromstring(z.read(name))
        slides=ET.fromstring(z.read('ppt/presentation.xml')).find(P+'sldIdLst')
        assert len(slides)==3
        for i, check in enumerate(checks,1):
            note=ET.fromstring(z.read(f'ppt/notesSlides/notesSlide{i}.xml'))
            note_text=''.join(t.text or '' for t in note.iter(A+'t'))
            assert 'run_20261208-051220_38a70c' in note_text and 'e0cbba3d-6ef2-4b06-85a7-c113b4ccf038' in note_text
            if updated:
                slide=ET.fromstring(z.read(f'ppt/slides/slide{i}.xml'))
                assert check in ''.join(t.text or '' for t in slide.iter(A+'t'))
        out=[]
        for name in sorted(n for n in z.namelist() if re.fullmatch(r'ppt/charts/chart\d+\.xml',n)):
            chart=ET.fromstring(z.read(name))
            for ser in chart.iter(C+'ser'):
                out.append(tuple((k,tuple((p.attrib['idx'],round(float(p.findtext(C+'v')),8)) for p in ser.findall(C+k+'//'+C+'numCache/'+C+'pt') if p.findtext(C+'v'))) for k in ('val','yVal')))
        return out
before,after=validate(sys.argv[1]),validate(sys.argv[2],True)
assert before and any(points for series in before for _,points in series)
assert before==after, (before,after)
print('Three slides, preserved notes, and unchanged chart values; ZIP and package XML parsed successfully.')
'@; $verify | python - $report $file; if($LASTEXITCODE -ne 0){throw 'Presentation verification did not pass'}; Copy-Item -LiteralPath $file -Destination $report -Force; (Get-Item -LiteralPath $report).FullName
    ```
*   **timeout**: 
    30

---

#### Tool Response:
Response: Three slides, preserved notes, and unchanged chart values; ZIP and package XML parsed successfully.
C:\Users\KennethTrongKhanhDao\Desktop\Stellarmind_GooseWithMCP\data\reports\ProductCS_yield_run_20261208-051220_38a70c.pptx

Status Code: 0

---

### Assistant:
**No ProductCS CP1 or CP2 tests were available for November 9–December 8, 2026.** The trend, wafer investigation, and PowerPoint use the **historical March 24–June 21, 2023** YMSPro export because ProductCS CP data is not loaded in the demo YMSPro instance.

[Open the three-slide PowerPoint](file:///C:/Users/KennethTrongKhanhDao/Desktop/Stellarmind_GooseWithMCP/data/reports/ProductCS_yield_run_20261208-051220_38a70c.pptx) · [Open the verified DataPro Web workbook](https://demo.stellarchip.tech/drilldown#/drilldown/workbook/6809/0?from=share)

### Historical yield trend

| Stage | Mean yield | Weekly trend | Test records | Unique wafers |
|---|---:|---|---:|---:|
| CP1 | 90.25% | Dipped to 89.66% the week of May 1, then rose to 90.01% in its final test week | 1,387 | 1,384 |
| CP2 | 97.70% | Dipped to 96.98% the week of April 24, recovered to 98.27% the week of May 15, and ended at 97.31% in a partial week | 1,226 | 1,226 |

Yield is the unweighted mean of `PassDie ÷ TestDie` across wafer-test records, with retests retained. YMS flagged one CP1 record and no CP2 records. Neither stage had enough prior data to set a 90-day fifth-percentile threshold, so the investigation selected the three lowest-yield records per stage directly.

### Lowest-yield wafers vs. same-lot, same-stage peers

| Stage | Wafer | Yield | Peer mean | Gap | Largest excess fail bin |
|---|---|---:|---:|---:|---|
| CP1 | `S9252022_16` | 41.12% | 87.43% | −46.31 pp | VDD Contact (+19.44 pp) |
| CP1 | `S9062034_12` | 67.59% | 91.32% | −23.73 pp | Fusable RAMs Max (+14.34 pp) |
| CP1 | `S9252022_02` | 72.36% | 86.13% | −13.77 pp | Scan Shift (+6.11 pp) |
| CP2 | `S9232058_21` | 84.26% | 95.94% | −11.68 pp | PMU LDO DC (+4.08 pp) |
| CP2 | `S9232058_20` | 87.29% | 95.81% | −8.52 pp | PMU LDO DC (+3.35 pp) |
| CP2 | `S9232058_19` | 87.71% | 95.79% | −8.08 pp | USB BIST (+2.07 pp) |

**First check:** On `S9252022_16`, VDD Contact, Scan Shift, and Scan Logic together accounted for **45.46 percentage points** of the **46.31-point** gap. Probe contact is a leading hypothesis, not a confirmed cause. Retrieve wafer maps, probe-site and test-equipment records, and re-probe results to see whether the failures track the test setup. The three lowest CP2 wafers were all from lot `S9232058` and were within 0.95 points of their peers at CP1; start that follow-up by comparing raw PMU measurements with the CP2 test limits.

DataPro Web verification found **zero mismatches across 216,879 cells**, and all **243 comparison values** matched the export. The comparison chart is in the PowerPoint; no native chart was created in the workbook.

**Thinking:**
> 

---

