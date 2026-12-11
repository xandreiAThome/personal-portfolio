# Milky Way maps

The Milky Way at the Contact Waypoint (`components/organisms/scene/milky-way.tsx`) uses these maps, layered with a 3D central bulge and a 3D starfield.

| File | Size | Contents |
| --- | --- | --- |
| `milky-way-2048.webp` | 2048 × 2048 | Face-on artist's concept of the Milky Way from the north galactic pole, for desktop. |
| `milky-way-1024.webp` | 1024 × 1024 | The same map at half size, for phones. |

## Alignment

The image looks down on the Milky Way from the north galactic pole (`b = +90°`), with Galactic longitude `0°` at the top, `90°` on the left, `180°` at the bottom, and `270°` on the right. The Galactic Center sits at the middle of the square `(0.5, 0.5)`, and the Sun sits in the Orion Spur `196 / 1024` of the image width below the center (`l = 180°`).

## Source

The image is an artist's concept by Robert Hurt (Spitzer Science Center / Caltech) for NASA/JPL-Caltech, in the public domain. The site credits (`components/molecules/credits-caption.tsx`) name NASA/JPL-Caltech/R. Hurt (SSC/Caltech).

- Clean map (`ssc2008-10a1`, 5600 × 5600): `https://www.spitzer.caltech.edu/system/avm_images/binaries/1927/jpg_original/ssc2008-10a1.jpg`
- Page: `https://www.spitzer.caltech.edu/image/ssc2008-10a1-the-milky-way-galaxy`

## Make the files again

You need ImageMagick 7 (`magick`). Download `ssc2008-10a1.jpg`, then run:

```sh
magick ssc2008-10a1.jpg -filter Lanczos -resize 2048x2048! -quality 86 -define webp:method=6 milky-way-2048.webp
magick ssc2008-10a1.jpg -filter Lanczos -resize 1024x1024! -quality 85 -define webp:method=6 milky-way-1024.webp
```
