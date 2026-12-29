"use strict";

/* ---------- Grundlagen ---------- */

const PREFIX = "tagesjournal:day:";
const THEME_KEY = "tagesjournal:theme";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = 56; // Höhe einer Stunde in Pixeln
const DAY_MIN = 1440;
const GLASSES = 8;

const CATS = {
  arbeit: { name: "Arbeit", light: "#2f6fb0", dark: "#8fc1f0" },
  privat: { name: "Privat", light: "#b8517a", dark: "#f2a3c2" },
  gesundheit: { name: "Gesundheit", light: "#2d8a63", dark: "#83dcb2" },
  lernen: { name: "Lernen", light: "#8a6a12", dark: "#ecca6a" },
};

const MOODS = [
  ["Schlecht", "M12 27 Q19 19 26 27"],
  ["Mäßig", "M12 26 Q19 22 26 26"],
  ["Okay", "M12 25 H26"],
  ["Gut", "M12 23 Q19 29 26 23"],
  ["Super", "M11 22 Q19 34 27 22"],
];

const QUESTIONS = [
  "Was hat dich heute zum Lächeln gebracht?",
  "Was hast du heute gelernt?",
  "Worauf bist du heute stolz?",
  "Was würdest du morgen anders machen?",
  "Wer hat dir heute gutgetan?",
  "Was hat dich heute Kraft gekostet?",
  "Welcher Moment soll dir in Erinnerung bleiben?",
  "Was darf heute einfach liegen bleiben?",
  "Worauf freust du dich morgen?",
];

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "style") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = (n) => String(n).padStart(2, "0");
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => toKey(new Date());
const formatTime = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

// Mittags statt Mitternacht, damit die Zeitumstellung keinen Tag verschiebt.
function fromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(y, m - 1, d);
  return date;
}

function isDateKey(key) {
  return DATE_RE.test(key) && toKey(fromKey(key)) === key;
}

function shift(key, days) {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

function parseTime(text) {
  const match = /^(\d{2}):(\d{2})/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function weekNumber(key) {
  const d = fromKey(key);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); // Donnerstag dieser Woche
  const first = new Date(d.getFullYear(), 0, 4, 12);
  first.setDate(first.getDate() + 3 - ((first.getDay() + 6) % 7));
  return 1 + Math.round((d - first) / (7 * 864e5));
}

/* ---------- Daten ---------- */

// Bringt beliebige (auch eingelesene) Daten in die erwartete Form.
function normalize(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const str = (v) => (typeof v === "string" ? v : "");
  const count = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
  return {
    focus: [0, 1, 2].map((i) => {
      const f = (Array.isArray(r.focus) && r.focus[i]) || {};
      return { text: str(f.text), done: f.done === true };
    }),
    tasks: list(r.tasks)
      .filter((t) => str(t.text).trim())
      .map((t) => ({ id: str(t.id) || newId(), text: t.text, done: t.done === true })),
    events: list(r.events)
      .filter((e) => str(e.title).trim() && Number.isInteger(e.start) && Number.isInteger(e.end)
        && e.start >= 0 && e.end > e.start && e.end <= DAY_MIN)
      .map((e) => ({
        id: str(e.id) || newId(), title: e.title, start: e.start, end: e.end,
        cat: Object.hasOwn(CATS, e.cat) ? e.cat : "privat",
      })),
    mood: count(r.mood, 5),
    water: count(r.water, GLASSES),
    grateful: str(r.grateful),
    journal: str(r.journal),
  };
}

function isEmpty(day) {
  return !day.tasks.length && !day.events.length && !day.mood && !day.water
    && !day.grateful && !day.journal && day.focus.every((f) => !f.text);
}

function loadDay(key) {
  try {
    return normalize(JSON.parse(localStorage.getItem(PREFIX + key)));
  } catch {
    return normalize(null);
  }
}

function storeDay(key, day) {
  try {
    if (isEmpty(day)) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(day));
    $("saveState").textContent = "Gespeichert";
    return true;
  } catch {
    $("saveState").textContent = "Speichern hat nicht geklappt. Lade eine Sicherung herunter.";
    return false;
  }
}

function allKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(PREFIX) && isDateKey(k.slice(PREFIX.length))) keys.push(k.slice(PREFIX.length));
    }
  } catch { /* Speicher gesperrt: es gibt nichts zu lesen */ }
  return keys.sort();
}

let current = todayKey();
let day = loadDay(current);

function save() {
  storeDay(current, day);
  renderWeek();
}

// Ändert einen Tag, auch wenn er gerade nicht angezeigt wird.
function changeDay(key, change) {
  const target = key === current ? day : loadDay(key);
  change(target);
  storeDay(key, target);
  render();
}

function goTo(key) {
  if (!isDateKey(key)) return;
  current = key;
  day = loadDay(key);
  $("saveState").textContent = "";
  render();
}

/* ---------- Himmel ---------- */

function phaseAt(min) {
  if (min < 300 || min >= 1230) return "night";
  if (min < 480) return "dawn";
  if (min < 1020) return "day";
  return "dusk";
}

function renderSky() {
  const isToday = current === todayKey();
  const dark = document.documentElement.dataset.theme === "dark";
  $("sky").dataset.phase = isToday ? phaseAt(nowMinutes()) : dark ? "night" : "day";

  const date = fromKey(current);
  $("weekday").textContent = date.toLocaleDateString("de-DE", { weekday: "long" });
  $("fullDate").textContent =
    `${date.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })}, Woche ${weekNumber(current)}`;
  $("datePick").value = current;
  $("todayBtn").disabled = isToday;

  const box = $("arc");
  const w = box.clientWidth;
  const h = box.clientHeight;
  if (!w || !h) return;
  const mid = (h - 26) / 2 + 4;
  const amp = mid - 24;
  const left = 16;
  const x = (min) => left + (min / DAY_MIN) * (w - 2 * left);
  const y = (min) => mid + Math.cos((min / DAY_MIN) * 2 * Math.PI) * amp;
  const path = (from, to) => {
    const points = [];
    for (let m = from; m < to; m += 10) points.push(m);
    points.push(to);
    return "M" + points.map((m) => `${x(m).toFixed(1)} ${y(m).toFixed(1)}`).join("L");
  };

  const picture = svg("svg", { "aria-hidden": "true" },
    svg("line", { class: "horizon", x1: 0, x2: w, y1: mid, y2: mid }),
    svg("path", { class: "curve", d: path(0, DAY_MIN) }));

  const step = w < 560 ? 6 : 3;
  for (let hour = 0; hour <= 24; hour += step) {
    const label = svg("text", { x: x(hour * 60), y: h - 6 });
    label.textContent = hour;
    picture.append(label);
  }

  for (const e of day.events) {
    const cat = CATS[e.cat];
    const seg = svg("path", {
      class: "seg", d: path(e.start, e.end),
      style: `--seg-light:${cat.light};--seg-dark:${cat.dark}`,
    });
    const title = svg("title");
    title.textContent = `${formatTime(e.start)} ${e.title}`;
    seg.append(title);
    seg.addEventListener("click", () => openEvent(e));
    picture.append(seg);
  }

  if (isToday) {
    const now = nowMinutes();
    picture.append(
      svg("circle", { class: "halo", cx: x(now), cy: y(now), r: 21 }),
      svg("circle", { class: "sun", cx: x(now), cy: y(now), r: 12 }));
  }
  box.replaceChildren(picture);
}

/* ---------- Woche ---------- */

function renderWeek() {
  const monday = shift(current, -((fromKey(current).getDay() + 6) % 7));
  const today = todayKey();
  const focused = $("week").contains(document.activeElement);
  $("week").replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const key = shift(monday, i);
    const date = fromKey(key);
    const data = key === current ? day : loadDay(key);
    const items = [...data.tasks, ...data.focus.filter((f) => f.text.trim())];
    const done = items.filter((t) => t.done).length;
    const bar = el("i");
    bar.style.width = items.length ? `${(done / items.length) * 100}%` : "0";
    const label = date.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })
      + (items.length ? `, ${done} von ${items.length} erledigt` : "");
    const button = el("button", {
      type: "button", className: key === today ? "is-today" : "", "aria-label": label, onclick: () => goTo(key),
    },
    el("span", { className: "wd" }, date.toLocaleDateString("de-DE", { weekday: "short" })),
    el("span", { className: "num" }, String(date.getDate())),
    el("span", { className: items.length ? "prog" : "prog none" }, bar));
    if (key === current) button.setAttribute("aria-current", "date");
    return button;
  }));
  if (focused) $("week").querySelector("[aria-current]").focus();
}

