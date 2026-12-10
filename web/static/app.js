"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const form = $("#form");
let calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let mouse = {x: 0, y: 0};

/* ---------- Predictor ---------- */
const EXAMPLES = {
  phaethon: {e:0.89, a:1.271, i:22.3, om:265.2, w:322.2, ma:100, h:14.3, moid:0.0194},
  ceres: {e:0.076, a:2.769, i:10.6, om:80.3, w:73.6, ma:77, h:3.4, moid:1.595}
};
async function ask(values) {
  const reply = await fetch("/predict", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(values)});
  const data = await reply.json();
  if (!reply.ok) throw new Error(data.error);
  return data;
}
const formValues = () => Object.fromEntries(new FormData(form));
let last = null;

function card(title, r, active) {
  return `<div class="result ${r.pha ? "danger" : "safe"}" style="flex:1;min-width:220px;${active ? "" : "opacity:.85"}">
    <small>${title}${active ? " (selected)" : ""}</small>
    <h3>${r.pha ? "⚠ Potentially Hazardous" : "✓ Not Potentially Hazardous"}</h3>
    <p>Model score: ${r.score.toFixed(3)}</p><div class="meter"><i style="width:${r.score * 100}%"></i></div></div>`;
}
function showResult() {
  const on = $("#leak").checked;
  $("#leak-state").textContent = on ? "H and MOID ON" : "H and MOID OFF";
  if (!last) return;
  const family = $("#family").value;
  const withIt = last[family + "_with_h_moid"], without = last[family + "_without_h_moid"];
  $("#result").innerHTML = card(on ? "With H and MOID" : "Without H and MOID", on ? withIt : without, false);
  $("#compare").innerHTML = card("With H and MOID", withIt, on) + card("Without H and MOID", without, !on);
  $("#why").hidden = false;
  $("#why").textContent = (withIt.pha === without.pha ? "Both models agree here. " : "The two models disagree. ")
    + "H and MOID define the PHA label, so the model that sees them is mostly relearning the rule. "
    + "The other must guess from the orbit alone, and on test data only about 15% of its PHA flags were correct. "
    + "The score is not a probability of impact.";
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector("[type=submit]");
  $("#error").textContent = ""; button.disabled = true;
  $("#radar").classList.add("scanning"); $("#result").innerHTML = "<p>Scanning…</p>";
  try {
    const [data] = await Promise.all([ask(formValues()), new Promise(r => setTimeout(r, calm ? 0 : 1200))]);
    last = data.results; showResult();
  } catch (error) {
    last = null; $("#result").innerHTML = "<p>No result.</p>"; $("#compare").innerHTML = ""; $("#why").hidden = true;
    $("#error").textContent = error.message || "Cannot reach the server. Is app.py running?";
  }
  button.disabled = false; $("#radar").classList.remove("scanning");
});
function clearResult() { last = null; $("#result").innerHTML = "<p>Waiting for a scan.</p>"; $("#compare").innerHTML = ""; $("#why").hidden = true; }
$("#leak").addEventListener("change", showResult);
$("#family").addEventListener("change", showResult);

/* ---------- Sliders and inputs stay in step ---------- */
function syncSliders() {
  for (const key of ["e","a","i"]) {
    const value = parseFloat(form.elements[key].value) || 0;
    $("#s-" + key).value = value; $("#o-" + key).textContent = value;
  }
  const {e, a} = orbitValues(), q = a * (1 - e);
  $("#calc").textContent = `Closest to Sun q = ${q.toFixed(3)} AU · period = ${(a ** 1.5).toFixed(2)} years · near-Earth object: ${q < 1.3 ? "yes" : "no"}`;
}
function orbitValues() {
  const read = (k, low, high) => Math.min(high, Math.max(low, parseFloat(form.elements[k].value) || low));
  return {e: read("e", 0, 0.999), a: read("a", 0.1, 1000), i: read("i", 0, 180)};
}
function load(name) { for (const [k, v] of Object.entries(EXAMPLES[name])) form.elements[k].value = v; clearResult(); syncSliders(); draw(); }
$("#example").addEventListener("change", e => load(e.target.value));
$$("input[type=range]").forEach(s => s.addEventListener("input", () => { form.elements[s.dataset.key].value = s.value; clearResult(); syncSliders(); draw(); }));
form.addEventListener("input", e => { if (e.target.type === "number") { clearResult(); syncSliders(); draw(); } });

/* ---------- Canvas helpers ---------- */
function fit(canvas) {
  const ratio = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = w * ratio; canvas.height = h * ratio; }
  const c = canvas.getContext("2d"); c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, w, h);
  return [c, w, h];
}
function dot(c, x, y, r, colour) { c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
const seeded = n => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };

/* ---------- Stars with parallax ---------- */
function drawStars(t) {
  const [c, w, h] = fit($("#stars"));
  for (let k = 0; k < 220; k++) {
    const depth = 1 + (k % 3);
    const x = (seeded(k) * w + mouse.x * depth * 8 + w) % w;
    const y = ((seeded(k + 500) * h - scrollY * depth * 0.08 + t * depth * 0.002) % h + h) % h;
    c.globalAlpha = 0.35 + 0.2 * depth; dot(c, x, y, depth * 0.5, "#fff");
  }
  c.globalAlpha = 1;
}
/* ---------- Hero: rotating globe and asteroids ---------- */
const LAND = [[40,-100,28],[-12,-60,22],[8,20,28],[50,15,16],[45,90,36],[-25,135,18],[72,-40,10]];
function drawHero(t) {
  const [c, w, h] = fit($("#hero"));
  const R = Math.min(w, h) * (w < 760 ? 0.2 : 0.3), cx = w * (w < 760 ? 0.5 : 0.72), cy = h * (w < 760 ? 0.74 : 0.55);
  const glow = c.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.35);
  glow.addColorStop(0, "#3aa8ff88"); glow.addColorStop(1, "#3aa8ff00"); dot(c, cx, cy, R * 1.35, glow);
  const sea = c.createRadialGradient(cx - R * .4, cy - R * .4, R * .1, cx, cy, R);
  sea.addColorStop(0, "#3d8be0"); sea.addColorStop(1, "#0a2257"); dot(c, cx, cy, R, sea);
  const spin = t * 0.00012;
  LAND.forEach(([lat, lon, size], n) => {          // stylised land made of dots
    for (let k = 0; k < size * 5; k++) {
      const r = Math.sqrt(seeded(n * 999 + k)) * size, ang = seeded(n * 77 + k * 3) * 6.283;
      const la = (lat + r * Math.sin(ang) * 0.7) * Math.PI / 180, lo = (lon + r * Math.cos(ang)) * Math.PI / 180 + spin;
      const depth = Math.cos(la) * Math.cos(lo);
      if (depth > 0) { c.globalAlpha = 0.25 + 0.65 * depth; dot(c, cx + R * Math.cos(la) * Math.sin(lo), cy - R * Math.sin(la), R * 0.022, "#6fe0a8"); }
    }
  });
  c.globalAlpha = 1;
  for (let k = 0; k < 14; k++) {                    // drifting asteroids
    const size = 4 + seeded(k) * 12;
    const x = ((seeded(k + 20) * w + t * (0.008 + seeded(k + 40) * 0.025)) % (w + 60)) - 30;
    const y = seeded(k + 60) * h + Math.sin(t * 0.0006 + k) * 12;
    c.save(); c.translate(x, y); c.rotate(t * 0.0003 * (k % 2 ? 1 : -1) + k); c.beginPath();
    for (let p = 0; p < 9; p++) { const rr = size * (0.7 + seeded(k * 10 + p) * 0.5); c.lineTo(rr * Math.cos(p * .698), rr * Math.sin(p * .698)); }
    c.closePath(); c.fillStyle = "#77706b"; c.fill(); dot(c, size * .2, -size * .1, size * .2, "#55504d"); c.restore();
  }
}
/* ---------- Orbit Lab: simple 3D projection ---------- */
let turn = 0.5, drag = null, clock = 0;
function drawOrbit() {
  const [c, w, h] = fit($("#orbit"));
  const {e, a, i} = orbitValues(), inc = i * Math.PI / 180;
  const scale = Math.min(w, h * 1.5) * 0.44 / Math.max(a * (1 + e), 1.2), tilt = 1.05;
  const project = (x, y, z) => {                    // turn, then look down at an angle
    const X = x * Math.cos(turn) - y * Math.sin(turn), Y = x * Math.sin(turn) + y * Math.cos(turn);
    return [w / 2 + X * scale, h / 2 + (Y * Math.cos(tilt) - z * Math.sin(tilt)) * scale];
  };
  const asteroid = E => { const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E); return project(x, y * Math.cos(inc), y * Math.sin(inc)); };
  const earth = E => project(Math.cos(E), Math.sin(E), 0);
  for (const [path, colour] of [[earth, "#3aa8ff"], [asteroid, "#ffb454"]]) {
    c.strokeStyle = colour; c.lineWidth = 2; c.beginPath();
    for (let k = 0; k <= 200; k++) c.lineTo(...path(k / 200 * 2 * Math.PI));
    c.stroke();
  }
  const sun = project(0, 0, 0);
  c.shadowColor = "#ffd93d"; c.shadowBlur = 25; dot(c, ...sun, 9, "#ffd93d"); c.shadowBlur = 0;
  const M = clock * 0.0008 / Math.pow(a, 1.5);      // Kepler: faster near the Sun
  let E = M % (2 * Math.PI); if (e > 0.8) E = Math.PI;
  for (let k = 0; k < 15; k++) E -= (E - e * Math.sin(E) - M % (2 * Math.PI)) / (1 - e * Math.cos(E));
  dot(c, ...earth(clock * 0.0008), 6, "#3aa8ff"); dot(c, ...asteroid(E), 5, "#ffb454");
  c.fillStyle = "#c6d0f0"; c.font = "12px sans-serif"; c.fillText("Sizes of bodies are not to scale", 12, h - 12);
}
const orbit = $("#orbit");
orbit.addEventListener("pointerdown", e => { drag = e.clientX; orbit.setPointerCapture(e.pointerId); });
orbit.addEventListener("pointermove", e => { if (drag !== null) { turn += (e.clientX - drag) * 0.01; drag = e.clientX; draw(); } });
orbit.addEventListener("pointerup", () => drag = null);

