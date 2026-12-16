# Professional Arabic Calligraphy Studio — proposed roadmap

Status: Planning and incremental implementation. Do not claim these features already work unless their acceptance tests pass. Preserve the existing geometric editor and Lovable history.

## Product goal

Create high-quality, editable Arabic wordmarks and calligraphy rather than relying on a font preview alone. The author must be able to edit and save genuine vector geometry, inspect connections, compose verses and names, and export faithfully.

## P0 — Reliability and fidelity

- [x] Preserve intentionally repeated whitespace between Arabic words without breaking RTL word groups; add regression coverage (this branch).
- [ ] Verify Arabic shaping, diacritic attachment, OpenType substitutions, export/reopen and undo/redo across representative texts: الله، محمد، بسم الله الرحمن الرحيم، أحمد المدني، and mixed Arabic numerals.
- [x] Add multi-line composition with explicit baselines and leading; line breaks now split lines and are never converted to horizontal spaces.
- [ ] Test imported TTF/OTF/WOFF and variable-font support/licensing; detect unsupported glyphs and fail visibly rather than silently losing letters.
- [ ] Verify real-device Android touch, stylus, autosave and offline behavior before release claims.

## P1 — Calligrapher-controlled lettering

Manual creation from a blank canvas is the primary workflow; templates and AI suggestions are optional and lower priority. Provide dedicated contextual workspaces for Thuluth, Diwani/Jali Diwani, and Kufic/logo design, sharing the existing vector engine.

- [ ] Direct pointer and touch handles for horizontal/vertical stretch, bend, slant and regional head/body/tail deformation; numeric controls are optional companions. Prefer broad deformation over node editing, retaining node editing as an advanced option.
- [ ] Use original geometry as the gesture baseline, transform screen coordinates to artboard coordinates, preview at frame cadence, commit one undo entry on release, restore on cancel, and preserve attached marks and pinned joins where supported. Test zoom, RTL, touch cancellation and repeated undo/reopen.
- [ ] Distinguish geometric union/intersection/subtract/XOR/divide from visual overlap styling. Reuse existing boolean operations rather than creating parallel engines. Support selectable overlap gaps and front/back ordering, including transparent knockout rather than painting the canvas color.
- [ ] Support independent fill and outline colors, width, inside/outside/center alignment, double outlines and hollow lettering. Validate holes, transparent backgrounds, SVG export, saved project reopen and undo. Do not claim true offsets or knockout until vector geometry/export tests pass.
- [ ] Acceptance: starting with arbitrary Arabic text, manually stretch and bend a letter with a pointer, arrange overlapping words, apply a contrasting outline or transparent separation, save/reopen and export without visual drift. Repeat on touch devices.


- [ ] Build a clear contextual Arabic workflow (Type → Choose font/alternate → Convert to outlines → Arrange → Connect → Diacritics → Export).
- [ ] Offer independent letter and word spacing, baseline offsets, tangents, stroke widths, and reliable manual joins with preview/revert.
- [ ] Include safety constraints for joins and contours: prevent self-intersections when practical, preserve intentional holes, support inspection and undo.
- [ ] Support glyph component/ligature preservation or explicit remapping on re-shaping so edits are never silently detached.

## Implementation log

- P01 (free-deformation influence indicator): implemented on
  `feat/free-deform-influence-overlay`. The selected outline now shows a
  pointer-transparent circular/elliptical influence overlay on mouse/pen
  hover and during mouse/pen/touch drags. Its centre stays at the gesture
  origin, the outline is mapped through the glyph's size, non-uniform scale,
  skew and rotation, stroke/dash/label sizes stay screen-constant across
  zoom, and the drag vector plus local-unit displacement are shown while
  dragging. It hides on release (touch), cancel/Escape, selection change and
  leaving free-deform mode, and it is editor-only state outside the document,
  so SVG/PNG/PDF export is unaffected. Covered by
  `src/components/canvas/__tests__/freeDeformInfluence.test.ts`; real-device
  touch verification remains outstanding (see P0).
