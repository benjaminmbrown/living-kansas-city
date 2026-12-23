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
- **The summary** goes to stdout: fitted, then why the rest were skipped (`too_small` under 30 m², `no_lidar` no points near the outline, usually a survey whose outline runs past its data, `no_ground` under 5 ground points around it, `few_points` under 25 roof points), agreement with tagged roofs, a confusion table, and time per building.

## Status

First results, 2026-12-20, on tile MO_FEMANRCS_2020 15SUD35703440 (Northland):

| Measure | Result |
|---|---|
| Point density | 4.2 points/m² |
| Buildings | 1,071 fitted |
| Speed | ~11-16 ms per building |

Scored against an 80-building stratified sample, hand-labelled by eye from the lidar height maps before reading the key
(`truth/`: 61 clear, 19 unclear):

| Source | Agreement with the hand labels |
|---|---|
| This prototype | **64%** (39/61). Flat 17/24, gabled 5/8, hipped 17/29 |
| OSM roof tags | **42%** (14/33 tagged). The tags are not usable as truth |

The main error is hipped roofs called gabled (11 of 29). Two fixes did not help:
- splitting L/T footprints into rectangles (agreement with the tags fell from 62% to 57%)
- comparing every model on the same points with a capped loss (hand-label agreement fell from 64% to 59%)

Both were reverted. A third method, plane segmentation (`--method planes`), was then tried: find the roof faces (RANSAC or region growing on normals),
then classify by how many there are and which way they face. Two opposite faces is a gable; three or four outward faces is a
hip. Complex plans need no rectangle split.

`--method planes` (sequential RANSAC, 15 cm tolerance, faces under 8% dropped) scored **49%**, slower at 55 ms per building. It read
hipped roofs best (18/29), but it found pitched faces on 15 of the 24 roofs labelled flat. It stays as an option and is not the default.
The flat disagreement suggests some low-pitch roofs were labelled flat from the height maps. An independent truth set from
aerial imagery comes before any more tuning. For the map, a pitched roof with the right height, pitch and ridge direction matters
more than hip vs gable, and the default fit already gives that.

Labels come from the same lidar the fit uses. They measure whether the fit reads the data, not the true roof. A check against
aerial imagery is still to do.

Run `--sample PATH.npz` to draw a new stratified sample for labelling. It writes `PATH.npz.key.json` with the hidden
tag/prediction.

## Tall buildings: `towers.py`

`roof_forms.py` gives one ridge height per footprint, so a hotel tower on a wide base would be drawn as a block as wide as the base
and as high as the tower. `towers.py` reads the points again for buildings of 18 m and more and splits each footprint into a base
and the parts that stand at least 7 m above it.

```sh
EPT_CACHE_DIR=... uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with scipy --with numpy \
  python cities/kansas-city/bake/roofs/towers.py [--min 18] [--only NAME] [--out FILE]
```

- **Reads** `.geo/kansas-city/roofs/*.geojson` to know which buildings are tall, and the newest survey that covers each one.
- **Writes** `.geo/kansas-city/roofs/towers.json`: `{Overture id: {base_m, spread, parts: [{top_m, ring}]}}`. The bake uses it when it is there, except where there are no parts and the returns in a cell spread over more than 6 m: that is a pylon, or trees over a house.
- **Trees over houses:** the ridge of a small building is often the top of the trees over it. In 183,000 clean roofs the ridge is 1.8 m above the recorded height in the middle case and under 5.1 m in 99 of 100, so the bake (`over_trees` in `tools/bake/bake.py`) drops a poor fit under 500 m2 that stands more than 5 m above its record, or over 11 m with no record. That changes about 108,000 buildings. They get their recorded height and a guessed roof.
- **Under 25 m** only footprints of 500 m2 and more are split (`--area`).
- **Trees and wires:** under 35 m, a part whose cells hold returns at many levels is a tree and is dropped. Nothing that grows here is taller.
- **Newer than the survey:** where the recorded height is over 25 m, the survey saw less than 60% of it, and the recorded floors would not fit in what it saw, the bake keeps the record. A height alone is not enough: Arrowhead's record says 79 m.
- `--only NAME`, or `--min 80` and up, prints what it found for each building. Every run prints how many were skipped and why.
- **Resumes:** each finished building is saved in `OUT.part` as it goes; run it again to go on. Delete that file after changing how it splits.

## Disk space

Each cell keeps its lidar as `<cell>.laz` (about 290 MB on average; about 695 GB for the whole metro) and the EPT fetcher caches index and data nodes (about 112 GB). On WSL that all lands in the Linux disk image, which never shrinks by itself. To put them somewhere else, set:

- `KC_LIDAR_DIR`: folder for the per-cell `.laz` files (default `.geo/kansas-city/lidar`)
- `EPT_CACHE_DIR`: folder for the EPT cache (default `~/.cache/ept`)

for example `KC_LIDAR_DIR=/mnt/c/Users/<you>/lkc-roofwork/lidar EPT_CACHE_DIR=/mnt/c/Users/<you>/lkc-roofwork/ept`. Only the `.geojson` outputs in `.geo/kansas-city/roofs/` are needed by the bake; the `.laz` files can be fetched again.

## Landmarks with their real roof: surfaces.py

A few buildings have a shape no box or gable can stand for. `surfaces.py` fits a triangle mesh to the survey's points inside their
footprints (within 0.6 m, about 15 seconds for all) and writes `.geo/kansas-city/roofs/surfaces.json`; the bake draws it close up and
keeps the simple shape from afar. To add one, put its name, longitude and latitude in `WANTED` and run it with the command at the top
of the file. It prints the size, coverage and error of each, and says which it skipped.
