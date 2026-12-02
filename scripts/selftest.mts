/**
 * Self-test of the app-compat rules (no dependencies needed).
 * Run: npm test   (node --experimental-strip-types scripts/selftest.mts)
 */
import assert from "node:assert/strict";
import {
  CATEGORY_SUGGESTIONS,
  compareVersions,
  isValidVersion,
  satisfies,
  stripPackageExtension,
  validateManifest,
  PERMISSIONS,
  SDK_VERSION,
} from "../lib/gratux.ts";
import { toRegistryEntry } from "../lib/registry.ts";
import type { ExtensionRecord } from "../lib/types.ts";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  -", name);
};

// ---- semver (mirrors Versions.kt) ------------------------------------------
test("semver validity", () => {
  assert.ok(isValidVersion("1.2.3"));
  assert.ok(isValidVersion("1.0.0-beta.1"));
  assert.ok(!isValidVersion("1.2"));
  assert.ok(!isValidVersion("v1.2.3")); // isValid does not strip "v"
});
test("semver compare", () => {
  assert.equal(compareVersions("1.2.0", "1.10.0"), -1);
  assert.equal(compareVersions("2.0.0", "1.99.99"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
});
test("ranges", () => {
  assert.ok(satisfies(SDK_VERSION, "^1.0.0"));
  assert.ok(satisfies(SDK_VERSION, "*"));
  assert.ok(satisfies(SDK_VERSION, ">=1.0.0 <2.0.0"));
  assert.ok(satisfies(SDK_VERSION, "~1.0.0"));
  assert.ok(!satisfies(SDK_VERSION, "^2.0.0"));
  assert.ok(!satisfies(SDK_VERSION, ">1.0.0"));
  assert.ok(satisfies(SDK_VERSION, "^2.0.0 || ^1.0.0"));
  assert.ok(satisfies("0.3.4", "^0.3.0"));
  assert.ok(!satisfies("0.4.0", "^0.3.0"));
});

// ---- permissions ---------------------------------------------------------------
test("permission list matches the app (27 entries)", () => {
  assert.equal(PERMISSIONS.length, 27);
  assert.equal(new Set(PERMISSIONS.map((p) => p.id)).size, 27);
});

// ---- manifest ----------------------------------------------------------------------
const good = {
  id: "gratux-samples.word-count",
  name: "Word Count",
  version: "1.0.0",
  publisher: "gratux-samples",
  description: "Live count",
  type: "typescript",
  engines: { gratux: "^1.0.0" },
  permissions: ["editor.read", "ui.statusbar"],
  activationEvents: ["onStartupFinished"],
};
const errorsOf = (m: unknown) => {
  const r = validateManifest(m);
  return r.ok ? [] : r.errors;
};

test("valid manifest", () => {
  const r = validateManifest(good);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.manifest.main, "dist/extension.js");
    assert.ok(r.manifest.hasCode);
    assert.deepEqual(r.manifest.permissions, ["editor.read", "ui.statusbar"]);
  }
});
test("publisher falls back to the id prefix", () => {
  const { publisher: _p, ...rest } = good;
  const r = validateManifest(rest);
  assert.ok(r.ok && r.manifest.publisher === "gratux-samples");
});
test("rejects bad id / version / permission / type / main", () => {
  assert.match(errorsOf({ ...good, id: "Nope" }).join(";"), /must look like 'publisher.name'/);
  assert.match(errorsOf({ ...good, id: "single" }).join(";"), /must look like/);
  assert.match(errorsOf({ ...good, version: "1.0" }).join(";"), /not semver/);
  assert.match(errorsOf({ ...good, permissions: ["editor.read", "root.everything"] }).join(";"), /unknown permission 'root.everything'/);
  assert.match(errorsOf({ ...good, type: "wasm" }).join(";"), /type must be one of/);
  assert.match(errorsOf({ ...good, main: "../evil.js" }).join(";"), /main must stay inside/);
});
test("rejects incompatible SDK range, warns when missing", () => {
  assert.match(errorsOf({ ...good, engines: { gratux: "^2.0.0" } }).join(";"), /requires Gratux SDK \^2.0.0/);
  const r = validateManifest({ ...good, engines: {} });
  assert.ok(r.ok && r.warnings.some((w) => w.includes("engines.gratux is missing")));
});
test("rejects newer schema", () => {
  assert.match(errorsOf({ ...good, schemaVersion: 2 }).join(";"), /newer than supported/);
});
test("declarative needs no main", () => {
  const r = validateManifest({ ...good, type: "declarative", activationEvents: [] });
  assert.ok(r.ok && !r.manifest.hasCode && r.manifest.main === "");
});
test("contribution checks", () => {
  const bad = errorsOf({
    ...good,
    contributes: {
      commands: [{ title: "x" }],
      menus: [{ command: "a.b", location: "nowhere" }],
      views: [{ id: "v", location: "left" }],
      languageServers: [{ id: "ls" }],
      keybindings: [{ key: "ctrl+k" }],
    },
  });
  assert.equal(bad.length, 5, bad.join("\n"));
  assert.ok(validateManifest({ ...good, contributes: { languages: ["js", "ts"] } }).ok); // legacy form
});
test("duplicate permissions collapse, activation defaults", () => {
  const r = validateManifest({ ...good, permissions: ["editor.read", "editor.read"], activationEvents: [] });
  assert.ok(r.ok && r.manifest.permissions.length === 1 && r.manifest.activationEvents[0] === "onStartupFinished");
});
test("listing metadata and platform.arch are read", () => {
  const r = validateManifest({
    ...good,
    categories: ["Editing", "Utility", "Editing"],
    license: "MIT",
    repository: "https://github.com/example/ext",
    icon: "https://example.com/icon.png",
    longDescription: "Long text",
    platform: { arch: ["AArch64", "x86_64", "mips"] },
  });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.manifest.categories, ["Editing", "Utility"]);
    assert.equal(r.manifest.license, "MIT");
    assert.equal(r.manifest.repository, "https://github.com/example/ext");
    assert.equal(r.manifest.icon, "https://example.com/icon.png");
    assert.equal(r.manifest.longDescription, "Long text");
    assert.deepEqual(r.manifest.supportedArchitectures, ["aarch64", "x86_64", "mips"]);
    assert.ok(r.warnings.some((w) => w.includes("unknown platform.arch 'mips'")));
  }
});
test("package download names accept .gxpkg and legacy .gxp", () => {
  assert.equal(stripPackageExtension("1.2.3.gxpkg"), "1.2.3");
  assert.equal(stripPackageExtension("1.2.3.gxp"), "1.2.3");
  assert.equal(stripPackageExtension("1.2.3"), "1.2.3");
});
test("category suggestions cover the bundled samples", () => {
  for (const category of ["Editing", "Utility", "Terminal", "Productivity", "Navigation", "UI"]) {
    assert.ok(CATEGORY_SUGGESTIONS.includes(category), category);
  }
});

