import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const backend = fileURLToPath(new URL("../../backend/", import.meta.url));
const frontend = fileURLToPath(new URL("../", import.meta.url));
let buildDir, server, api, vite, site, browser;

async function startBackend(port, staffKey) {
  const env = { ...process.env, FOUNDIT_DB: path.join(buildDir, "test.sqlite3") };
  delete env.FOUNDIT_STAFF_KEY;
  if (staffKey) env.FOUNDIT_STAFF_KEY = staffKey;
  server = spawn(path.join(buildDir, "foundit.exe"), ["--port", String(port)], {
    windowsHide: true, stdio: ["ignore", "pipe", staffKey === "" ? "ignore" : "inherit"], env
  });
  let output = "";
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("C server did not start")), 10000);
    server.once("error", error => { clearTimeout(timer); reject(error); });
    server.once("exit", code => {
      clearTimeout(timer);
      reject(new Error("C server exited with code " + code));
    });
    server.stdout.on("data", chunk => {
      output += chunk;
      const ready = output.match(/listening on (http:\/\/127\.0\.0\.1:\d+)\r?\n/);
      if (ready) { clearTimeout(timer); resolve(ready[1]); }
    });
  });
}

async function stopBackend() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill();
  await exited;
}

before(async () => {
  buildDir = await mkdtemp(path.join(tmpdir(), "foundit-test-"));
  execFileSync("cmd.exe", ["/d", "/c", "build.cmd"], {
    cwd: backend, env: { ...process.env, FOUNDIT_BUILD_DIR: buildDir }, stdio: "inherit"
  });
  api = await startBackend(0);
  vite = await createServer({
    root: frontend, cacheDir: path.join(buildDir, "vite-cache"), logLevel: "silent",
    server: { port: 5174, strictPort: false, host: "127.0.0.1", proxy: { "/match": api, "/desk": api }, hmr: false }
  });
  await vite.listen();
  site = "http://127.0.0.1:" + vite.httpServer.address().port;
});

after(async () => {
  await browser?.close();
  await vite?.close();
  await stopBackend();
  if (buildDir) await rm(buildDir, { recursive: true, force: true, maxRetries: 5 });
});

function search(query) {
  return fetch(site + "/match", {
    method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: query
  });
}

for (const [query, ranking] of [
  ["black earbuds near canteen", [[1, 10], [2, 7]]],
  ["black earbuds near library", [[2, 10], [1, 7]]],
  ["blue water bottle near gym", [[3, 10], [4, 5]]],
  ["earbuds", [[1, 5], [2, 5]]],
  ["BLACK! AirPod, earbud, AIRPODS; canteen cafeteria black", [[1, 10], [2, 7]]],
  ["earbuds umbrella bottles", [[1, 5], [2, 5], [3, 5]]],
  ["green bottles library", [[4, 10], [3, 5]]],
  ["red umbrellas main-gate", [[5, 10]]],
  ["gray calculators lecture hall", [[6, 10]]],
  ["black chargers computer lab", [[7, 10]]],
  ["silver key near main gate", [[8, 10]]],
  ["brown wallets canteen", [[9, 10]]],
  ["white notebooks library", [[10, 10]]],
  ["key" + "é".repeat(58) + "!", [[8, 5]]]
]) {
  test("rank and explain: " + query, async () => {
    const response = await search(query);
    assert.equal(response.status, 200);
    const { matches } = await response.json();
    assert.deepEqual(matches.map(m => [m.id, m.score]), ranking);
    const reasons = { 5: ["item"], 7: ["item", "color"], 8: ["item", "location"], 10: ["item", "location", "color"] };
    for (const match of matches) {
      assert.deepEqual(match.reasons, reasons[match.score]);
      assert.match(match.foundDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(new Date(match.foundDate).toISOString().slice(0, 10), match.foundDate);
      assert.ok(match.pickupDesk.trim());
    }
  });
}

for (const [query, reason] of [
  ["black near library", "item_unrecognized"], ["keyboard near main gate", "item_unrecognized"],
  ["earbudslike", "item_unrecognized"], ["purple skateboard", "no_reports"], ["phones", "no_reports"]
]) {
  test("explain empty result: " + query, async () => {
    const response = await search(query);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { matches: [], emptyReason: reason });
  });
}

for (const [query, status] of [["", 400], ["...", 400], ["é".repeat(60), 400], ["a" + "é".repeat(60), 413]]) {
  test("validate HTTP " + status + " at " + Buffer.byteLength(query) + " bytes", async () => {
    const response = await search(query);
    assert.equal(response.status, status);
    assert.equal(typeof (await response.json()).error, "string");
  });
}

