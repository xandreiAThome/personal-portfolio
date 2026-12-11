# How to add an Astrophoto

Each `.md` file in this folder is one Astrophoto. This guide is not an Astrophoto: the site skips this file.

1. Export your photo as a JPEG with a long edge of 4000 px or less.
2. Put the JPEG in `public/astrophotos/`, for example `public/astrophotos/m42.jpg`.
3. Copy an Astrophoto file, for example `galactic-core.md`, to a new file name. Change its fields:
   - `title`: the name of the photo, for example `Galactic Core`. It is optional. Without it, the site uses the name of the object.
   - `object`: the catalog name, for example `M42` or `NGC 7000`. An unknown name stops the build. For a wide-field photo, use an object in the frame.
   - `image`: the path of your JPEG, for example `/astrophotos/m42.jpg`.
   - `order`: the place of the photo on the Journey. The lowest number comes first.
   - `date`, `location`, `equipment` and `exposure`: the capture details. They are optional.
   - The text under the frontmatter: your story about the capture.
4. If the copy has `draft: true`, remove it. A draft shows only in `npm run dev`.

All the fields are described in `content/README.md`.
