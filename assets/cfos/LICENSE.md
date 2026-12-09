# CrossFitOS exercise animations

The pictures and clips in this folder are 3D exercise animations by **CrossFitOS** (https://crossfitos.com/exercises),
licensed **CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/).
3D anatomy: Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D (CC BY 4.0); body: MakeHuman (CC0).

Changes made for Lever: the studio backdrop removed (the figure and its props cut out onto a transparent background,
with the backdrop colour taken out of the edges), cropped to a square around the figure and scaled evenly to 600 px,
and the clips re-encoded as animated WebP with transparency (no audio). These adapted copies are shared under the same licence, CC BY-SA 4.0.
They were downloaded through the CrossFitOS Exercise API (`scripts/fetch-cfos.py`) and cut out with
`scripts/cfos-matte.py` and `scripts/cfos-alpha.py`; `manifest.json` lists each
exercise and its credit line. Each exercise's page: https://crossfitos.com/exercises/<id>
