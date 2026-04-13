//colors setup
const CAT_COLORS = {
    "Food":         "#f4917e",
    "Activity":     "#7ec8e3",
    "Clothing":     "#f7d48a",
    "Places to go": "#85d9b0",
    "Other":        "#c49ee0",
    "Study Spots":  "#f4a4c8"
};

const INF_COLORS = {
    "Social Pressure":  "#f4917e",
    "Other":            "#c49ee0",
    "Recommendations":  "#f7d48a",
    "Environment":      "#7ec8e3",
    "Friends/Family":   "#85d9b0",
    "No Influence":     "#f4a4c8"
};

const satColor = d3.scaleSequential()
    .domain([1, 5])
    .interpolator(d3.interpolateRgbBasis(["#e08090","#e8a870","#e8d870","#80c890","#60d8b8"]));

const LEVEL_LABELS = [
    "Showing: Decision Categories",
    "Showing: External Influences",
    "Showing: Time Taken to Decide",
    "Showing: Time Pressure",
    "Showing: Confidence Level",
    "Showing: Result Satisfaction"
];


function avg(arr) {
    return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
}

function timeBin(t) {
    t = +t;
    if (isNaN(t))  return "Unknown";
    if (t <= 5)    return "0-5 min";
    if (t <= 10)   return "5-10 min";
    if (t <= 15)   return "10-15 min";
    if (t <= 30)   return "15-30 min";
    if (t <= 60)   return "30-60 min";
    return "60+ min";
}

function pressureBin(t) {
    t = +t;
    if (isNaN(t))  return "Unknown";
    if (t === 0)   return "Immediate";
    if (t <= 5)    return "0-5 min";
    if (t <= 10)   return "5-10 min";
    if (t <= 15)   return "10-15 min";
    if (t <= 30)   return "15-30 min";
    if (t <= 60)   return "30-60 min";
    return "60+ min";
}

function getOrCreate(map, key, initial) {
    if (!map[key]) map[key] = initial();
    return map[key];
}


function buildHierarchy(rows) {
    const root   = { name: "Decisions", children: [] };
    const catMap = {};

    rows.forEach(r => {
        const cat      = r["Category"] || "Other";
        const inf      = r["External Influences"] || "No Influence";
        const taken    = timeBin(r["Cleaned time taken"]);
        const pressure = pressureBin(r["Cleaned Time Pressure"]);
        const conf     = "Confidence " + (+r["Confidence"] || "?");
        const sat      = "Satisfaction " + (+r["Result Satisfaction"] || "?");
        const satVal   = +r["Result Satisfaction"];
        const confVal  = +r["Confidence"];

        const c  = getOrCreate(catMap, cat, () => ({ name: cat, rows: [], infMap: {} }));
        c.rows.push({ satVal, confVal });
        const i  = getOrCreate(c.infMap, inf, () => ({ name: inf, rows: [], takenMap: {} }));
        i.rows.push({ satVal, confVal });
        const tk = getOrCreate(i.takenMap, taken, () => ({ name: taken, rows: [], pressureMap: {} }));
        tk.rows.push({ satVal, confVal });
        const pr = getOrCreate(tk.pressureMap, pressure, () => ({ name: pressure, rows: [], confMap: {} }));
        pr.rows.push({ satVal, confVal });
        const cf = getOrCreate(pr.confMap, conf, () => ({ name: conf, rows: [], satMap: {} }));
        cf.rows.push({ satVal, confVal });
        const st = getOrCreate(cf.satMap, sat, () => ({ name: sat, rows: [] }));
        st.rows.push({ satVal, confVal });
    });

    for (const cat of Object.values(catMap)) {
        const catNode = { name: cat.name, count: cat.rows.length,
            avg_satisfaction: +avg(cat.rows.map(r => r.satVal)).toFixed(2), children: [] };
        for (const inf of Object.values(cat.infMap)) {
            const infNode = { name: inf.name, count: inf.rows.length,
                avg_satisfaction: +avg(inf.rows.map(r => r.satVal)).toFixed(2), children: [] };
            for (const tk of Object.values(inf.takenMap)) {
                const takenNode = { name: tk.name, count: tk.rows.length,
                    avg_satisfaction: +avg(tk.rows.map(r => r.satVal)).toFixed(2), children: [] };
                for (const pr of Object.values(tk.pressureMap)) {
                    const pressureNode = { name: pr.name, count: pr.rows.length,
                        avg_satisfaction: +avg(pr.rows.map(r => r.satVal)).toFixed(2), children: [] };
                    for (const cf of Object.values(pr.confMap)) {
                        const confNode = { name: cf.name, count: cf.rows.length,
                            avg_satisfaction: +avg(cf.rows.map(r => r.satVal)).toFixed(2), children: [] };
                        for (const st of Object.values(cf.satMap)) {
                            confNode.children.push({
                                name: st.name, value: st.rows.length,
                                avg_satisfaction: +avg(st.rows.map(r => r.satVal)).toFixed(2),
                                avg_confidence:   +avg(st.rows.map(r => r.confVal)).toFixed(2)
                            });
                        }
                        pressureNode.children.push(confNode);
                    }
                    takenNode.children.push(pressureNode);
                }
                infNode.children.push(takenNode);
            }
            catNode.children.push(infNode);
        }
        root.children.push(catNode);
    }
    return root;
}

