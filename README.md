# Oloid site

v0.1 holding page for Oloid, an independent game studio.

A dark, minimal page with a rolling Three.js oloid (the convex hull of two perpendicular unit circles, each passing through the other's centre).

## Local development

```bash
npm install
npm run dev
```

The dev and preview servers use the GitHub Pages base path `/oloid-site/`. Open `http://127.0.0.1:5173/oloid-site/`.

Production build:

```bash
npm run build
npm run preview
```

Then open `http://127.0.0.1:4173/oloid-site/`.

## Contact

The footer mailto is a placeholder (`hello@example.com` in `src/config.js`). It must not go live. Set `CONTACT_EMAIL` once a real address is chosen.

## Hosting

The site is meant to be published with GitHub Pages at `https://oloid-studio.github.io/oloid-site/` via `.github/workflows/pages.yml`. There is no custom domain and no CNAME in this repository.