function draw() { const t = calm ? 0 : clock; drawStars(t); drawHero(t); drawOrbit(); }
let before = 0;
function frame(now) { if (!calm) { clock += Math.min(now - before, 50); draw(); } before = now; requestAnimationFrame(frame); }
addEventListener("pointermove", e => mouse = {x: e.clientX / innerWidth - .5, y: e.clientY / innerHeight - .5});
addEventListener("resize", draw);
addEventListener("scroll", () => { if (calm) draw(); });

/* ---------- Model Arena ---------- */
const ARENA = [["Tree without H, MOID",346,67,1848],["Forest without H, MOID",392,21,2172],["Tree with H, MOID",411,2,41],["Forest with H, MOID",413,0,27]];
const NOTES = {found:["Higher is better (out of 413).",1], missed:["Lower is better.",2], alarms:["Lower is better.",3]};
$("#bars").innerHTML = ARENA.map(r => `<div class="bar"><span>${r[0]}</span><div class="track"><div class="fill"></div></div><b></b></div>`).join("");
function arena(metric) {
  const [note, col] = NOTES[metric], max = Math.max(...ARENA.map(r => r[col]));
  $("#metric-note").textContent = note;
  $$(".bar").forEach((bar, n) => { bar.querySelector(".fill").style.width = ARENA[n][col] / max * 100 + "%"; bar.querySelector("b").textContent = ARENA[n][col].toLocaleString("en-US"); });
  $$(".tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.metric === metric));
}
$$(".tabs button").forEach(b => b.addEventListener("click", () => arena(b.dataset.metric)));

/* ---------- Be the Scanner (simulated asteroids) ---------- */
let rock, answered = false, right = 0, total = 0;
const between = (low, high) => +(low + Math.random() * (high - low)).toFixed(3);
function newRock() {
  const near = Math.random() < 0.5;
  const a = between(near ? 1 : 2.2, near ? 2.2 : 3.2), e = near ? between(Math.max(0.1, 1 - 1.05 / a), 0.7) : between(0.02, 0.25);
  rock = {e, a, i: between(0, 30), om: between(0, 360), w: between(0, 360), ma: between(0, 360),
          h: near ? between(16, 25) : between(12, 19), moid: near ? between(0.001, 0.12) : between(0.8, 2)};
  $("#rock-info").textContent = `Simulated asteroid: H = ${rock.h}, MOID = ${rock.moid} AU, e = ${rock.e}, a = ${rock.a} AU`;
  $("#verdict").textContent = ""; answered = false;
}
$$("[data-guess]").forEach(button => button.addEventListener("click", async () => {
  if (answered) return; answered = true;
  try {
    const model = (await ask(rock)).results.random_forest_with_h_moid;
    const good = model.pha === Number(button.dataset.guess); total++; right += good;
    $("#verdict").textContent = `${good ? "You matched the model!" : "The model disagrees."} It says ${model.pha ? "PHA" : "Not PHA"} (score ${model.score.toFixed(3)}).`;
    $("#score").textContent = `${right} / ${total}`;
  } catch (error) { answered = false; $("#verdict").textContent = error.message; }
}));
$("#next").addEventListener("click", newRock);

/* ---------- Motion button and scroll reveal ---------- */
function setCalm(value) {
  calm = value; document.body.classList.toggle("calm", calm);
  $("#motion").setAttribute("aria-pressed", calm); $("#motion").textContent = calm ? "Turn animations on" : "Reduce animations";
  if (calm) $$("section").forEach(s => s.classList.remove("hidden"));
  draw();
}
$("#motion").addEventListener("click", () => setCalm(!calm));
const watcher = new IntersectionObserver(items => items.forEach(item => {
  if (!item.isIntersecting) return;
  item.target.classList.remove("hidden"); watcher.unobserve(item.target);
  if (item.target.id === "arena") arena("found");
}), {threshold: 0.1});
$$("section").forEach(s => { if (!calm) s.classList.add("hidden"); watcher.observe(s); });

load("phaethon"); newRock(); setCalm(calm); requestAnimationFrame(frame);
