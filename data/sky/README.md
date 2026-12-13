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

## `deep-sky.json`

The deep-sky objects of OpenNGC: the NGC and IC catalogs, and the addendum with objects such as the Pleiades. The `object` field of an Astrophoto file must name one of them. The lookup is in `features/sky/lib/deep-sky.ts`. The file is large, so only the server reads it. The scene gets only the objects of the Astrophotos.

The file has two lists:

- `objects`: one array for each object, `[name, ra, dec, messier, commonName]`.
  - `name`: the catalog name, without the zeros that OpenNGC adds. For example, OpenNGC's `NGC0224` is `NGC 224`, and `Mel022` is `Mel 22`.
  - `ra`, `dec`: J2000, in degrees. OpenNGC gives hours, minutes and seconds.
  - `messier`: the Messier number, or `null`.
  - `commonName`: the first common name in OpenNGC, such as `Pleiades`, or `null`.
- `aliases`: `[alias, main]` pairs. OpenNGC lists some objects twice, under two designations, with the type `Dup`. For example, IC 11 is NGC 281. The lookup follows the alias to the main entry.

How a name is found:

- Case, spaces and leading zeros do not matter: `NGC 7000`, `ngc7000` and `NGC07000` are the same object.
- A Messier name, such as `M42`, finds the object with that Messier number. M42 is NGC 1976, so `M42` gives the position of NGC 1976.
- M40 and M45 have no NGC or IC number. They are in the addendum: M40 as `M40` (a double star) and M45 as `Mel 22` (the Pleiades).
- OpenNGC takes M102 to be a duplicate of M101, so `M102` finds NGC 5457.
- Objects that do not exist (type `NonEx`) are left out.

- Source: OpenNGC, release `v20260501`, files `database_files/NGC.csv` and `database_files/addendum.csv`, from https://github.com/mattiaverga/OpenNGC. Credits: Mattia Verga.
- License: CC BY-SA 4.0.
- Script: `scripts/build-sky.ts`.

OpenNGC is built from these sources, which it asks its users to acknowledge:

- NASA/IPAC Extragalactic Database (NED), https://ned.ipac.caltech.edu/. This research has made use of the NASA/IPAC Extragalactic Database (NED), which is operated by the Jet Propulsion Laboratory, California Institute of Technology, under contract with the National Aeronautics and Space Administration.
- HyperLEDA, http://leda.univ-lyon1.fr. We acknowledge the usage of the HyperLeda database.
- SIMBAD, http://simbad.u-strasbg.fr/simbad/. This research has made use of the SIMBAD database, operated at CDS, Strasbourg, France.
- HEASARC, http://heasarc.gsfc.nasa.gov/.
- Harold Corwin's NGC/IC Positions and Notes, http://haroldcorwin.net/ngcic/index.html.

## `deep-sky-distances.json`

OpenNGC has no distances for most objects, and no open data set has good distances for them: Wikidata is CC0 but often has several different values for one object, and SIMBAD and NED do not allow bulk copies. So this file is made by hand. Each row is one object, by its catalog name in `deep-sky.json`, with a distance from one published paper. A distance is a measured fact, so the file cites the paper and copies no table.

| Object | Distance | Paper |
| ------ | -------- | ----- |
| NGC 1976 (M42, Orion Nebula) | 414 pc = 1,350 light-years | Menten, Reid, Forbrich & Brunthaler 2007, A&A 474, 515, https://arxiv.org/abs/0709.0485 |
| NGC 224 (M31, Andromeda Galaxy) | 785 kpc = 2.56 million light-years | McConnachie et al. 2005, MNRAS 356, 979, https://arxiv.org/abs/astro-ph/0410489 |
| Mel 22 (M45, Pleiades) | 136.2 pc = 444 light-years | Melis et al. 2014, Science 345, 1029, https://arxiv.org/abs/1408.6544 |
| NGC 7000 (North America Nebula) | 795 pc = 2,590 light-years | Kuhn, Hillenbrand, Carpenter & Avelar Menendez 2020, ApJ 899, 128, https://arxiv.org/abs/2006.08622 |
| NGC 6523 (M8, Lagoon Nebula) | 1,325 pc = 4,320 light-years, measured for NGC 6530, the cluster in the nebula | Damiani, Prisinzano, Micela & Sciortino 2019, A&A 623, A25, https://arxiv.org/abs/1812.11402 |

Each row has `lightYears` (rounded), `parsecs` (the value in the paper), `cite` (a short citation for the footer), `source` (the full citation) and `url`.

To add a distance, add a row with a published value and its paper. A test checks that each row names an object of `deep-sky.json`. An Astrophoto whose object has no row shows its name without a distance.

## `manila-skyline.json`

Real Metro Manila buildings and `building:part` towers (`1–12 km` from `MANILA` at `14.5995° N, 120.9842° E`) with explicit `height` or `building:levels >= 3` tags, projected onto the 360° horizon and pruned of buildings completely hidden behind nearer towers.

Each row is `[azimuthDeg, widthDeg, heightM, distanceKm]`:
- `azimuthDeg`: center azimuth clockwise from north, in degrees (`[0, 360)`). Manila Bay (`200°–320°`) is kept open water.
- `widthDeg`: angular footprint width along the horizon, in degrees.
- `heightM`: building height in meters (from OSM `height` or `building:levels * 3.4 m`). At runtime `features/sky/lib/skyline.ts` projects this into angular height (`<= 3°`) with gentle distance compression (ADR 0002).
- `distanceKm`: true horizontal distance from `MANILA`, in kilometers, used for both height projection and multi-depth atmospheric shading.

- Source: OpenStreetMap via Overpass API (`https://overpass-api.de/api/interpreter`).
- Attribution: `© OpenStreetMap contributors`.
- License: Open Database License (ODbL) 1.0 (https://opendatacommons.org/licenses/odbl/).
- Script: `scripts/build-skyline.ts` (`npm run skyline`).

## Computed data

The Sun, the Moon and the planets are computed in the browser with Astronomy Engine (https://github.com/cosinekitty/astronomy), MIT license. No JSON data file is used for them. The Milky Way at the Contact Waypoint combines the NASA/JPL-Caltech roadmap (`public/galaxy/README.md`) with a procedural 3D bulge and starfield.

## Licenses

The JSON files that come from the HYG Database are adaptations of it, so they are licensed CC BY-SA 4.0, the same as HYG. The same is true of `deep-sky.json`, which comes from OpenNGC (CC BY-SA 4.0). This applies only to those data files, not to the code of the site.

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
