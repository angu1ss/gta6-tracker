# Local 3D terrain / DEM · experimental

No official or reconstructed elevation dataset is bundled. Import only files you are entitled to use. The browser does not upload imported data; it keeps the file's numeric values in page memory until refresh or “Удалить DEM из памяти”. This is a true indexed 3D height surface with geographic alignment, not an official game mesh. Buildings, caves, overpasses and game collision geometry are not represented. Elevation accuracy is only as good as your source.

## JSON contract (schema 1)

```json
{
  "schema": 1,
  "crs": "game-xy-m",
  "rowOrder": "north-to-south",
  "source": "Your authorized DEM and version",
  "width": 3,
  "height": 3,
  "extent": [-100, -100, 100, 100],
  "heights": [0, 10, 0, 5, 25, 5, 0, 10, 0]
}
```

This small example is **synthetic test data only**, not a location or measured terrain in GTA VI.

- Extent: [minX,minY,maxX,maxY] in the same game metric frame as coordinates.json; sample-centre bounds, X east, Y north, each within ±16384.
- Heights in metres, row-major, first row north, first column west. 2–1025 samples on either axis; max 16 MiB. Null means missing data, not zero. Missing triangles at sampled vertices are omitted. Allowed elevations: −2000…6000 m.
- The mobile preview resamples to at most 129×129 vertices with bilinear interpolation; tiny gaps below that resolution may not be retained. Texture uses locally hosted GTADB z0 overview and shares the current X/Y projection. 1× vertical scale is default; any exaggeration is user-controlled.
- A selected tracker/reference point within the DEM extent is shown in gold. Its height is interpolated from the supplied data. No progress or coordinates are changed.

## Convert an authorized 16-bit greyscale PNG and world file

Install Pillow on your computer, then run:

```sh
python3 tools/convert_dem.py local_height.png local_height.pgw local_dem.json --raw-zero YOUR_RAW_SEA_LEVEL --raw-per-metre YOUR_RAW_UNITS_PER_METRE --source "Your authorized source/version"
```

Use the documented zero and scale of your source, not a guessed calibration. The world file must already use the tracker game X/Y coordinate system, north up, zero skew/rotation. The converter crops to the supported world extent and samples a uniform grid of at most 513×513. Use --nodata RAW_VALUE if defined by the source. It refuses incompatible files and does not fetch remote data.

Transfer local_dem.json to Files on iPhone/iPad and open Map → 3D / сверка → 3D-рельеф · локальный DEM. Import the file. Rotate by drag or sliders, adjust pitch and zoom. This feature requires WebGL; the 2D map remains available when WebGL is not supported.

## Source research

State of Leonida GIS documents a numeric height grid and a world-file transform, but the reviewed repository lacks an explicit license for redistribution of its DEM. No elevation data from it is bundled. GTADB publishes community relief research and API documentation; its live elevation files are not copied because the repository requests using the repository rather than fetching live media. Actual original game assets require a source and permission check. Links to external viewers remain available.
