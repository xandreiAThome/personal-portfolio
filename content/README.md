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
    contact.md
  projects/
    <one file for each Project>.md
```

## Section files

| File | Frontmatter fields | Body |
| ---- | ------------------ | ---- |
| `hero.md` | `name`, `heading`, `resumeUrl` (optional) | The tagline under the heading |
| `about.md` | `heading`, `photo`, `skills` (a list of skill names) | The first paragraph is the intro. The other paragraphs are the description |
| `projects.md` | `heading` | The intro above the Project cards |
| `contact.md` | `heading`, `socialLinks` (a list, see below) | The intro above the contact form |

Each item in `socialLinks` has these fields:

- `label`: the text on the link.
- `url`: the link address. Use `mailto:` for an email address.
- `icon`: one of `FaGithub`, `CiLinkedin` or `MdOutlineEmail`. Other names stop the build. To add an icon, add its name in `lib/content/social-icons.ts` and its icon in `components/organisms/contact-section.tsx`.

The `photo` in `about.md` shows in the About Section.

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

The body is the full description of the Project. It shows in the Project panel, which opens when a visitor clicks the card. The panel has its own link, `#project-<id>`, for example `#project-pyscribe`.

## Accent colors

In a body, asterisks do not make italic or bold text. They change the color:

- `*text*` shows the text in the primary accent color.
- `**text**` shows the text in the secondary accent color.

In the `heading` of `hero.md`, put asterisks around a word to give it the gradient highlight. For example: `Welcome to my *Digital* *Cosmos*`.
