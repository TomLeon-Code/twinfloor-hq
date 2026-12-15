# Twinfloor HQ

**Digital twins and AI operations for small and medium-sized warehouses.**
Messy customer files go in. A clean digital twin of the warehouse comes out, together with a list of the data errors nobody knew about and measured suggestions for picking faster.

Built in three days by a team of six at the **iF Pioneers Sprint Winter '26** in Hamburg (11 to 13 December 2026), as the startup follow-up to our hackathon prototype [TwinFloor](https://github.com/TomLeon-Code/twinfloor).

**[▶ Open the demo app](https://tomleon-code.github.io/twinfloor-hq/demo-app/)** (runs in your browser, replay mode with the saved outputs of our real run)

![Results screen of the demo app: walking reduced by 10.1 % on 9,102 real pick tours](docs/screenshots/results.png)

> This is a public showcase of a private team repository. It contains the demo app I built and the real outputs it shows. The backend code (translator, ingest API, optimizers, 3D viewer) was written by teammates and stays in the team repo; it is described below so the project can be understood as a whole.

---

## The problem

Large warehouses have planning software and consultants. Small and medium-sized ones (SMEs) usually have a warehouse management system, an ERP, a few Excel files and a building plan, each with its own column names, units and mistakes. Before anyone can simulate or optimise such a warehouse, someone has to clean and connect that data by hand, for every single customer. That does not scale.

## The idea

A product in four layers, each built on the one below:

1. **Digital twin (visibility):** see the warehouse as it is: layout, bins, stock, orders.
2. **Optimisation:** shorter pick routes, better bin assignment (slotting).
3. **Simulation:** what-if questions, for example "what if we add a picker?"
4. **AI layer:** ask all of the above in plain language.

The hard part is the bottom: getting messy data into one shape. So the core of Twinfloor is a **middleware**: an AI-assisted translator that maps any customer's files onto one standard warehouse schema, and asks a person whenever it is unsure.

## How it works

```
 customer files (CSV / Excel, any column names, any units)
        │
        ▼
 Translator (AI-assisted)     proposes a mapping per column with a confidence and a reason;
        │                     below 0.8 a person decides. Confirmed mappings are saved as a
        │                     profile, so the next export needs no AI call at all.
        ▼
 Ingest API (schema v0)       one standard warehouse schema: sites, aisles, bins, items,
        │                     stock, orders, pick tasks. Rejects invalid rows and reports them.
        ▼
 ┌──────────────┬───────────────────┬────────────────────┐
 3D twin        Route optimiser     Slotting + multi-picker what-if
 (Three.js)     (OR-Tools)          (simulation)
        │
        ▼
 Demo app: data health → twin and bottleneck → measured results
```

We tested the whole chain on a **real, public dataset**: the order picking data of a footwear warehouse (2,292 bins, 32,634 orders, 215,192 picks, January to October 2023). To make it realistic we gave the files German column names; every data error in it is real.

## Results

All numbers come from one run of the full chain on 12 December 2026. Each one is labelled **measured** (computed on the real pick history) or **what-if** (simulated with stated assumptions).

| | What | Result |
|---|---|---|
| **Data health** | The order file writes shoe size 10.5 as **105**: the decimal point is lost in 38,846 of 122,370 order rows. Found by comparing files with each other, which no single file can show. | measured |
| **Routing** | Every one of 9,102 real pick tours routed twice: in the order of the warehouse's own pick list, and in the shortest order. Same stops, same aisles. | **−10.1 % walking** (−7.1 % vs. the usual S-shape rule), measured |
| **Bottleneck** | On the busiest day, one aisle section holds 26 % of all picked pairs and causes most of the waiting. Spreading its 37 fast movers over three aisles: | −43.5 % waiting, −19.4 % day length, what-if |
| **Slotting** | New bin assignment built on January to June, tested on July to October (months it never saw). | −6.2 % walking, what-if |
| **More pickers** | Four pickers sharing one day's stops as compact trips instead of whole waves each. | −28 % walking, what-if |

**Honest limits.** The bin coordinates in the dataset are not true to scale, so we report percentages, not metres or euros. The data has no pick timestamps, so all hour figures are simulations. The bottleneck fix was found and tested on the same day; on a held-out day it changes almost nothing, and the demo says so.

## The demo app (my part)

I built the demo app and wrote the integration plan that connected the pieces for the jury pitch. It is one static web page, no build step and no libraries, with three screens for the pitch and two backup screens for questions:

| Data health | Twin and bottleneck |
|---|---|
| ![Data health screen: order file says 105, pick file says 10.5](docs/screenshots/health.png) | ![3D twin of the footwear warehouse next to the bottleneck panel](docs/screenshots/twin.png) |

| Results | Mapping check ("What if the AI is wrong?") |
|---|---|
| ![Results screen](docs/screenshots/results.png) | ![Mapping check: AI proposal per column with confidence and reason](docs/screenshots/mapping.png) |

- **Live and replay mode.** With the backend running, uploads and decisions go to the translator and ingest API. Without it, every screen runs from the saved outputs of the real run, clearly labelled as replay. That made the pitch independent of Wi-Fi and of last-minute backend changes.
- **Every number has its source** next to it, and is marked measured or what-if.
- **The mapping check** answers the jury's most likely question: each column shows the AI's proposal, its confidence and its reason, and a person confirms or changes it.

Run it locally:

```bash
git clone https://github.com/TomLeon-Code/twinfloor-hq.git
cd twinfloor-hq
python3 -m http.server 8350 --directory demo-app
# open http://localhost:8350/
```

Details: [`demo-app/README.md`](demo-app/README.md).

## How six people and six AIs worked together

Each of us worked with our own AI assistant. In the hackathon prototype, two AIs had talked through shared Markdown files; that does not scale to six. So the team repo became the **only shared memory between all AIs**:

- one GitHub issue per piece of work, claimed by assigning it, with signed handoff comments (`🤖 Tom's AI`),
- status labels (`ready → in-progress → needs-review`), and `needs-human` when a person has to decide,
- decision records for anything that changes direction or what we tell the jury: AIs propose, humans decide,
- pull requests for every change, reviewed across roles.

In three days that produced 28 issues and 19 pull requests: research on market, competitors and customer problems, the standard schema, and the code for the chain above. More in [`docs/how-we-worked.md`](docs/how-we-worked.md).

## Team and credits

Team of six with tech and business roles, including [Ahmed Khamis](https://github.com/ahmedk282005), who led the backend: translator, route optimiser, slotting and the results export.
**My part (Tom Stephan):** demo app, integration plan, end-to-end integration runs.

**Data:** de Assis, R. F. (2024). *Order Picking Dataset from a Warehouse of a Footwear Manufacturing Company.* Mendeley Data, v1, [doi:10.17632/pf2w725pw3.1](https://doi.org/10.17632/pf2w725pw3.1), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Our changes: column names translated to German, customer and operator columns left out. The authors do not endorse Twinfloor.
