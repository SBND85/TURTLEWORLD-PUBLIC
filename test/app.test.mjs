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

test("a new household starts empty and keeps private notes apart", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "turtleworld-"));
  const app = await start({ host: "127.0.0.1", port: 0, dbPath: path.join(dir, "app.sqlite") });
  try {
    const open = await json(`${app.url}/api/budget?month=2026-12`);
    assert.equal(open.status, 401);
    const directory = await json(`${app.url}/api/people`);
    assert.deepEqual(directory.body.people, []);

    const createdHome = await json(`${app.url}/api/household`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Mina", householdName: "Home" }),
    });
    assert.equal(createdHome.status, 201);
    const cookie = createdHome.cookie.split(";")[0];

    const budget = await json(`${app.url}/api/budget?month=2026-12`, { headers: { cookie } });
    assert.deepEqual(budget.body.entries, []);
    const notes = await json(`${app.url}/api/notes`, { headers: { cookie } });
    assert.deepEqual(notes.body.notes, []);

    const entry = await json(`${app.url}/api/budget`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        date: "2026-12-06",
        kind: "expense",
        category: "Groceries",
        amount: "3.25",
        memo: "Apples",
      }),
    });
    assert.equal(entry.status, 201);
    const again = await json(`${app.url}/api/household`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Jun", householdName: "Other" }),
    });
    assert.equal(again.status, 409);

    await json(`${app.url}/api/notes`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ title: "Private list", body: "Only Mina", visibility: "private" }),
    });
    await json(`${app.url}/api/notes`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ title: "Shared list", body: "Everyone here", visibility: "household" }),
    });
    const added = await json(`${app.url}/api/people`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Jun" }),
    });
    assert.equal(added.status, 201);
    const switched = await json(`${app.url}/api/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ personId: added.body.id }),
    });
    const otherCookie = switched.cookie.split(";")[0];
    const visible = await json(`${app.url}/api/notes`, { headers: { cookie: otherCookie } });
    const titles = visible.body.notes.map((note) => note.title);
    assert.deepEqual(titles, ["Shared list"]);

    const page = await fetch(`${app.url}/`);
    const script = await fetch(`${app.url}/app.js`);
    const html = await page.text() + await script.text();
    assert.equal(page.status, 200);
    assert.match(html, /Turtleworld/);
    assert.match(html, /starts empty/);
    assert.doesNotMatch(html, /kgodgom|OWNER_EMAIL|PARTNER_EMAIL|ANTHROPIC|GOOGLE_CLIENT/i);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
