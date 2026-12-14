# The world as a film

How it works on the landing page plays the miniature world as a film (src/pages/marketing/film.ts) instead of
drawing it in 3D on the reader's computer. The films are made here, from the page itself.

1. Build the site and serve it (any static server; the films are drawn from the build, so edits made while
   recording do not disturb it): `npx vite build --outDir /some/dir`, then serve that folder on a port.
2. Record, in a browser that draws in software (Playwright's Chromium with SwiftShader; several hours in all):

       node record.cjs <port> desk-light light 1600 1000 1.2 60 4209.9 230
       node record.cjs <port> desk-dark  dark  1600 1000 1.2 60 4209.9 230
       node record.cjs <port> phone-light light 430 932 2 60 4209.9 230
       node record.cjs <port> phone-dark  dark  430 932 2 60 4209.9 230

   (The window it is drawn for, its pixel ratio, the opening's pictures, the journey's last moment (miniature.ts:
   UNITS) and how fast the page asks for it to rise, in moments a second.)
3. Pack each into public/film/: `node pack.cjs desk-light desk ../../public/film` (and so on). Each makes
   `<kind>-<theme>.mp4` and `<kind>.json` (the pictures' records; the same for day and night).

Record again whenever the world, the journey or the camera changes. `?live` on the page shows the world drawn
live, as before.