/* ---------- Tagesplan ---------- */

// Verteilt Termine, die sich überschneiden, auf Spalten nebeneinander.
function layoutEvents(events) {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end);
  const placed = [];
  let group = [];
  let columns = [];
  let groupEnd = -1;
  const close = () => {
    for (const p of group) p.cols = columns.length;
    placed.push(...group);
    group = [];
    columns = [];
  };
  for (const event of sorted) {
    const visibleEnd = Math.max(event.end, event.start + 25); // kurze Termine bleiben lesbar
    if (event.start >= groupEnd) {
      close();
      groupEnd = -1;
    }
    let col = columns.findIndex((end) => end <= event.start);
    if (col < 0) col = columns.length;
    columns[col] = visibleEnd;
    groupEnd = Math.max(groupEnd, visibleEnd);
    group.push({ event, col, cols: 1, visibleEnd });
  }
  close();
  return placed;
}

let firstHour = 6;

function renderPlan() {
  const starts = day.events.map((e) => Math.floor(e.start / 60));
  const ends = day.events.map((e) => Math.ceil(e.end / 60));
  firstHour = Math.min(6, ...starts);
  const lastHour = Math.max(22, ...ends);
  const box = $("timeline");
  box.style.height = `${(lastHour - firstHour) * HOUR}px`;

  const nodes = [];
  for (let hour = firstHour; hour < lastHour; hour++) {
    const slot = el("button", {
      type: "button", className: "slot", "aria-label": `Termin um ${pad(hour)}:00 eintragen`,
      onclick: () => openEvent(null, hour * 60),
    }, el("span", {}, `${pad(hour)}:00`));
    slot.style.top = `${(hour - firstHour) * HOUR}px`;
    slot.style.height = `${HOUR}px`;
    nodes.push(slot);
  }

  const layer = el("div", { className: "events" });
  for (const { event, col, cols, visibleEnd } of layoutEvents(day.events)) {
    const times = `${formatTime(event.start)} bis ${formatTime(event.end)}`;
    const node = el("button", {
      type: "button", className: event.end - event.start < 50 ? "event short" : "event",
      title: `${event.title}, ${times}`, "aria-label": `${event.title}, ${times}, bearbeiten`,
      onclick: () => openEvent(event),
    }, el("b", {}, event.title), el("small", {}, times));
    node.style.setProperty("--cat", `var(--${event.cat})`);
    node.style.top = `${((event.start - firstHour * 60) / 60) * HOUR + 1}px`;
    node.style.height = `${((visibleEnd - event.start) / 60) * HOUR - 2}px`;
    node.style.left = `${(col / cols) * 100}%`;
    node.style.width = `calc(${100 / cols}% - 4px)`;
    layer.append(node);
  }
  nodes.push(layer, el("div", { className: "now", id: "nowLine", hidden: true }));
  box.replaceChildren(...nodes);
  renderNow();
}

function renderNow() {
  const line = $("nowLine");
  const top = ((nowMinutes() - firstHour * 60) / 60) * HOUR;
  line.hidden = current !== todayKey() || top < 0 || top > $("timeline").clientHeight;
  line.style.top = `${top}px`;
}

/* ---------- Termin-Dialog ---------- */

let editing = null; // { key, id } beim Bearbeiten, { key } bei neuem Termin

function openEvent(event, start) {
  if (!event && start === undefined) {
    start = current === todayKey() ? Math.min(Math.ceil((nowMinutes() + 1) / 30) * 30, 1380) : 540;
  }
  editing = { key: current, id: event?.id };
  $("eventDialogTitle").textContent = event ? "Termin bearbeiten" : "Termin eintragen";
  $("evTitle").value = event?.title ?? "";
  $("evStart").value = formatTime(event?.start ?? start);
  $("evEnd").value = formatTime((event?.end ?? start + 60) % DAY_MIN);
  $("evCats").querySelector(`[value="${event?.cat ?? "arbeit"}"]`).checked = true;
  $("evDelete").hidden = !event;
  $("evError").textContent = "";
  $("eventDialog").showModal();
  $("evTitle").focus();
}