// creating bubble chart
let DATA         = null;
let currentNode  = null;
let history      = [];
let currentLevel = 0;
let activeCategory = null;   // set when user drills into a category bubble
let activeInfLabel = null;   // set when user clicks an influence bar

const bubbleSvg = d3.select("#bubble-svg");
const tooltip   = d3.select("body").append("div").attr("class", "tooltip");

function draw(node, parentColor) {
    const el = document.getElementById("bubble-svg");
    const w  = el.clientWidth;
    const h  = el.clientHeight;

    bubbleSvg.selectAll("*").remove();
    document.getElementById("level-label").textContent = LEVEL_LABELS[currentLevel] || "";

    const children = (node.children || []).map(d => ({ ...d, _size: d.value || d.count || 1 }));
    const root = d3.hierarchy({ children })
        .sum(d => d._size || 1)
        .sort((a, b) => b.value - a.value);

    d3.pack().size([w - 10, h - 10]).padding(8)(root);
    const nodes = root.children || [];

    function getColor(d) {
        const n = d.data;
        if (currentLevel === 0) return CAT_COLORS[n.name] || "#bbb";
        if (currentLevel === 1) return INF_COLORS[n.name] || parentColor || "#c49ee0";
        if (currentLevel === 2 || currentLevel === 3) return parentColor || "#7ec8e3";
        if (currentLevel === 4) {
            const confNum = +(n.name.replace("Confidence ", "")) || 3;
            return d3.interpolateRgbBasis(["#f4917e","#f7d48a","#7ec8e3","#85d9b0","#c49ee0"])((confNum - 1) / 4);
        }
        return satColor(n.avg_satisfaction || 3);
    }

    const g = bubbleSvg.append("g").attr("transform", "translate(5,5)");
    const groups = g.selectAll("g").data(nodes).join("g")
        .attr("transform", d => `translate(${d.x},${d.y})`);

    groups.append("circle")
        .attr("r", 0)
        .attr("fill",         d => getColor(d))
        .attr("fill-opacity", 0.4)
        .attr("stroke",       d => getColor(d))
        .attr("stroke-width", 1.5)
        .style("cursor", "pointer")
        .on("click", (event, d) => {
            // FIX: clicking only drills down — bar chart filtering is separate (via bar clicks only)
            zoomInto(d.data);
        })
        .on("mousemove",  (event, d) => showTooltip(event, d.data))
        .on("mouseleave", () => tooltip.classed("visible", false))
        .transition().duration(500)
        .attr("r", d => d.r);

    groups.append("text")
        .attr("text-anchor", "middle")
        .attr("dy", d => d.r > 28 ? "-0.2em" : "0.35em")
        .style("font-size",      d => Math.min(d.r * 0.35, 14) + "px")
        .style("font-family",    "Georgia, serif")
        .style("fill",           "#3a3050")
        .style("pointer-events", "none")
        .style("opacity", 0)
        .text(d => d.r > 18 ? d.data.name : "")
        .transition().delay(300).duration(300)
        .style("opacity", 1);

    groups.append("text")
        .attr("text-anchor", "middle")
        .attr("dy", d => d.r > 28 ? "1.1em" : "1.5em")
        .style("font-size",      d => Math.min(d.r * 0.22, 10) + "px")
        .style("font-family",    "Georgia, serif")
        .style("fill",           "#666")
        .style("pointer-events", "none")
        .style("opacity", 0)
        .text(d => d.r > 28 ? (d.data.value || d.data.count) + " decisions" : "")
        .transition().delay(400).duration(300)
        .style("opacity", 1);
}

