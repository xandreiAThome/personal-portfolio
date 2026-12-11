# Cosmic Portfolio

The personal portfolio of Ellexandrei Esponilla, live at [xandreiat.homes](https://xandreiat.homes). The site shows software projects and astrophotos as a journey through space.

## What the site does

When you scroll the page, the camera flies through a 3D scene. It starts under the real night sky above Manila at the moment of your visit. It then goes past the Earth and the Moon, out to the nearby stars, and on to the Milky Way. The page stops at each section of the site on the way:

- Hero: the night sky over the Manila skyline.
- About: high Earth orbit, beside the Earth and the Moon, and then a made-up constellation of skills.
- Projects: each project sits at a real star near the Sun.
- Astrophotos: each photo sits at the sky object that it shows.
- Contact: a contact form that sends an email.

Stars, planets and deep-sky objects are in their true directions from Earth. Planets are at their true positions for today. Distances are compressed so that you can see the objects, and a readout in the corner shows the real distance.

All text stays in the HTML, in reading order, for screen readers and search engines. Without WebGL, or in accessible mode, the site shows a static image with the content stacked on top of it.

## Tech stack

- Next.js 16 with the App Router, and React 19
- Three.js, through React Three Fiber, for the 3D scene
- Lenis for scroll, and Motion for animation
- Tailwind CSS v4 and shadcn/ui on Radix UI
- Markdown content, read with gray-matter and validated with zod
- astronomy-engine for planet positions
- Nodemailer for the contact form, with Cloudflare Turnstile against bots
- Vitest for tests, and Vercel for hosting

## Run it on your machine

You need Node.js 22.18 or newer. The sky data scripts run TypeScript files directly, which needs that version.

1. Clone the repository and install the packages:

   ```bash
   git clone https://github.com/xandreiAThome/personal-portfolio.git
   cd personal-portfolio
   npm install
   ```

2. Copy the example environment file:

   ```bash
   cp .env.example .env.local
   ```

3. If you want the contact form to send email, put your SMTP server values in `.env.local`, along with the Turnstile widget secret (`TURNSTILE_SECRET`).

4. Start the dev server, then open <http://localhost:3000>:

   ```bash
   npm run dev
   ```

## Environment variables

| Variable | Required | Meaning |
| -------- | -------- | ------- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | For the contact form | The SMTP server that sends the contact email |
| `CONTACT_TO` | For the contact form | The address that gets the contact email |
| `CONTACT_FROM` | No | The sender address. The default is `SMTP_USER` |
| `NEXT_PUBLIC_TURNSTILE_SITEKEY` | For the contact form | The public Turnstile site key for the widget on the form |
| `TURNSTILE_SECRET` | For the contact form | The Turnstile secret key. Required: without it (or without `TURNSTILE_HOSTNAMES`) the form rejects submissions |
| `TURNSTILE_HOSTNAMES` | For the contact form | Comma-separated hostnames siteverify may return for this deployment. Locally `localhost,127.0.0.1`; in production only `xandreiat.homes` |
| `NEXT_PUBLIC_APP_URL` | No | The site address for metadata, `robots.txt` and the sitemap. The default is `https://xandreiat.homes` |

On Vercel, set these values in the environment variables of the project.

## Commands

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Starts the dev server on port 3000 |
| `npm run build` | Makes the production build |
| `npm run start` | Runs the production build |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs the Vitest tests once |
| `npx tsc --noEmit` | Makes sure that the types are correct |
| `npm run sky` | Downloads the star catalogs and makes the JSON files in `data/sky/` again |
| `npm run skyline` | Downloads Manila building data from OpenStreetMap and makes `data/sky/manila-skyline.json` again |

## Change the content

All the text on the site is in markdown files in `content/`. You do not need to change code to add a project or an astrophoto:

- To add a project, add a file to `content/projects/`.
- To add an astrophoto, follow `content/astrophotos/README.md`.
- To change a section, edit its file in `content/sections/`.

`content/README.md` describes every field. If a file has a missing or wrong field, the build stops and names the file and the field.

## Project structure

```text
app/                 Next.js pages, layout, metadata and the contact API route
components/
  atoms/             Small building blocks
  molecules/         Groups of atoms
  organisms/         Sections, Plates and the 3D scene
  ui/                shadcn/ui primitives
content/             The site text, as markdown files
data/sky/            Star, constellation and deep-sky data, with sources and licenses
lib/                 The Journey timeline, sky math, content loading and helpers
public/              Images, textures and the CV
scripts/             The scripts that make the sky and skyline data
docs/adr/            Design decisions
GLOSSARY.md          The words that the code and docs use for parts of the site
```

## Data and credits

The star and deep-sky data come from public catalogs. `data/sky/README.md` lists each source and its license. The site also cites them in the credits at the end of the page.
