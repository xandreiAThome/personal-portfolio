# Site content

All the text on the site comes from the markdown files in this folder. Edit a file, then rebuild the site to see the change.

Each file starts with frontmatter: YAML between two `---` lines. The text after the frontmatter is the body, written in markdown.

If a file has a missing or wrong field, the build stops. The error names the file and the field.

## Folders

```
content/
  sections/
    hero.md
    about.md
    projects.md
    astrophotos.md
    contact.md
  projects/
    <one file for each Project>.md
  astrophotos/
    README.md   (the guide to add a photo, not an Astrophoto)
    <one file for each Astrophoto>.md
```

## Section files

| File | Frontmatter fields | Body |
| ---- | ------------------ | ---- |
| `hero.md` | `name`, `heading`, `resumeUrl` (optional) | The tagline under the heading |
| `about.md` | `heading`, `photo`, `skills` (a list of skill names) | The first paragraph is the intro. The other paragraphs are the description |
| `projects.md` | `heading`, `eyebrow`, `exploreLabel` | The intro above the Project cards |
| `astrophotos.md` | `heading`, `eyebrow`, `exploreLabel` | The intro above the Astrophotos |
| `contact.md` | `heading`, `socialLinks` (a list, see below) | The intro above the contact form |

Each item in `socialLinks` has these fields:

- `label`: the text on the link.
- `url`: the link address. Use `mailto:` for an email address.
- `icon`: one of `FaGithub`, `CiLinkedin` or `MdOutlineEmail`. Other names stop the build. To add an icon, add its name in `features/content/lib/social-icons.ts` and its icon in `features/contact/contact-stretch.tsx`.

The `photo` in `about.md` shows in the About Section.

In `projects.md` and `astrophotos.md`, `eyebrow` is the small label above the intro, for example `Local Stellar Neighborhood`, and `exploreLabel` is the text on the button that flies to the first Project or Astrophoto, for example `Start with the first project`. The `eyebrow` of `astrophotos.md` is also the distance readout at the Astrophotos when no photo has a known distance.

## Project files

Each file in `projects/` is one Project. The file name, without `.md`, is the Project's id. To add a Project, add a file. No code change is necessary.

| Field | Required | Meaning |
| ----- | -------- | ------- |
| `title` | yes | Project name |
| `summary` | yes | One line, shown on the card |
| `image` | yes | A path under `public/` that starts with `/`, for example `/showcase/grain.png`. A web address (`https://...`) stops the build. Put the image file in `public/showcase/` |
| `tags` | yes | A list of words, for example `["Python", "OCR"]` |
| `order` | yes | A number. Cards show from the lowest number to the highest |
| `link` | no | The public web address of the Project |
| `private` | no | `true` if the code is private. The default is `false` |
| `star` | no | The name of a real nearby star, for example `Sirius`. The Project sits at this star on the Journey. The names are in `data/sky/nearby-stars.json`. Case does not matter. An unknown name stops the build, and so do two Projects with the same star |

If a Project has no `star`, the site gives it one: the Projects without a `star` get the nearest free stars, in `order`. So the first Project usually sits at Proxima Centauri, 4.2 light-years away.

The body is the full description of the Project. It is optional. It shows under the `summary` in the Project panel, so do not repeat the `summary` in it. The panel opens when a visitor clicks the card. The panel has its own link, `#project-<id>`, for example `#project-navidrome-playlist-mcp`.

## Astrophoto files

Each file in `astrophotos/` is one Astrophoto: a photo of a sky object that you took. The file name, without `.md`, is the Astrophoto's id. `astrophotos/README.md` is the step-by-step guide to add a photo.

| Field | Required | Meaning |
| ----- | -------- | ------- |
| `title` | no | The name of the photo, for example `Galactic Core`. Use it when the name of the object does not fit the photo, for example for a wide-field photo. Without it, the site uses the common name of the object, or else its catalog name. Next to a distance, the site shows the name of the body: the `label` of `distance`, or else the name of the object |
| `object` | yes | The catalog name of the object, for example `M42`, `NGC 7000`, `IC 434` or `Mel 22`. The site finds its sky position and its distance. Case, spaces and leading zeros do not matter. An unknown name stops the build. The names are in `data/sky/deep-sky.json` |
| `image` | yes | A path under `public/astrophotos/` that starts with `/astrophotos/`, for example `/astrophotos/m42.jpg` |
| `distance` | no | The photo's own distance, in place of the distance of `object`. It has six fields: `label`, `lightYears`, `parsecs`, `cite`, `source` and `url`. See below |
| `order` | yes | A number. The Journey visits the Astrophotos from the lowest number to the highest |
| `date` | no | The capture date, for example `2026-01-05` |
| `location` | no | The capture place |
| `equipment` | no | Telescope, camera and mount |
| `exposure` | no | For example `120 × 30 s` |
| `draft` | no | `true` to show the Astrophoto only in `npm run dev`. The default is `false` |

The body is your story about the capture. It shows in the viewer, which opens when a visitor clicks the photo.

The photo sits at its object on the Journey, and the readout shows the distance of that object. For a wide-field photo, use an object in the frame. For example, the galactic core photo uses `M8`, the Lagoon Nebula.

Use `distance` when the distance of `object` does not fit the photo. For example, the galactic core photo sits at `M8`, but it uses the distance to Sgr A*, the center of the Milky Way:

```yaml
distance:
  label: Sgr A*
  lightYears: 26700
  parsecs: 8178
  cite: GRAVITY Collaboration 2019
  source: GRAVITY Collaboration (Abuter et al.) 2019, A&A 625, L10 (orbit of the star S2 around Sgr A*)
  url: https://arxiv.org/abs/1904.05721
```

`label` names what the distance is measured to. It shows in the readout, for example `Sgr A* · 26,700 light-years`. The other fields are the same as in `data/sky/deep-sky-distances.json`. The distance also sets how far the photo sits in the 3D scene. The credits at the end of the page cite the paper.

If the photo has no `distance`, the distance in the readout comes from `data/sky/deep-sky-distances.json`. If the object has no distance there, the readout shows only its name.

If every Astrophoto is a draft, the built site hides the Astrophotos Section, its Waypoint, its side-rail entry and its navigation link.

## Highlights

In a body, asterisks highlight words against the dimmer body text:

- `*text*` shows the text in the italic heading font, in full white.
- `**text**` shows the text in full white, a little bolder.

In the `heading` of `hero.md`, put asterisks around a word to set it in italic. For example: `Software and the *night sky*`.
