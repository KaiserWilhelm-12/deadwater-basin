# Deadwater Basin - Art Direction (v1, procedural)

Mood only, from Ali's references: 2:1 iso, overcast and muted, wet asphalt with puddles, rain, warm lamp pools at night, strong figure-ground contrast, lived-in clutter. No assets, layouts or style copied from any other game; nothing from the references is fed to an image model. Everything is drawn in code with Deadwater's own identity.

## Identity (Kestrel Valley, Pacific Northwest estuary)
- Palette: slate (#3b4650), basalt (#2b3036), moss (#44563f), wet cedar (#5a4636), rust (#8a4f33), fog grey (#9aa6a8), sodium lamp (#ffb35a), window warm (#e8b86a).
- Grade: cool overcast wash over the whole frame, soft vignette, stronger at night (blue-black).
- Ground: moss/grass with tonal patches, wet basalt-grey asphalt with centre-line dashes, lighter puddles that show rain ripples, mud/gravel verge beside roads, estuary water with slow shimmer.
- Buildings: cedar-plank walls with window rows (lit at night), rust or slate roofs with edge highlight, one door per building, per-building colour variation.
- Clutter (decor): street lamps with glow pools, utility poles, bins, crates, fences, parked cars on verges (solid, light-transparent), litter specks.
- Weather: rain streaks (count per quality preset), puddle ripples, drifting fog banks.
- Figure-ground: the player is the brightest, warmest shape with a dark rim; infected are desaturated and darker with a faint red cast when hunting; loot crates keep a warm highlight so they read against the muted ground.

## Implementation notes
- Static art goes into the existing single ground Graphics and per-wall Graphics (no new draw-call explosion).
- Animated bits (rain, ripples, fog, lamp flicker) are tiny Graphics redrawn per frame, capped by `?q=` preset.
- Obstacle tiles (cars, bins) block movement but not line of sight, so the sim keeps working.

## Standing art direction (from Ali, Dec 2026)
Gritty, grounded, low-res-looking 3D-miniature feel of an ordinary American town in elevated isometric view. Muted desaturated palette (olive/moss, soil/timber, concrete greys, faded denim, off-white, muted brick). Simple-but-recognisable geometry, grainy matte textures, worn materials, restrained soft lighting. Natural adult proportions; varied builds, skin, hair, facial hair; layered clothing (sleeves, collars, waistbands, backpacks) with subtle folds. Not pixel art, voxel, anime, bright cartoon or photoreal. Everything original, no Project Zomboid assets. Needs Blender/ComfyUI (real 3D character and clothing models, texture sets) is queued until the PC is on.
