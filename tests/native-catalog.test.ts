import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseCatalog } from "../src/model.ts";

const helper = resolve("assets/app-catalog");
const fixtureParent = resolve("build/test-fixtures");
mkdirSync(fixtureParent, { recursive: true });
const xmlEscape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function fixtureApp(root: string, name: string, options: { wrapped?: boolean; background?: boolean; menuBar?: boolean; emptyDisplayName?: boolean; emptyBundleName?: boolean } = {}) {
  const path = join(root, `${name}.app`);
  const bundle = options.wrapped ? join(path, "Wrapper", "Inner.app") : join(path, "Contents");
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, "Info.plist"), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleName</key><string>${options.emptyBundleName ? '' : xmlEscape(name)}</string><key>CFBundleIdentifier</key><string>test.taglauncher.fixture</string><key>CFBundleExecutable</key><string>fixture</string><key>CFBundlePackageType</key><string>APPL</string>${options.emptyDisplayName ? '<key>CFBundleDisplayName</key><string>   </string>' : ''}${options.background ? '<key>LSBackgroundOnly</key><true/>' : ''}${options.menuBar ? '<key>LSUIElement</key><true/>' : ''}</dict></plist>`);
  if (options.wrapped) symlinkSync("Wrapper/Inner.app", join(path, "WrappedBundle"));
  return path;
}

function setTags(path: string, tags: string[]) {
  const xml = `<?xml version="1.0"?><plist version="1.0"><array>${tags.map((tag) => `<string>${xmlEscape(tag)}</string>`).join("")}</array></plist>`;
  execFileSync("/usr/bin/xattr", ["-wx", "com.apple.metadata:_kMDItemUserTags", Buffer.from(xml).toString("hex"), path]);
}

function scan(root: string) {
  return parseCatalog(execFileSync(helper, ["--roots-json", JSON.stringify([root])], { encoding: "utf8" }));
}

test("native reader sees live Finder tag creation, moves, colors and removal on isolated fixtures", (t) => {
  const root = mkdtempSync(join(fixtureParent, "tags-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const editor = fixtureApp(root, "Editor & 'Tool'");
  setTags(editor, ["app.moonbeam\n2", "app.aurora\n0", "app.aurora\n0"]);
  assert.deepEqual(scan(root).applications[0].finderTags, ["app.aurora", "app.moonbeam"]);
  setTags(editor, ["app.brand-new", "app.sunbeam"]);
  assert.deepEqual(scan(root).applications[0].finderTags, ["app.brand-new", "app.sunbeam"]);
  execFileSync("/usr/bin/xattr", ["-d", "com.apple.metadata:_kMDItemUserTags", editor]);
  assert.deepEqual(scan(root).applications[0].finderTags, []);
});

test("wrapped iPhone apps and app aliases retain outer tags and occur once", (t) => {
  const root = mkdtempSync(join(fixtureParent, "wrapped-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ios = fixtureApp(root, "Wrapped Zinnia", { wrapped: true });
  setTags(ios, ["app.Zinnia"]);
  symlinkSync(ios, join(root, "Alias.app"));
  const catalog = scan(root);
  assert.equal(catalog.applications.length, 1);
  assert.equal(catalog.applications[0].path, ios);
  assert.deepEqual(catalog.applications[0].finderTags, ["app.Zinnia"]);
  assert.deepEqual(catalog.issues, []);
});

test("bundle-internal helpers are hidden; tagged background tools and ordinary menu bar apps remain", (t) => {
  const root = mkdtempSync(join(fixtureParent, "helpers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const host = fixtureApp(root, "Host");
  fixtureApp(join(host, "Contents", "Helpers"), "Inner Helper");
  const background = fixtureApp(root, "Background", { background: true });
  fixtureApp(root, "Menu Bar", { menuBar: true });
  assert.deepEqual(scan(root).applications.map((app) => app.name).sort(), ["Host", "Menu Bar"]);
  setTags(background, ["app.meteor"]);
  assert.deepEqual(scan(root).applications.map((app) => app.name).sort(), ["Background", "Host", "Menu Bar"]);
});

test("corrupt tag data is reported rather than silently treated as Untagged", (t) => {
  const root = mkdtempSync(join(fixtureParent, "corrupt-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bad = fixtureApp(root, "Broken Tags");
  fixtureApp(root, "Good");
  execFileSync("/usr/bin/xattr", ["-wx", "com.apple.metadata:_kMDItemUserTags", "00010203", bad]);
  const catalog = scan(root);
  assert.deepEqual(catalog.applications.map((app) => app.name), ["Good"]);
  assert.equal(catalog.issues.length, 1);
  assert.equal(catalog.issues[0].path, bad);
});

test("empty display names fall back to bundle names or filenames instead of invalidating the catalog", (t) => {
  const root = mkdtempSync(join(fixtureParent, "empty-names-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  fixtureApp(root, "Named App", { emptyDisplayName: true });
  fixtureApp(root, "Filename Fallback", { emptyDisplayName: true, emptyBundleName: true });
  const catalog = scan(root);
  assert.deepEqual(catalog.applications.map((app) => app.name).sort(), ["Filename Fallback", "Named App"]);
  assert.deepEqual(catalog.issues, []);
});

test("invalid helper arguments fail without scanning or launching applications", () => {
  for (const args of [["--unknown", "x"], ["--roots-json", "null"], ["--roots-json", '["relative"]'], ["--prefix", "app."]]) {
    const result = spawnSync(helper, args, { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
  }
});

test("tagged helpers appear regardless of tag style", (t) => {
  const root = mkdtempSync(join(fixtureParent, "prefix-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  setTags(fixtureApp(root, "Artist", { background: true }), ["#Sketch"]);
  setTags(fixtureApp(root, "Color", { background: true }), ["Red\n6"]);
  fixtureApp(root, "Hidden", { background: true });
  assert.deepEqual(scan(root).applications.map(a => a.finderTags), [["#Sketch"], ["Red"]]);
});