- P02 (free-deformation strength and falloff): implemented on
  `feat/free-deform-strength-falloff`. `deformOutlineRegion` accepts clamped
  `strength` (0..2) and `falloff` exponent (0.25..4) options with unchanged
  defaults; the canvas exposes Arabic strength (25–200%) and transition
  softness (50–300%) sliders captured at gesture start, alongside the
  existing radius control. Covered by regional deformation tests.
- P03 (localized glyph thickness): implemented on
  `feat/local-glyph-thickness`. `adjustOutlineThickness` moves anchors and
  Bézier controls along contour normals as real vector geometry (not an SVG
  stroke): whole-glyph or regional (centre + radius + smoothstep softness)
  thickening/thinning, counter contours detected by nesting depth move
  opposite to outer contours and are capped so counters cannot collapse in
  one edit, thin separate contours are protected when thinning, and miter
  factors are capped against spikes. The canvas adds an Arabic
  drag-to-thicken/thin mode (screen-space drag, gesture-start outline as
  baseline, one undo entry, Escape/pointer-cancel restores, join anchors
  carried by `glyphMorphPatch`) plus radius/softness/amount sliders and a
  numeric apply button. Known limits: this is a normal-offset approximation
  of the existing point set (no new points are inserted and no boolean
  cleanup runs), so extreme amounts on complex glyphs can still create
  local self-intersections that undo can revert; attached harakat do not
  move with thickness changes. Covered by
  `src/calligraphy/__tests__/thickness.test.ts`; real-device touch
  verification remains outstanding (see P0).
- P04 (head/body/tail glyph region controls): implemented on
  `feat/glyph-region-handles`. Two explicitly distinct kinds of part:
  (a) geometric regions (`src/calligraphy/glyphRegions.ts`) — generic
  upper/middle/lower, start/centre/end (Arabic start = right side) and
  inner/outer bands of the glyph bounding box with smoothstep weights, far
  points pinned exactly; (b) semantic parts — only contours the user
  manually labelled via `contourRoles` (head/body/tail/join/dot/counter),
  moved as whole contours through `moveOutlineContour`. No automatic
  font-dependent semantic segmentation is claimed. The canvas adds an Arabic
  region mode with labelled drag handles (mouse/pen/touch, gesture-start
  outline as baseline, one undo entry, Escape/pointer-cancel restores, join
  anchors carried by `glyphMorphPatch`, editor-only so export is unaffected).
  Known limits: attached harakat are separate items and do not follow region
  drags yet (P05); geometric bands are bounding-box based, not stroke-aware.
  Covered by `src/calligraphy/__tests__/glyphRegions.test.ts`; real-device
  touch verification remains outstanding (see P0).
- P05 (join and diacritic protection): implemented on
  `feat/join-diacritic-protection`. Manually placed harakat now keep their
  relationship to their glyph through translation, rotation, scaling and
  outline deformation (free deform, thickness, region drags): the mark is
  mapped into glyph-local coordinates, carried through the morph like a join
  anchor, and mapped back — instead of following translation only. Auto
  marks keep re-anchoring to the current outline. The canvas adds an Arabic
  "pin join anchors during deformation" toggle: by default join anchors
  follow the deformed outline; pinned, they stay at their original local
  position so a join to a neighbour is not dragged away, and unpinning
  allows deliberate separation. Covered by haraka anchoring tests;
  real-device touch verification remains outstanding (see P0).
