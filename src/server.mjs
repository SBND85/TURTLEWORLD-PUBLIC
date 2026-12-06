import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { openDb } from "./db.mjs";
import {
  ACTIVITIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MEAL_SLOTS,
  NOTE_VISIBILITY,
  cleanText,
  isIsoDate,
  isMonth,
  isOneOf,
  isTime,
  monthBounds,
  parseAmountToCents,
} from "./validate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function asNumber(value) {
  const number = typeof value === "bigint" ? Number(value) : Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function readCookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new HttpError(413, "too_large", "That request is too large.");
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid_json", "Send JSON for that request.");
  }
}

const HUES = ["#1f6b45", "#b8613a", "#2f5d8a", "#6b4c7a", "#8a6a2f", "#3d6b62"];

function personFrom(db, req) {
  const token = readCookie(req, "tw_session");
  if (!token) return null;
  const row = db.prepare(`
    SELECT p.id, p.name, p.hue, h.id AS household_id, h.name AS household_name
    FROM sessions s
    JOIN people p ON p.id = s.person_id
    JOIN memberships m ON m.person_id = p.id
    JOIN households h ON h.id = m.household_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  return {
    id: asNumber(row.id),
    name: row.name,
    hue: row.hue,
    householdId: asNumber(row.household_id),
    householdName: row.household_name,
  };
}

function requirePerson(db, req) {
  const person = personFrom(db, req);
  if (!person) throw new HttpError(401, "unauthenticated", "Enter your name to open your records.");
  return person;
}

function listPeople(db, householdId) {
  const rows = householdId == null
    ? db.prepare("SELECT id, name, hue FROM people ORDER BY id").all()
    : db.prepare(`
        SELECT p.id, p.name, p.hue
        FROM people p JOIN memberships m ON m.person_id = p.id
        WHERE m.household_id = ?
        ORDER BY p.id
      `).all(householdId);
  return rows.map((row) => ({ id: asNumber(row.id), name: row.name, hue: row.hue }));
}

function nextHue(db) {
  const count = Number(db.prepare("SELECT COUNT(*) AS count FROM people").get().count);
  return HUES[count % HUES.length];
}

function createPerson(db, name, householdId) {
  const result = db.prepare("INSERT INTO people (name, hue) VALUES (?, ?)").run(name, nextHue(db));
  const id = asNumber(result.lastInsertRowid);
  db.prepare("INSERT INTO memberships (household_id, person_id) VALUES (?, ?)").run(householdId, id);
  return id;
}

function issueSession(db, personId) {
  const token = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, person_id, created_at) VALUES (?, ?, ?)").run(
    token, personId, new Date().toISOString(),
  );
  return sessionCookie(token);
}

function sessionCookie(token) {
  return `tw_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600`;
}

function clearCookie() {
  return "tw_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
}

function publicPerson(person) {
  return {
    person: { id: person.id, name: person.name, hue: person.hue },
    household: { id: person.householdId, name: person.householdName },
  };
}

async function handleApi(req, res, db, pathname) {
  if (req.method === "GET" && pathname === "/api/people") {
    return send(res, 200, { people: listPeople(db) });
  }
  if (req.method === "POST" && pathname === "/api/household") {
    const body = await readJson(req);
    if (Number(db.prepare("SELECT COUNT(*) AS count FROM households").get().count) > 0) {
      throw new HttpError(409, "exists", "This device already has a household. Continue as someone in it.");
    }
    const name = cleanText(body.name, 60);
    const householdName = cleanText(body.householdName, 80);
    if (!name || !householdName) throw new HttpError(400, "invalid", "Enter your name and a household name.");
    db.exec("BEGIN");
    let personId;
    try {
      const household = db.prepare("INSERT INTO households (name) VALUES (?)").run(householdName);
      personId = createPerson(db, name, asNumber(household.lastInsertRowid));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return send(res, 201, { ok: true }, { "set-cookie": issueSession(db, personId) });
  }
  if (req.method === "POST" && pathname === "/api/session") {
    const body = await readJson(req);
    const personId = asNumber(body.personId);
    const known = listPeople(db).some((person) => person.id === personId);
    if (!known) throw new HttpError(400, "invalid", "That person is not saved on this device.");
    return send(res, 200, { ok: true }, { "set-cookie": issueSession(db, personId) });
  }
  if (req.method === "POST" && pathname === "/api/logout") {
    const token = readCookie(req, "tw_session");
    if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return send(res, 200, { ok: true }, { "set-cookie": clearCookie() });
  }
  if (req.method === "GET" && pathname === "/api/me") {
    const person = requirePerson(db, req);
    return send(res, 200, { ...publicPerson(person), people: listPeople(db, person.householdId) });
  }

  const person = requirePerson(db, req);
  if (req.method === "POST" && pathname === "/api/people") {
    const body = await readJson(req);
    const name = cleanText(body.name, 60);
    if (!name) throw new HttpError(400, "invalid", "Enter a name.");
    return send(res, 201, { id: createPerson(db, name, person.householdId) });
  }
  const budgetMatch = pathname.match(/^\/api\/budget(?:\/(\d+))?$/);
  if (budgetMatch) return budgetRoutes(req, res, db, person, budgetMatch[1]);
  const eventMatch = pathname.match(/^\/api\/events(?:\/(\d+))?$/);
  if (eventMatch) return eventRoutes(req, res, db, person, eventMatch[1]);
  const mealMatch = pathname.match(/^\/api\/meals(?:\/(\d+))?$/);
  if (mealMatch) return mealRoutes(req, res, db, person, mealMatch[1]);
  const workoutMatch = pathname.match(/^\/api\/workouts(?:\/(\d+))?$/);
  if (workoutMatch) return workoutRoutes(req, res, db, person, workoutMatch[1]);
  const noteMatch = pathname.match(/^\/api\/notes(?:\/(\d+))?$/);
  if (noteMatch) return noteRoutes(req, res, db, person, noteMatch[1]);
  throw new HttpError(404, "not_found", "That request is not available.");
}

function monthQuery(url) {
  const month = url.searchParams.get("month");
  if (!isMonth(month)) throw new HttpError(400, "invalid", "Choose a month as YYYY-MM.");
  return monthBounds(month);
}

async function budgetRoutes(req, res, db, person, id) {
  if (req.method === "GET" && !id) {
    const { start, end } = monthQuery(new URL(req.url, "http://127.0.0.1"));
    const entries = db.prepare(`
      SELECT e.id, e.entry_date, e.kind, e.category, e.amount_cents, e.memo, e.person_id, p.name AS author_name
      FROM budget_entries e JOIN people p ON p.id = e.person_id
      WHERE e.household_id = ? AND e.entry_date >= ? AND e.entry_date < ?
      ORDER BY e.entry_date DESC, e.id DESC
    `).all(person.householdId, start, end).map(numberize);
    return send(res, 200, { entries });
  }
  if (req.method === "POST" && !id) {
    const body = await readJson(req);
    const entry = budgetInput(body);
    const result = db.prepare(`INSERT INTO budget_entries
      (household_id, person_id, entry_date, kind, category, amount_cents, memo)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      person.householdId, person.id, entry.date, entry.kind, entry.category, entry.amountCents, entry.memo,
    );
    return send(res, 201, { id: asNumber(result.lastInsertRowid) });
  }
  if (req.method === "DELETE" && id) {
    const result = db.prepare("DELETE FROM budget_entries WHERE id = ? AND household_id = ?").run(Number(id), person.householdId);
    if (Number(result.changes) !== 1) throw new HttpError(404, "not_found", "That entry is not in this household.");
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "not_found", "That budget request is not available.");
}