function zoomInto(node) {
    if (!node.children || node.children.length === 0) return;
    history.push({ node: currentNode, level: currentLevel });
    currentNode  = node;
    currentLevel++;

    let parentColor;
    if (currentLevel === 1) {
        parentColor = CAT_COLORS[node.name] || "#bbb";
  //drilling into a category updates both bar charts
        activeCategory = node.name;
        activeInfLabel = null;
        const filtered = window._rows.filter(r => r["Category"] === activeCategory);
        redrawBarCharts(filtered, activeCategory);
        showInteractionNotice(`Both charts now showing ${activeCategory} decisions only`);
    } else if (currentLevel === 2) {
        parentColor = INF_COLORS[node.name] || "#c49ee0";
    } else {
        parentColor = CAT_COLORS[history[0]?.node?.name] || "#c49ee0";
    }

    draw(currentNode, parentColor);
    updateBreadcrumb();
    document.getElementById("backBtn").classList.add("visible");
}

function zoomBack() {
    if (history.length === 0) return;
    const prev   = history.pop();
    currentNode  = prev.node;
    currentLevel = prev.level;

    if (currentLevel === 0) {
        activeCategory = null;
        activeInfLabel = null;
        resetBubbleChart();
        redrawBarCharts(window._rows, null);
    }

    draw(currentNode, history.length > 0 ? CAT_COLORS[history[0].node.name] : null);
    updateBreadcrumb();
    if (history.length === 0) document.getElementById("backBtn").classList.remove("visible");
}
window.zoomBack = zoomBack;

function updateBreadcrumb() {
    const parts = ["All Decisions", ...history.map(h => h.node.name)];
    if (currentNode !== DATA) parts.push(currentNode.name);
    document.getElementById("breadcrumb").textContent = parts.join(" › ");
}

function showTooltip(event, d) {
    const count = d.value || d.count || "—";
    const sat   = d.avg_satisfaction ? d.avg_satisfaction.toFixed(2) : "—";
    const conf  = d.avg_confidence   ? d.avg_confidence.toFixed(2)   : null;
    let html = `<strong>${d.name}</strong>`;
    html += `<div class="t-row"><span>Decisions</span><span class="t-val">${count}</span></div>`;
    if (sat !== "—") html += `<div class="t-row"><span>Avg Satisfaction</span><span class="t-val">${sat}/5</span></div>`;
    if (conf)        html += `<div class="t-row"><span>Avg Confidence</span><span class="t-val">${conf}/5</span></div>`;
    if (d.children)  html += `<div class="t-row" style="color:#9b7fd4;font-size:0.75rem;margin-top:4px;">Click to drill down →</div>`;
    tooltip.html(html)
        .style("left", (event.clientX + 14) + "px")
        .style("top",  (event.clientY - 20) + "px")
        .classed("visible", true);
}

// first stacked bar chart
let activeInfFilter  = null;
let activeTimeFilter = null;

const SAT_COLORS = {
    1: "#e08090",
    2: "#e8a870",
    3: "#e8d870",
    4: "#80c890",
    5: "#60d8b8"
};

