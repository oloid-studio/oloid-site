# Oloid site

v0.1 holding page for Oloid, an independent game studio.

A dark, minimal page with a rolling Three.js oloid (the convex hull of two perpendicular unit circles, each passing through the other's centre).

## Local development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/`.

Production build:

```bash
npm run build
npm run preview
```

Then open `http://127.0.0.1:4173/`.

## Contact

The contact mailto is `hello@oloid.studio` (`CONTACT_EMAIL` in `src/config.js`), shown under the studio line.

## Hosting

The site is published with GitHub Pages at `https://oloid.studio` via `.github/workflows/pages.yml`. The custom domain is set in `public/CNAME`.