test("rank after the complete declared body arrives", { timeout: 5000 }, async () => {
  const socket = net.connect(Number(new URL(api).port), "127.0.0.1");
  try {
    await once(socket, "connect");
    socket.setEncoding("utf8");
    let response = "";
    socket.on("data", chunk => { response += chunk; });
    const done = once(socket, "end");
    socket.write("POST /match HTTP/1.1\r\nHost: localhost\r\nContent-Len");
    await delay(20);
    socket.write("gth: 26\r\n\r\nblack ear");
    await delay(20);
    socket.write("buds near canteen");
    await done;
    assert.equal(JSON.parse(response.split("\r\n\r\n")[1]).matches[0].score, 10);
  } finally { socket.destroy(); }
});

test("mobile search, guidance, validation, and recovery after an outage", async () => {
  browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 375, height: 800 }, timezoneId: "America/Los_Angeles" });
  await page.goto(site);
  const field = page.getByLabel("Item description");
  await page.keyboard.press("Tab");
  assert.equal(await field.evaluate(el => el === document.activeElement), true);
  await page.getByRole("button", { name: "Canteen" }).click();
  const first = page.locator(".cards > li").first();
  await first.getByRole("heading", { name: "Black AirPods case" }).waitFor();
  assert.equal(await first.locator("time").getAttribute("datetime"), "2026-11-26");
  assert.match(await first.locator("time").innerText(), /26/);
  await first.getByText("Student Services desk").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  for (const [query, heading] of [["black near library", "What did you lose?"], ["purple skateboard", "No matches found"]]) {
    await field.fill(query);
    await field.press("Enter");
    await page.getByRole("heading", { name: heading }).waitFor();
    assert.equal(await field.inputValue(), query);
  }
  for (const [query, message] of [["!!!", "Enter an item description"], ["a" + "é".repeat(60), "Shorten your description"]]) {
    await field.fill(query);
    await field.press("Enter");
    await page.locator("#validation").getByText(message, { exact: true }).waitFor();
    assert.equal(await field.getAttribute("aria-invalid"), "true");
  }
  await stopBackend();
  await page.getByRole("button", { name: "Library" }).click();
  await page.getByRole("heading", { name: "Search is unavailable" }).waitFor();
  assert.equal(await field.inputValue(), "black earbuds near library");
  await startBackend(new URL(api).port);
  await page.getByRole("button", { name: "Retry" }).click();
  await first.getByRole("heading", { name: "Black earbuds case" }).waitFor();
  await first.getByText("Library circulation desk").waitFor();
});

function desk(path, body, headers = { "X-FoundIt-Action": "desk" }) {
  return fetch(site + "/desk/" + path, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
}

test("intake validates fields, deduplicates retries, and keeps the return receipt private", async () => {
  const report = {
    title: 'Navy "Campus" backpack', category: "backpack", color: "blue", location: "Library",
    pickupDesk: "Gym reception", foundDate: "2026-11-25", receipt: randomUUID()
  };
  for (const fields of [{ title: " " }, { title: "é".repeat(49) }, { category: "unknown" },
    { color: "bluish" }, { location: "unknown" }, { pickupDesk: "" }, { foundDate: "2026-02-30" },
    { foundDate: "2099-12-31" }, { receipt: "FI-11" }]) {
    assert.equal((await desk("report", { ...report, ...fields })).status, 400);
  }
  assert.equal((await desk("report", report, {})).status, 400);
  const [first, replay] = await Promise.all([desk("report", report), desk("report", report)]);
  assert.equal(first.status, 200); assert.equal(replay.status, 200);
  const result = await first.json();
  assert.deepEqual(await replay.json(), result);
  assert.equal((await desk("report", { ...report, title: "Another backpack" })).status, 409);
  const found = await (await search("blue backpacks library")).json();
  assert.deepEqual(found.matches.map(m => m.id), [result.id]);
  assert.equal(found.matches[0].score, 10);
  assert.equal(found.matches[0].title, report.title);
  assert.ok(!JSON.stringify(found).includes(report.receipt));
  assert.equal((await desk("return", { receipt: "FI-" + result.id })).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await desk("return", report)).status, 200);
  assert.deepEqual((await (await search("FI-" + result.id)).json()).matches, []);
  assert.equal((await (await desk("report", report)).json()).returned, true);
});

