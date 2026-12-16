const assert = require("node:assert/strict");
const { once } = require("node:events");
const { join } = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { createBattleServer } = require("../battle-server/server.cjs");
const { loadCatalog } = require("../battle-server/catalog.cjs");

async function main() {
  const catalog = loadCatalog();
  const byPrompt = new Map(["database-final-practical", "data-mining-final-practical"].flatMap(id =>
    catalog.get(id).questions.map(question => [question.prompt, question])));
  const server = createBattleServer({ development: true, catalog, roundMs: 5000, writtenRoundMs: 12_000 });
  server.http.listen(0, "127.0.0.1");
  await once(server.http, "listening");
  const url = "http://127.0.0.1:" + server.http.address().port + "/battle/";
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true });
    const host = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const guest = await browser.newPage({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    const shots = process.env.BATTLE_SCREENSHOTS;
    const errors = [];
    for (const page of [host, guest]) page.on("pageerror", error => errors.push(error.message));
    await host.goto(url);
    await host.locator("#create-form [name=name]").fill("部屋主");
    await host.locator("#set-summary").filter({ hasText: "1セット選択" }).waitFor();
    await host.locator("#set-summary").click();
    await host.getByRole("button", { name: "すべて選択" }).click();
    assert.ok(await host.getByRole("checkbox", { checked: true }).count() > 10);
    await host.getByRole("button", { name: "選択を解除" }).click();
    assert.ok(await host.getByRole("button", { name: "部屋を作る" }).isDisabled());
    await host.getByRole("checkbox", { name: "データベース 期末 実践問題", exact: true }).check();
    await host.getByRole("checkbox", { name: "データマイニング 期末 実践問題", exact: true }).check();
    await host.setViewportSize({ width: 320, height: 720 });
    assert.equal(await host.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (shots) await host.screenshot({ path: join(shots, "battle-set-picker.png"), fullPage: true });
    await host.setViewportSize({ width: 1280, height: 800 });
    await host.locator("#set-summary").click();
    assert.equal(await host.locator("#count").inputValue(), "5");
    await host.getByRole("button", { name: "部屋を作る" }).click();
    await host.getByText("あと1人で対戦できます。", { exact: false }).waitFor();
    assert.ok(await host.getByRole("button", { name: "対戦を始める" }).isDisabled());
    await guest.goto(host.url());
    assert.equal(await guest.locator("#room-code").inputValue(), await host.locator("#code").innerText());
    await guest.locator("#join-form [name=name]").fill("参加者");
    await guest.getByRole("button", { name: "参加する" }).click();
    await guest.locator("#scores li").nth(1).waitFor();
    await host.getByRole("button", { name: "対戦を始める" }).click();
    await host.getByRole("radio").first().waitFor();
    await guest.getByRole("radio").first().waitFor();
    assert.ok(await host.locator("#prompt").evaluate(el => parseInt(getComputedStyle(el).fontSize, 10) >= 22));
    assert.equal(await guest.locator("#prompt").innerText(), await host.locator("#prompt").innerText());
    if (shots) {
      await host.screenshot({ path: join(shots, "battle-desktop.png"), fullPage: true });
      await guest.screenshot({ path: join(shots, "battle-mobile.png"), fullPage: true });
    }
    const sources = new Set();
    const prompts = [];
    for (let round = 1; round <= 5; round += 1) {
      for (const page of [host, guest]) {
        await page.getByRole("heading", { name: round + " / 5 問", exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        const prompt = await page.locator("#prompt").textContent();
        if (page === guest) prompts.push(prompt);
        const correct = byPrompt.get(prompt).answer;
        const options = await page.locator(".choice").allTextContents();
        let index = options.indexOf(correct);
        assert.notEqual(index, -1);
        if (page === guest && round <= 2) {
          if (round === 2) continue;
          index = options.findIndex(option => option !== correct);
        }
        await page.getByRole("radio").nth(index).check();
        await page.getByRole("button", { name: "回答する" }).click();
      }
      await host.getByText("答え合わせ", { exact: false }).waitFor();
      await guest.getByText("答え合わせ", { exact: false }).waitFor();
      assert.match(await guest.locator("#fastest-time").innerText(), /秒$/);
      sources.add(await guest.locator("#review-detail .review-set").innerText());
      assert.equal(await host.locator("#verdict").innerText(), "正解");
      assert.equal(await guest.locator("#verdict").innerText(), ["不正解", "未回答"][round - 1] || "正解");
      if (round === 1) {
        await guest.reload();
        await guest.getByText("答え合わせ", { exact: false }).waitFor();
        assert.equal(await guest.locator("#verdict").innerText(), "不正解");
        if (shots) await guest.screenshot({ path: join(shots, "battle-mobile-review.png"), fullPage: true });
      }
      await host.getByRole("button", { name: round === 5 ? "結果を見る" : "次の問題へ" }).click();
    }
    assert.equal(sources.size, 2);
    await host.getByRole("heading", { name: "対戦結果" }).waitFor();
    await guest.getByRole("heading", { name: "対戦結果" }).waitFor();
    assert.match(await guest.locator("#waiting").innerText(), /3 \/ 5点/);
    assert.match(await host.locator("#missed-note").innerText(), /^正解 5問/);
    assert.deepEqual(await host.locator(".missed-prompt").allTextContents(), prompts);
    assert.deepEqual(await guest.locator(".missed-prompt").allTextContents(), prompts);
    await guest.locator("#missed-only").check();
    assert.deepEqual(await guest.locator(".missed-prompt:visible").allTextContents(), prompts.slice(0, 2));
    assert.match(await guest.locator("#missed-note").innerText(), /不正解 1問 ／ 未回答 1問/);
    await guest.reload();
    await guest.getByRole("heading", { name: "今回の回答履歴" }).waitFor();
    assert.deepEqual(await guest.locator(".missed-prompt:visible").allTextContents(), prompts);
    const first = guest.locator("#missed-questions details").first();
    await first.locator("summary").click();
    assert.ok(await first.getByText("あなたの回答", { exact: true }).isVisible());
    assert.equal(await first.locator(".feedback-answer-value").first().textContent(), byPrompt.get(prompts[0]).answer);
    assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (shots) await guest.screenshot({ path: join(shots, "battle-mobile-results.png"), fullPage: true });
    await host.getByRole("button", { name: "もう一度対戦する" }).click();
    await guest.getByRole("heading", { name: "参加待ち" }).waitFor();
    await guest.getByRole("button", { name: "退出" }).click();
    await guest.getByRole("button", { name: "参加する" }).waitFor();
    await host.getByRole("button", { name: "退出" }).click();
    await host.locator("#set-summary").click();
    await host.getByRole("button", { name: "選択を解除" }).click();
    await host.getByRole("checkbox", { name: "データマイニング 小テスト4", exact: true }).check();
    await host.getByRole("checkbox", { name: "記述問題も出す" }).check();
    await host.locator("#count").selectOption("1");
    await host.getByRole("button", { name: "部屋を作る" }).click();
    await host.getByRole("heading", { name: "参加待ち" }).waitFor();
    await guest.goto(host.url());
    await guest.locator("#join-form [name=name]").fill("参加者");
    await guest.getByRole("button", { name: "参加する" }).click();
    await host.getByRole("button", { name: "対戦を始める" }).click();
    const input = guest.getByRole("textbox", { name: "記述の回答" });
    await input.waitFor();
    assert.match(await guest.locator("#timer").innerText(), /残り 1\d 秒/);
    assert.equal(await guest.getByRole("radio").count(), 0);
    const writtenPrompt = await guest.locator("#prompt").textContent();
    const answer = catalog.get("data-mining-quiz4").written.find(question => question.prompt === writtenPrompt).answer;
    if (shots) await host.screenshot({ path: join(shots, "battle-written-desktop.png"), fullPage: true });
    await input.fill(answer);
    await guest.getByRole("button", { name: "回答する" }).click();
    await guest.getByText("全員の回答か時間切れを待っています。").waitFor();
    await host.getByRole("textbox", { name: "記述の回答" }).fill(answer);
    await host.getByRole("button", { name: "回答する" }).click();
    await guest.getByText("最速回答", { exact: true }).waitFor();
    assert.match(await guest.locator("#fastest-time").innerText(), /参加者 ／ .+秒/);
    if (shots) await guest.screenshot({ path: join(shots, "battle-speed-mobile.png"), fullPage: true });
    await host.getByRole("button", { name: "結果を見る" }).click();
    await guest.getByRole("heading", { name: "対戦結果" }).waitFor();
    assert.match(await guest.locator("#scores li").first().innerText(), /1位.*参加者/);
    assert.match(await guest.locator("#scores li").last().innerText(), /2位.*部屋主/);
    assert.equal(await guest.locator("#scores .score-time").count(), 2);
    assert.match(await guest.locator("#waiting").innerText(), /1位！/);
    assert.equal(await guest.locator(".missed-prompt").textContent(), writtenPrompt);
    assert.equal(await guest.locator(".missed-label").textContent(), "第1問 · 正解");
    assert.deepEqual(errors, []);
    console.log("Browser battle passed: mobile + desktop, taps, written round, private review, fastest time and tiebreak");
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