$("eventForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = $("evTitle").value.trim();
  const start = parseTime($("evStart").value);
  let end = parseTime($("evEnd").value);
  if (end === 0) end = DAY_MIN; // 00:00 als Ende heißt Mitternacht
  const fail = (text, field) => { $("evError").textContent = text; $(field).focus(); };
  if (!title) return fail("Gib dem Termin einen Namen.", "evTitle");
  if (start === null) return fail("Trag eine Beginnzeit ein.", "evStart");
  if (end === null) return fail("Trag eine Endzeit ein.", "evEnd");
  if (end <= start) return fail("Das Ende muss nach dem Beginn liegen.", "evEnd");

  const { key, id } = editing;
  const entry = { id: id ?? newId(), title, start, end, cat: $("evCats").querySelector(":checked").value };
  $("eventDialog").close();
  changeDay(key, (d) => {
    d.events = [...d.events.filter((x) => x.id !== entry.id), entry];
  });
});

$("evDelete").addEventListener("click", () => {
  const { key, id } = editing;
  $("eventDialog").close();
  let removed;
  changeDay(key, (d) => {
    removed = d.events.find((x) => x.id === id);
    d.events = d.events.filter((x) => x.id !== id);
  });
  if (removed) toast("Termin gelöscht", () => changeDay(key, (d) => d.events.push(removed)));
});

/* ---------- Fokus und Aufgaben ---------- */

function renderFocus() {
  $("focus").replaceChildren(...day.focus.map((item, i) => {
    const row = el("li", { className: item.done ? "done" : "" });
    const rank = el("button", {
      type: "button", className: "rank", "aria-pressed": String(item.done),
      "aria-label": `Wichtigstes ${i + 1} als erledigt markieren`, title: "Als erledigt markieren",
      onclick: () => {
        if (!item.text.trim()) return input.focus();
        item.done = !item.done;
        row.className = item.done ? "done" : "";
        rank.setAttribute("aria-pressed", String(item.done));
        rank.textContent = item.done ? "✓" : String(i + 1);
        save();
      },
    }, item.done ? "✓" : String(i + 1));
    const input = el("input", {
      type: "text", maxLength: 160, value: item.text, autocomplete: "off",
      placeholder: ["Das Wichtigste", "Danach", "Und wenn Zeit bleibt"][i],
      "aria-label": `Wichtigstes ${i + 1}`,
      oninput: () => {
        item.text = input.value;
        if (!item.text.trim() && item.done) {
          item.done = false;
          row.className = "";
          rank.setAttribute("aria-pressed", "false");
          rank.textContent = String(i + 1);
        }
        save();
      },
    });
    row.append(rank, input);
    return row;
  }));
}

function findCarry() {
  if (current !== todayKey()) return null;
  for (let i = 1; i <= 14; i++) {
    const key = shift(current, -i);
    const open = loadDay(key).tasks.filter((t) => !t.done);
    if (open.length) return { key, open, yesterday: i === 1 };
  }
  return null;
}

function renderTasks() {
  const done = day.tasks.filter((t) => t.done).length;
  $("taskCount").textContent = day.tasks.length ? `${done} von ${day.tasks.length} erledigt` : "";

  const carry = findCarry();
  $("carry").hidden = !carry;
  if (carry) {
    const from = carry.yesterday ? "gestern"
      : fromKey(carry.key).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
    $("carry").textContent = carry.open.length === 1
      ? `1 offene Aufgabe von ${from} übernehmen`
      : `${carry.open.length} offene Aufgaben von ${from} übernehmen`;
  }

  if (!day.tasks.length) {
    $("tasks").replaceChildren(el("li", { className: "empty" }, "Noch nichts eingetragen."));
    return;
  }
  $("tasks").replaceChildren(...day.tasks.map((task) => el("li", { className: task.done ? "done" : "" },
    el("label", {},
      el("input", {
        type: "checkbox", checked: task.done, id: `task-${task.id}`,
        onchange: (e) => {
          task.done = e.target.checked;
          save();
          renderTasks();
          $(`task-${task.id}`)?.focus();
        },
      }),
      el("span", {}, task.text)),
    el("button", {
      type: "button", className: "remove", "aria-label": `${task.text} löschen`, title: "Löschen",
      onclick: () => removeTask(task),
    }, "×"))));
}

