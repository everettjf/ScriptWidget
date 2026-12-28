// Verify that the HRV template and its editable Web mocks work in the built Studio.
// Usage: npm run build && node scripts/hrv-smoke.ts [screenshot.png]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clickReady, launchChrome, serveDirectory } from "../../preview-engine/scripts/lib/chrome.mjs";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const server = await serveDirectory(dist);
const chrome = await launchChrome({ width: 1440, height: 1200, scale: 1 });
const page = await chrome.newPage();

try {
  await page.goto(`${server.origin}/index.html`);
  await page.waitFor("!!document.querySelector('.sw-widget')", 20000);
  await clickReady(page, "document.getElementById('open-templates')");
  await page.waitFor("!!document.getElementById('template-search')");
  await page.evaluate("(() => { const input=document.getElementById('template-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'HRV Trend'); input.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await page.waitFor("[...document.querySelectorAll('.template-card')].some(card=>card.textContent.includes('HRV Trend'))");
  const card = await page.evaluate<string>("[...document.querySelectorAll('.template-card')].find(card=>card.textContent.includes('HRV Trend')).textContent");
  assert.match(card, /iPhone & iPad · v27\.3\.0 planned · Web mock/);
  await page.evaluate("[...document.querySelectorAll('.template-card')].find(card=>card.textContent.includes('HRV Trend')).click()");
  await page.waitFor("!!document.getElementById('template-copy') && !!document.querySelector('#template-detail .sw-widget')", 20000);
  const detail = await page.evaluate<string>("document.getElementById('template-detail').textContent");
  assert.match(detail, /iPadOS 17\+/);
  assert.match(detail, /Apple app version has not been released yet/);
  await clickReady(page, "document.getElementById('template-copy')");
  await page.waitFor("!document.getElementById('template-detail') && document.querySelector('.sw-widget')?.textContent.includes('HRV')", 20000);
  await clickReady(page, "[...document.querySelectorAll('[role=tab]')].find(tab=>tab.textContent==='Mock Data')");
  await page.waitFor("document.getElementById('mock-data-panel')?.offsetParent!==null");
  await page.evaluate("(() => { const input=document.getElementById('mock-api'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(input,'$health.dailyStatistics.hrvSDNN'); input.dispatchEvent(new Event('change',{bubbles:true})); })()");
  await page.waitFor("document.getElementById('mock-response-json')?.value.includes('hrvSDNN')");
  const mock = await page.evaluate<string>("document.getElementById('mock-response-json').value");
  assert.equal(JSON.parse(mock).unit, "ms");
  assert.match(await page.evaluate<string>("document.getElementById('mock-data-panel').textContent"), /ScriptWidget 27\.3\.0/);
  await clickReady(page, "[...document.querySelectorAll('#mock-data-panel button')].find(button=>button.textContent==='No shared data')");
  await page.waitFor("document.querySelector('.sw-widget')?.textContent.includes('No shared samples')", 20000);
  await clickReady(page, "[...document.querySelectorAll('#mock-data-panel button')].find(button=>button.textContent==='Sample success')");
  await page.waitFor("document.querySelector('.sw-widget')?.textContent.includes('52') && !document.querySelector('.sw-widget')?.textContent.includes('No shared samples')", 20000);
  await clickReady(page, "document.getElementById('install-package')");
  await page.waitFor("!!document.getElementById('install-dialog')");
  assert.match(await page.evaluate<string>("document.getElementById('install-dialog').textContent"), /current App Store build cannot run this package/);
  await page.evaluate("document.querySelector('#install-dialog button[data-slot=dialog-close], #install-dialog button').click()");
  await page.waitFor("!document.getElementById('install-dialog')");
  if (process.argv[2]) fs.writeFileSync(process.argv[2], await page.screenshot());
  const errors = page.consoleMessages.filter(line => line.startsWith("exception") || line.startsWith("error"));
  assert.deepEqual(errors, []);
  console.log("✓ HRV Web mock: platform label, Gallery preview, editable metric, no-data and sample states passed");
} finally {
  await chrome.close();
  server.close();
}
