# Seven Kettles material direction

Material identity should reinforce silhouette and attack readability. Retained
rules live in `packs/seven-kettles/source/materials.json`; the existing
Blockbench texture recipes provide the precise cube/face UV rectangles.

| Witch | Light-responsive surfaces | Selective emission |
| --- | --- | --- |
| Reedwife | Coarse linen, tarnished brass, glazed bottles | Small green brew cores |
| Tallow Aunt | Soot cloth, ridged warm wax | Candle tips and hot brew |
| Briar Midwife | Bark, velvet moss, leaf veins | Heart-knot veins |
| Glass Widow | Mourning cloth, smoky veil, silver mirror rims | Cold mirror edges and sparse veil stars |
| Bellweather | Velvet, dark brass, wet blood lacquer | Broken blood sigils and vial cores |
| Housewalker | Weathered timber, ceramic, storm copper | Rod tip and conductor runes |
| Mother Midnight | Black velvet sky, pearl mantle, gilt roofs | Constellations and tiny village windows |

## First material candidate

`tools/author-materials.py NEW_DIRECTORY` compiles the retained rules into seven
`*_glowmask.png` files and a hash-bound `material-build.json`. This is a raster
producer: it changes neither model geometry nor diffuse atlases. Each mask is
retained alongside the editable source textures and listed in `sources.json`.
GeckoLib's automatic glow layer selects the original diffuse color at marked
texels. Unselected mask pixels must have zero RGB **and** zero alpha. An opaque
black background would select the entire atlas.

The candidate uses one extra geometry pass and one extra atlas per witch. The
build report records selected texels, atlas coverage and RGBA8 storage. Sparse
UV coverage does not reduce the cost of drawing that pass. Renderer-derived
split textures and shader buffers can require further storage. Fullbright is
not world illumination; bloom remains a shader-pack effect.

The initial authored masks select 48–1,584 texels per atlas. These counts describe
this candidate, not a fixed budget or artistic approval. Runtime layer wiring,
shader captures and observed pass counts must be bound to the exact packaged
JAR before claiming consumer compatibility. The frozen shader gallery is not
behavior evidence.

## Next material experiments

The renderer has LabPBR companion-map infrastructure, but terrain support does
not establish skeletal entity support. Before authoring production `_n`/`_s`
companions, verify their loading, tangent basis, channel interpretation and
shader bindings on these actual witches. Use wax against cloth and blood
lacquer against velvet as controlled roughness comparisons.

Keep opaque body geometry separate from any later translucent veil or glass
layer. Verify front/back sorting, depth writes, silhouettes, overlapping limbs,
shadows and shader-off behavior. Avoid coplanar overlay geometry. Animated
emission or phase-specific materials must follow authoritative behavior state;
verify state reset and reload before adopting them.

Material acceptance requires fixed camera/time day/night comparisons with
shaders off and Bliss, a base-only negative control, observed emissive draws,
and preserved cloth/skin lighting. Collision and behavior validation have
priority over the material runtime experiment.
