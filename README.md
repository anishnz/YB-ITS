# MSE806 Week 4 – Bus Data Dashboard

Prepared: Saturday 12 December 2026 (NZ time). Updated: Saturday 19 December 2026 — added a show/hide Notes panel (objective, question, answer, conditions, Auckland link, report hint) to every graph.

## How to open
Double-click `index.html`. It opens in your web browser. No internet is needed:
the chart library (Chart.js 4.4.1, MIT licence) is saved in `js/vendor/`.

## What is inside
| Path | What it is |
|---|---|
| `index.html` | The dashboard page (Part A: Dublin data; Part B: Auckland scenario) |
| `css/style.css` | Page design (responsive; works on phone, tablet and PC; dark mode) |
| `js/data.js` | The 50 rows from `bus_combined.xlsx`, as JavaScript |
| `js/app.js` | Calculations (delay, means, correlation, regression) and charts |
| `js/vendor/` | Chart.js library (offline copy) and its licence |
| `data/bus_combined.csv` / `.json` | The same data, for download or for Assignment 2 code |
| `images/auckland_citylink_scenario_map.svg` | Map-style illustration of the City Link scenario |
| `images/cits_data_to_action_flow.svg` | C-ITS flow: OBU → CAM → RSU/edge → TMC/cloud → TSP/DENM/maintenance |

## Notes
- Delay = actual time − scheduled time (minutes). On time = 2 minutes late or less.
- Part B (Auckland) numbers are illustrative sample values, not real Auckland Transport data.
- The assignment links work while this folder stays in
  `ITS _Claude_Lecture_Note\Week 04 - Data Analytics for ITS and C-ITS\`.
