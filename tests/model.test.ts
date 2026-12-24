import assert from "node:assert/strict";
import test from "node:test";
import { categoriesFor, deriveCategories, inScope, parseCatalog, type ApplicationRecord } from "../src/model.ts";

const app = (name: string, finderTags: string[]): ApplicationRecord => ({ name, finderTags, path: `/Applications/${name}.app` });

test("derive categories from arbitrary app.* tags while preserving English spelling", () => {
  const records = [app("One", ["app.Aster", "app.new.category", "app.Aster"]), app("Two", ["app.new.category"]), app("Three", ["app.Zinnia"])];
  assert.deepEqual(deriveCategories(records, "app."), [
    { id: "app.Aster", name: "Aster", count: 1 },
    { id: "app.new.category", name: "new.category", count: 2 },
    { id: "app.Zinnia", name: "Zinnia", count: 1 },
  ]);
});

test("moving an app between tags updates both category counts without stored configuration", () => {
  const records = [app("Editor", ["app.moonbeam"]), app("Browser", ["app.orbits"])];
  assert.equal(deriveCategories(records).find((c) => c.id === "app.moonbeam")?.count, 1);
  records[0].finderTags = ["app.sunbeam", "app.aurora"];
  assert.equal(deriveCategories(records).some((c) => c.id === "app.moonbeam"), false);
  assert.deepEqual(categoriesFor(records[0]), ["app.aurora", "app.sunbeam"]);
  assert.equal(inScope(records[0], { kind: "tag", tag: "app.aurora" }), true);
  assert.equal(inScope(records[0], { kind: "tag", tag: "app.sunbeam" }), true);
});

test("Finder color tags count as categories", () => {
  assert.equal(inScope(app("Colored", ["Red"]), { kind: "untagged" }), false);
  assert.equal(inScope(app("Categorized", ["app.stardust", "Red"]), { kind: "untagged" }), false);
});

test("all-app scope includes every application, while category scope stays isolated", () => {
  const records = [app("Editor", ["app.moonbeam"]), app("Editor Pro", ["app.sunbeam"]), app("No tag", [])];
  assert.equal(records.filter((a) => inScope(a, { kind: "all" })).length, 3);
  assert.deepEqual(records.filter((a) => inScope(a, { kind: "tag", tag: "app.moonbeam" })), [records[0]]);
  assert.deepEqual(records.filter((a) => inScope(a, { kind: "tag", tag: "app.sunbeam" })), [records[1]]);
});

test("catalog parser rejects corrupt or ambiguous helper output", () => {
  const valid = { version: 1, applications: [app("Normal", ["app.aurora"])], issues: [] };
  assert.equal(parseCatalog(JSON.stringify(valid)).applications.length, 1);
  for (const value of [null, { ...valid, version: 2 }, { ...valid, applications: [app("Bad", []) , app("Bad", [])] }, { ...valid, applications: [{ ...app("Bad", []), path: "relative.app" }] }, { ...valid, issues: [{}] }]) {
    assert.throws(() => parseCatalog(JSON.stringify(value)));
  }
});

test("the prefix only changes labels, including for mixed tag styles", () => {
  const apps = [app("Canvas", ["#Sketch", "#Sketch", "##Art", "#", "Red", ""]), app("Paper", [])];
  const full = deriveCategories(apps);
  assert.ok(full.every(c => c.id === c.name));
  assert.deepEqual(deriveCategories(apps, ""), full);
  const short = deriveCategories(apps, "#");
  assert.deepEqual(Object.fromEntries(short.map(c => [c.id, c.name])), {
    "#Sketch": "Sketch", "##Art": "#Art", "#": "#", Red: "Red",
  });
  assert.ok(inScope(apps[1], { kind: "untagged" }));
  assert.ok(!inScope(apps[0], { kind: "untagged" }));
});

test("colliding tags keep their full names, counts and independent membership", () => {
  const apps = [app("Lyre", ["app.music"]), app("Echo", ["music"]), app("Keys", ["app.music", "music"])];
  assert.deepEqual(deriveCategories(apps, "app."), [
    { id: "app.music", name: "app.music", count: 2 },
    { id: "music", name: "music", count: 2 },
  ]);
  assert.deepEqual(apps.filter(a => inScope(a, { kind: "tag", tag: "music" })), [apps[1], apps[2]]);
  assert.deepEqual(apps.filter(a => inScope(a, { kind: "tag", tag: "app.music" })), [apps[0], apps[2]]);
  assert.equal(deriveCategories([apps[0]], "app.")[0].name, "music");
  const nested = deriveCategories([...apps, app("Note", ["app.app.music"])], "app.");
  assert.ok(nested.every(c => c.id === c.name));
});