function drawBarChart(rows, categoryLabel) {
    d3.select("#bar-svg").selectAll("*").remove();

    const el = document.getElementById("bar-svg");
    if (!el) return;
    const W = el.clientWidth || 400;
    const H = 320;
    const m = { top: 30, right: 90, bottom: 70, left: 45 };
    const w = W - m.left - m.right;
    const h = H - m.top  - m.bottom;

    const title = categoryLabel
        ? `Influence vs Satisfaction — ${categoryLabel} only`
        : "Influence vs Satisfaction — All Categories";
    document.getElementById("bar-chart-title").textContent = title;

    // count decisions at each satisfaction level per influence
    const groups = {};
    rows.forEach(r => {
        const inf = r["External Influences"] || "No Influence";
        const sat = +r["Result Satisfaction"];
        if (!groups[inf]) groups[inf] = { 1:0, 2:0, 3:0, 4:0, 5:0, total:0 };
        groups[inf][sat] = (groups[inf][sat] || 0) + 1;
        groups[inf].total++;
    });

    const satLevels = [1, 2, 3, 4, 5];

    // sort by avg satisfaction ascending
    const data = Object.entries(groups).map(([name, counts]) => {
        const total = counts.total;
        const avgSat = satLevels.reduce((s, v) => s + v * (counts[v] || 0), 0) / total;
        return { name, counts, total, avgSat: +avgSat.toFixed(2) };
    }).sort((a, b) => a.avgSat - b.avgSat);

    // stack the data
    const stackData = data.map(d => {
        const obj = { name: d.name, total: d.total, avgSat: d.avgSat };
        satLevels.forEach(s => obj[s] = d.counts[s] || 0);
        return obj;
    });

    const stack = d3.stack().keys(satLevels)(stackData);

    const svg = d3.select("#bar-svg").attr("viewBox", `0 0 ${W} ${H}`);
    const g   = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

    const x = d3.scaleBand().domain(data.map(d => d.name)).range([0, w]).padding(0.3);
    const y = d3.scaleLinear().domain([0, d3.max(data, d => d.total)]).range([h, 0]).nice();

    // gridlines
    g.append("g")
        .call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(""))
        .call(g => g.select(".domain").remove())
        .selectAll("line").attr("stroke", "#eee");

    // stacked bars
    stack.forEach(layer => {
        const satVal = +layer.key;
        g.selectAll(`.layer-${satVal}`)
            .data(layer)
            .join("rect")
            .attr("class", `layer-${satVal}`)
            .attr("x",      d => x(d.data.name))
            .attr("width",  x.bandwidth())
            .attr("y",      d => y(d[1]))
            .attr("height", d => Math.max(0, y(d[0]) - y(d[1])))
            .attr("fill",   SAT_COLORS[satVal])
            .attr("opacity", d => activeInfFilter && activeInfFilter !== d.data.name ? 0.1 : 0.85)
            .attr("stroke", "white")
            .attr("stroke-width", 0.5)
            .style("cursor", "pointer")
            .on("click", function(event, d) {
                if (activeInfFilter === d.data.name) {
                    // deselect: reset both
                    activeInfFilter = null;
                    activeInfLabel  = null;
                    resetBubbleChart();

                    const baseRows = activeCategory
                        ? window._rows.filter(r => r["Category"] === activeCategory)
                        : window._rows;
                    drawTimeChart(baseRows, activeCategory);
                    showInteractionNotice("Filter cleared");
                } else {
                    // clicking influence bar updates time chart
                    activeInfFilter = d.data.name;
                    activeInfLabel  = d.data.name;
                    filterBubbleByInfluence(d.data.name);
                    const filteredRows = (activeCategory
                        ? window._rows.filter(r => r["Category"] === activeCategory)
                        : window._rows
                    ).filter(r => (r["External Influences"] || "No Influence") === d.data.name);
                    drawTimeChart(filteredRows, activeCategory ? `${activeCategory} · ${d.data.name}` : d.data.name);
                    showInteractionNotice(`Time chart updated for "${d.data.name}" decisions`);
                }
                drawBarChart(rows, categoryLabel);
            })
            .on("mouseover", function(event, d) {
                showStackTooltip(event, d.data.name, satVal, d.data[satVal], d.data.total, d.data.avgSat);
            })
            .on("mousemove", function(event, d) {
                showStackTooltip(event, d.data.name, satVal, d.data[satVal], d.data.total, d.data.avgSat);
            })
            .on("mouseout",  () => smallTooltip.classed("visible", false));
    });

    // avg satisfaction label on top of each bar
    g.selectAll(".avg-label").data(data).join("text")
        .attr("x", d => x(d.name) + x.bandwidth() / 2)
        .attr("y", d => y(d.total) - 4)
        .attr("text-anchor", "middle")
        .style("font-size", "10px").style("font-family", "Georgia, serif")
        .style("fill", "#555").style("font-weight", "bold")
        .text(d => "avg " + d.avgSat);

    // click hint
    g.append("text").attr("x", w).attr("y", -12).attr("text-anchor", "end")
        .style("font-size", "9px").style("fill", "#aaa").style("font-family", "Georgia, serif")

    // x axis
    g.append("g").attr("transform", `translate(0,${h})`)
        .call(d3.axisBottom(x).tickSize(0))
        .call(g => g.select(".domain").attr("stroke", "#ccc"))
        .selectAll("text")
        .style("font-size", "10px").style("font-family", "Georgia, serif")
        .style("fill", "#555").attr("dy", "1.2em")
        .each(function(d) {
            const el = d3.select(this);
            const words = d.split("/");
            if (words.length > 1) {
                el.text(words[0]);
                el.append("tspan").attr("x", 0).attr("dy", "1.1em").text(words[1]);
            }
        });

    // y axis
    g.append("g").call(d3.axisLeft(y).ticks(5))
        .call(g => g.select(".domain").attr("stroke", "#ccc"))
        .selectAll("text")
        .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#555");

    // y axis label
    g.append("text").attr("transform", "rotate(-90)").attr("x", -h/2).attr("y", -32)
        .attr("text-anchor", "middle")
        .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#888")
        .text("Number of Decisions");

    // legend on the right
    const legendX = w + 10;
    satLevels.slice().reverse().forEach((s, i) => {
        g.append("rect")
            .attr("x", legendX).attr("y", i * 18)
            .attr("width", 12).attr("height", 12)
            .attr("fill", SAT_COLORS[s]).attr("rx", 2);
        g.append("text")
            .attr("x", legendX + 16).attr("y", i * 18 + 10)
            .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#555")
            .text("Sat " + s);
    });
}

