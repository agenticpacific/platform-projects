# platform-projects
Projects Metadata and Assets for Agentic Pacific Geospatial Platform

## Fiji elevation viewer

Deployment: https://agenticpacific.com.fj/platform-projects/elevation/

Open [elevation/](./elevation/) through an HTTP server to explore the digital
surface model (DSM) and bare-earth digital terrain model (DTM). Switch models,
adjust elevation opacity, or hide the satellite basemap. DSM uses green-to-brown
surface colours; DTM uses a distinct purple-to-pale-lavender terrain palette.
The legend follows the selected model. Both use a 0-1,400 metre elevation range;
values outside that range are clamped to the end colours and no-data pixels are
transparent.

The original [elevation COGs](./data/fj_elevation/) use EPSG:4326 and extend across
the antimeridian. The viewer uses east/west EPSG:3857 display COGs, following the
LULC viewer's approach: `dsm_3857_{east,west}.tif` and `dtm_3857_{east,west}.tif`
are 15 metre, whole-metre Int16 COGs (no-data -32768), which keeps each file under
GitHub's 100 MB limit.

GitHub Pages serves Git LFS pointer files rather than their contents, so every
raster a viewer fetches must be a regular Git file. Only the original
`dsm.tif`/`dtm.tif` sources are tracked with LFS (see `.gitattributes`).
Serve the repository with HTTP byte-range support. Raster paths are relative to the viewer, so local
previews use local data. Map libraries, fonts, and satellite imagery require an
internet connection.

Run the viewer's focused rendering and layer-control checks with
`node --test elevation/viewer.test.cjs`.
