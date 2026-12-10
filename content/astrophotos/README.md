# How to add an Astrophoto

Each `.md` file in this folder is one Astrophoto. This guide is not an Astrophoto: the site skips this file.

1. Export your photo as a JPEG with a long edge of 4000 px or less.
2. Put the JPEG in `public/astrophotos/`, for example `public/astrophotos/m42.jpg`.
3. Copy a placeholder file, for example `m42.md`, to a new file name. Change its fields:
   - `object`: the catalog name, for example `M42` or `NGC 7000`. An unknown name stops the build.
   - `image`: the path of your JPEG, for example `/astrophotos/m42.jpg`.
   - `order`: the place of the photo on the Journey. The lowest number comes first.
   - `date`, `location`, `equipment` and `exposure`: the capture details. They are optional.
   - The text under the frontmatter: your story about the capture.
4. Remove `draft: true`. A draft shows only in `npm run dev`.

When a photo replaces a placeholder, delete the placeholder file. `public/astrophotos/coming-soon.jpg` is the placeholder image. Delete it when no file uses it.

All the fields are described in `content/README.md`.
