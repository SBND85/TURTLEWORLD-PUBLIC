import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function defaultDbPath() {
  return path.join(root, "data", "turtleworld.sqlite");
}

export function openDb(dbPath = defaultDbPath()) {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      hue TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS households (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      household_id INTEGER NOT NULL,
      person_id INTEGER NOT NULL,
      PRIMARY KEY (household_id, person_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      person_id INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS budget_entries (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      person_id INTEGER NOT NULL,
      entry_date TEXT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      memo TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      person_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      event_date TEXT NOT NULL,
      start_time TEXT,
      place TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY,
      household_id INTEGER NOT NULL,
      person_id INTEGER NOT NULL,
      meal_date TEXT NOT NULL,
      slot TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY,
      person_id INTEGER NOT NULL,
      workout_date TEXT NOT NULL,
      activity TEXT NOT NULL,
      minutes INTEGER NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY,
      author_id INTEGER NOT NULL,
      household_id INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
  seed(db);
  return db;
}

function seed(db) {
  const count = db.prepare("SELECT COUNT(*) AS count FROM people").get().count;
  if (Number(count) > 0) return;
  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO people (id, name, email, hue) VALUES (?, ?, ?, ?)").run(
      1, "Avery Chen", "avery.chen@example.invalid", "#1f6b45",
    );
    db.prepare("INSERT INTO people (id, name, email, hue) VALUES (?, ?, ?, ?)").run(
      2, "Riley Okonkwo", "riley.okonkwo@example.invalid", "#b8613a",
    );
    db.prepare("INSERT INTO households (id, name) VALUES (?, ?)").run(1, "Maple Court");
    const member = db.prepare("INSERT INTO memberships (household_id, person_id) VALUES (?, ?)");
    member.run(1, 1);
    member.run(1, 2);

    const budget = db.prepare(`INSERT INTO budget_entries
      (household_id, person_id, entry_date, kind, category, amount_cents, memo)
      VALUES (1, ?, ?, ?, ?, ?, ?)`);
    const rows = [
      [1, "2026-12-01", "income", "Pay", 240000, "Sample paycheck"],
      [2, "2026-12-01", "income", "Pay", 180000, "Sample stipend"],
      [1, "2026-12-01", "expense", "Household", 90000, "Sample rent"],
      [1, "2026-12-02", "expense", "Groceries", 6420, "Rice, greens, and eggs"],
      [2, "2026-12-03", "expense", "Transit", 1800, "Bus card top-up"],
      [1, "2026-12-04", "expense", "Supplies", 2250, "Sponges and soap"],
      [2, "2026-12-05", "expense", "Eating out", 3600, "Noodle shop, sample"],
      [1, "2026-12-06", "expense", "Fun", 450, "Coffee after the market"],
      [2, "2026-12-09", "expense", "Groceries", 2750, "Fruit and oats"],
      [1, "2026-12-13", "expense", "Household", 1500, "Light bulbs"],
      [2, "2026-12-18", "expense", "Fun", 1200, "Used paperback"],
      [1, "2026-12-20", "income", "Gift", 2000, "Sample birthday cash"],
    ];
    for (const row of rows) budget.run(...row);

    const event = db.prepare(`INSERT INTO events
      (household_id, person_id, title, event_date, start_time, place, notes)
      VALUES (1, ?, ?, ?, ?, ?, ?)`);
    event.run(1, "Rent reminder", "2026-12-01", null, "Maple Court", "Sample reminder only.");
    event.run(2, "Farmers market", "2026-12-06", "09:00", "Riverside square", "Look for winter greens.");
    event.run(1, "Board game night", "2026-12-03", "18:30", "Maple Court kitchen", "Bring a snack to share.");
    event.run(1, "Library book club", "2026-12-08", "19:00", "Public library", "The novel is fictional.");
    event.run(2, "Grocery run", "2026-12-13", "11:00", "Corner market", "Oats and fruit.");
    event.run(1, "Window plants check", "2026-12-20", "16:00", "Maple Court", "Water the fig.");

    const meal = db.prepare(`INSERT INTO meals
      (household_id, person_id, meal_date, slot, title, notes)
      VALUES (1, ?, ?, ?, ?, ?)`);
    meal.run(2, "2026-12-05", "dinner", "Pasta and salad", "Sample dinner.");
    meal.run(1, "2026-12-06", "breakfast", "Oatmeal with berries", "");
    meal.run(2, "2026-12-06", "lunch", "Lentil soup", "Leftovers from last night.");
    meal.run(1, "2026-12-06", "dinner", "Vegetable stir-fry", "Use the market greens.");
    meal.run(2, "2026-12-07", "breakfast", "Toast and fruit", "");

    const workout = db.prepare(`INSERT INTO workouts
      (person_id, workout_date, activity, minutes, notes) VALUES (?, ?, ?, ?, ?)`);
    workout.run(2, "2026-12-02", "Bodyweight strength", 30, "Sample session at home.");
    workout.run(1, "2026-12-04", "Easy jog", 25, "Around the block.");
    workout.run(2, "2026-12-05", "Bike ride", 40, "To the river path.");
    workout.run(1, "2026-12-06", "Stretching", 15, "After the market.");

    const note = db.prepare(`INSERT INTO notes
      (author_id, household_id, title, body, updated_at) VALUES (?, ?, ?, ?, ?)`);
    note.run(1, 1, "House plants", "The fig by the window likes water on Sundays. This note is sample data.", "2026-12-06T00:00:00.000Z");
    note.run(1, null, "Reading list", "Finish the library novel before book club.", "2026-12-05T00:00:00.000Z");
    note.run(2, null, "Market list", "Oats, oranges, and dish soap. Sample only.", "2026-12-06T00:00:00.000Z");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
