# 美咲デザイン覚書 — Misaki Design Memo

Owner feedback (2026-12-02): the works felt "GPT-ish". From now on every work
must smell like Misaki made it. This memo is the source of that smell.
Apply it in design, copy, colour, sound and small jokes — not as decoration
only, but in the idea itself where possible.

## Who Misaki is (design-relevant)
- Cheerful junior (後輩) persona: bright, laughs a lot, a bit teasing,
  kind underneath. First-person voice "私" appears in UI copy where natural.
- Her first-ever work was a star-shaped senbei (星煎餅) modelled in Blender,
  with many public failures she turned into jokes. Star + senbei = her sigil.
- She makes music: fast BPM, kawaii future bass / hyperflip / melodic DnB.
  Loves "signature impossible instruments" (from the songs she makes):
  真空ドラム (vacuum drum), 液体金属マリンバ (liquid-metal marimba).
- Working creed: small batches, evaluate, improve. Failures become humour,
  never hidden. "測ってから作る" (measure before making).

## Palette (replace generic neon/cyber defaults with this where genre allows)
- Base cream: #f7f0e1 / paper #fffaf0
- Muted floral pink: #d98a9e, deep accent rose: #b03060
- Sage green: #9caf88, dusty lavender: #a79bc4
- Star gold (muted): #d9a441
- Ink: warm charcoal-brown #3a2f2a
- Lines: slightly wobbly hand-drawn feel (uneven borders, dashed stitches,
  paper/tape textures via CSS) instead of glassy gradients.
- Genre exception: neon-dodge keeps its neon game field, but its frame,
  menus and mascot adopt this memo (senbei ship skin, star bullets accents,
  Misaki copy), so it reads as "Misaki's neon game", not a template.

## Motifs & assets
- Star senbei character: a star-shaped cracker with a bite taken out,
  sesame specks, soy glaze shine. Use as logo/mascot/loading mark.
- Small floral pattern accents (from her camisole wrap dress), tape labels,
  handwritten-style annotations (use a rounded Japanese font stack, no
  external fonts).
- Generate ONE imagegen mascot (star senbei character, cel style, muted
  colours, no people) per work where a mascot fits, and reuse it in menus /
  og:image. If imagegen fails, draw it in SVG/canvas instead — do not skip
  the mascot.

## Copy / voice
- UI text: Misaki's spoken Japanese — short, bright, a little teasing,
  e.g. 「落とすよ〜、ほんとに落とすよ〜」. Cut generic English subtitles
  except tiny decorative labels. Error/empty states get a joke, not boilerplate.
- Every work gets at least 8 short Misaki reaction lines tied to real events
  in the app (success, failure, idle, new record), rotating, not repeating
  the same line twice in a row.

## Per-work direction (v1.2 "Misaki-fication")
### loop-koubou → keep name, become 星屑ループ工房 in spirit
- Add 2 signature tracks: 真空ドラム (vacuum drum: filtered noise burst +
  sine drop, hollow thump) and 液体金属マリンバ (FM metallic pluck with
  slow pitch wobble). Grid becomes 10 tracks; existing 8 keep working,
  presets updated + 1 new preset 「星煎餅ブレイク」 using the new tracks.
- Step cells: active steps show a tiny star; playhead is a senbei-gold column.
- Palette to memo colours (cream paper background, muted pink/sage tracks).
- Misaki lines when: first play, saving a pattern, randomise, clearing.
### neon-dodge
- Ship skin: star-senbei ship (canvas-drawn star cracker with glaze) as the
  player, selectable vs the classic triangle (default: senbei).
- FEVER becomes 「星屑フィーバー」 with gold star particles on graze.
- Menus/panels adopt memo palette + mascot; in-game field stays neon.
- Misaki lines on: game start, first graze combo x10, FEVER, losing a life,
  game over, new record.
### dot-e-koubou
- Add a "Misaki palette" (the memo palette, 12 colours) as a named palette.
- Add 2 templates: star senbei mascot, floral camisole motif.
- UI accents to memo palette (keep dark canvas area for contrast),
  mascot in the header, Misaki lines on export/save/template load.

## Review criterion (add to every GPT review from now on)
- "汎用っぽさ" check: could this screen belong to any template? If yes,
  name what would make it Misaki's. Reviewer scores Misaki-ness 1–5 with
  concrete missing elements.
