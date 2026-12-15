# Demo app

One browser page for the jury pitch of Twinfloor (iF Pioneers Sprint, 13 December 2026). Static HTML and JavaScript, no build step, no libraries.

**Live version:** https://tomleon-code.github.io/twinfloor-hq/demo-app/

## Screens

Pitch path, numbered 1 to 3 in the header:

1. **Data health:** the order file says size 105, the pick file says 10.5 (38,846 order rows). Plus the other errors found across the four customer files.
2. **Twin and bottleneck:** the 3D twin of the warehouse, next to it the busiest aisle section on 22 March 2023, before and after spreading its fast movers.
3. **Results:** 10.1 % less walking, measured on 9,102 real pick tours. Slotting and more pickers smaller, as what-if.

Backup screens, top right: **Upload** ("What does the customer have to give you?") and **Mapping check** ("What if the AI is wrong?").

## Files

| File | Role |
|---|---|
| `index.html` | Layout and styles, one `<section>` per screen |
| `app.js` | Logic: service check, data health, twin + bottleneck panel, results, upload, mapping check |
| `data/results.json`, `data/findings.json`, `data/data_health.json` | Saved outputs of the full chain run of 12 Dec 2026 (results export by the backend) |
| `data/replay/mapping/*.json` | The AI's real column-mapping proposals for the four footwear files |
| `data/stage.json` | Additions for the pitch: the two real 105 / 10.5 rows, the aisle sections of 22 March, corrections from the CAD check |
| `data/schema_fields.json` | Field names of the standard schema v0, for the "Change to…" list |
| `data/twin-preview.png` | Screenshot of the 3D twin viewer, shown in place of the live viewer in this public version |

## Run

```bash
python3 -m http.server 8350 --directory demo-app   # from the repo root, then open http://localhost:8350/
```

## Replay and live mode

This public version starts in **replay mode**: everything comes from `data/`, and the badge top right says so. An uploaded CSV is matched to a saved AI proposal by its header (column order, case and outer spaces ignored), and decisions are shown as the JSON that live mode would send.

With `?live=1` the app looks for the team's backend services (private repository) and uses them when they answer:

| Service | Address | Used for |
|---|---|---|
| Translator (middleware) | `:8340` | `POST /mw/upload`, `POST /mw/files/{id}/answers`, `GET /mw/findings` |
| Ingest API | `:8300` | `GET /v1/schema`, `GET /v1/data-health` |
| 3D twin viewer | `:8310` | embedded as an iframe |

Other URL options: `?api=`, `?mw=`, `?viewer=` change the service addresses; `#health`, `#twin`, `#results`, `#upload`, `#mapping` open a screen directly.

## What is real and what is not

- Every number on screen comes from a real run on the footwear data, with its source next to it.
- Results are labelled **Measured** (real pick history) or **What-if** (computed with stated assumptions).
- **Percentages, not metres:** the bin coordinates in the data are not true to scale.
- The bottleneck fix is a one-day, in-sample what-if. On the held-out day (2 Oct) it changes almost nothing; the screen says so.
- The `#` numbers in the source lines refer to issues and pull requests in the team's private repository.

Data: de Assis, R. F. (2024), Order Picking Dataset from a Warehouse of a Footwear Manufacturing Company, Mendeley Data, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
