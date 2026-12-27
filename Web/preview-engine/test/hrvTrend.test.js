import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { executePackageInNode } from "../src/node.js";
import { decodeManifest, newManifest, validateManifest } from "../src/package/manifest.js";

const template = new URL("../../../Shared/ScriptWidgetRuntime/Resource/Script.bundle/template/HRV Trend/", import.meta.url);
const files = Object.fromEntries(["widget.json", "main.jsx"].map(path => [path, fs.readFileSync(new URL(path, template), "utf8")]));

test("HRV declaration is explicit, versioned and rejects malformed metrics", () => {
  const manifest = decodeManifest(files["widget.json"]).manifest;
  assert.ok(manifest);
  assert.equal(validateManifest(manifest, ["widget.json", "main.jsx"]).valid, true);
  for (const patch of [
    { permissions: [] },
    { minimumRuntimeVersion: "1.10" },
    { healthMetrics: [] },
    { healthMetrics: ["hrvSDNN", "hrvSDNN"] },
    { healthMetrics: ["hrvRMSSD"] },
  ]) assert.equal(validateManifest({ ...manifest, ...patch }, ["widget.json", "main.jsx"]).valid, false);
  assert.match(decodeManifest(JSON.stringify({ ...newManifest("Invalid"), healthMetrics: true })).error, /healthMetrics/);
});

test("HRV preview renders latest and trends with simulated readings only", async () => {
  const timestamp = new Date(Date.now() - 3600_000).toISOString();
  const fixtures = { health: {}, api: {
    "$health.latestMeasurement": { value: { metric: "hrvSDNN", value: 52, unit: "ms", hasSamples: true, start: timestamp, end: timestamp } },
    "$health.dailyStatistics": { value: { metric: "hrvSDNN", unit: "ms", aggregation: "average", timeZone: "UTC", items: [
      { date: "2026-01-01", value: 45, hasSamples: true },
      { date: "2026-01-02", value: null, hasSamples: false },
      { date: "2026-01-03", value: 52, hasSamples: true },
    ] } },
  } };
  for (const family of ["small", "medium", "large", "extraLarge", "extraLargePortrait", "accessoryInline", "accessoryCircular", "accessoryRectangular"]) {
    const result = await executePackageInNode({ files, fixtures, environments: { "widget-size": family } });
    assert.equal(result.error, null, `${family}: ${result.error?.message}`);
    assert.match(result.tree, /HRV|52/);
  }
});

test("HRV calls cannot run from an older health package", async () => {
  const manifest = { ...newManifest("Old health"), permissions: ["health"], minimumRuntimeVersion: "1.10" };
  const source = 'try { await $health.latestMeasurement({metric:"hrvSDNN"}); $render(<text>leaked</text>); } catch (error) { $render(<text>{String(error)}</text>); }';
  const result = await executePackageInNode({ files: { "widget.json": JSON.stringify(manifest), "main.jsx": source }, fixtures: { health: {} } });
  assert.equal(result.error, null);
  assert.match(result.tree, /permission_denied/);
  assert.doesNotMatch(result.tree, /leaked/);
});

test("missing HRV samples stay empty instead of becoming zero or denied", async () => {
  const fixtures = { health: {}, api: {
    "$health.latestMeasurement": { value: { metric: "hrvSDNN", value: null, unit: "ms", hasSamples: false, start: "", end: "" } },
    "$health.dailyStatistics": { value: { metric: "hrvSDNN", unit: "ms", aggregation: "average", timeZone: "UTC", items: [] } },
  } };
  for (const family of ["small", "medium", "large"]) {
    const result = await executePackageInNode({ files, fixtures, environments: { "widget-size": family } });
    assert.equal(result.error, null, `${family}: ${result.error?.message}`);
    assert.match(result.tree, /No shared samples/);
    assert.doesNotMatch(result.tree, /permission denied|0 ms/i);
  }
});