// second stacked bar
function drawTimeChart(rows, categoryLabel) {
    d3.select("#time-svg").selectAll("*").remove();

    const el = document.getElementById("time-svg");
    if (!el) return;
    const W = el.clientWidth || 400;
    const H = 320;
    const m = { top: 30, right: 90, bottom: 50, left: 45 };
    const w = W - m.left - m.right;
    const h = H - m.top  - m.bottom;

    const title = categoryLabel
        ? `Time Taken vs Satisfaction — ${categoryLabel} only`
        : "Time Taken vs Satisfaction — All Categories";
    document.getElementById("time-chart-title").textContent = title;

    const BIN_ORDER = ["0-5 min","5-10 min","10-15 min","15-30 min","30-60 min","60+ min"];
    const groups = {};
    BIN_ORDER.forEach(b => groups[b] = { 1:0, 2:0, 3:0, 4:0, 5:0, total:0 });
    rows.forEach(r => {
        const bin = timeBin(r["Cleaned time taken"]);
        const sat = +r["Result Satisfaction"];
        if (groups[bin]) {
            groups[bin][sat] = (groups[bin][sat] || 0) + 1;
            groups[bin].total++;
        }
    });

    const satLevels = [1, 2, 3, 4, 5];

    const data = BIN_ORDER.filter(b => groups[b].total > 0).map(b => {
        const counts = groups[b];
        const avgSat = satLevels.reduce((s, v) => s + v * (counts[v] || 0), 0) / counts.total;
        return { name: b, counts, total: counts.total, avgSat: +avgSat.toFixed(2) };
    });

    const stackData = data.map(d => {
        const obj = { name: d.name, total: d.total, avgSat: d.avgSat };
        satLevels.forEach(s => obj[s] = d.counts[s] || 0);
        return obj;
    });

    const stack = d3.stack().keys(satLevels)(stackData);

    const svg = d3.select("#time-svg").attr("viewBox", `0 0 ${W} ${H}`);
    const g   = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

    const x = d3.scaleBand().domain(data.map(d => d.name)).range([0, w]).padding(0.3);
    const y = d3.scaleLinear().domain([0, d3.max(data, d => d.total)]).range([h, 0]).nice();

    // gridlines
    g.append("g")
        .call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(""))
        .call(g => g.select(".domain").remove())
        .selectAll("line").attr("stroke", "#eee");

    // stacked bars
    stack.forEach(layer => {
        const satVal = +layer.key;
        g.selectAll(`.layer-t-${satVal}`)
            .data(layer)
            .join("rect")
            .attr("class", `layer-t-${satVal}`)
            .attr("x",      d => x(d.data.name))
            .attr("width",  x.bandwidth())
            .attr("y",      d => y(d[1]))
            .attr("height", d => Math.max(0, y(d[0]) - y(d[1])))
            .attr("fill",   SAT_COLORS[satVal])
            .attr("opacity", d => activeTimeFilter && activeTimeFilter !== d.data.name ? 0.1 : 0.85)
            .attr("stroke", "white")
            .attr("stroke-width", 0.5)
            .style("cursor", "pointer")
            .on("click", function(event, d) {
                if (activeTimeFilter === d.data.name) {
                    activeTimeFilter = null;
                    resetBubbleChart();
                } else {
                    activeTimeFilter = d.data.name;
                    filterBubbleByTime(d.data.name);
                }
                drawTimeChart(rows, categoryLabel);
            })
            .on("mouseover", function(event, d) {
                showStackTooltip(event, d.data.name, satVal, d.data[satVal], d.data.total, d.data.avgSat);
            })
            .on("mousemove", function(event, d) {
                showStackTooltip(event, d.data.name, satVal, d.data[satVal], d.data.total, d.data.avgSat);
            })
            .on("mouseout",  () => smallTooltip.classed("visible", false));
    });

    // avg labels
    g.selectAll(".avg-label").data(data).join("text")
        .attr("x", d => x(d.name) + x.bandwidth() / 2)
        .attr("y", d => y(d.total) - 4)
        .attr("text-anchor", "middle")
        .style("font-size", "10px").style("font-family", "Georgia, serif")
        .style("fill", "#555").style("font-weight", "bold")
        .text(d => "avg " + d.avgSat);

    // n= labels
    g.selectAll(".n-label").data(data).join("text")
        .attr("x", d => x(d.name) + x.bandwidth() / 2)
        .attr("y", h + 28)
        .attr("text-anchor", "middle")
        .style("font-size", "9px").style("font-family", "Georgia, serif").style("fill", "#aaa")
        .text(d => `n=${d.total}`);

    // click hint
    g.append("text").attr("x", w).attr("y", -12).attr("text-anchor", "end")
        .style("font-size", "9px").style("fill", "#aaa").style("font-family", "Georgia, serif")

    // axes
    g.append("g").attr("transform", `translate(0,${h})`)
        .call(d3.axisBottom(x).tickSize(0))
        .call(g => g.select(".domain").attr("stroke", "#ccc"))
        .selectAll("text")
        .style("font-size", "10px").style("font-family", "Georgia, serif")
        .style("fill", "#555").attr("dy", "1.2em");

    g.append("g").call(d3.axisLeft(y).ticks(5))
        .call(g => g.select(".domain").attr("stroke", "#ccc"))
        .selectAll("text")
        .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#555");

    g.append("text").attr("transform", "rotate(-90)").attr("x", -h/2).attr("y", -32)
        .attr("text-anchor", "middle")
        .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#888")
        .text("Number of Decisions");

    // legend on the right
    const legendX = w + 10;
    [5,4,3,2,1].forEach((s, i) => {
        g.append("rect")
            .attr("x", legendX).attr("y", i * 18)
            .attr("width", 12).attr("height", 12)
            .attr("fill", SAT_COLORS[s]).attr("rx", 2);
        g.append("text")
            .attr("x", legendX + 16).attr("y", i * 18 + 10)
            .style("font-size", "10px").style("font-family", "Georgia, serif").style("fill", "#555")
            .text("Sat " + s);
    });
}

