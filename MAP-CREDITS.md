# Cartographic credits · GTA 6 Progression Tracker & Map v5.2

The game is fictional; coordinates are not GPS or WGS84.

## Default 2D base — GTADB Day

GTA VI Map Tiles — GTADB.ORG and contributors. [Source snapshot](https://github.com/rolux/gtadb.org/tree/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/maps/tiles/6/day); [declared data license CC BY 4.0](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/LICENSE-DATA). Local copies of unmodified JPEGs, no live GTADB requests. Game graphics © Rockstar Games / Take-Two; upstream's license does not establish independent rights to the original game artwork. This is a fan-resource map; visual accuracy against the game has not yet been verified. See MAP-V5.1.md for the release gate and source projection.

## Alternative map base

**Open GTA 6 Map** by fbritoferreira and contributors — CC BY 4.0, according to [the upstream repository license](https://github.com/fbritoferreira/gta6/blob/main/LICENSE).

- Source repository: https://github.com/fbritoferreira/gta6
- License: https://creativecommons.org/licenses/by/4.0/
- Online tiles (unchanged at runtime): `https://fbritoferreira.github.io/gta6/tiles/{night,day}/{z}/{z},{y},{x}.webp`, native z=0–5, each tile 256 map pixels wide at its respective scale, full extent 1024 map units at z=0. Higher zoom overzooms the native tiles.
- Offline base: `map-geometry.json` derives from `public/data/land.json` (blob 4fedd0ea72f1448614fd5045e5bafe23c08f6fad), `public/data/roads.json` (blob 65335c8a20244e2fb1b3f9ea6fe6744b51f4b0b0), and `public/data/districts.json`. The offline map uses simplified and rounded paths, a selection of longer main/highway segments, and selected district labels; its colors, line widths, and UI are local adaptations. Small islands and street-level details are omitted. Use detailed tiles for close-up navigation. Geometry is illustrative and cannot establish the exact position of a door or road crossing.
- Projection: `(u,v)=((X+16384)/32,(16384-Y)/32)`. Source `u,v` are in map units, not lat/long. The reverse projection is `X=32*(u-512)`, `Y=32*(512-v)`. The viewport and tile layer both use this transform.

Upstream credits and license link are displayed below the map. No claim is made to ownership of Rockstar Games / Take-Two artwork, game names or marks. This is an independent fan project.

## Location layer

The v4.2 location layer is retained unchanged. See `coordinates.json`, `coordinate-build/README.md` and the v4.2 section in README for source-level provenance. Sources include Open GTA 6 Map, GTA6Help, GTA 6 Neon Map and the original contributions cited there. A selected location does not equal independent verification in-game. Review candidates and private locations remain distinct.

## Road routing (beta)

Open GTA 6 Map, fbritoferreira and contributors — CC BY 4.0. [Pinned roads.json](https://github.com/fbritoferreira/gta6/blob/1e347d159fd62836c20570d41040883e3fcb62a9/public/data/roads.json) (blob 65335c8a20244e2fb1b3f9ea6fe6744b51f4b0b0). Projected into game meters, quantized to 4 m vertices, undirected adjacency graph; not game GPS. Offline blocks contain unchanged GTADB JPEG bytes. See MAP-V5.2.md for restrictions.

## Reference catalogue (v5.3)

GTA VI Landmarks Data — GTADB.ORG and contributors, [CC BY 4.0](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/LICENSE-DATA). [Pinned source](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/map/data/6/landmarks.json), blob 655bad52671a0be5705436d61383ef1b937a57f2. Normalized to stable IDs, game X/Y rounded to metres, names and tags; missing positions excluded. No photos or real-world coordinates copied. Reference positions remain approximate and separate from user progression.
