# Nebula assets

The Pillars of Creation in the Eagle Nebula (`M16` / `NGC 6611`) at the Astrophotos Intro Hold (`features/astrophotos/scene/pillars-of-creation.tsx`) combines NASA/STScI's official 4-pillar 3D model with the JWST NIRCam texture and a 3D star cluster (`NGC 6611`).

| File | Size | Contents |
| --- | --- | --- |
| `pillars-of-creation.glb` | 28,012 tris (~604 KB) | Decimated, normalized 3D geometry of all four dust pillars (`1A`, `1B`, `2`, `3`) with calibrated front-projected UVs matching `weic2216a`. |
| `pillars-1536.webp` | 1536 × 1602 | JWST NIRCam portrait of the Pillars of Creation (`weic2216a`), for desktop. |
| `pillars-1024.webp` | 982 × 1024 | The same portrait at smaller size, for phones. |

## Placement

The nebula is anchored in the true J2000 direction of `M16` / `NGC 6611` (RA `274.7007°`, Dec `−13.8072°`, ~5,680 light-years away per Gaia DR2, Kuhn et al. 2019), honoring ADR 0002.

## Sources

- **3D Model:** Leah Hustak (STScI) and Ralf Crawford (STScI) for NASA's Universe of Learning / AstroViz (built from ESO VLT MUSE 3D spectroscopy + Hubble + Webb), in the public domain.
  - Page: `https://science.nasa.gov/asset/webb/pillars-of-creation-model-for-3d-printing/`
  - Positioning Reference STL (all four pillars without base): `https://assets.science.nasa.gov/content/dam/science/missions/webb/outreach/migrated/2024/STScI-01HZ7N38N8CXJGNQCCJMPSET2P.tif/jcr:content/renditions/All%20Four%20Pillars%20(Positioning%20Reference).stl`
- **JWST NIRCam Image (`weic2216a`):** NASA, ESA, CSA, STScI, in the public domain.
  - Page: `https://esawebb.org/images/weic2216a/`
  - Publication JPEG (3835 × 4000): `https://cdn.esawebb.org/archives/images/publicationjpg/weic2216a.jpg`

Both are credited in `features/site/molecules/credits-caption.tsx`.

## Make the files again

### Textures (ImageMagick 7)

```sh
magick weic2216a.jpg -filter Lanczos -resize 1536x1602! -quality 85 -define webp:method=6 pillars-1536.webp
magick weic2216a.jpg -filter Lanczos -resize 982x1024! -quality 84 -define webp:method=6 pillars-1024.webp
```

### 3D Model (Blender)

Import `All Four Pillars (Positioning Reference).stl` into Blender, center and normalize uniformly so height (`Z`) is `1.0`, apply a Collapse Decimate modifier at `ratio = 0.038` (~28k tris) with smooth shading, bake front-projected UVs onto `u ∈ [0.214, 0.732]`, `v ∈ [0.0, 0.880]`, and export as Y-up binary glTF (`pillars-of-creation.glb`).
