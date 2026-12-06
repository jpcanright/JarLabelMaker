# J&J Jar Label Maker

Static web app (no build step) that makes 2" round jar labels with the J&J Dahli logo.

## Host on GitHub Pages
1. Create a repo and put all files in this folder at the repo root (index.html must be at the top level).
2. Settings > Pages > Deploy from a branch > `main` / `(root)`.
3. Open `https://<you>.github.io/<repo>/`.

## Notes
- Logo: traced to a vector from JarLabels.psd (`dahli.svg`, embedded in `logo.js`). J & J are cut-outs.
- Original title font is Perpetua Titling MT Light (commercial, not bundled). The app defaults to Forum
  (free) and can use Perpetua if installed on the computer, or any font file you upload.
- Fonts in `fonts/` (Forum, Cinzel, Marcellus, Cormorant SC, Barlow Condensed, Archivo Narrow,
  Roboto Condensed) are all SIL Open Font License.
- Exports a PNG with the correct DPI tag; bleed is added around the 2" circle.
