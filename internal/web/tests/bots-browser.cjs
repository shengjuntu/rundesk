/* Real Tasks markup, app helpers, Bot panel and Chromium. API responses are fixtures. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const root = path.resolve(__dirname, "..");
const source = name => fs.readFileSync(path.join(root, name), "utf8");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN,
    headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-software-rasterizer"]
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("http://rundesk.test/", route => route.fulfill({contentType: "text/html",
      body: source("index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")}));
    await page.route("http://rundesk.test/**.css", route => route.fulfill({body: ""}));
    await page.goto("http://rundesk.test/");
    await page.evaluate(() => { window.rdText = text => text; window.rdFormat = text => text; });
    await page.addScriptTag({content: source("app.js").split("async function boot()")[0]});
    const mission = '检查专题 <img src=x onerror="alert(1)">';
    await page.evaluate(mission => {
      state.view = "tasks";
      const view = {
        appId: "news", key: "markets", epoch: 2, mission, enabled: true, judgment: "物价持平",
        evidence: [{title: "价格报告", ref: "https://data.example/test"}, {ref: "javascript:alert(1)"}],
        agenda: [{question: "新一轮报告何时发布？", dueAt: "2030-01-01T00:00:00Z"}],
        coverage: {status: "partial"}, action: {kind: "investigate", reason: "due", question: "核对来源", coverageUncertain: true},
        lastDecision: "investigate", quiet: false, history: [{kind:"observe", question:"观察价格"}]
      };
      window.calls = [];
      window.wire = view;
      window.failOnce = true;
      window.RunDeskDiagnostics = {request: async (url, options) => {
        window.calls.push([url, options.method || "GET", options.body]);
        if (url === "/api/v1/bots") return [view];
        if (url === "/api/v1/applications/news/bots/markets/feedback") {
          if (window.failOnce) { window.failOnce = false; throw Error("connection lost"); }
          view.quiet = JSON.parse(options.body).kind === "quieter";
          return view;
        }
        throw Error("Unexpected request " + url);
      }};
    }, mission);
    await page.addScriptTag({content: source("bots.js")});
    await page.evaluate(() => RunDeskBots.refresh());
    assert.equal(await page.evaluate(() => calls.length), 0);
    await page.click("#bot-panel > summary");
    const card = page.locator(".bot-card");
    await card.locator("summary").click();
    assert.equal(await card.locator("strong").textContent(), mission);
    assert.equal(await card.locator("img").count(), 0);
    assert.equal(await card.locator("a").count(), 1);
    assert.equal(await card.locator("a").getAttribute("href"), "https://data.example/test");
    for (const text of ["物价持平", "部分覆盖", "感知覆盖尚未确认", "核对来源", "新一轮报告何时发布？", "观察价格"]) {
      assert.ok((await card.textContent()).includes(text));
    }
    await card.getByRole("button", {name:"减少通知"}).click();
    await page.waitForFunction(() => document.querySelector("#bot-message").textContent === "connection lost");
    await card.getByRole("button", {name:"减少通知"}).click();
    await card.getByRole("button", {name:"恢复常规通知"}).waitFor({state:"visible"});
    const posts = await page.evaluate(() => calls.filter(row => row[1] === "POST").map(row => JSON.parse(row[2])));
    assert.equal(posts.length, 2);
    assert.equal(posts[0].requestId.length, 32);
    assert.deepEqual(posts[1], {epoch:2, kind:"quieter", requestId:posts[0].requestId});
    assert.deepEqual(errors, []);
    console.log("Bot panel: safe evidence, mission, agenda, action, history and feedback replay passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