test("desk handover survives a restart and closes a report from a different browser session", async () => {
  browser ??= await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await page.goto(site);
  await page.getByRole("link", { name: "Report a found item" }).click();
  await page.getByLabel("Public item title").fill("Black earbuds in a green sleeve");
  await page.getByLabel("Item category").selectOption("earbuds");
  await page.getByLabel("Color", { exact: true }).selectOption("black");
  await page.getByLabel("Found location").selectOption("Library");
  await page.getByLabel("Found date").fill("2026-11-25");
  await page.getByLabel("Pickup desk").selectOption("Library circulation desk");
  await page.getByRole("button", { name: "Save report" }).click();
  await page.getByRole("heading", { name: "Report recorded." }).waitFor();
  await page.reload();
  const code = await page.getByLabel("Private return receipt").inputValue();
  await stopBackend(); await startBackend(new URL(api).port);
  await page.getByRole("button", { name: "Find this report" }).click();
  const title = page.getByRole("heading", { name: "Black earbuds in a green sleeve" });
  await title.waitFor();
  const reference = await page.getByLabel("Item description").inputValue();
  assert.match(reference, /^FI-\d+$/);
  assert.equal(await page.locator(".report-id").innerText(), reference);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const byDescription = await (await search("earbuds library")).json();
  assert.deepEqual(byDescription.matches.map(m => m.title), ["Black earbuds in a green sleeve"]);

  const deskPage = await browser.newPage();
  await deskPage.goto(site + "/#return");
  await deskPage.getByLabel("Private return receipt").fill(code);
  await deskPage.getByRole("button", { name: "Check receipt" }).click();
  await deskPage.getByRole("heading", { name: "Black earbuds in a green sleeve" }).waitFor();
  await deskPage.getByRole("checkbox").check();
  await deskPage.getByRole("button", { name: "Confirm return" }).click();
  await deskPage.getByRole("heading", { name: "Return recorded." }).waitFor();
  await stopBackend(); await startBackend(new URL(api).port);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("heading", { name: "This item has been returned" }).waitFor();
  assert.equal((await (await search("earbuds library")).json()).matches.every(m => m.sample), true);
  await page.close(); await deskPage.close();
});

test("pilot desk requires a key, preserves existing reports, and separates inventory from public search", async () => {
  const item = {
    title: "Blue pilot backpack", category: "backpack", color: "blue", location: "Library",
    pickupDesk: "Library circulation desk", foundDate: "2026-11-25", receipt: randomUUID()
  };
  const original = await (await desk("report", item)).json();
  const port = new URL(api).port;
  const staffKey = randomUUID().replaceAll("-", "");
  const headers = { "X-FoundIt-Action": "desk", "X-FoundIt-Staff": staffKey };
  await stopBackend();
  await startBackend(port, staffKey);
  for (const [endpoint, body] of [
    ["inventory", { status: "available" }], ["report", item], ["return", { receipt: item.receipt }],
    ["receipt", { receipt: item.receipt }], ["return-by-id", { id: original.id }]
  ]) {
    assert.equal((await desk(endpoint, body)).status, 403);
  }
  assert.deepEqual((await (await search("black earbuds near library")).json()).matches, []);
  assert.deepEqual((await (await search("FI-1")).json()).matches, []);
  const inventory = await (await desk("inventory", { status: "available" }, headers)).json();
  assert.equal(inventory.reports[0].id, original.id);
  assert.ok(!JSON.stringify(inventory).includes(item.receipt));

  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await page.goto(site);
  await page.getByRole("link", { name: "Pickup desk staff" }).click();
  await page.getByLabel("Staff access key").fill("incorrect");
  await page.getByRole("button", { name: "Open inventory" }).click();
  await page.getByRole("alert").getByText("Enter a valid staff access key.").waitFor();
  await page.getByLabel("Staff access key").fill(staffKey);
  await page.getByRole("button", { name: "Open inventory" }).click();
  await page.getByRole("heading", { name: item.title }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("button", { name: "Record return" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirm return" }).click();
  await page.getByRole("status").getByText(`Return recorded for FI-${original.id}.`).waitFor();
  await page.getByRole("button", { name: "Returned", exact: true }).click();
  await page.getByRole("heading", { name: item.title }).waitFor();
  assert.equal((await (await search("FI-" + original.id)).json()).emptyReason, "returned");
  await page.getByLabel("Report reference").fill("FI-" + original.id);
  await page.getByRole("button", { name: "Find reference" }).click();
  await page.getByRole("heading", { name: item.title }).waitFor();
  await page.getByRole("button", { name: "Report a found item" }).click();
  await page.getByLabel("Public item title").fill("Pilot green umbrella");
  await page.getByLabel("Item category").selectOption("umbrella");
  await page.getByLabel("Color", { exact: true }).selectOption("green");
  await page.getByLabel("Found location").selectOption("Library");
  await page.getByLabel("Found date").fill("2026-11-25");
  await page.getByLabel("Pickup desk").selectOption("Library circulation desk");
  await page.getByRole("button", { name: "Save report" }).click();
  await page.getByRole("heading", { name: "Report recorded." }).waitFor();
  assert.equal(await page.getByLabel("Private return receipt").count(), 0);
  await page.getByRole("button", { name: "Back to inventory" }).click();
  await page.getByRole("heading", { name: "Pilot green umbrella" }).waitFor();
  await page.getByRole("button", { name: "Lock desk" }).click();
  await page.getByLabel("Staff access key").waitFor();
  await page.close();
  await stopBackend();
  await assert.rejects(startBackend(port, ""), /exited with code 1/);
  await startBackend(port, staffKey);
  assert.equal((await (await search("FI-" + original.id)).json()).emptyReason, "returned");
});