- P06 (handle, preview and undo refinements): implemented on
  `feat/handle-preview-undo-polish`. Audit first: frame-coalesced previews
  recomputed from the gesture-start baseline, one commit per completed
  drag, pointer-cancel/pinch cancellation and nearest-handle resolution at
  any zoom already worked and were kept. Gaps fixed: invisible hit targets
  grew to a 56px touch / 44px mouse-pen diameter (transform, region, node,
  join and ribbon handles) with the visual handle unchanged; region
  handles shrank visually from 13px to 9px radius behind the larger hit
  circle; hover (ring) and active (white ring) states for transform and
  region handles; an Arabic live numeric readout during scale, rotation,
  extend, bend, thickness, region and free-deform drags; and Escape now
  cancels every in-progress gesture (glyph/object handles, node, contour,
  join, ribbon, letter, group, lasso, knife, pen, brush, paint) restoring
  the original, instead of only deform/thickness/region. Covered by
  `handleInteraction.test.ts` and glyph-handle tests; real-device touch
  verification remains outstanding (see P0).
- P07 (boolean path operations): implemented on
  `feat/path-boolean-operations`. Reuses the existing bakeUnion flattening
  (0.25px Bézier tolerance, holes/even-odd) and polygon-clipping — no
  parallel engine. `booleanGlyphOperation` provides union, subtract
  (first minus rest), intersect, exclude (xor), divide (arrangement
  faces), trim (front shape whole, overlaps cut from behind) and compound
  (all contours under even-odd) for 2–12 selected glyph outlines, in
  document order; results are real editable outlines, sources stay
  recoverable hidden layers, one undo entry. Arabic "العمليات المنطقية"
  tab in the multi-glyph controls. Known limits: curves are flattened to
  polylines like the ribbon bake (original Bézier controls survive only in
  the retained sources); operations act on glyph outlines, not yet on
  arbitrary vector objects or open paths (rejected cleanly); divide/trim
  produce several outlines sharing the same retained sources. Covered by
  `src/calligraphy/__tests__/pathBooleans.test.ts` (closed/hole/compound/
  curve/self-intersecting/open-path cases); real-device verification
  remains outstanding (see P0).
- P08 (transparent overlap gaps): implemented on
  `feat/transparent-overlap-gaps`. Live gaps stored on the back glyph
  (`overlapGaps`: front id + width px) render and export as an SVG mask
  recomputed from the front glyph's current geometry expanded by the width
  (stroke-expanded silhouette in the mask, never a white artwork stroke),
  so the cut follows the front glyph and stays transparent on any
  background in canvas, SVG and the SVG-rasterised PNG/PDF. Arabic
  "فواصل شفافة" tab with checkerboard live preview, width slider,
  apply/update/remove, one undo per apply; pairs without real ink overlap
  are rejected. Baking converts a gap to final outlines (back minus
  miter-offset-expanded front, reusing bakeUnion flattening; original back
  retained hidden, front untouched). Known limits: live expansion is
  stroke-round while baked corners are miter-clamped; width under
  non-uniform scale/skew is averaged; gaps act on outline glyphs, and a
  hidden/deleted front glyph disables its cut. Covered by
  `src/calligraphy/__tests__/overlapGap.test.ts`; real-device verification
  remains outstanding (see P0).
- P09 (multiple outlines): implemented on
  `feat/multiple-glyph-outlines`. Up to 8 bands per glyph
  (`outlines`: color/width/gap/position/join), each rendered and exported
  as true filled geometry (offset silhouette minus offset silhouette,
  reusing bakeUnion flattening and the P08 ring offset with round/miter/
  bevel joins), so transparent gaps between bands are real transparency
  in canvas, SVG and SVG-rasterised PNG/PDF. Outside bands stack outward
  in array order, inside bands inward, center bands straddle the ink
  edge; bands follow the glyph live and are cut by live overlap-gap
  masks. Arabic "الحدود المتعددة" section in the glyph panel with
  add/remove/reorder and bake-to-paths (separate editable outline items
  behind the glyph). Known limits: band geometry is recomputed from the
  flattened outline (curves become polylines in the band only), and bands
  act on outline glyphs. Covered by
  `src/calligraphy/__tests__/multipleOutlines.test.ts`; real-device
  verification remains outstanding (see P0).
