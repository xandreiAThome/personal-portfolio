# Sky data

The script `scripts/build-sky.ts` makes the JSON files in this folder from the raw catalogs. To make them again, run:

```
npm run sky
```

The script downloads the raw catalogs, keeps them in memory only, and prints the URLs it used. The site build reads only the JSON files here. It never downloads anything.

All positions are J2000 right ascension and declination, in degrees. All distances are in light-years (1 parsec = 3.26156 light-years).

## `stars.json`

The stars that the eye can see: magnitude 6.5 or brighter, without the Sun. 8,920 stars, sorted from the brightest to the faintest, so the first rows are the brightest stars.

Each row is an array:

| Index | Field | Meaning |
| ----- | ----- | ------- |
| 0 | `ra` | Right ascension, in degrees |
| 1 | `dec` | Declination, in degrees |
| 2 | `mag` | Apparent visual magnitude |
| 3 | `ci` | B-V color index, or `null` if HYG does not know it |
| 4 | `distance` | Distance in light-years, or `null` if HYG does not know it |
| 5 | `name` | The proper name, or `""` |

- Source: HYG Database v4.4, `hyg_v44.csv.gz`, from https://codeberg.org/astronexus/hyg (project page: https://www.astronexus.com/projects/hyg).
- License: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
- Script: `scripts/build-sky.ts`.

## `nearby-stars.json`

The 50 nearest named stars, nearest first. The Projects sit at these stars. A multiple star system counts once, under the name of its brightest star: for example, Toliman (Alpha Centauri B) is left out, and Rigil Kentaurus (Alpha Centauri A) stays. Many of these stars are too faint for the eye, so most of them are not in `stars.json`.

Each entry has `name`, `ra`, `dec`, `distance`, `mag` and `ci`, with the same meanings as in `stars.json`. The `star` field of a Project file must be one of these names.

- Source: HYG Database v4.4, as for `stars.json`.
- License: CC BY-SA 4.0.
- Script: `scripts/build-sky.ts`.

## `constellation-lines.json`

The lines of the 88 constellations (89 figures: Serpens has two parts). Each entry has the IAU abbreviation `id`, and `lines`: a list of lines, each a list of `[ra, dec]` points.

- Source: d3-celestial, `data/constellations.lines.json`, from https://github.com/ofrohn/d3-celestial. The script changes the right ascension from -180..180 to 0..360 degrees and rounds the values.
- License: BSD 3-Clause. The license text is below.
- Script: `scripts/build-sky.ts`.

## Computed data

The Sun, the Moon and the planets are computed in the browser with Astronomy Engine (https://github.com/cosinekitty/astronomy), MIT license. The Milky Way at the Contact Waypoint is procedural. No data file is used for them.

## Licenses

The JSON files that come from the HYG Database are adaptations of it, so they are licensed CC BY-SA 4.0, the same as HYG. This applies only to those data files, not to the code of the site.

The d3-celestial license:

```
Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