function redrawBarCharts(rows, categoryLabel) {
    activeInfFilter  = null;
    activeTimeFilter = null;
    drawBarChart(rows, categoryLabel);
    drawTimeChart(rows, categoryLabel);
}

function filterBubbleByInfluence(infName) {
    if (currentLevel !== 0) return;
    bubbleSvg.selectAll("g circle")
        .attr("fill-opacity", function(d) {
            if (!d || !d.data) return 0.4;
            const has = window._rows.some(r =>
                r["Category"] === d.data.name &&
                (r["External Influences"] || "No Influence") === infName
            );
            return has ? 0.75 : 0.08;
        })
        .attr("stroke-opacity", function(d) {
            if (!d || !d.data) return 1;
            const has = window._rows.some(r =>
                r["Category"] === d.data.name &&
                (r["External Influences"] || "No Influence") === infName
            );
            return has ? 1 : 0.15;
        });
}

function filterBubbleByTime(timeBinName) {
    if (currentLevel !== 0) return;
    bubbleSvg.selectAll("g circle")
        .attr("fill-opacity", function(d) {
            if (!d || !d.data) return 0.4;
            const has = window._rows.some(r =>
                r["Category"] === d.data.name &&
                timeBin(r["Cleaned time taken"]) === timeBinName
            );
            return has ? 0.75 : 0.08;
        })
        .attr("stroke-opacity", function(d) {
            if (!d || !d.data) return 1;
            const has = window._rows.some(r =>
                r["Category"] === d.data.name &&
                timeBin(r["Cleaned time taken"]) === timeBinName
            );
            return has ? 1 : 0.15;
        });
}