- P10 (Thuluth workspace core): implemented on `feat/thuluth-workspace`.
  A dedicated Arabic RTL «الثلث» workspace section aggregates the shared
  engine for Thuluth composition from a blank page: adjustable nuqta
  (dot-unit) proportion guides around the baseline with a reference alif
  height (editor-only, never exported, settings persisted in the project
  and validated on load; older projects omit them), baseline/ascender
  guides, word compositions (cascade/arch/vertical/circle/ellipse/
  interlock via the existing Kelk layout), stacking words in two tiers
  (existing tier engine), horizontal/vertical stretch, ascender/descender
  and head/tail region tools measured in nuqta (geometric upper/lower
  bands, preferring contours the user labelled head/tail — no automatic
  semantic alif/lam detection), and a nuqta measurement + approximate
  ink-balance readout. Selecting a glyph no longer leaves the workspace.
  Font honesty: no bundled font is a professional Thuluth font (Amiri /
  Scheherazade / Noto Naskh are naskh, Aref Ruqaa is ruqaa, Gulzar is
  nastaliq), so the panel says so and directs designers to import a
  licensed Thuluth font; no Thuluth shaping/alternates are claimed.
  Remaining P10 sub-stages, explicitly not done: a verified licensed
  Thuluth font with reviewed shaping/alternates, stroke-aware (not
  bounding-box) ascender tools, dedicated Thuluth mark-placement rules,
  and real-device touch/stylus verification. Covered by
  `src/calligraphy/__tests__/thuluth.test.ts`.
- P11 (Diwani / Jali Diwani workspace core): implemented on
  `feat/diwani-workspace`. A dedicated Arabic RTL «الديواني» workspace
  section over the shared engine, with a real behavioural split, not a
  renamed label: Diwani defaults to a flowing sweep (slant −12°, curl
  40%, density 30%, single line, upright letters on curved distribution)
  while Jali defaults to dense filled composition (slant −8°, curl 75%,
  density 80%, alternating level lift in the flow, tangent letters on
  circle/ellipse, three-tier stacking). Adjustable slant/curl/density,
  flow application (progressive curl rotation + sweep lift + density
  pull, one undo entry), arc/circle/ellipse distribution reusing the
  Kelk composition engine (density tightens the orbit), tier stacking,
  flexible stretch, editor-only ellipse/slant guides (never exported,
  settings persisted in the project and validated on load; older
  projects omit them), and an approximate negative-space/fill/balance
  readout (bounding-box based; dense Jali overlap overestimates fill)
  to guide mark/ornament filling. Transparent overlap gaps (P08),
  multiple outlines (P09), bend/deform/regions stay one tap away in
  «تعديل». Font honesty: no bundled font is a Diwani/Jali font, so the
  panel directs designers to import a licensed one; no Diwani shaping
  or alternates are claimed. Remaining P11 sub-stages, explicitly not
  done: a verified licensed Diwani/Jali font with reviewed shaping,
  stroke-aware wrap tools, dedicated Jali mark-filling rules, and
  real-device touch/stylus verification. Covered by
  `src/calligraphy/__tests__/diwani.test.ts`.
- P12 (Kufic / logo workspace core): implemented on
  `feat/kufic-logo-workspace`. A dedicated Arabic RTL «الكوفي» workspace
  over the shared engine for building from a blank page (templates stay
  optional): square vs geometric presets (cell size, stroke unit and gap
  in cells), editor-only cell grid + symmetry axes (never exported,
  settings persisted in the project and validated on load; older projects
  omit them), editable geometric units (horizontal/vertical bars, right-
  angle corner, tee, frame with a real even-odd counter, block, diamond)
  added as ordinary vector objects snapped to the grid, square discipline
  for words (snap to cells, rotation constrained to 90°, slant removed),
  baseline/column alignment and even cell-gap distribution, mirrored
  word copies around the artboard centre axes, grid (2×2) and circular
  (×4) word repeats, and shortcuts to existing object align/distribute/
  mirror/radial-repeat plus text-to-outline writing and the boolean /
  transparent-gap / multiple-outline tools in «تعديل» for Arabic and
  English logos. Font honesty: no bundled font is a verified professional
  Kufic font, so the panel directs designers to import a licensed one;
  no Kufic shaping or alternates are claimed. Remaining P12 sub-stages,
  explicitly not done: a verified licensed Kufic font with reviewed
  shaping, live cell snapping inside glyph drag/scale gestures (snapping
  currently applies on unit placement and the square/alignment actions;
  object dragging keeps the existing snap system), a paint-by-cell letter
  builder, and real-device touch/stylus verification. Covered by
  `src/calligraphy/__tests__/kufic.test.ts`.
