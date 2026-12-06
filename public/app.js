const EXPENSE = ["Groceries", "Household", "Transit", "Eating out", "Supplies", "Fun", "Other"];
const INCOME = ["Pay", "Gift", "Other"];
const ACTIVITIES = ["Easy jog", "Walk", "Bike ride", "Stretching", "Bodyweight strength", "Yoga"];
const SLOTS = ["breakfast", "lunch", "dinner", "snack"];
const VIEWS = [
  ["home", "Home"],
  ["budget", "Budget"],
  ["calendar", "Calendar"],
  ["meals", "Meals"],
  ["exercise", "Exercise"],
  ["notes", "Notes"],
];

const state = {
  me: null,
  people: [],
  view: "home",
  month: currentMonth(),
  day: todayIso(),
  budget: [],
  events: [],
  meals: [],
  workouts: [],
  notes: [],
  error: "",
  editing: null,
};

const app = document.querySelector("#app");

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, String(value));
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function currentMonth() { return todayIso().slice(0, 7); }
function shiftMonth(month, delta) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
function formatMonth(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
function formatDay(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
}
function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}$${Math.floor(absolute / 100).toLocaleString("en-US")}.${String(absolute % 100).padStart(2, "0")}`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Could not finish that request.");
  return data;
}

function field(label, control) {
  return el("label", {}, [label, control]);
}

function monthBar() {
  return el("div", { class: "monthbar" }, [
    el("button", { class: "ghost", type: "button", onClick: () => { state.month = shiftMonth(state.month, -1); load(); } }, "Previous"),
    el("strong", {}, formatMonth(state.month)),
    el("button", { class: "ghost", type: "button", onClick: () => { state.month = shiftMonth(state.month, 1); load(); } }, "Next"),
  ]);
}

function render() {
  app.replaceChildren(state.me ? shell() : gate());
}

function gate() {
  const name = el("input", { maxlength: "60", required: true, autocomplete: "name" });
  const household = el("input", { maxlength: "80", required: true });
  const saved = state.people.map((person) => el("button", {
    class: "person",
    type: "button",
    onClick: () => choose(person.id),
  }, [
    el("span", { class: "swatch", style: `background:${person.hue}` }),
    el("strong", {}, person.name),
  ]));
  return el("main", { class: "gate" }, [
    el("section", { class: "gate-card" }, [
      brand(),
      el("h1", {}, "Your household"),
      el("p", { class: "lede" }, "Enter a budget, calendar, meals, exercise, and notes. This app starts empty."),
      state.people.length ? el("div", {}, [
        el("p", { class: "banner" }, "Continue as someone already saved on this device."),
        el("div", { class: "people" }, saved),
      ]) : el("form", { class: "stack", onSubmit: async (event) => {
        event.preventDefault();
        await startHousehold(name.value, household.value);
      } }, [
        field("Your name", name),
        field("Household name", household),
        el("button", { class: "primary", type: "submit" }, "Start"),
      ]),
      state.error ? el("p", { class: "error" }, state.error) : null,
    ]),
  ]);
}

function brand() {
  return el("div", { class: "brand" }, [
    el("img", { class: "mark", src: "/favicon.svg", alt: "" }),
    el("div", {}, [
      el("strong", {}, "Turtleworld"),
      el("div", { class: "muted" }, "거북이 세상"),
    ]),
  ]);
}

function shell() {
  return el("div", { class: "shell" }, [
    el("aside", { class: "side" }, [
      brand(),
      el("p", { class: "muted" }, state.me.household.name),
      el("nav", { class: "nav" }, VIEWS.map(([id, label]) => el("button", {
        type: "button",
        "aria-current": state.view === id ? "page" : null,
        onClick: () => { state.view = id; state.error = ""; load(); },
      }, label))),
      memberForm(),
    ]),
    el("main", { class: "main" }, [
      el("header", { class: "top" }, [
        el("div", {}, [
          el("h1", {}, VIEWS.find(([id]) => id === state.view)[1]),
          el("p", { class: "lede" }, "The budget, calendar, and meals are shared. Exercise and private notes stay with you."),
        ]),
        el("div", { class: "switch" }, state.people.map((person) => el("button", {
          type: "button",
          "aria-pressed": String(person.id === state.me.person.id),
          onClick: () => choose(person.id),
        }, person.name))),
      ]),
      state.error ? el("p", { class: "error" }, state.error) : null,
      view(),
    ]),
  ]);
}

function view() {
  if (state.view === "home") return home();
  if (state.view === "budget") return budget();
  if (state.view === "calendar") return calendar();
  if (state.view === "meals") return meals();
  if (state.view === "exercise") return exercise();
  return notes();
}

function home() {
  const income = sum("income");
  const expense = sum("expense");
  const todayMeals = state.meals.filter((meal) => meal.meal_date === state.day);
  const todayEvents = state.events.filter((event) => event.event_date === state.day);
  return el("section", {}, [
    el("div", { class: "grid" }, [
      stat("Income", money(income)),
      stat("Spent", money(expense)),
      stat("Left", money(income - expense)),
    ]),
    el("section", { class: "card" }, [
      el("h2", {}, formatDay(state.day)),
      todayEvents.length ? el("ul", {}, todayEvents.map((event) => el("li", {}, `${event.start_time ? event.start_time + " " : ""}${event.title}`))) : el("p", { class: "empty" }, "No shared events today."),
      todayMeals.length ? el("ul", {}, todayMeals.map((meal) => el("li", {}, `${meal.slot}: ${meal.title}`))) : el("p", { class: "empty" }, "No meals recorded today."),
      el("p", {}, `Your exercise this month: ${state.workouts.reduce((total, workout) => total + workout.minutes, 0)} minutes.`),
    ]),
  ]);
}

function stat(label, value) {
  return el("article", { class: "card" }, [el("div", { class: "muted" }, label), el("div", { class: "money" }, value)]);
}
function sum(kind) {
  return state.budget.filter((entry) => entry.kind === kind).reduce((total, entry) => total + entry.amount_cents, 0);
}

function budget() {
  const kind = el("select", { name: "kind" }, [
    el("option", { value: "expense" }, "Expense"),
    el("option", { value: "income" }, "Income"),
  ]);
  const category = el("select", { name: "category" });
  const fill = () => {
    const list = kind.value === "income" ? INCOME : EXPENSE;
    category.replaceChildren(...list.map((item) => el("option", { value: item }, item)));
  };
  kind.addEventListener("change", fill);
  fill();
  const date = el("input", { type: "date", value: state.day });
  const amount = el("input", { inputmode: "decimal", placeholder: "12.50", required: true });
  const memo = el("input", { maxlength: "140", placeholder: "Optional memo" });
  return el("section", {}, [
    monthBar(),
    el("form", { class: "form", onSubmit: async (event) => {
      event.preventDefault();
      await save("/api/budget", { date: date.value, kind: kind.value, category: category.value, amount: amount.value, memo: memo.value });
    } }, [
      field("Date", date),
      field("Kind", kind),
      field("Category", category),
      field("Amount", amount),
      field("Memo", memo),
      el("button", { class: "primary", type: "submit" }, "Add entry"),
    ]),
    el("div", { class: "list" }, state.budget.length ? state.budget.map((entry) => el("article", { class: "row" }, [
      el("div", {}, [
        el("strong", {}, `${formatDay(entry.entry_date)} · ${entry.category}`),
        el("div", { class: "muted" }, `${entry.author_name}${entry.memo ? " · " + entry.memo : ""}`),
      ]),
      el("div", {}, [
        el("span", {}, `${entry.kind === "expense" ? "−" : "+"}${money(entry.amount_cents)} `),
        el("button", { class: "danger", type: "button", onClick: () => remove(`/api/budget/${entry.id}`) }, "Remove"),
      ]),
    ])) : el("p", { class: "empty" }, "No entries in this month.")),
  ]);
}

function calendar() {
  const cells = monthCells(state.month);
  const selected = state.events.filter((event) => event.event_date === state.day);
  const title = el("input", { maxlength: "80", required: true, placeholder: "Event title" });
  const date = el("input", { type: "date", value: state.day });
  const time = el("input", { type: "time" });
  const place = el("input", { maxlength: "80", placeholder: "Place" });
  return el("section", {}, [
    monthBar(),
    el("div", { class: "weekdays" }, ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => el("div", {}, day))),
    el("div", { class: "calendar" }, cells.map((cell) => {
      const count = state.events.filter((event) => event.event_date === cell.iso).length;
      return el("button", {
        type: "button",
        "data-out": String(!cell.inMonth),
        "aria-pressed": String(cell.iso === state.day),
        onClick: () => { state.day = cell.iso; render(); },
      }, [String(Number(cell.iso.slice(8))), count ? el("div", {}, [el("span", { class: "dot" }), String(count)]) : null]);
    })),
    el("h2", {}, formatDay(state.day)),
    selected.length ? el("div", {}, selected.map((event) => el("article", { class: "row" }, [
      el("div", {}, [
        el("strong", {}, `${event.start_time ? event.start_time + " · " : ""}${event.title}`),
        el("div", { class: "muted" }, `${event.author_name}${event.place ? " · " + event.place : ""}`),
      ]),
      el("button", { class: "danger", type: "button", onClick: () => remove(`/api/events/${event.id}`) }, "Remove"),
    ]))) : el("p", { class: "empty" }, "Nothing scheduled on this day."),
    el("form", { class: "form", onSubmit: async (event) => {
      event.preventDefault();
      await save("/api/events", { title: title.value, date: date.value, time: time.value, place: place.value, notes: "" });
    } }, [
      field("Title", title),
      field("Date", date),
      field("Time", time),
      field("Place", place),
      el("button", { class: "primary", type: "submit" }, "Add event"),
    ]),
  ]);
}

function monthCells(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    return { iso, inMonth: iso.startsWith(month) };
  });
}

function meals() {
  const date = el("input", { type: "date", value: state.day, onChange: (event) => { state.day = event.target.value; load(); } });
  const slot = el("select", {}, SLOTS.map((item) => el("option", { value: item }, item)));
  const title = el("input", { maxlength: "80", required: true, placeholder: "What is the meal?" });
  const grouped = SLOTS.map((item) => {
    const rows = state.meals.filter((meal) => meal.slot === item);
    return el("section", {}, [
      el("h2", {}, item),
      rows.length ? el("div", {}, rows.map((meal) => el("article", { class: "row" }, [
        el("div", {}, [el("strong", {}, meal.title), el("div", { class: "muted" }, meal.author_name)]),
        el("button", { class: "danger", type: "button", onClick: () => remove(`/api/meals/${meal.id}`) }, "Remove"),
      ]))) : el("p", { class: "empty" }, "Nothing in this slot."),
    ]);
  });
  return el("section", {}, [
    field("Day", date),
    ...grouped,
    el("form", { class: "form", onSubmit: async (event) => {
      event.preventDefault();
      await save("/api/meals", { date: state.day, slot: slot.value, title: title.value, notes: "" });
    } }, [
      field("Slot", slot),
      el("label", { class: "span-2" }, ["Title", title]),
      el("button", { class: "primary", type: "submit" }, "Add meal"),
    ]),
  ]);
}

function exercise() {
  const date = el("input", { type: "date", value: state.day });
  const activity = el("select", {}, ACTIVITIES.map((item) => el("option", { value: item }, item)));
  const minutes = el("input", { type: "number", min: "1", max: "300", value: "20", required: true });
  const total = state.workouts.reduce((sumMinutes, workout) => sumMinutes + workout.minutes, 0);
  return el("section", {}, [
    monthBar(),
    el("p", {}, `${state.me.person.name} has ${total} minutes in ${formatMonth(state.month)}. Workouts are personal.`),
    el("form", { class: "form", onSubmit: async (event) => {
      event.preventDefault();
      await save("/api/workouts", { date: date.value, activity: activity.value, minutes: Number(minutes.value), notes: "" });
    } }, [
      field("Date", date),
      field("Activity", activity),
      field("Minutes", minutes),
      el("button", { class: "primary", type: "submit" }, "Add workout"),
    ]),
    state.workouts.length ? el("div", {}, state.workouts.map((workout) => el("article", { class: "row" }, [
      el("div", {}, [el("strong", {}, workout.activity), el("div", { class: "muted" }, `${formatDay(workout.workout_date)} · ${workout.minutes} min`)]),
      el("button", { class: "danger", type: "button", onClick: () => remove(`/api/workouts/${workout.id}`) }, "Remove"),
    ]))) : el("p", { class: "empty" }, "No workouts in this month."),
  ]);
}

function notes() {
  const title = el("input", { maxlength: "80", required: true, placeholder: "Title" });
  const body = el("textarea", { maxlength: "4000", placeholder: "Write a note" });
  const visibility = el("select", {}, [
    el("option", { value: "household" }, "Household"),
    el("option", { value: "private" }, "Private"),
  ]);
  return el("section", {}, [
    el("form", { class: "form", onSubmit: async (event) => {
      event.preventDefault();
      const payload = { title: title.value, body: body.value, visibility: visibility.value };
      if (state.editing) await save(`/api/notes/${state.editing}`, payload, "PATCH");
      else await save("/api/notes", payload);
      state.editing = null;
    } }, [
      field("Title", title),
      field("Who can read it", visibility),
      el("label", { class: "span-2" }, ["Note", body]),
      el("button", { class: "primary", type: "submit" }, state.editing ? "Save note" : "Add note"),
    ]),
    state.notes.length ? el("div", {}, state.notes.map((note) => el("article", { class: "card" }, [
      el("h2", {}, note.title),
      el("p", { class: "muted" }, `${note.visibility === "private" ? "Private" : "Household"} · ${note.author_name}`),
      el("p", {}, note.body),
      el("div", {}, [
        el("button", { class: "ghost", type: "button", onClick: () => editNote(note, title, body, visibility) }, "Edit"),
        el("button", { class: "danger", type: "button", onClick: () => remove(`/api/notes/${note.id}`) }, "Remove"),
      ]),
    ]))) : el("p", { class: "empty" }, "No notes yet."),
  ]);
}

function editNote(note, title, body, visibility) {
  state.editing = note.id;
  title.value = note.title;
  body.value = note.body;
  visibility.value = note.visibility;
  title.focus();
}

async function save(path, payload, method = "POST") {
  try {
    await api(path, { method, body: JSON.stringify(payload) });
    state.error = "";
    await load();
  } catch (error) {
    state.error = error.message;
    render();
  }
}

async function remove(path) {
  if (!window.confirm("Remove this record?")) return;
  await save(path, null, "DELETE");
}

function memberForm() {
  const name = el("input", { maxlength: "60", placeholder: "Name" });
  return el("form", { class: "add-person", onSubmit: async (event) => {
    event.preventDefault();
    try {
      await api("/api/people", { method: "POST", body: JSON.stringify({ name: name.value }) });
      state.error = "";
      await boot();
    } catch (error) {
      state.error = error.message;
      render();
    }
  } }, [
    el("p", { class: "muted" }, "Add a person to this household"),
    name,
    el("button", { class: "ghost", type: "submit" }, "Add person"),
  ]);
}

async function startHousehold(name, householdName) {
  try {
    await api("/api/household", { method: "POST", body: JSON.stringify({ name, householdName }) });
    state.error = "";
    await boot();
  } catch (error) {
    state.error = error.message;
    render();
  }
}

async function choose(personId) {
  try {
    await api("/api/session", { method: "POST", body: JSON.stringify({ personId }) });
    state.error = "";
    await boot();
  } catch (error) {
    state.error = error.message;
    render();
  }
}

async function load() {
  if (!state.me) return render();
  try {
    const [budget, events, meals, workouts, notes] = await Promise.all([
      api(`/api/budget?month=${state.month}`),
      api(`/api/events?month=${state.month}`),
      api(`/api/meals?date=${state.day}`),
      api(`/api/workouts?month=${state.month}`),
      api("/api/notes"),
    ]);
    state.budget = budget.entries;
    state.events = events.events;
    state.meals = meals.meals;
    state.workouts = workouts.workouts;
    state.notes = notes.notes;
    state.error = "";
  } catch (error) {
    state.error = error.message;
  }
  render();
}

async function boot() {
  const response = await fetch("/api/me", { credentials: "same-origin" });
  if (!response.ok) {
    state.me = null;
    state.people = (await api("/api/people")).people;
    render();
    return;
  }
  const me = await response.json();
  state.me = me;
  state.people = me.people;
  await load();
}

boot().catch((error) => {
  state.error = error.message;
  render();
});
