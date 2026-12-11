# Planet maps

The textured planets in the Solar System view (`components/organisms/scene/planet-surface.tsx`) use these maps. Each map is equirectangular: longitude from left to right, and latitude 90° N at the top. The Earth in that view uses `public/earth/earth-day-2048.webp`. Saturn, Uranus and Neptune have no map, because they are outside the Solar System view.

| File | Size | Contents |
| --- | --- | --- |
| `mercury-1024.webp` | 1024 × 512 | Mercury, in gray with a warm tint. |
| `venus-1024.webp` | 1024 × 512 | The surface of Venus under its clouds, from radar, shifted to pale gold. |
| `mars-1024.webp` | 1024 × 512 | Mars, shifted slightly toward rust red. |
| `jupiter-2048.webp` | 2048 × 1024 | The clouds of Jupiter. The gray bands at the top and the bottom are polar areas that the map does not cover. |

## Sources

The images are from NASA and are in the public domain. The site credits (`components/molecules/credits-caption.tsx`) name each source.

- Mercury: Enhanced Color Mercury Map, PIA17386, 4096 × 2048. Credit: NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington. The source is in false color, so the command below makes it gray. `https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia17/pia17386/PIA17386.tif`
- Venus: NASA 3D Resources, 1440 × 720. The source is bright orange-red false color, so the command below shifts it to pale gold so it is not redder than Mars. `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/Venus/Venus.tif`
- Mars: NASA 3D Resources, 1440 × 720. The command below shifts it slightly toward rust red. `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/Mars/Mars.tif`
- Jupiter: Cassini's Best Maps of Jupiter (Cylindrical Map), PIA07782, 3601 × 1801. Credit: NASA/JPL/Space Science Institute. `https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia07/pia07782/PIA07782.tif`

## Make the files again

You need ImageMagick 7 (`magick`). Download the source files into one folder, then run these commands in that folder.

```sh
magick PIA17386.tif -colorspace gray -level 0%,75% -colorspace sRGB -fill "rgb(170,150,130)" -tint 60 -resize 1024x512\! -quality 85 mercury-1024.webp
magick Venus.tif -modulate 125,55,107 +level 15%,100% -resize 1024x512\! -quality 85 venus-1024.webp
magick Mars.tif -modulate 98,118,94 -resize 1024x512\! -quality 85 mars-1024.webp
magick PIA07782.tif -resize 2048x1024\! -quality 85 jupiter-2048.webp
```