- P13 (design tools, layers and alignment — gap review): implemented on
  `feat/design-tools-layers-alignment`. Audit of stage 4 found already
  sound and kept: zoom/pan/pinch, zoom-to-fit, grids and construction
  guides with snap types/priority/indicator (grid/intersection/endpoint/
  centre/midpoint/quadrant/nearest, incl. join anchors), single/multi/
  rectangle/lasso selection, move/rotate/scale/skew/mirror handles,
  object align/distribute and glyph arrange/space, layer search with
  Arabic-normalised matching, category filters, word-group hierarchy,
  glyph hide, numeric geometry/coordinate fields, solid fill/stroke with
  independent opacity, swatches, touch hit targets and gestures.
  Gaps implemented: lettering layers gained persisted `name`/`locked`
  (validated on load; older projects omit them), the layers panel now
  renames, locks/unlocks, duplicates and reorders (touch buttons)
  glyphs, standalone marks, whole word groups (hide/lock/duplicate with
  remapped attachments and live-gap fronts) and shapes (hide/lock/
  duplicate/reorder/rename, previously missing in the panel); locked
  lettering cannot be canvas-selected, edited, moved or deleted until
  unlocked, and copies are unlocked. Zoom-to-selection joins zoom-to-fit
  in the canvas controls (objects + glyphs, editor-only view change).
  Paint gained copy/paste appearance between objects (locked targets
  skipped, one undo entry) and per-project favourite colours (persisted,
  validated, capped at 32, applied to stroke or fill). Covered by
  `src/editor/layerOps.test.ts`. Explicitly deferred, not claimed:
  rulers, smart alignment guides beyond the existing snap indicator,
  multiple artboards, drag-to-reorder layers (buttons instead),
  a canvas eyedropper tool (copy appearance covers the
  object-to-object case), grouping arbitrary objects, and real-device
  touch verification (P0).
- P13 follow-up (fill gradients): implemented on `feat/fill-gradients`.
  Shared linear (angle) and radial gradient model (up to 8 stops with
  positions and per-stop opacity, objectBoundingBox-relative) for both
  vector shapes (`Style.fillGradient`) and lettering
  (`LetteringItem.fillGradient`); absence keeps the legacy solid fill.
  Arabic editor with live preview, one undo per completed edit, strict
  project validation, copy-appearance carries the gradient. SVG/PNG
  export real paint servers; vector PDF paints real axial/radial
  shading clipped to the path, with stop opacity as a luminosity mask
  painted by a gray shading (verified by rendering a sample PDF:
  translucent midpoint composites over the background). Glyph optical
  weight stroke stays solid; P08 gaps, P09 bands and content crop keep
  working. Covered by `src/objects/gradient.test.ts`. Not published.
- P14 (Arabic shaping and fonts — gap review, first slice): implemented on
  `feat/shaping-unsupported-glyphs`. Audit found already sound: whole-word
  OpenType shaping via fontkit (contextual forms/ligatures preserved),
  RTL word groups, preserved repeated whitespace/tabs, combining-mark
  positioning, font-advertised alternates only, bundled OFL fonts with
  custom import and size bounds. Gap fixed: characters the chosen font
  does not support shaped to .notdef (glyph 0) and drew a placeholder
  silently; shaping now fails visibly with an Arabic message naming the
  word. Remaining P14 sub-stages, explicitly not done: multi-line
  composition with baselines/leading, variable-font support, mixed
  Arabic/Latin/numeral run ordering review, and licensed-font coverage
  reporting per script workspace. Covered by shaping tests.
