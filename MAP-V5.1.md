# GTA 6 Tracker v5.1 — карта в игровом стиле

## Источник и точность

- GTADB Day, [snapshot 7c64dae0f7ca](https://github.com/rolux/gtadb.org/tree/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/maps/tiles/6/day). GTADB describes its data/image license as [CC BY 4.0](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/LICENSE-DATA), but underlying Rockstar Games / Take-Two artwork remains theirs; no claim of official endorsement or independent license to the original game art is made.
- Native GTADB projection is documented in [maps/maps.js](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/maps/maps.js): mapW=mapH=32768, zeroX=zeroY=16384, tileSize=256, mapSize=1024*2^z. Identical to the tracker projection. Marker coordinates and local progress storage are untouched.
- The Day tiles are a fan-resource game-style map, not independently verified pixel-for-pixel against the pause menu. Retain the Open GTA 6 Map day/night layers and offline schematic, visibly labeled.
- GTADB requests copying from the repository instead of using its live map host. All Day tiles are local, unchanged JPEGs. No runtime requests to GTADB or its GitHub repository.

## Build and verification

The feature branch initially contains all 12 z0 tiles. The import action builds z0–5 (7,840 tiles expected; count checked against upstream ranges, not hardcoded). For manual import:
```sh
git init /tmp/gtadb-map
git -C /tmp/gtadb-map remote add origin https://github.com/rolux/gtadb.org.git
git -C /tmp/gtadb-map sparse-checkout init --cone
git -C /tmp/gtadb-map sparse-checkout set maps/tiles/6/day/{0,1,2,3,4,5}
git -C /tmp/gtadb-map fetch --depth=1 --filter=blob:none origin 7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1
git -C /tmp/gtadb-map checkout --detach FETCH_HEAD
python3 tools/import_gtadb_tiles.py /tmp/gtadb-map --max-zoom 5
node --test tests/map-basemap.test.cjs
```

The importer verifies the source commit, the full rectangular range at every included level, JPEG dimensions (256×256) and a total 600 MiB budget. It publishes only a complete pyramid. Use z6 only after evaluating repository size and Pages limits. At z5, one native pixel corresponds to one game meter; overzoom does not invent detail.

## PWA

The default is GTADB Day; use the toolbar or filters to switch. Parent tiles cover loading/missing detail and the simplified offline base remains as fallback. The PWA caches the 12 overview tiles at install (optional so missing maps cannot block installation) and up to 320 additional local tiles after viewing. The full map is not downloaded to iPhone automatically. The source manifest advertises only the packaged zoom level. The release preserves the same manifest id/scope/start_url and progress key.

## Release gate

- [ ] Import action succeeded and the manifest reports native z5.
- [ ] Node tests pass on the complete tile pack.
- [ ] Preview: inspect positions at Vice City, Port Gellhorn, Hamlet and Key Lento against actual in-game screenshots; any offset must be corrected before publication.
- [ ] Check zoom/pinch, pan, filters, route/cluster selection, progress import/export, and layer switching on iPhone/iPad.
- [ ] Verify network loss: previously viewed local tiles and overview remain available.
- [ ] Merge only after visual and browser checks; no changes to Pages configuration are required.

## Later: 3D

Genuine 3D requires terrain height and building geometry with verified rights and game-world alignment. Evaluate GTADB's 3D/elevation tooling or another documented provider; do not claim a tilted flat raster is 3D. A separate renderer must preserve the same world projection, marker IDs and progress.