// ---- registry output (keys read by LocalAssetRegistryProvider.parse) -------------------
const record: ExtensionRecord = {
  id: "gratux-samples.word-count",
  publisher: "gratux-samples",
  name: "Word Count",
  description: "Live count",
  longDescription: "",
  categories: ["Editing"],
  icon: "",
  repository: "",
  verified: true,
  published: true,
  createdAt: "",
  updatedAt: "",
  releases: [
    { version: "1.0.0", hash: "sha256:aa", size: 10, blobUrl: "x", date: "2026-12-01", notes: "n", permissions: ["editor.read"], sdk: "^1.0.0", type: "typescript", yanked: false },
    { version: "1.1.0", hash: "sha256:bb", size: 10, blobUrl: "x", date: "2026-12-02", notes: "n2", permissions: ["editor.read", "ui.statusbar"], sdk: "^1.0.0", type: "typescript", yanked: false },
    { version: "1.10.0", hash: "sha256:cc", size: 10, blobUrl: "x", date: "2026-12-03", notes: "bad", permissions: [], sdk: "*", type: "typescript", yanked: true },
  ],
};
test("registry entry shape and latest selection", () => {
  const e = toRegistryEntry(record, 7, "https://gratux.studic.in/")!;
  const topKeys = ["id", "name", "description", "version", "publisher", "type", "sdk", "categories", "permissions", "icon", "verified", "downloads", "releases", "longDescription", "repository"];
  assert.deepEqual(topKeys.filter((k) => !(k in e)), []);
  assert.equal(e.version, "1.1.0"); // yanked 1.10.0 is hidden
  assert.deepEqual(e.permissions, ["editor.read", "ui.statusbar"]);
  assert.equal(e.releases.length, 2);
  assert.equal(e.releases[0].package, "https://gratux.studic.in/api/v1/packages/gratux-samples.word-count/1.1.0.gxpkg");
  assert.ok(e.releases.every((r) => r.package.startsWith("https://") && r.hash.startsWith("sha256:")));
  assert.equal(e.downloads, 7);
});
test("drafts and fully yanked extensions are hidden", () => {
  assert.equal(toRegistryEntry({ ...record, published: false }, 0, "x"), null);
  assert.equal(toRegistryEntry({ ...record, releases: record.releases.map((r) => ({ ...r, yanked: true })) }, 0, "x"), null);
});

console.log(`\n${passed} tests passed`);