- P15 (project management, save and recovery — gap review): implemented on
  `feat/project-management-recovery`. Audit found already sound and kept:
  debounced autosave to localStorage + IndexedDB with timestamp ordering,
  partial (drawing-only) fallback, retry, restore on launch, flush on
  pagehide/visibilitychange/freeze, `.logo` export/import with strict
  validation and old-version compatibility, Android SAF open/save, and a
  confirm before starting a new design. Gaps implemented: persisted
  project `name` (validated; older projects omit it) with rename, save-as
  to a named `.logo` file, a shared web/mobile project library with
  recent projects (8, refresh-by-name), named local version snapshots
  (12), duplicate and remove — all storing the same `.logo` payload so
  fonts/paths/layers/effects/outlines/gaps round-trip, with an explicit
  size budget that refuses oversize payloads instead of evicting autosave;
  opening a file/recent/version now confirms before replacing canvas work;
  corrupt, foreign, newer-version and damaged project files fail with
  distinct Arabic messages and leave current work untouched; closing the
  page warns only when autosave actually failed or was partial. Covered by
  `src/objects/projectLibrary.test.ts`. Explicitly deferred, not claimed:
  cloud sync/multi-device library, version diff/branching, autosave
  history timeline beyond manual snapshots, and real-device verification.
- P16 (professional export — gap review, first slice): implemented on
  `feat/professional-export-gaps`. Audit found already sound and kept:
  true-vector SVG with counters/even-odd, transparent gaps and outline
  bands, guides/handles excluded, embedded custom font for live text,
  transparent PNG up to 4096px per edge from the same SVG, PDF from the
  shared artwork rasterizer with page fitting, Android SAF delivery.
  Gaps implemented: export-selection-only (objects + lettering, shared
  web/mobile checkbox, selection-aware artwork check and PDF), project
  name embedded as SVG `<title>` and PDF title, and export filenames
  derived from the project name (Arabic kept). Explicitly deferred, not
  claimed at the time: vector (non-raster) PDF paths (implemented
  later, see below), crop-to-content bounds, CMYK/print colour
  management, and real-device verification.
- P17 (AI assistance — gap review): implemented on
  `feat/composition-assistant`. Audit found already sound and kept: the
  website-only server "AI construction" dialog (brand brief to grids,
  guides and editable shapes via `src/ai/construction-model.ts`, preview
  before insertion, one undo entry; server-backed AI stays website-only
  per AGENTS.md) and decoration placement suggestions. Gap implemented:
  a dedicated Arabic RTL «المساعد» workspace analysing the current
  composition with deterministic local geometric rules over precise glyph
  bounds — balance toward the artboard centre, equal-gap distribution,
  baseline alignment, overlap relief, negative-space fill, horizontal
  elongation, and a complementary accent colour for marks/ornaments.
  Honest scope, stated in the panel: no external AI model, no API key, no
  data leaves the device, works offline including Android. Nothing is
  applied silently: each suggestion shows its measured reason and is
  accepted (optionally softened 25–100%), rejected, or left; acceptance
  is one undo entry through `updateLetteringMany`, locked/hidden glyphs
  are never patched, and results stay editable vector glyphs. Manual
  design remains the foundation. Covered by
  `src/ai/__tests__/composition-suggestions.test.ts`. Explicitly deferred,
  not claimed: stroke-aware/optical (non-bounding-box) analysis, learned
  style suggestions, logo-mark generation beyond the existing server
  construction dialog, and real-device verification.