function removeTask(task) {
  const key = current;
  const index = day.tasks.indexOf(task);
  changeDay(key, (d) => { d.tasks = d.tasks.filter((t) => t.id !== task.id); });
  $("taskInput").focus();
  toast("Aufgabe gelöscht", () => changeDay(key, (d) => d.tasks.splice(index, 0, task)));
}

$("taskForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("taskInput").value.trim();
  if (!text) return;
  day.tasks.push({ id: newId(), text, done: false });
  $("taskInput").value = "";
  save();
  renderTasks();
});

$("carry").addEventListener("click", () => {
  const carry = findCarry();
  if (!carry) return render();
  const ids = new Set(carry.open.map((t) => t.id));
  // Erst am neuen Tag speichern, dann am alten entfernen: so geht nichts verloren.
  day.tasks = [...day.tasks.filter((t) => !ids.has(t.id)), ...carry.open];
  if (storeDay(current, day)) {
    const old = loadDay(carry.key);
    old.tasks = old.tasks.filter((t) => !ids.has(t.id));
    storeDay(carry.key, old);
  }
  render();
});

/* ---------- Befinden und Tagebuch ---------- */

function renderMood() {
  $("mood").replaceChildren(...MOODS.map(([name, mouth], i) => {
    const value = i + 1;
    return el("button", {
      type: "button", "aria-pressed": String(day.mood === value),
      onclick: () => {
        day.mood = day.mood === value ? 0 : value;
        save();
        renderMood();
        $("mood").children[i].focus();
      },
    }, svg("svg", { viewBox: "0 0 38 38", "aria-hidden": "true" },
      svg("circle", { cx: 19, cy: 19, r: 16 }),
      svg("path", { d: `M14 14 v2 M24 14 v2 ${mouth}` })), name);
  }));
}

function renderWater() {
  $("waterCount").textContent = `${day.water} von ${GLASSES} Gläsern`;
  $("water").replaceChildren(...Array.from({ length: GLASSES }, (_, i) => el("button", {
    type: "button", "aria-label": `${i + 1} ${i ? "Gläser" : "Glas"}`, "aria-pressed": String(i < day.water),
    onclick: () => {
      day.water = day.water === i + 1 ? i : i + 1;
      save();
      renderWater();
      $("water").children[i].focus();
    },
  })));
}

function renderJournal() {
  const number = Math.round(Date.UTC(...current.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 864e5);
  $("question").textContent = QUESTIONS[((number % QUESTIONS.length) + QUESTIONS.length) % QUESTIONS.length];
  $("grateful").value = day.grateful;
  $("journal").value = day.journal;
}

$("grateful").addEventListener("input", (e) => { day.grateful = e.target.value; save(); });
$("journal").addEventListener("input", (e) => { day.journal = e.target.value; save(); });

/* ---------- Suche ---------- */

function renderResults() {
  const query = $("searchInput").value.trim().toLocaleLowerCase("de");
  const list = $("results");
  if (!query) return list.replaceChildren();
  const hits = [];
  for (const key of allKeys().reverse()) {
    const d = loadDay(key);
    const texts = [...d.focus.map((f) => f.text), ...d.tasks.map((t) => t.text),
      ...d.events.map((e) => `${formatTime(e.start)} ${e.title}`), d.grateful, d.journal];
    const text = texts.find((t) => t.toLocaleLowerCase("de").includes(query));
    if (text === undefined) continue;
    const at = Math.max(0, text.toLocaleLowerCase("de").indexOf(query) - 40);
    const snippet = (at ? "… " : "") + text.slice(at, at + 130) + (text.length > at + 130 ? " …" : "");
    hits.push(el("li", {}, el("button", {
      type: "button", onclick: () => { $("searchDialog").close(); goTo(key); },
    }, el("b", {}, fromKey(key).toLocaleDateString("de-DE", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    })), snippet)));
    if (hits.length === 50) break;
  }
  list.replaceChildren(...(hits.length ? hits : [el("li", {}, el("p", {}, "Dazu gibt es keinen Eintrag."))]));
}

