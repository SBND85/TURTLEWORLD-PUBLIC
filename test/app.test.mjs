import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { start } from "../src/server.mjs";

async function json(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  return { status: response.status, body, cookie: response.headers.get("set-cookie") };
}

test("sample people share a household and keep private notes apart", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "turtleworld-"));
  const app = await start({ host: "127.0.0.1", port: 0, dbPath: path.join(dir, "app.sqlite") });
  try {
    const open = await json(`${app.url}/api/budget?month=2026-12`);
    assert.equal(open.status, 401);

    const directory = await json(`${app.url}/api/people`);
    assert.deepEqual(directory.body.people.map((person) => person.name), ["Avery Chen", "Riley Okonkwo"]);
    assert.ok(directory.body.people.every((person) => person.email.endsWith("@example.invalid")));

    const login = await json(`${app.url}/api/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ personId: 2 }),
    });
    assert.equal(login.status, 200);
    const cookie = login.cookie.split(";")[0];

    const notes = await json(`${app.url}/api/notes`, { headers: { cookie } });
    const titles = notes.body.notes.map((note) => note.title);
    assert.ok(titles.includes("House plants"));
    assert.ok(titles.includes("Market list"));
    assert.equal(titles.includes("Reading list"), false);

    const created = await json(`${app.url}/api/budget`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        date: "2026-12-06",
        kind: "expense",
        category: "Groceries",
        amount: "3.25",
        memo: "Sample apples",
      }),
    });
    assert.equal(created.status, 201);

    const budget = await json(`${app.url}/api/budget?month=2026-12`, { headers: { cookie } });
    assert.ok(budget.body.entries.some((entry) => entry.memo === "Sample apples" && entry.amount_cents === 325));
    assert.ok(budget.body.entries.some((entry) => entry.memo === "Sample paycheck" && entry.author_name === "Avery Chen"));

    const rejected = await json(`${app.url}/api/workouts`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ date: "2026-12-06", activity: "Marathon", minutes: 10, notes: "" }),
    });
    assert.equal(rejected.status, 400);

    const page = await fetch(`${app.url}/`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Turtleworld/);
    assert.doesNotMatch(html, /kgodgom|OWNER_EMAIL|PARTNER_EMAIL|ANTHROPIC|GOOGLE_CLIENT/i);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