- P18 (Android and performance — gap review): implemented on
  `feat/android-performance`. Audit found already sound and kept:
  Capacitor without `server.url`, standalone `mobile/` entry built to
  `mobile-dist`, SAF open/save, sharing, autosave flush on hide, and
  memoized glyph rendering with a custom props comparator. Gaps
  implemented: Android hardware back button via `@capacitor/app` 8.1.2
  (peer-compatible with Capacitor core 8; latest 9.x requires core 9) —
  pure tested policy unwinds dialog, then panel sheet, then selection,
  and only exits at the top level, confirming first only when autosave
  is pending/partial/failed; workspace panels (lettering, Thuluth,
  Diwani, Kufic, assistant, layers, drawing, glyph transform, ribbon
  inspector) are now `React.lazy` code-split chunks, cutting the mobile
  entry chunk from 1,108.63 kB to 502.80 kB (gzip 318.49 → 145.97 kB)
  with panels deferred to first section open; and a measured
  performance budget test for 150-glyph compositions (suggestions
  ~6 ms/run locally, budget 250 ms; precise bounds <1 ms, budget
  100 ms). Explicitly deferred, not claimed: real-device touch/pen and
  back-button verification (APK build is not a device test), predictive
  back gesture animation, and further splitting of the fontkit/vendor
  chunks.
- P19 (comprehensive tests and error handling — first slice): implemented
  on `feat/test-error-handling`. The known `booleanComplexity` timeout
  under full-suite parallelism is fixed by performance, not by disabling
  or raising the timeout: `booleanGeometryChecked` now rejects an
  over-budget selection with a cheap raw point-count pre-check before
  converting/validating every point (post-conversion budget check kept
  for cubic flattening expansion), and the test asserts rejection stays
  under 1 s. Locally the file's tests dropped from ~2.53 s to ~0.11 s.
  Existing coverage audited and kept: undo/redo and history budget,
  SVG/PNG/PDF export, project save/recovery/corrupt-file messages,
  touch handle capture, zoom handling, Arabic shaping/unsupported
  glyphs, and complex-geometry boolean/gap/outline cases. Explicitly
  deferred, not claimed: real-device touch/pen test matrix and visual
  regression screenshots.
- P20 (final release readiness review): implemented on
  `docs/p20-release-readiness`. Full P01–P19 inventory, final checks
  (984/984 Vitest, TypeScript clean, web + mobile builds, no
  `server.url`, legacy-project and export coverage, no secrets in the
  repo) and explicit release blockers are recorded in Arabic in
  `docs/RELEASE_READINESS.md`, including a manual acceptance checklist
  for Ahmed. One real blocker found and fixed: Android document and
  reference-image errors reached the user in English; they are now
  Arabic. Explicitly not claimed: real-device touch/pen/Android/tablet
  verification, licensed Thuluth/Diwani/Kufic fonts, vector PDF, and
  any external publishing — those need Ahmed's device, fonts, or
  publishing decision.