$("searchInput").addEventListener("input", renderResults);
$("searchBtn").addEventListener("click", () => {
  $("searchInput").value = "";
  renderResults();
  $("searchDialog").showModal();
  $("searchInput").focus();
});

/* ---------- Sicherung ---------- */

$("backupBtn").addEventListener("click", () => {
  $("backupMsg").textContent = "";
  $("backupDialog").showModal();
});

$("exportBtn").addEventListener("click", () => {
  const days = Object.fromEntries(allKeys().map((key) => [key, loadDay(key)]));
  if (!isEmpty(day)) days[current] = day; // auch dann dabei, wenn Speichern scheiterte
  const blob = new Blob([JSON.stringify({ app: "tagesjournal", version: 1, days }, null, 2)], { type: "application/json" });
  const link = el("a", { href: URL.createObjectURL(blob), download: `tagesjournal-${todayKey()}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  $("backupMsg").textContent = "Die Sicherung liegt in deinen Downloads.";
});

$("importBtn").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let entries;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== "tagesjournal" || !data.days || typeof data.days !== "object") throw new Error("Format");
    entries = Object.entries(data.days).filter(([key]) => isDateKey(key));
  } catch {
    $("backupMsg").textContent = "Diese Datei ist keine Sicherung aus dem Tagesjournal.";
    return;
  }
  const known = new Set(allKeys());
  const replaced = entries.filter(([key]) => known.has(key)).length;
  if (replaced && !confirm(`${replaced} vorhandene Tage werden durch die Sicherung ersetzt. Fortfahren?`)) return;
  const saved = entries.filter(([key, value]) => storeDay(key, normalize(value))).length;
  goTo(current);
  $("backupMsg").textContent = saved === entries.length
    ? `${saved} Tage eingelesen.`
    : `Nur ${saved} von ${entries.length} Tagen eingelesen, der Speicher ist voll.`;
});

/* ---------- Oberfläche ---------- */

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  const hide = () => { $("toast").hidden = true; };
  $("toast").replaceChildren(text, el("button", {
    type: "button", onclick: () => { hide(); undo(); },
  }, "Rückgängig"));
  $("toast").hidden = false;
  toastTimer = setTimeout(hide, 8000);
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("themeBtn").textContent = theme === "dark" ? "Hell" : "Dunkel";
}

$("themeBtn").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch { /* gilt dann nur bis zum Schließen */ }
  renderSky();
});

function render() {
  renderSky();
  renderWeek();
  renderPlan();
  renderFocus();
  renderTasks();
  renderMood();
  renderWater();
  renderJournal();
}

$("prevDay").addEventListener("click", () => goTo(shift(current, -1)));
$("nextDay").addEventListener("click", () => goTo(shift(current, 1)));
$("todayBtn").addEventListener("click", () => goTo(todayKey()));
$("datePick").addEventListener("change", (e) => (isDateKey(e.target.value) ? goTo(e.target.value) : renderSky()));
$("addEvent").addEventListener("click", () => openEvent(null));

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}

for (const [value, cat] of Object.entries(CATS)) {
  const label = el("label", {}, el("input", { type: "radio", name: "cat", value }), cat.name);
  label.style.setProperty("--cat", `var(--${value})`);
  $("evCats").append(label);
}

// Änderungen aus einem zweiten Fenster übernehmen.
window.addEventListener("storage", (e) => {
  if (e.key === null || e.key === PREFIX + current) {
    day = loadDay(current);
    render();
  } else if (e.key.startsWith(PREFIX)) {
    renderWeek();
    renderTasks();
  }
});

let storedTheme = null;
try { storedTheme = localStorage.getItem(THEME_KEY); } catch { /* Standard verwenden */ }
setTheme(storedTheme === "dark" || storedTheme === "light" ? storedTheme
  : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

new ResizeObserver(renderSky).observe($("arc"));
let lastToday = todayKey();
setInterval(() => {
  renderSky();
  renderNow();
  if (lastToday !== todayKey()) { // Mitternacht: "Heute" ist jetzt ein anderer Tag
    lastToday = todayKey();
    renderWeek();
    renderTasks();
  }
}, 30000);

render();
