# Earth maps

The textured Earth in the 3D scene (`components/organisms/scene/earth-surface.tsx`) uses these maps. They are equirectangular: longitude −180° to 180° from left to right, and latitude 90° N at the top.

| File | Size | Contents |
| --- | --- | --- |
| `earth-day-4096.webp` | 4096 × 2048 | The day map, for desktop. |
| `earth-day-2048.webp` | 2048 × 1024 | The day map, for phones. |
| `earth-night.webp` | 2048 × 1024 | The night lights in the color channels, and a land mask in the alpha channel (land is 1, water is 0). |

## Sources

The images are from NASA and are in the public domain. NASA asks for the credit "NASA Earth Observatory", so the site credits (`components/molecules/credits-caption.tsx`) name it.

- Day: Blue Marble Next Generation, December 2004, with topography, 5400 × 2700. `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/december/world.topo.200412.3x5400x2700.jpg`
- Night: Black Marble 2016, grayscale, 0.1°, 3600 × 1800. `https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_01deg_gray.jpg`

## Make the files again

You need ImageMagick 7 (`magick`). Download the two source files into one folder, then run these commands in that folder. To make another size, change the sizes.

1. Make the land mask. The ocean in the day map is one flat color, `srgb(2,5,20)`, so every other color is land.

   ```bash
   magick world.topo.200412.3x5400x2700.jpg -fuzz 7% -fill black -opaque 'srgb(2,5,20)' -fill white +opaque black -resize 2048x1024! -blur 0x0.6 land-2048.png
   ```

2. Make the two day maps.

   ```bash
   magick world.topo.200412.3x5400x2700.jpg -filter Lanczos -resize 4096x2048! -quality 82 -define webp:method=6 earth-day-4096.webp
   magick world.topo.200412.3x5400x2700.jpg -filter Lanczos -resize 2048x1024! -quality 82 -define webp:method=6 earth-day-2048.webp
   ```

3. Make the night map, with the land mask in its alpha channel.

   ```bash
   magick BlackMarble_2016_01deg_gray.jpg -filter Lanczos -resize 2048x1024! -colorspace sRGB -type TrueColor \( land-2048.png -colorspace Gray \) -alpha off -compose CopyOpacity -composite -quality 85 -define webp:alpha-quality=100 -define webp:method=6 earth-night.webp
   ```

The alpha channel holds the land mask and not the water mask. During decoding, a browser can premultiply the alpha. This sets the color to zero where the alpha is zero. Over water, the night map has no lights to lose.