- Vector PDF (post-P20, Ahmed's choice): implemented on
  `feat/vector-pdf`. PDFs are now written as real path operators
  (m/l/c/h, f/f*/B/B*/S, RGB rg/RG, ExtGState transparency, P08 gaps as
  luminosity soft masks, P09 bands as filled geometry) from the same
  artwork geometry as SVG export, with selection-only export, project
  title and artboard-proportioned pages. A shared web/mobile checkbox
  keeps the legacy high-resolution raster PDF available; documents with
  live text (no outline geometry) fall back to that raster writer and
  the UI says so in Arabic instead of silently dropping text. Covered
  by `src/objects/pdfVector.test.ts` and `src/objects/pdf.test.ts`
  (no image XObject for pure-vector designs, mask/opacity structure,
  selection, fallback). Explicitly not claimed: CMYK/print colour
  management, embedded-font live text in PDF, and real-device
  verification. (Crop-to-content bounds were added after 1.0.0; see
  below.)
- Release 1.0.0 preparation (Ahmed's choice, preparation only — no
  publishing): official version 1.0.0 in package.json, in-app
  `src/version.ts` shown in the header, and Android
  versionName 1.0.0 / versionCode 10000 (major*10000 + minor*100 +
  patch), guarded by `src/__tests__/version.test.ts`; Arabic release
  notes in `CHANGELOG.md`. Explicitly not done: Lovable publishing,
  GitHub Release, store submission, signed release APK (needs Ahmed's
  production signing key), and real-device verification. (Ahmed later
  approved publishing: v1.0.0 is live on Lovable with a GitHub Release.)
- Export crop-to-content (post-1.0.0, unreleased): shared web/mobile
  «قصّ لحدود المحتوى» option with adjustable padding (default 8px) for
  SVG/PNG/PDF (vector and raster), working with full and selection-only
  export. Bounds come from actual artwork geometry — objects, glyphs,
  harakat, ornaments, bridges, P09 outline bands and stroke widths
  (conservative miter/square-cap expansion so nothing visible is
  clipped); guides/hidden/unpainted items never contribute, and an
  enabled background fills the cropped rectangle. Default artboard
  export is unchanged; cropping empty artwork fails with a clear Arabic
  message. Live text bounds are a conservative estimate (convert to
  outlines for exact bounds). Covered by
  `src/objects/exportCrop.test.ts`. Not published: no Lovable deploy or
  new release without Ahmed's approval.

- Multi-line Arabic composition (deferred P14): Enter in the writing panel
  shapes each RTL line whole in its own context on its own baseline, with
  adjustable leading (0.8–2.5× font size), right/center/left alignment,
  empty lines keeping their spacing, one undo for the whole insertion, and
  an Arabic error naming the line for unsupported characters (no partial
  insertion). Glyphs carry optional textBlockId/lineIndex (older projects
  omit them); per-line baseline guides are editor-only and excluded from
  export. Covered by shaping tests. Not published without Ahmed's approval.

## P2 — Authentic composition tools

- [ ] Separate letter construction styles and script presets (Thuluth, Diwani, Ruqaa, Naskh, Kufic) from mere font names; each must have script-appropriate tools and reviewed examples.
- [ ] Add controlled kashida, tiered compositions, ornamental balance and placement suggestions, with non-destructive previews and per-suggestion manual acceptance.
- [ ] Add guided multi-line and circular/arched compositions with editable anchors, safe areas and optical balance indicators.
- [ ] Create opt-in quality checks for tangent continuity, spacing, mark collisions, off-artboard geometry and print-safety.

## P3 — Studio, usability, delivery

- [ ] Inventory existing UI and implement the contextual editor UI outlined in roadmap.md; preserve keyboard shortcuts and Android accessibility.
- [ ] Build curated original/licensed Arabic templates; preserve attribution/license requirements for imported font files and artwork.
- [ ] Ensure exact SVG/PNG/export fidelity; add print-ready PDF only after a font/vector embedding and geometry validation path is implemented.
- [ ] Performance budget and real-device coverage for complex 100+ glyph compositions and large paths.

## Acceptance and release gates

Run Vitest, TypeScript, ESLint, web/mobile builds and GitHub Actions checks. For any UI changes, test desktop/tablet/mobile. Verify saved .logo reload and exported SVG paths match the edited geometry. Do not merge on failing or missing checks. Maintain the existing AGENTS.md requirements and never rewrite published Lovable history.

## Current codebase assessment

The repository already has real fontkit/OpenType shaping, four bundled Arabic fonts plus custom import, per-glyph outlines, attached harakat, ribbon joins, geometry controls, SVG export and a large Vitest suite. Current limitations are artistic quality and ergonomics rather than absence of a calligraphy engine. CALLIGRAPHY_PHASE_A.md explicitly cautions that automatic mark placement cannot guarantee complex Thuluth/Diwani output and that semantic head/body/tail segmentation is future work.
