# Professional Arabic Calligraphy Studio — proposed roadmap

Status: Planning and incremental implementation. Do not claim these features already work unless their acceptance tests pass. Preserve the existing geometric editor and Lovable history.

## Product goal

Create high-quality, editable Arabic wordmarks and calligraphy rather than relying on a font preview alone. The author must be able to edit and save genuine vector geometry, inspect connections, compose verses and names, and export faithfully.

## P0 — Reliability and fidelity

- [x] Preserve intentionally repeated whitespace between Arabic words without breaking RTL word groups; add regression coverage (this branch).
- [ ] Verify Arabic shaping, diacritic attachment, OpenType substitutions, export/reopen and undo/redo across representative texts: الله، محمد، بسم الله الرحمن الرحيم، أحمد المدني، and mixed Arabic numerals.
- [ ] Add multi-line composition with explicit baselines and leading; do not silently convert line breaks to horizontal spaces after the multiline feature ships.
- [ ] Test imported TTF/OTF/WOFF and variable-font support/licensing; detect unsupported glyphs and fail visibly rather than silently losing letters.
- [ ] Verify real-device Android touch, stylus, autosave and offline behavior before release claims.

## P1 — Calligrapher-controlled lettering

- [ ] Build a clear contextual Arabic workflow (Type → Choose font/alternate → Convert to outlines → Arrange → Connect → Diacritics → Export).
- [ ] Offer independent letter and word spacing, baseline offsets, tangents, stroke widths, and reliable manual joins with preview/revert.
- [ ] Include safety constraints for joins and contours: prevent self-intersections when practical, preserve intentional holes, support inspection and undo.
- [ ] Support glyph component/ligature preservation or explicit remapping on re-shaping so edits are never silently detached.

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
