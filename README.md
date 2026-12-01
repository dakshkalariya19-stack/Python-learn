# Python Academy

A structured 12-week Python tutor that runs entirely in the browser.

## What this is
- **Curriculum**: 12 weeks, 60+ topics, from `print()` to APIs, databases, and OOP
- **Tutor**: A deterministic teaching engine that reads intent, gives hints before answers, reviews code, reteaches when a mistake repeats, and adjusts difficulty to the student
- **Playground**: Real Python execution in the browser via Pyodide (WebAssembly)
- **Progress**: Persists in `localStorage` — no server, no account, no data leaving the browser
- **Voice**: Speech recognition and synthesis where the browser supports it

## Deploy on GitHub Pages
1. Push these files to the root of a GitHub repository.
2. Go to **Settings → Pages**.
3. Source: **Deploy from a branch**, Branch: **main**, Folder: **/ (root)**.
4. Save. The site is live at `https://<username>.github.io/<repo>/` in about a minute.

The `.nojekyll` file at the root is required — do not delete it.

## Local preview
Because the app fetches no files over the network except Pyodide from a CDN, you can open `index.html` directly, or run:

```bash
python -m http.server 8000
# open http://localhost:8000
```