function resetBubbleChart() {
    bubbleSvg.selectAll("g circle")
        .attr("fill-opacity",   0.4)
        .attr("stroke-opacity", 1);
}

let noticeTimeout = null;
function showInteractionNotice(msg) {
    let notice = document.getElementById("interaction-notice");
    if (!notice) {
        notice = document.createElement("div");
        notice.id = "interaction-notice";
        document.body.appendChild(notice);
    }
    notice.textContent = msg;
    notice.classList.add("visible");
    if (noticeTimeout) clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(() => notice.classList.remove("visible"), 3000);
}

const smallTooltip = d3.select("body").append("div").attr("class", "tooltip");

function showStackTooltip(event, groupName, satVal, count, total, avgSat) {
    const pct = total > 0 ? Math.round(count / total * 100) : 0;
    smallTooltip.html(`
        <strong>${groupName}</strong>
        <div class="t-row"><span>Satisfaction ${satVal}</span><span class="t-val">${count} decisions</span></div>
        <div class="t-row"><span>Share</span><span class="t-val">${pct}% of group</span></div>
        <div class="t-row"><span>Group avg</span><span class="t-val">${avgSat}/5</span></div>
    `)
    .style("left", (event.clientX + 14) + "px")
    .style("top",  (event.clientY - 20) + "px")
    .classed("visible", true);
}

function showSmallTooltip(event, d) {
    smallTooltip.html(`
        <strong>${d.name}</strong>
        <div class="t-row"><span>Avg Satisfaction</span><span class="t-val">${d.avg}/5</span></div>
        <div class="t-row"><span>Decisions</span><span class="t-val">${d.count}</span></div>
    `)
    .style("left", (event.clientX + 14) + "px")
    .style("top",  (event.clientY - 20) + "px")
    .classed("visible", true);
}

window.addEventListener("resize", () => {
    if (!DATA) return;
    draw(currentNode, history.length > 0 ? CAT_COLORS[history[0].node.name] : null);
    redrawBarCharts(window._rows, activeCategory);
});

d3.csv("data/CPSC_582_Complete_dataset.csv").then(rows => {
    window._rows = rows;
    DATA         = buildHierarchy(rows);
    currentNode  = DATA;
    draw(currentNode, null);
    drawBarChart(rows, null);
    drawTimeChart(rows, null);
}).catch(err => {
    console.error("CSV load error:", err);
    document.getElementById("breadcrumb").textContent = "⚠ Could not load CSV";
});
