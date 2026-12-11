# Jupiter map

The textured Jupiter in the 3D scene (`components/organisms/scene/jupiter-surface.tsx`) uses this map. It is equirectangular: longitude from left to right, and latitude 90° N at the top. The gray bands at the top and the bottom are the polar areas that the map does not cover.

| File | Size | Contents |
| --- | --- | --- |
| `jupiter-2048.webp` | 2048 × 1024 | The cloud map, for desktop and phones. |

## Source

The image is from NASA and is in the public domain. The site credits (`components/molecules/credits-caption.tsx`) name it as "NASA/JPL/Space Science Institute".

- Cassini's Best Maps of Jupiter (Cylindrical Map), PIA07782, 3601 × 1801. `https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia07/pia07782/PIA07782.tif`

## Make the file again

You need ImageMagick 7 (`magick`). Download the source file into one folder, then run this command in that folder.

```sh
magick PIA07782.tif -resize 2048x1024\! -quality 85 jupiter-2048.webp
```
