# Roof forms from lidar (prototype)

`roof_forms.py` gives every building footprint in a USGS 3DEP lidar tile a roof form: flat, shed, gabled or hipped. For each it
also reports the pitch, the ridge direction, the eave and ridge heights above ground, and how well the fit matched. Most of the
metro's ~770,000 buildings have no roof data in OpenStreetMap or Overture, and this is how each house gets its own roof.

## Usage

Run from a Linux folder. Run inside a Windows project folder from WSL, `uv` tries to rebuild that project's environment.

```sh
cd /tmp
uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \
  python ~/living-kansas-city/cities/kansas-city/bake/roofs/roof_forms.py TILE.laz OUT.geojson [--dump misses.npz] [--limit N]
```

- `TILE.laz`: a 3DEP point cloud tile. Find tiles for an area with the National Map API, for example
  `https://tnmaccess.nationalmap.gov/api/v1/products?datasets=Lidar%20Point%20Cloud%20(LPC)&bbox=W,S,E,N&outputFormat=JSON`.
- `--buildings`: footprints, by default the bake's Overture `building.parquet`.
- `--dump`: saves the points of misclassified buildings that carry an OSM roof tag, for plotting.

## How it works

- **Ground** is the median of ground-class returns in a ring 2–12 m outside the footprint.
- **Roof points** are returns inside the footprint (shrunk 0.6 m) that are more than 2 m above ground. The 2020 Missouri tiles
  have no building class, so this includes overhanging trees.
- **The fit:**
  - The footprint's minimum rotated rectangle gives its frame.
  - Flat, shed, gable (ridge either way) and hip models are fitted with a trimmed least squares.
  - The lowest BIC wins.
  - Anything under 5° counts as flat.
- **Output:** a GeoJSON with one feature per footprint, holding roof, pitch_deg, ridge_az, ridge_m, eave_m, rmse_m, points,
  footprint_m2 and Overture's own roof tag if there is one.
- **The summary** goes to stdout: fitted, skipped, agreement with tagged roofs, a confusion table, and time per building.

## Status

First results, 2026-12-20, tile MO_FEMANRCS_2020 15SUD35703440 (Northland):

| Measure | Result |
|---|---|
| Point density | 4.2 points/m² |
| Buildings | 1,071 fitted, 41 skipped for too few points |
| Speed | ~16 ms per building |
| Agreement with OSM-tagged roofs | 62% of 489 |

Inspecting the misses showed that many of the "tagged gabled, predicted hipped" cases are hips in the lidar. The tags are noisy
truth. The real failures are:

- **L- and T-shaped houses.** One rectangle cannot fit a main block plus a garage wing. The next step is to split footprints into
  rectangles and fit each part.
- **Sparse low point sets.**

Next steps:

- A hand-checked sample against aerial imagery, for a score that can be trusted.
- A point-coverage check before calling a roof shed or flat.
- Feeding the roof parameters into the bake.
