/* MSE806 Week 4 – Bus Data Dashboard logic (12 Dec 2026, NZ)
   Reads window.BUS_DATA (js/data.js), computes delay, draws charts with Chart.js. */
(function () {
  "use strict";

  // ---------- helpers ----------
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const toMin = (t) => { const [h, m, s] = String(t).split(":").map(Number); return h * 60 + m + (s || 0) / 60; };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "–");
  const uniq = (a) => [...new Set(a)];
  const pearson = (x, y) => {
    const n = x.length; if (n < 3) return NaN;
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxy / Math.sqrt(sxx * syy);
  };
  const linreg = (x, y) => {
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0;
    x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; });
    const b = sxy / sxx; return { a: my - b * mx, b };
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- data ----------
  const SPEED_CATS = ["Slow (<10 km/h)", "Medium (10-20 km/h)", "Fast (20+ km/h)"];
  const STATUS = ["On time", "Late (2-5 min)", "Very late (>5 min)"];
  // Illustrative teaching mapping: Dublin stop -> Auckland story stop (numbers stay the real Dublin data)
  const AKL = { "O'Connell St Lower": "Britomart (start)", "Parnell Square West": "Queen St / Customs St", "College Green Trinity": "Queen St / Victoria St", "Dawson Street": "Queen St / Wellesley St", "Leeson Street Bridge": "K Road (end)" };
  let useAkl = false;
  const SL = (s) => (useAkl ? AKL[s] || s : s);
  const ALL = (window.BUS_DATA || []).map((r) => ({
    ...r,
    route_id: String(r.route_id),
    delay: Math.round((toMin(r.actual_time) - toMin(r.scheduled_time)) * 100) / 100, // Excel: =ROUND(MOD(G2-F2,1)*1440,2)
  })).map((r) => ({
    ...r,
    speed_category: r.speed_kmh < 10 ? SPEED_CATS[0] : r.speed_kmh < 20 ? SPEED_CATS[1] : SPEED_CATS[2], // Excel: =IF(I2<10,...)
    schedule_hour: Number(String(r.scheduled_time).split(":")[0]),                                          // Excel: =HOUR(F2)
    delay_status: r.delay <= 2 ? STATUS[0] : r.delay <= 5 ? STATUS[1] : STATUS[2],                         // Excel: =IF(N2<=2,...)
  }));
  const ROUTES = ["39A", "46A", "15"]; // fixed order = fixed colour slot
  const STOPS = uniq(ALL.slice().sort((a, b) => a.stop_id - b.stop_id).map((r) => r.stop_name));
  const routeColor = (r) => css({ "39A": "--s1", "46A": "--s2", "15": "--s3" }[r] || "--neutral");
  const riskColor = (k) => (k === "High" ? css("--critical") : css("--good"));

  const hasChart = typeof window.Chart !== "undefined";
  if (!hasChart) document.body.classList.add("no-chart");

  // ---------- Chart.js defaults ----------
  const charts = {};
  function setDefaults() {
    if (!hasChart) return;
    Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", sans-serif';
    Chart.defaults.color = css("--text-2");
    Chart.defaults.borderColor = css("--grid");
    Chart.defaults.plugins.legend.display = false;
    Chart.defaults.maintainAspectRatio = false;
    Chart.defaults.animation.duration = 300;
  }
  // Draws a value above (or beside) each bar — selective direct labels.
  const valueLabels = {
    id: "valueLabels",
    afterDatasetsDraw(chart, _a, opts) {
      if (!opts || !opts.on) return;
      const { ctx } = chart; ctx.save();
      ctx.fillStyle = css("--text"); ctx.font = "600 11.5px system-ui, sans-serif";
      const horiz = chart.options.indexAxis === "y";
      chart.data.datasets.forEach((ds, di) => {
        chart.getDatasetMeta(di).data.forEach((bar, i) => {
          const v = ds.data[i]; if (v == null || !Number.isFinite(v)) return;
          const txt = (opts.prefix || "") + v.toFixed(opts.d ?? 1) + (opts.suffix || "");
          if (horiz) { ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(txt, bar.x + 6, bar.y); }
          else { ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.fillText(txt, bar.x, bar.y - 4); }
        });
      });
      ctx.restore();
    },
  };
  // Dashed reference line at a y-value.
  const refLine = {
    id: "refLine",
    afterDatasetsDraw(chart, _a, opts) {
      if (!opts || opts.y == null) return;
      const { ctx, chartArea: ca, scales } = chart; const y = scales.y.getPixelForValue(opts.y);
      ctx.save(); ctx.strokeStyle = css("--critical"); ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(ca.left, y); ctx.lineTo(ca.right, y); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = css("--text-2"); ctx.font = "11px system-ui, sans-serif";
      ctx.textAlign = "right"; ctx.fillText(opts.label || "", ca.right, y - 5); ctx.restore();
    },
  };

  function barOpts({ yTitle, xTitle, horiz = false, d = 1, suffix = "", yMin, yMax }) {
    const valAxis = { beginAtZero: yMin == null, min: yMin, max: yMax, title: { display: !!yTitle, text: yTitle }, grid: { color: css("--grid") }, border: { color: css("--axis") } };
    const catAxis = { grid: { display: false }, title: { display: !!xTitle, text: xTitle }, border: { color: css("--axis") } };
    return {
      indexAxis: horiz ? "y" : "x",
      layout: { padding: { top: 18, right: horiz ? 40 : 6 } },
      scales: horiz ? { x: valAxis, y: catAxis } : { x: catAxis, y: valAxis },
      plugins: { valueLabels: { on: true, d, suffix }, tooltip: { callbacks: { label: (c) => ` ${c.formattedValue}${suffix}` } } },
    };
  }
  const barDs = (data, colors) => ({ data, backgroundColor: colors, borderRadius: 4, borderSkipped: "start", maxBarThickness: 46, categoryPercentage: 0.8, barPercentage: 0.9 });

  function draw(id, config) {
    if (!hasChart) return;
    if (charts[id]) charts[id].destroy();
    const el = document.getElementById(id); if (!el) return;
    config.plugins = [valueLabels, refLine];
    charts[id] = new Chart(el, config);
  }

  // ---------- filters ----------
  const $ = (id) => document.getElementById(id);
  ROUTES.forEach((r) => $("fRoute").insertAdjacentHTML("beforeend", `<option value="${r}">Route ${r}</option>`));
  STOPS.forEach((s) => $("fStop").insertAdjacentHTML("beforeend", `<option>${esc(s)}</option>`));
  const getFiltered = () => ALL.filter((r) =>
    (!$("fRoute").value || r.route_id === $("fRoute").value) &&
    (!$("fStop").value || r.stop_name === $("fStop").value) &&
    (!$("fRisk").value || r.breakdown_risk === $("fRisk").value) &&
    ($("fTsp").value === "" || String(r.tsp_requested) === $("fTsp").value));

  // ---------- render sections ----------
  function renderKPIs(D) {
    const buses = uniq(D.map((r) => r.bus_id));
    const highBuses = uniq(D.filter((r) => r.breakdown_risk === "High").map((r) => r.bus_id));
    const onTime = D.filter((r) => r.delay <= 2).length;
    const tsp = D.filter((r) => r.tsp_requested === 1).length;
    const tiles = [
      ["GPS pings", D.length, `${buses.length} buses`],
      ["Mean delay", fmt(mean(D.map((r) => r.delay))) + " min", `max ${fmt(Math.max(...D.map((r) => r.delay)))} min`],
      ["On time (≤ 2 min)", D.length ? Math.round((onTime / D.length) * 100) + "%" : "–", `${onTime} of ${D.length} pings`],
      ["Mean speed", fmt(mean(D.map((r) => r.speed_kmh))) + " km/h", "city-centre crawl"],
      ["Mean passengers", fmt(mean(D.map((r) => r.passenger_count)), 0), "per ping"],
      ["TSP requests", D.length ? Math.round((tsp / D.length) * 100) + "%" : "–", `${tsp} pings asked for priority`],
      ["High-risk buses", `⚠ ${highBuses.length}`, `of ${buses.length} buses`],
    ];
    $("kpis").innerHTML = tiles.map(([l, v, n]) => `<div class="kpi"><div class="label">${l}</div><div class="value">${v}</div><div class="knote">${n}</div></div>`).join("");
  }

  function renderDelay(D) {
    const routes = ROUTES.filter((r) => D.some((x) => x.route_id === r));
    draw("cRoute", { type: "bar", data: { labels: routes.map((r) => "Route " + r), datasets: [barDs(routes.map((r) => mean(D.filter((x) => x.route_id === r).map((x) => x.delay))), routes.map(routeColor))] }, options: barOpts({ yTitle: "Minutes late", suffix: " min" }) });

    const stops = STOPS.filter((s) => D.some((x) => x.stop_name === s));
    draw("cStop", { type: "bar", data: { labels: stops.map(SL), datasets: [barDs(stops.map((s) => mean(D.filter((x) => x.stop_name === s).map((x) => x.delay))), css("--accent"))] }, options: barOpts({ horiz: true, xTitle: "", yTitle: "Minutes late", suffix: " min" }) });

    const buses = uniq(D.map((r) => r.bus_id)).sort();
    const busRoute = (b) => ALL.find((r) => r.bus_id === b).route_id;
    draw("cBus", { type: "bar", data: { labels: buses.map((b) => `${b} (${busRoute(b)})`), datasets: [barDs(buses.map((b) => mean(D.filter((x) => x.bus_id === b).map((x) => x.delay))), buses.map((b) => routeColor(busRoute(b))))] }, options: barOpts({ yTitle: "Minutes late", suffix: "" }) });

    // heat grid
    let h = `<thead><tr><th>Stop</th>${ROUTES.map((r) => `<th class="num">Route ${r}</th>`).join("")}<th class="num">All</th></tr></thead><tbody>`;
    const cell = (arr) => {
      if (!arr.length) return `<td class="cell">–</td>`;
      const v = mean(arr), t = Math.min(1, v / 10);
      const bg = `rgba(27,100,190,${(0.08 + t * 0.85).toFixed(2)})`;
      const fg = t > 0.5 ? "#fff" : "var(--text)";
      return `<td class="cell" style="background:${bg};color:${fg}" title="${arr.length} pings">${v.toFixed(1)}</td>`;
    };
    STOPS.forEach((s) => {
      h += `<tr><td>${esc(SL(s))}</td>${ROUTES.map((r) => cell(D.filter((x) => x.stop_name === s && x.route_id === r).map((x) => x.delay))).join("")}${cell(D.filter((x) => x.stop_name === s).map((x) => x.delay))}</tr>`;
    });
    $("heat").innerHTML = h + "</tbody>";
  }

  function renderScatter(D) {
    const mk = (xKey, id, xTitle, rId) => {
      const r = pearson(D.map((d) => d[xKey]), D.map((d) => d.delay));
      $(rId).textContent = Number.isFinite(r) ? `(r = ${r.toFixed(2)})` : "";
      draw(id, {
        type: "scatter",
        data: { datasets: ROUTES.map((rt) => ({ label: "Route " + rt, data: D.filter((d) => d.route_id === rt).map((d) => ({ x: d[xKey], y: d.delay, id: d.ping_id, bus: d.bus_id, stop: d.stop_name })), backgroundColor: routeColor(rt), borderColor: css("--surface"), borderWidth: 2, pointRadius: 6, pointHoverRadius: 8, pointHitRadius: 10 })) },
        options: {
          scales: { x: { title: { display: true, text: xTitle }, grid: { color: css("--grid") } }, y: { beginAtZero: true, title: { display: true, text: "Delay (min)" }, grid: { color: css("--grid") } } },
          plugins: { legend: { display: true, position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: (c) => ` ${c.raw.id} · ${c.raw.bus} · ${c.raw.stop}: ${c.raw.x} → ${c.raw.y.toFixed(1)} min` } } },
        },
      });
    };
    mk("passenger_count", "cScPass", "Passengers on board", "rPass");
    mk("speed_kmh", "cScSpeed", "Speed (km/h)", "rSpeed");
  }

  function renderNewFields(D) {
    const grp = (key, keys) => keys.filter((k) => D.some((x) => x[key] === k));
    const sc = grp("speed_category", SPEED_CATS);
    const scOpts = barOpts({ yTitle: "Minutes late", suffix: " min" });
    scOpts.plugins.tooltip.callbacks.label = (c) => ` ${c.formattedValue} min · n = ${D.filter((x) => x.speed_category === sc[c.dataIndex]).length} pings`;
    draw("cSpeedCat", { type: "bar", data: { labels: sc.map((k) => `${k}, n = ${D.filter((x) => x.speed_category === k).length}`), datasets: [barDs(sc.map((k) => mean(D.filter((x) => x.speed_category === k).map((x) => x.delay))), css("--accent"))] }, options: scOpts });
    const hrs = [8, 9].filter((h) => D.some((x) => x.schedule_hour === h));
    draw("cHour", { type: "bar", data: { labels: hrs.map((h) => `${h}:00–${h}:59 AM, n = ${D.filter((x) => x.schedule_hour === h).length}`), datasets: [barDs(hrs.map((h) => mean(D.filter((x) => x.schedule_hour === h).map((x) => x.delay))), css("--accent"))] }, options: barOpts({ yTitle: "Minutes late", suffix: " min" }) });
    const st = STATUS;
    draw("cStatus", { type: "bar", data: { labels: st, datasets: [barDs(st.map((k) => D.filter((x) => x.delay_status === k).length), [css("--good"), css("--warning"), css("--critical")])] }, options: barOpts({ yTitle: "Pings", d: 0 }) });
  }

  function renderTSP(D) {
    const yes = D.filter((d) => d.tsp_requested === 1), no = D.filter((d) => d.tsp_requested === 0);
    draw("cTsp", { type: "bar", data: { labels: [`TSP = 1 (Yes), n = ${yes.length}`, `TSP = 0 (No), n = ${no.length}`], datasets: [barDs([mean(yes.map((d) => d.delay)), mean(no.map((d) => d.delay))], [css("--s1"), css("--neutral")])] }, options: barOpts({ yTitle: "Minutes late", suffix: " min" }) });
    const stops = STOPS.filter((s) => D.some((x) => x.stop_name === s));
    draw("cTspStop", { type: "bar", data: { labels: stops.map(SL), datasets: [barDs(stops.map((s) => D.filter((x) => x.stop_name === s && x.tsp_requested === 1).length), css("--s1"))] }, options: barOpts({ horiz: true, d: 0, yTitle: "TSP requests" }) });
  }

  function renderRisk(D) {
    const buses = uniq(D.map((r) => r.bus_id)).sort();
    const info = buses.map((b) => D.find((r) => r.bus_id === b));
    const labels = info.map((r) => `${r.bus_id} ${r.breakdown_risk === "High" ? "⚠" : "✔"}`);
    const tempOpts = barOpts({ yTitle: "°C", d: 0, yMin: 80, yMax: 110 });
    tempOpts.plugins.refLine = { y: 100, label: "100 °C" };
    tempOpts.plugins.tooltip.callbacks.label = (c) => ` ${c.formattedValue} °C · ${info[c.dataIndex].breakdown_risk} risk`;
    draw("cTemp", { type: "bar", data: { labels, datasets: [barDs(info.map((r) => r.engine_temp_c), info.map((r) => riskColor(r.breakdown_risk)))] }, options: tempOpts });
    const co2Opts = barOpts({ yTitle: "g/km", d: 0 });
    co2Opts.plugins.tooltip.callbacks.label = (c) => ` ${c.formattedValue} g/km · ${info[c.dataIndex].breakdown_risk} risk`;
    draw("cCo2", { type: "bar", data: { labels, datasets: [barDs(info.map((r) => r.co2_g_km), info.map((r) => riskColor(r.breakdown_risk)))] }, options: co2Opts });

    const grp = (k) => info.filter((r) => r.breakdown_risk === k);
    const dl = (k) => mean(D.filter((r) => r.breakdown_risk === k).map((r) => r.delay));
    const tile = (title, f, unit, d = 0) => `<div class="kpi"><div class="label">${title}</div><div class="value" style="font-size:1.3rem"><span class="pill high">⚠ High</span> ${fmt(f("High"), d)} ${unit}</div><div class="value" style="font-size:1.3rem"><span class="pill low">✔ Low</span> ${fmt(f("Low"), d)} ${unit}</div></div>`;
    $("riskTiles").innerHTML =
      tile("Mean engine temperature (per bus)", (k) => mean(grp(k).map((r) => r.engine_temp_c)), "°C", 1) +
      tile("Mean CO₂ (per bus)", (k) => mean(grp(k).map((r) => r.co2_g_km)), "g/km") +
      tile("Mean delay (per ping)", dl, "min", 1);
  }

  // ---------- table ----------
  const COLS = [
    ["ping_id", "Ping"], ["bus_id", "Bus"], ["route_id", "Route"], ["stop_name", "Stop"],
    ["scheduled_time", "Scheduled"], ["actual_time", "Actual"], ["delay", "delay_min", 2],
    ["passenger_count", "Passengers", 0], ["speed_kmh", "Speed (km/h)", 1], ["tsp_requested", "TSP"],
    ["engine_temp_c", "Engine °C", 0], ["co2_g_km", "CO₂ g/km", 0], ["breakdown_risk", "Risk"],
    ["speed_category", "Speed_category"], ["schedule_hour", "Schedule-Hour"], ["delay_status", "Delay_status"],
  ];
  let sortKey = "ping_id", sortDesc = false;
  function renderTable(D) {
    const q = $("fSearch").value.trim().toLowerCase();
    let rows = D.filter((r) => !q || [r.ping_id, r.bus_id, r.stop_name, AKL[r.stop_name], r.route_id, r.speed_category, r.delay_status].join(" ").toLowerCase().includes(q));
    rows = rows.slice().sort((a, b) => { const x = a[sortKey], y = b[sortKey]; const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y)); return sortDesc ? -c : c; });
    const head = `<thead><tr>${COLS.map(([k, l, d]) => `<th data-k="${k}" class="${d != null ? "num " : ""}${k === sortKey ? "sorted" + (sortDesc ? " desc" : "") : ""}">${l}</th>`).join("")}</tr></thead>`;
    const body = rows.map((r) => `<tr>${COLS.map(([k, , d]) => {
      if (k === "tsp_requested") return `<td>${r[k] ? '<span class="pill tsp">Yes</span>' : '<span class="pill no">No</span>'}</td>`;
      if (k === "breakdown_risk") return `<td>${r[k] === "High" ? '<span class="pill high">⚠ High</span>' : '<span class="pill low">✔ Low</span>'}</td>`;
      if (d != null) return `<td class="num">${Number(r[k]).toFixed(d)}</td>`;
      if (k === "stop_name") return `<td>${esc(SL(r[k]))}</td>`;
      return `<td>${esc(r[k])}</td>`;
    }).join("")}</tr>`).join("");
    $("dataTable").innerHTML = head + `<tbody>${body || `<tr><td colspan="${COLS.length}">No rows match.</td></tr>`}</tbody>`;
    $("tStatus").textContent = `${rows.length} of ${ALL.length} rows shown`;
    $("dataTable").querySelectorAll("th").forEach((th) => th.addEventListener("click", () => {
      const k = th.dataset.k; if (k === sortKey) sortDesc = !sortDesc; else { sortKey = k; sortDesc = false; }
      renderTable(getFiltered());
    }));
  }

  // ---------- findings (always on the full dataset) ----------
  function renderFindings() {
    const D = ALL, m = (f) => mean(f.map((r) => r.delay));
    const byRoute = ROUTES.map((r) => ({ r, d: m(D.filter((x) => x.route_id === r)), s: mean(D.filter((x) => x.route_id === r).map((x) => x.speed_kmh)) })).sort((a, b) => b.d - a.d);
    const byStop = STOPS.map((s) => ({ s, d: m(D.filter((x) => x.stop_name === s)) })).sort((a, b) => b.d - a.d);
    const rP = pearson(D.map((r) => r.passenger_count), D.map((r) => r.delay));
    const rS = pearson(D.map((r) => r.speed_kmh), D.map((r) => r.delay));
    const per = uniq(D.map((r) => r.bus_id)).map((b) => D.find((r) => r.bus_id === b));
    const hi = per.filter((r) => r.breakdown_risk === "High"), lo = per.filter((r) => r.breakdown_risk === "Low");
    const items = [
      `On average, buses are <strong>${fmt(m(D))} minutes late</strong>. Only ${D.filter((r) => r.delay <= 2).length} of ${D.length} pings are on time (2 min or less).`,
      `<strong>Route ${byRoute[0].r}</strong> is the worst (${fmt(byRoute[0].d)} min late, ${fmt(byRoute[0].s)} km/h). Route ${byRoute[2].r} is the best (${fmt(byRoute[2].d)} min, ${fmt(byRoute[2].s)} km/h).`,
      `The hotspots are <strong>${byStop[0].s}</strong> (${fmt(byStop[0].d)} min) and <strong>${byStop[1].s}</strong> (${fmt(byStop[1].d)} min). Delay builds up as buses move through the city centre; ${byStop[byStop.length - 1].s} (the first stop) has the least.`,
      `Delay rises with passengers (r = ${rP.toFixed(2)}) and falls with speed (r = ${rS.toFixed(2)}). Both are very strong links, but they show association, not cause.`,
      `Pings with a TSP request average ${fmt(m(D.filter((r) => r.tsp_requested)))} min late, versus ${fmt(m(D.filter((r) => !r.tsp_requested)))} min without. Late buses ask for priority, so TSP should target College Green and Dawson Street.`,
      `High-risk buses run hotter (${fmt(mean(hi.map((r) => r.engine_temp_c)))} °C vs ${fmt(mean(lo.map((r) => r.engine_temp_c)))} °C) and emit more CO₂ (${fmt(mean(hi.map((r) => r.co2_g_km)), 0)} vs ${fmt(mean(lo.map((r) => r.co2_g_km)), 0)} g/km). Engine temperature could be an early warning for maintenance.`,
      `Limits: only 50 pings, one morning, and risk values are fixed per bus. A real study needs more days, weather, and traffic-signal data.`,
    ];
    $("findingsList").innerHTML = items.map((t) => `<li>${t}</li>`).join("");
  }

  // ---------- Part B comparison ----------
  function renderScenario() {
    const D = ALL, r15 = D.filter((r) => r.route_id === "15"), hi = D.filter((r) => r.breakdown_risk === "High");
    const perHi = uniq(hi.map((r) => r.bus_id)).map((b) => hi.find((r) => r.bus_id === b));
    const rows = [
      ["Delay (min)", 7, mean(D.map((r) => r.delay)), mean(r15.map((r) => r.delay)), 1],
      ["Passengers", 70, mean(D.map((r) => r.passenger_count)), mean(r15.map((r) => r.passenger_count)), 0],
      ["Speed (km/h)", 8, mean(D.map((r) => r.speed_kmh)), mean(r15.map((r) => r.speed_kmh)), 1],
      ["Engine temp (°C)", 103, mean(D.map((r) => r.engine_temp_c)), mean(perHi.map((r) => r.engine_temp_c)), 1],
    ];
    $("compareTable").innerHTML = `<thead><tr><th>Measure</th><th class="num">Auckland sample</th><th class="num">Dublin mean (all)</th><th class="num">Dublin Route 15 *</th></tr></thead><tbody>` +
      rows.map(([k, a, b, c, d]) => `<tr><td>${k}</td><td class="num"><strong>${a}</strong></td><td class="num">${fmt(b, d)}</td><td class="num">${fmt(c, d)}</td></tr>`).join("") +
      `</tbody>`;
    const lp = linreg(D.map((r) => r.passenger_count), D.map((r) => r.delay));
    const ls = linreg(D.map((r) => r.speed_kmh), D.map((r) => r.delay));
    $("predictText").innerHTML = `* For engine temperature, the last column is the Dublin <em>high-risk</em> bus mean. The scenario bus looks like a Route 15 bus at a hotspot stop.<br>
      <strong>Quick check with the Dublin data:</strong> a simple linear regression (Week 6) gives delay ≈ ${lp.a.toFixed(2)} + ${lp.b.toFixed(3)} × passengers, so 70 passengers → <strong>${(lp.a + lp.b * 70).toFixed(1)} min</strong>; and delay ≈ ${ls.a.toFixed(2)} ${ls.b < 0 ? "−" : "+"} ${Math.abs(ls.b).toFixed(3)} × speed, so 8 km/h → <strong>${(ls.a + ls.b * 8).toFixed(1)} min</strong>. The sample delay of 7 min is realistic. (Teaching example only: Dublin is not Auckland.)`;
  }

  // ---------- wiring ----------
  function renderAll() {
    const D = getFiltered();
    $("fStatus").textContent = `${D.length} of ${ALL.length} pings selected`;
    renderKPIs(D);
    if (!D.length) { Object.values(charts).forEach((c) => c.destroy()); Object.keys(charts).forEach((k) => delete charts[k]); renderTable(D); return; }
    renderDelay(D); renderNewFields(D); renderScatter(D); renderTSP(D); renderRisk(D); renderTable(D);
  }
  ["fRoute", "fStop", "fRisk", "fTsp"].forEach((id) => $(id).addEventListener("change", renderAll));
  $("fSearch").addEventListener("input", () => renderTable(getFiltered()));
  $("fNames").addEventListener("change", () => { useAkl = $("fNames").value === "akl"; renderAll(); });
  $("fReset").addEventListener("click", () => { ["fRoute", "fStop", "fRisk", "fTsp", "fSearch"].forEach((id) => ($(id).value = "")); renderAll(); });
  if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { setDefaults(); renderAll(); });

  const allNotes = () => document.querySelectorAll("details.info");
  $("notesShow").addEventListener("click", () => allNotes().forEach((d) => (d.open = true)));
  $("notesHide").addEventListener("click", () => allNotes().forEach((d) => (d.open = false)));

  setDefaults();
  renderAll();
  renderFindings();
  renderScenario();
})();