function budgetInput(body) {
  if (!isIsoDate(body.date)) throw new HttpError(400, "invalid", "Choose a real date.");
  if (body.kind !== "income" && body.kind !== "expense") throw new HttpError(400, "invalid", "Choose income or expense.");
  const categories = body.kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!isOneOf(categories, body.category)) throw new HttpError(400, "invalid", "Choose a category from the list.");
  const amountCents = parseAmountToCents(body.amount);
  if (amountCents == null) throw new HttpError(400, "invalid", "Enter an amount from 0.01 to 20000.00.");
  const memo = cleanText(body.memo ?? "", 140, { allowEmpty: true });
  if (memo == null) throw new HttpError(400, "invalid", "Keep the memo under 140 characters.");
  return { date: body.date, kind: body.kind, category: body.category, amountCents, memo };
}

async function eventRoutes(req, res, db, person, id) {
  if (req.method === "GET" && !id) {
    const { start, end } = monthQuery(new URL(req.url, "http://127.0.0.1"));
    const events = db.prepare(`
      SELECT e.id, e.title, e.event_date, e.start_time, e.place, e.notes, e.person_id, p.name AS author_name
      FROM events e JOIN people p ON p.id = e.person_id
      WHERE e.household_id = ? AND e.event_date >= ? AND e.event_date < ?
      ORDER BY e.event_date, COALESCE(e.start_time, ''), e.id
    `).all(person.householdId, start, end).map(numberize);
    return send(res, 200, { events });
  }
  if (req.method === "POST" && !id) {
    const input = eventInput(await readJson(req));
    const result = db.prepare(`INSERT INTO events
      (household_id, person_id, title, event_date, start_time, place, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      person.householdId, person.id, input.title, input.date, input.time, input.place, input.notes,
    );
    return send(res, 201, { id: asNumber(result.lastInsertRowid) });
  }
  if (req.method === "DELETE" && id) {
    const result = db.prepare("DELETE FROM events WHERE id = ? AND household_id = ?").run(Number(id), person.householdId);
    if (Number(result.changes) !== 1) throw new HttpError(404, "not_found", "That event is not in this household.");
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "not_found", "That calendar request is not available.");
}

function eventInput(body) {
  const title = cleanText(body.title, 80);
  if (!isIsoDate(body.date) || !title || !isTime(body.time)) {
    throw new HttpError(400, "invalid", "Add a title, a real date, and an optional time.");
  }
  const place = cleanText(body.place ?? "", 80, { allowEmpty: true });
  const notes = cleanText(body.notes ?? "", 280, { allowEmpty: true });
  if (place == null || notes == null) throw new HttpError(400, "invalid", "Shorten the place or the note.");
  return { title, date: body.date, time: body.time || null, place, notes };
}

async function mealRoutes(req, res, db, person, id) {
  if (req.method === "GET" && !id) {
    const date = new URL(req.url, "http://127.0.0.1").searchParams.get("date");
    if (!isIsoDate(date)) throw new HttpError(400, "invalid", "Choose a real date.");
    const meals = db.prepare(`
      SELECT m.id, m.meal_date, m.slot, m.title, m.notes, m.person_id, p.name AS author_name
      FROM meals m JOIN people p ON p.id = m.person_id
      WHERE m.household_id = ? AND m.meal_date = ?
      ORDER BY CASE m.slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'dinner' THEN 3 ELSE 4 END, m.id
    `).all(person.householdId, date).map(numberize);
    return send(res, 200, { meals });
  }
  if (req.method === "POST" && !id) {
    const input = mealInput(await readJson(req));
    const result = db.prepare(`INSERT INTO meals
      (household_id, person_id, meal_date, slot, title, notes) VALUES (?, ?, ?, ?, ?, ?)`).run(
      person.householdId, person.id, input.date, input.slot, input.title, input.notes,
    );
    return send(res, 201, { id: asNumber(result.lastInsertRowid) });
  }
  if (req.method === "DELETE" && id) {
    const result = db.prepare("DELETE FROM meals WHERE id = ? AND household_id = ?").run(Number(id), person.householdId);
    if (Number(result.changes) !== 1) throw new HttpError(404, "not_found", "That meal is not in this household.");
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "not_found", "That meal request is not available.");
}

function mealInput(body) {
  const title = cleanText(body.title, 80);
  const notes = cleanText(body.notes ?? "", 280, { allowEmpty: true });
  if (!isIsoDate(body.date) || !isOneOf(MEAL_SLOTS, body.slot) || !title || notes == null) {
    throw new HttpError(400, "invalid", "Choose a date, a meal, and a short title.");
  }
  return { date: body.date, slot: body.slot, title, notes };
}

async function workoutRoutes(req, res, db, person, id) {
  if (req.method === "GET" && !id) {
    const { start, end } = monthQuery(new URL(req.url, "http://127.0.0.1"));
    const workouts = db.prepare(`
      SELECT id, workout_date, activity, minutes, notes
      FROM workouts
      WHERE person_id = ? AND workout_date >= ? AND workout_date < ?
      ORDER BY workout_date DESC, id DESC
    `).all(person.id, start, end).map(numberize);
    return send(res, 200, { workouts });
  }
  if (req.method === "POST" && !id) {
    const input = workoutInput(await readJson(req));
    const result = db.prepare(`INSERT INTO workouts
      (person_id, workout_date, activity, minutes, notes) VALUES (?, ?, ?, ?, ?)`).run(
      person.id, input.date, input.activity, input.minutes, input.notes,
    );
    return send(res, 201, { id: asNumber(result.lastInsertRowid) });
  }
  if (req.method === "DELETE" && id) {
    const result = db.prepare("DELETE FROM workouts WHERE id = ? AND person_id = ?").run(Number(id), person.id);
    if (Number(result.changes) !== 1) throw new HttpError(404, "not_found", "That workout is not in your exercise log.");
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "not_found", "That exercise request is not available.");
}

function workoutInput(body) {
  const notes = cleanText(body.notes ?? "", 280, { allowEmpty: true });
  const minutes = Number(body.minutes);
  if (!isIsoDate(body.date) || !isOneOf(ACTIVITIES, body.activity) || !Number.isInteger(minutes) || minutes < 1 || minutes > 300 || notes == null) {
    throw new HttpError(400, "invalid", "Choose an activity, a date, and 1 to 300 minutes.");
  }
  return { date: body.date, activity: body.activity, minutes, notes };
}

async function noteRoutes(req, res, db, person, id) {
  if (req.method === "GET" && !id) {
    const notes = db.prepare(`
      SELECT n.id, n.title, n.body, n.updated_at, n.author_id, n.household_id, p.name AS author_name
      FROM notes n JOIN people p ON p.id = n.author_id
      WHERE n.author_id = ? OR n.household_id = ?
      ORDER BY n.updated_at DESC, n.id DESC
    `).all(person.id, person.householdId).map((row) => ({
      ...numberize(row),
      visibility: row.household_id == null ? "private" : "household",
    }));
    return send(res, 200, { notes });
  }
  if (req.method === "POST" && !id) {
    const input = noteInput(await readJson(req));
    const result = db.prepare(`INSERT INTO notes
      (author_id, household_id, title, body, updated_at) VALUES (?, ?, ?, ?, ?)`).run(
      person.id,
      input.visibility === "household" ? person.householdId : null,
      input.title,
      input.body,
      new Date().toISOString(),
    );
    return send(res, 201, { id: asNumber(result.lastInsertRowid) });
  }
  if ((req.method === "PATCH" || req.method === "DELETE") && id) {
    const note = visibleNote(db, person, Number(id));
    if (!note) throw new HttpError(404, "not_found", "That note is not visible to you.");
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM notes WHERE id = ?").run(note.id);
      return send(res, 200, { ok: true });
    }
    const input = noteInput(await readJson(req));
    if (input.visibility === "private" && note.author_id !== person.id) {
      throw new HttpError(403, "forbidden", "Only the author can make a note private.");
    }
    db.prepare("UPDATE notes SET title = ?, body = ?, household_id = ?, updated_at = ? WHERE id = ?").run(
      input.title,
      input.body,
      input.visibility === "household" ? person.householdId : null,
      new Date().toISOString(),
      note.id,
    );
    return send(res, 200, { ok: true });
  }
  throw new HttpError(404, "not_found", "That note request is not available.");
}

function visibleNote(db, person, id) {
  const row = db.prepare(`
    SELECT id, author_id, household_id FROM notes
    WHERE id = ? AND (author_id = ? OR household_id = ?)
  `).get(id, person.id, person.householdId);
  return row ? { id: asNumber(row.id), author_id: asNumber(row.author_id), household_id: row.household_id == null ? null : asNumber(row.household_id) } : null;
}

function noteInput(body) {
  const title = cleanText(body.title, 80);
  const noteBody = cleanText(body.body ?? "", 4000, { allowEmpty: true, multiline: true });
  if (!title || noteBody == null || !isOneOf(NOTE_VISIBILITY, body.visibility)) {
    throw new HttpError(400, "invalid", "Add a title and choose private or household.");
  }
  return { title, body: noteBody, visibility: body.visibility };
}

function numberize(row) {
  const copy = { ...row };
  for (const key of ["id", "person_id", "author_id", "amount_cents", "minutes", "household_id"]) {
    if (key in copy && copy[key] != null) copy[key] = asNumber(copy[key]);
  }
  return copy;
}

async function handle(req, res, db) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  try {
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, db, url.pathname);
    return await serveStatic(res, url.pathname);
  } catch (error) {
    if (error instanceof HttpError) return send(res, error.status, { error: error.code, message: error.message });
    console.error(error);
    return send(res, 500, { error: "internal", message: "Could not finish that request." });
  }
}

async function serveStatic(res, pathname) {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (rel.includes("\0")) {
    res.writeHead(404);
    res.end();
    return;
  }
  const full = path.resolve(publicDir, rel);
  if (!full.startsWith(publicDir + path.sep) && full !== path.join(publicDir, "index.html")) {
    res.writeHead(404);
    res.end();
    return;
  }
  try {
    const info = await stat(full);
    if (!info.isFile()) throw new Error("not a file");
    const type = types[path.extname(full)] || "application/octet-stream";
    res.writeHead(200, { "content-type": type, "cache-control": "no-cache", "x-content-type-options": "nosniff" });
    createReadStream(full).pipe(res);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

export async function start(options = {}) {
  const db = openDb(options.dbPath);
  const host = options.host || "127.0.0.1";
  const port = options.port ?? 8787;
  const server = createServer((req, res) => {
    handle(req, res, db);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  const url = `http://${host}:${address.port}`;
  return {
    url,
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => {
          db.close();
          if (error) reject(error);
          else resolve();
        });
      });
    },
  };
}

function isDirectRun() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  const app = await start({
    host: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || 8787),
  });
  console.log(`Turtleworld is running at ${app.url}`);
}
