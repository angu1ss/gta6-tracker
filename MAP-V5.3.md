# GTA 6 Tracker v5.3 — Reference catalogue and routing refinement

## Reference catalogue
5,648 positioned GTADB records (5,150 named and 498 unnamed); 94 unpositioned records are not placed on the map. Snapshot `7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1`, source blob `655bad52671a0be5705436d61383ef1b937a57f2`. CC BY 4.0 as declared by [GTADB LICENSE-DATA](https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/LICENSE-DATA). Only game XY rounded to metres, labels, tags and stable IDs are retained. No photographs, real-world coordinates, or descriptions from other sources. Reproduce with `node tools/build_reference_landmarks.cjs /path/to/pinned/landmarks.json`.

Reference pins are distinct from progression records. Search names, regions, tags or IDs; browse within 2 km of the centre or a selected catalogue object; jump to explicit game X/Y. The selected reference can be a route start or a personal pin via the existing confirmation form. “Сверить с GTADB” offers name matches with area and distance context; alternatives are added only after explicit confirmation and never automatically become primary. Existing coordinates.json, IDs, personal storage and backup schema are unchanged. A match is not independent in-game verification.

## Routing
Existing bidirectional graph and A* retained. When nearest vertices belong to different components, search for a common component within the original 180 m radius and no more than 60 m farther than the closest vertex at either end. Show alternatives explicitly in route status. Connectors remain dashed; no missing roads are created. No claim about bridges, turn rules, or official GPS.

## 3D research
The public GIS repository documents a georeferenced numeric DEM but does not publish an explicit redistribution license. Do not copy its DEM or proprietary game geometry into this project. GTADB's elevation service is not vendored from its live host. The 2D layer is a community reconstruction, not confirmed pixel-identical to the game.

## Tests
Static data tests and browser smoke (Chromium, iPhone WebKit, iPad WebKit), including reference search, candidate import, coordinate jump and offline reference access. Public HTTP and activated SW checks run from main after publication. Real device/in-game visual checks remain user acceptance.

## Local 3D terrain preview

Experimental WebGL renderer builds actual indexed height geometry from a user-imported, georeferenced local DEM JSON. The map overview is draped as texture, with rotation, pitch, zoom, vertical scale and a selected marker when inside coverage. No dataset from the game is bundled; no files are uploaded or retained across page reload. No building geometry. The converter and format are documented in [MAP-TERRAIN.md](MAP-TERRAIN.md). Tests use clearly synthetic fixtures; actual elevation accuracy remains unverified.
