const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const mimeTypes = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json" };

async function startSet(page, name) {
  await page.locator("#setList .set-card").filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("button", { name: "このセットで始める", exact: true }).click();
}

async function checkCurrentAnswer(page, question) {
  if (question.type === "single") {
    await page.locator("#choices select").selectOption(question.answer);
  } else if (question.type === "multiple") {
    for (const answer of question.answer.split(/\s+\/\s+/)) await page.locator("#choices").getByRole("button", { name: answer, exact: true }).click();
  } else if (question.type === "matching") {
    for (const pair of question.answer.split(/\s+\/\s+/)) {
      const separator = pair.indexOf(" = ");
      const label = pair.slice(0, separator);
      const value = pair.slice(separator + 3);
      await page.getByLabel(`${label}の回答を選ぶ`, { exact: true }).selectOption(value);
    }
  } else if (question.type === "text" || question.type === "free") {
    await page.locator("#choices textarea").fill(question.answer);
  }
  await page.locator("#answerButton").click();
  const feedback = await page.locator("#feedback").innerText();
  assert(feedback.startsWith(question.type === "free" ? "模範解答" : "正解"), `${question.id}: ${feedback}`);
  if (await page.evaluate((category) => Boolean(window.SECOND_SEMESTER_STUDY_GUIDES[category]), question.category)) {
    assert.equal(await page.locator("#feedback .feedback-guide-toggle").count(), 1, question.id);
  }
}

async function checkWrittenAnswers(page) {
  await startSet(page, "データベース 期末 予想問題");
  await page.evaluate(() => { state.index = filtered().findIndex((q) => q.type === "free"); render(); });
  const input = page.getByRole("textbox", { name: "回答", exact: true });
  await input.fill("一行目");
  await input.press("Shift+Enter");
  await page.keyboard.insertText("二行目");
  assert.equal(await input.inputValue(), "一行目\n二行目");
  assert.equal(await page.locator("#feedback").isVisible(), false);

  await input.dispatchEvent("compositionstart");
  await input.dispatchEvent("keydown", { key: "Enter" });
  assert.equal(await page.locator("#feedback").isVisible(), false);
  await input.evaluate((element) => new Promise((resolve) => {
    element.dispatchEvent(new CompositionEvent("compositionend"));
    element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    setTimeout(resolve, 0);
  }));
  assert.equal(await page.locator("#feedback").isVisible(), false);
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.equal(await page.locator("#feedback").isVisible(), false);
  await input.press("Enter");
  assert((await page.locator("#feedback").innerText()).startsWith("模範解答"));
  assert.equal(await input.inputValue(), "一行目\n二行目");

  await page.setViewportSize({ width: 320, height: 740 });
  await page.locator("#changeSetButton").click();
  await startSet(page, "データマイニング 予想問題");
  await page.evaluate(() => { state.index = filtered().findIndex((q) => q.topic === "実習得点を標準化"); render(); });
  await input.fill("0.84");
  await input.press("Shift+Enter");
  assert.equal(await input.inputValue(), "0.84\n");
  assert.equal(await page.locator("#feedback").isVisible(), false);
  await input.press("Enter");
  assert((await page.locator("#feedback").innerText()).startsWith("正解"));
  await input.fill("0.85");
  await page.locator("#answerButton").click();
  assert((await page.locator("#feedback").innerText()).startsWith("不正解"));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function checkGuideDefault(page, question) {
  const expected = await page.evaluate(({ category, id }) => {
    const guide = window.SECOND_SEMESTER_STUDY_GUIDES[category];
    return guide.tabs.find((tab) => tab.id === guide.questionTabIds[id]);
  }, question);
  assert(expected, question.id);
  const toggle = page.locator("#feedback .feedback-guide-toggle");
  assert.equal(await toggle.count(), 1, question.id);
  assert.equal(await toggle.getAttribute("aria-expanded"), "false", question.id);
  await toggle.click();
  assert.equal(await page.locator(".feedback-guide-tabs [aria-selected=true]").innerText(), expected.label, question.id);
  assert((await page.locator("#detailed-guide-panel > .feedback-guide-source").innerText()).includes(expected.sources), question.id);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, question.id);
  await toggle.click();
}

async function checkDetailedGuide(page, category, questionKey) {
  await page.evaluate((value) => {
    state.index = filtered().findIndex((q) => q.topic === value || q.id === value);
    if (state.index < 0) throw new Error(`Missing guide test topic: ${value}`);
    const question = filtered()[state.index];
    delete state.responses[question.id];
    state.revealed = false;
    render();
  }, questionKey);
  assert.equal(await page.locator("#feedback .feedback-guide-toggle").count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const question = await page.evaluate(() => filtered()[state.index]);
  await checkCurrentAnswer(page, question);
  const guide = await page.evaluate((key) => window.SECOND_SEMESTER_STUDY_GUIDES[key], category);
  const expectedIndex = guide.tabs.findIndex((tab) => tab.id === guide.questionTabIds[question.id]);
  const toggle = page.locator("#feedback .feedback-guide-toggle");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await toggle.click();
  const tabs = page.locator(".feedback-guide-tabs [role=tab]");
  const selected = page.locator(".feedback-guide-tabs [aria-selected=true]");
  assert.equal(await selected.innerText(), guide.tabs[expectedIndex].label);
  assert.equal(await page.locator("#detailed-guide-panel").getAttribute("aria-labelledby"), `detailed-guide-tab-${expectedIndex}`);
  for (let index = 0; index < guide.tabs.length; index += 1) {
    await tabs.nth(index).click();
    assert.equal(await selected.innerText(), guide.tabs[index].label);
    assert.equal(await selected.getAttribute("tabindex"), "0");
    assert.equal(await page.locator(".feedback-guide-tabs [tabindex='-1']").count(), guide.tabs.length - 1);
    assert.equal(await page.locator(".feedback-guide-lead").innerText(), guide.tabs[index].lead);
    assert((await page.locator("#detailed-guide-panel > .feedback-guide-source").innerText()).includes(guide.tabs[index].sources));
    assert.equal(await page.locator("#detailed-guide-panel ol").count(), guide.tabs[index].sections.filter((section) => section.steps).length);
    assert.deepEqual(await page.locator(".feedback-guide-code code").allTextContents(), guide.tabs[index].sections.filter((section) => section.code).map((section) => section.code));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${category}/${guide.tabs[index].id}`);
    if (category === "physics-advanced") await page.locator(".feedback-guide").screenshot({ path: path.join(root, `output/physics-guide-${guide.tabs[index].id}-${innerWidthLabel(page.viewportSize())}.png`) });
    if (guide.tabs[index].id === "slides") {
      const headings = await page.locator("#detailed-guide-panel h4").allTextContents();
      assert.deepEqual(headings.map((heading) => heading.split(" ")[0]), Array.from({ length: 6 }, (_, i) => `第${i + 1}回`));
      assert.deepEqual(await page.locator(".feedback-guide-section .feedback-guide-source").allTextContents(), guide.tabs[index].sections.map((section) => section.source));
      const subject = category.replace(/-(quiz|prediction)$/, "");
      await page.locator(".feedback-guide").screenshot({ path: path.join(root, `output/${subject}-slide-summary-${innerWidthLabel(page.viewportSize())}.png`) });
    }
  }
  await selected.press("Home");
  assert.equal(await selected.innerText(), guide.tabs[0].label);
  await selected.press("ArrowLeft");
  assert.equal(await selected.innerText(), guide.tabs.at(-1).label);
  await selected.press("ArrowRight");
  assert.equal(await selected.innerText(), guide.tabs[0].label);
  await selected.press("End");
  assert.equal(await selected.innerText(), guide.tabs.at(-1).label);
  assert.equal(await selected.evaluate((element) => element === document.activeElement), true);
  assert.equal(await page.evaluate(() => filtered()[state.index].id), question.id);
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await toggle.click();
  assert.equal(await selected.innerText(), guide.tabs.at(-1).label);
  await tabs.nth(expectedIndex).click();
  await page.locator(".feedback-guide").screenshot({ path: path.join(root, `output/${category}-guide-${innerWidthLabel(await page.viewportSize())}.png`) });
  await page.evaluate(() => {
    state.index = (state.index + 1) % filtered().length;
    delete state.responses[filtered()[state.index].id];
    state.revealed = false;
    render();
  });
  await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
}

function innerWidthLabel(viewport) {
  return viewport.width < 600 ? "mobile" : "desktop";
}

const databaseFinalSets = [
  ["データベース 期末 予想問題", "database-final-prediction", "DATABASE_FINAL_PREDICTED_QUESTION_DATA", 79, 2],
  ["データベース 小テスト3", "database-quiz3", "DATABASE_QUIZ3_QUESTION_DATA", 12, 2],
  ["データベース 小テスト4", "database-quiz4", "DATABASE_QUIZ4_QUESTION_DATA", 15, 0]
];
const miningFinalSets = [
  ["データマイニング 期末 予想問題", "data-mining-final-prediction", "DATA_MINING_FINAL_PREDICTED_QUESTION_DATA", 81, 1],
  ["データマイニング 小テスト3", "data-mining-quiz3", "DATA_MINING_QUIZ3_QUESTION_DATA", 19, 0],
  ["データマイニング 小テスト4", "data-mining-quiz4", "DATA_MINING_QUIZ4_QUESTION_DATA", 19, 0]
];
const physicsQuiz4Sets = [
  ["物理の世界と先端技術 小テスト4回目", "physics-quiz4", "PHYSICS_QUIZ4_QUESTION_DATA", 12, 0]
];
const finalPracticalSets = [
  ["データベース 期末 実践問題", "database-final-practical", "DATABASE_FINAL_PRACTICAL_QUESTION_DATA", 42, 0],
  ["データマイニング 期末 実践問題", "data-mining-final-practical", "DATA_MINING_FINAL_PRACTICAL_QUESTION_DATA", 42, 0]
];

async function checkOrderedSets(page, context, sets) {
  if (await page.locator("#secondSemesterTab").getAttribute("aria-selected") !== "true") {
    await page.locator("#secondSemesterTab").click();
  }
  await page.setViewportSize({ width: 320, height: 740 });
  assert.deepEqual(await page.evaluate(() => validationIssues), []);
  for (const [label, category, dataKey, length, imageCount] of sets) {
    if (!(await page.locator("#setList").isVisible())) await page.locator("#changeSetButton").click();
    await startSet(page, label);
    const expectedIds = await page.evaluate((key) => window[key].map((q) => q.id), dataKey);
    assert.equal(expectedIds.length, length);
    assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.id)), expectedIds);
    assert.equal(await page.evaluate(() => filtered().every((q) => q.category === state.activeSet)), true);
    if (category.endsWith("-final-practical")) {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.number)), Array.from({ length }, (_, i) => i + 1));
      assert.equal(await page.evaluate(() => filtered().every((q) => !q.images.length && !/\.csv|read\.csv|sample\.db/.test(q.prompt))), true);
      const balance = await page.evaluate(() => Object.fromEntries(Object.entries(
        Object.groupBy(filtered(), (q) => q.lecture)
      ).map(([lecture, group]) => [lecture, group.length])));
      assert.deepEqual(balance, category === "database-final-practical"
        ? { 8: 8, 9: 7, 10: 8, 11: 8, 12: 11 }
        : { 3: 5, 6: 1, 8: 7, 9: 5, 10: 6, 11: 10, 12: 8 });
      if (category === "data-mining-final-practical") {
        assert.equal(await page.evaluate(() => filtered().filter((q) => q.lecture === 12).every((q) =>
          window.SECOND_SEMESTER_STUDY_GUIDES[state.activeSet].questionTabIds[q.id] === "distance-and-som")), true);
      }
    }
    if (category === "database-final-prediction") {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.lecture)), [
        ...Array(14).fill(8), ...Array(15).fill(9), ...Array(14).fill(10), ...Array(20).fill(11), ...Array(16).fill(12)
      ]);
      assert.equal(await page.evaluate(() => {
        const guide = window.SECOND_SEMESTER_STUDY_GUIDES[state.activeSet];
        return filtered().every((q) =>
          (q.lecture !== 11 || guide.questionTabIds[q.id] === "advanced-normalization") &&
          (q.lecture !== 12 || guide.questionTabIds[q.id] === "transactions-sql"));
      }), true);
    }
    if (category === "database-quiz4") {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.number)), Array.from({ length: 15 }, (_, i) => i + 1));
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.choices.indexOf(q.answer) + 1)), [3, 5, 4, 5, 4, 5, 3, 5, 5, 2, 1, 2, 2, 3, 1]);
    }
    if (category === "physics-quiz4") {
      const lectureOrder = [10, 11, 12].flatMap((lecture) => Array.from({ length: 4 }, (_, i) => [lecture, i + 1]));
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => [q.lecture, q.number])), lectureOrder);
      assert.deepEqual(await page.evaluate(() => filtered().filter((q) => q.type === "single").map((q) => q.answer)),
        ["トンネル効果", "重陽子", "核力", "同位体", "三重水素", "r過程", "小さく", "ビット", "量子アルゴリズム"]);
      assert.equal(await page.evaluate(() => filtered().filter((q) => q.type === "free").length), 3);
    }
    if (category === "data-mining-final-prediction") {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.lecture)), [
        ...Array(16).fill(8), ...Array(15).fill(9), ...Array(16).fill(10), ...Array(20).fill(11), ...Array(14).fill(12)
      ]);
      assert.deepEqual(await page.evaluate(() => filtered().filter((q) => q.lecture === 8).map((q) => q.number)), Array.from({ length: 16 }, (_, i) => i + 1));
      assert.deepEqual(await page.evaluate(() => filtered().filter((q) => q.lecture === 12).map((q) => q.number)), Array.from({ length: 14 }, (_, i) => i + 1));
    } else if (category === "data-mining-quiz3") {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.number)), Array.from({ length: 19 }, (_, i) => i + 1));
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.choices.indexOf(q.answer) + 1)), [3, 6, 2, 5, 1, 6, 7, 5, 3, 2, 4, 4, 3, 3, 4, 5, 2, 2, 6]);
    } else if (category === "data-mining-quiz4") {
      assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.number)), Array.from({ length: 19 }, (_, i) => i + 1));
      assert.deepEqual(await page.evaluate(() => filtered().filter((q) => q.type === "text").map((q) => [q.number, q.answer])), [[12, "0.60"], [13, "0.75"], [14, "1.25"]]);
    }
    for (const id of expectedIds) {
      const q = await page.evaluate((questionId) => {
        state.index = filtered().findIndex((item) => item.id === questionId);
        state.revealed = false;
        render();
        return filtered()[state.index];
      }, id);
      assert.equal(await page.evaluate((questionId) => state.progress[questionId], id), undefined, id);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
      const abbreviated = q.id === "data-mining-quiz4-12" ||
        (q.category === "data-mining-final-prediction" && q.topic === "母比率の点推定");
      const attempt = abbreviated ? { ...q, answer: String(Number(q.answer)) } : q;
      await checkCurrentAnswer(page, attempt);
      await checkGuideDefault(page, q);
      assert((await page.locator("#feedback").innerText()).includes(q.slideReference), id);
      if (category === "database-final-practical" && q.type === "free") {
        const answer = page.locator(".feedback-answer-value").first();
        assert.equal(await answer.textContent(), q.answer, id);
        assert((await answer.innerText()).split("\n").length >= q.answer.split("\n").length - 1, id);
      }
      if (category === "physics-quiz4" && q.type === "free") {
        assert(q.answer.length <= 140, id);
        assert.deepEqual(q.requiredTerms.filter((term) => !q.answer.includes(term)), [], id);
        assert((await page.locator("#feedback").innerText()).includes("語句が変わったら："), id);
      }
    }
    await checkDetailedGuide(page, category, category === "physics-quiz4" ? expectedIds.at(-1) : expectedIds[0]);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), label);
    assert.equal(await page.evaluate(() => filtered().length), length);
    if (imageCount) {
      await page.evaluate((count) => {
        state.index = filtered().findIndex((q) => q.images.length === count);
        render();
      }, imageCount);
      assert.equal(await page.locator("#images img").count(), imageCount);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
    }
    if (category === "data-mining-final-prediction") {
      await page.locator("#images").screenshot({ path: path.join(root, "output/data-mining-final-tree-mobile.png") });
    }
    await context.setOffline(false);
  }
}

async function checkTextbooks(browser, url) {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    const textbooks = page.getByRole("tab", { name: "教科書", exact: true });
    const questions = page.getByRole("tab", { name: "問題", exact: true });
    const library = page.locator("#textbooksPanel");
    await page.locator("#firstSemesterTab").click();
    assert.equal(await textbooks.count(), 0);
    await page.goto(url + "#textbooks");
    await library.waitFor({ state: "visible" });
    assert.equal(await page.locator("#secondSemesterTab").getAttribute("aria-selected"), "true");
    assert.equal(await textbooks.getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#questionsPanel").isVisible(), false);
    await textbooks.press("Home");
    assert.equal(await questions.evaluate((button) => button === document.activeElement), true);
    await startSet(page, "データベース 小テスト3");
    await page.locator("#nextButton").click();
    const oldPrompt = await page.locator("#prompt").innerText();
    await questions.press("End");
    assert.equal(await textbooks.evaluate((button) => button === document.activeElement), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(root, "output/textbook-library-mobile.png"), fullPage: true });

    for (const [subject, file, pageCount, chapter] of [
      ["データベース工学", "database", 15, "#design"],
      ["データマイニング", "data-mining", 17, "#cart"]
    ]) {
      const book = library.getByRole("article", { name: subject, exact: true });
      const pdf = await page.request.get(new URL(await book.getByRole("link", { name: /印刷用PDF/ }).getAttribute("href"), url).href);
      assert.equal(pdf.status(), 200);
      assert.match(pdf.headers()["content-type"], /^application\/pdf/);
      assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");

      await book.getByRole("link", { name: /教科書を読む/ }).click();
      assert(page.url().endsWith(`/textbooks/${file}.html`));
      assert.equal(await page.locator("h1").innerText(), subject);
      assert.equal(await page.locator("main .page").count(), pageCount);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, subject);
      await page.locator(`nav.contents a[href="${chapter}"]`).click();
      assert.equal(new URL(page.url()).hash, chapter);
      await page.screenshot({ path: path.join(root, `output/textbook-${file}-mobile.png`) });
      const zoom = page.locator(chapter).getByRole("button", { name: "図を拡大", exact: true });
      await zoom.tap();
      assert.equal(await page.locator(chapter + " .diagram-frame").evaluate((frame) => frame.scrollWidth > frame.clientWidth), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator(chapter).getByRole("button", { name: "図を縮小", exact: true }).tap();
      await page.getByRole("link", { name: "← 教科書", exact: true }).click();
      await library.waitFor({ state: "visible" });
      assert.equal(await textbooks.getAttribute("aria-selected"), "true");
      await questions.click();
      assert.equal(await page.locator("#prompt").innerText(), oldPrompt);
      await textbooks.click();
    }

    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.reload();
    await library.waitFor({ state: "visible" });
    await library.getByRole("link", { name: "データマイニングの教科書を読む", exact: true }).click();
    await page.getByRole("heading", { name: "データマイニング", exact: true }).waitFor();
    assert.equal(await page.locator("#cart").getByRole("button", { name: "図を拡大", exact: true }).count(), 1);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".reader-nav")).position), "sticky");
    await page.locator("#cart .chapter-practice-link").click();
    await page.locator("#chapterPracticeTitle").waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => filtered().length), 3);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .chapter-return").click();
    await page.locator("#cart .chapter-practice-link").waitFor({ state: "visible" });
    assert.equal(new URL(page.url()).hash, "#cart");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function checkChapterPractice(browser, url) {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await startSet(page, "データベース 小テスト3");
    await page.locator("#nextButton").click();
    const oldPrompt = await page.locator("#prompt").innerText();
    await page.getByRole("tab", { name: "教科書", exact: true }).click();
    const storage = await page.evaluate(() => [loadSemester(), loadSemesterActiveSets()]);
    let tested = 0;

    for (const [bookId, count] of [["database", 14], ["data-mining", 16]]) {
      await page.goto(new URL(`textbooks/${bookId}.html`, url).href);
      const chapters = await page.evaluate((id) => Object.entries(window.TEXTBOOK_CHAPTERS[id].chapters), bookId);
      assert.equal(chapters.length, count);
      assert.equal(await page.locator(".chapter-practice-link").count(), count);
      if (bookId === "database") {
        const lecture12 = Object.fromEntries(chapters);
        assert.equal(await page.locator("#preview .chapter-practice-link").innerText(), "第12回の実践11問を解く →");
        assert.equal(await page.locator("#sqlite .chapter-practice-link").innerText(), "PythonとSQLiteの実践3問を解く →");
        assert.equal(await page.locator("#aggregate .chapter-practice-link").innerText(), "集計SQLの実践4問を解く →");
        assert.equal(lecture12.preview.questions.length, 11);
        assert.deepEqual(lecture12.sqlite.questions, lecture12.preview.questions.slice(4, 7));
        assert.deepEqual(lecture12.aggregate.questions, lecture12.preview.questions.slice(7));
      } else {
        const lecture12 = Object.fromEntries(chapters);
        assert.equal(await page.locator("#preview .chapter-practice-link").innerText(), "第12回の実践8問を解く →");
        assert.equal(await page.locator("#som .chapter-practice-link").innerText(), "SOMの実践4問を解く →");
        assert.equal(lecture12.preview.questions.length, 8);
        assert.deepEqual(lecture12.som.questions, lecture12.preview.questions.slice(4));
      }
      for (const [chapterId, chapter] of chapters) {
        await page.locator(`#${chapterId} .chapter-practice-link`).click();
        await page.locator("#chapterPracticeTitle").waitFor({ state: "visible" });
        assert.equal(new URL(page.url()).hash, `#chapter-practice/${bookId}/${chapterId}`);
        assert.equal(await page.locator("#chapterPracticeTitle").innerText(), chapter.title);
        assert.equal(await page.locator("#chapterPracticeReturn").getAttribute("href"), `textbooks/${bookId}.html#${chapterId}`);
        assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.id)), chapter.questions);
        if (chapterId === "preview") {
          const practical = await page.evaluate((id) => {
            const questions = id === "database" ? window.DATABASE_FINAL_PRACTICAL_QUESTION_DATA : window.DATA_MINING_FINAL_PRACTICAL_QUESTION_DATA;
            return questions.filter((q) => q.lecture === 12).map((q) => q.id);
          }, bookId);
          assert.deepEqual([...chapter.questions].sort(), practical.sort());
        }
        for (const id of chapter.questions) {
          const question = await page.evaluate(() => filtered()[state.index]);
          assert.equal(question.id, id);
          await checkCurrentAnswer(page, question);
          assert((await page.locator("#feedback").innerText()).includes(question.slideReference), id);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, id);
          tested += 1;
          if (id !== chapter.questions.at(-1)) await page.locator("#nextButton").click();
        }
        assert.equal(await page.locator("#nextButton").isDisabled(), true);
        if (chapterId === "cart" || chapterId === "join-dependency" || chapterId === "kernels") {
          await page.screenshot({ path: path.join(root, `output/textbook-${chapterId}-practice-mobile.png`) });
        }
        await page.locator("#feedback .chapter-return").click();
        await page.locator(`#${chapterId} .chapter-practice-link`).waitFor({ state: "visible" });
        assert.equal(new URL(page.url()).hash, `#${chapterId}`);
      }
    }

    assert.equal(tested, 125);
    await page.getByRole("link", { name: "← 教科書", exact: true }).click();
    await page.getByRole("tab", { name: "問題", exact: true }).click();
    assert.equal(await page.locator("#prompt").innerText(), oldPrompt);
    assert.deepEqual(await page.evaluate(() => [loadSemester(), loadSemesterActiveSets()]), storage);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function run() {
  const source = await fs.readFile(path.join(root, "study-quiz-site.html"), "utf8");
  for (const match of source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
  const data = { window: {} };
  vm.runInNewContext(await fs.readFile(path.join(root, "database_questions.js"), "utf8"), data);
  const questions = data.window.DATABASE_QUESTION_DATA;
  assert.equal(questions.length, 28);
  assert.equal(new Set(questions.map((q) => q.id)).size, 28);
  for (const q of questions) {
    assert(q.prompt && q.explanation && q.semester === "second");
    for (const answer of q.answer.split(/\s+\/\s+/)) assert(q.choices.includes(answer), q.id);
    for (const image of q.images) await fs.access(path.join(root, image));
  }
  vm.runInNewContext(await fs.readFile(path.join(root, "data_mining_questions.js"), "utf8"), data);
  const miningQuestions = data.window.DATA_MINING_QUESTION_DATA;
  assert.equal(miningQuestions.length, 26);
  assert.equal(new Set(miningQuestions.map((q) => q.id)).size, 26);
  assert.equal(new Set(miningQuestions.flatMap((q) => q.sourceQuestionIds)).size, 30);
  const miningAnswer = (id) => miningQuestions.find((q) => q.id === id).answer;
  assert.equal(miningAnswer("data-mining-quiz1-010"), `CL=${3.0.toFixed(1)}`);
  assert.equal(miningAnswer("data-mining-quiz1-011"), `UCL=${(3 + 3 * 0.1).toFixed(1)}`);
  assert.equal(miningAnswer("data-mining-quiz1-012"), `LCL=${(3 - 3 * 0.1).toFixed(1)}`);
  assert.equal(miningAnswer("data-mining-quiz2-011"), String((0 + 0 + 6) / 3));
  const centers = [[0, 4, 0], [5, 3, 5]];
  const assignments = [[0, 3, 0], [3, 3, 0], [6, 3, 6]].map((point, index) => {
    const squaredDistances = centers.map((center) => point.reduce((sum, value, axis) => sum + (value - center[axis]) ** 2, 0));
    return `データ${"ABC"[index]} = Clust${squaredDistances[0] < squaredDistances[1] ? 1 : 2}のクラスター`;
  });
  assert.equal(miningAnswer("data-mining-quiz2-012"), assignments.join(" / "));
  vm.runInNewContext(await fs.readFile(path.join(root, "database_prediction_questions.js"), "utf8"), data);
  const databasePredictions = data.window.DATABASE_PREDICTED_QUESTION_DATA;
  assert.equal(databasePredictions.length, 205);
  const fdPractice = data.window.DATABASE_FD_PRACTICE_QUESTION_DATA;
  assert.equal(fdPractice.length, 8);
  assert.equal(new Set([...databasePredictions, ...fdPractice].map((q) => q.id)).size, 213);
  vm.runInNewContext(await fs.readFile(path.join(root, "data_mining_prediction_questions.js"), "utf8"), data);
  const miningPredictions = data.window.DATA_MINING_PREDICTED_QUESTION_DATA;
  assert.equal(miningPredictions.length, 167);
  vm.runInNewContext(await fs.readFile(path.join(root, "data_mining_compact_questions.js"), "utf8"), data);
  const compactQuestions = data.window.DATA_MINING_COMPACT_QUESTION_DATA;
  assert.equal(compactQuestions.length, 30);
  vm.runInNewContext(await fs.readFile(path.join(root, "physics_questions.js"), "utf8"), data);
  const physicsQuestions = data.window.PHYSICS_ADVANCED_QUESTION_DATA;
  assert.equal(physicsQuestions.length, 12);
  vm.runInNewContext(await fs.readFile(path.join(root, "physics_quiz3_questions.js"), "utf8"), data);
  const physicsQuiz3 = data.window.PHYSICS_QUIZ3_QUESTION_DATA;
  assert.equal(physicsQuiz3.length, 12);

  const server = http.createServer(async (request, response) => {
    try {
      const relative = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      let file = path.resolve(root, `.${relative}`);
      if (file !== root && !file.startsWith(root + path.sep)) throw new Error("Invalid path");
      if ((await fs.stat(file)).isDirectory()) file = path.join(file, "index.html");
      response.setHeader("Content-Type", mimeTypes[path.extname(file)] || "application/octet-stream");
      response.end(await fs.readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
    if (process.argv.includes("--textbooks")) {
      await checkTextbooks(browser, url);
      await checkChapterPractice(browser, url);
      console.log("PASS: both textbooks, mobile layout, 30 chapter links, 125 answers and references, chapter return, offline round trip");
      return;
    }
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(Number(process.env.PLAYWRIGHT_TIMEOUT_MS) || 5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await page.waitForSelector("#setList .set-card");
    assert.equal(await page.locator("#secondSemesterTab").getAttribute("aria-selected"), "true");
    assert.deepEqual(await page.locator("#setList h3").allTextContents(), ["データベース 小テスト", "データベース 予想問題", "データベース 期末 予想問題", "データベース 期末 実践問題", "データベース 小テスト3", "データベース 小テスト4", "FD・正規化 練習", "データマイニング 小テスト", "データマイニング 小テスト3", "データマイニング 小テスト4", "データマイニング 要点30問", "データマイニング 予想問題", "データマイニング 期末 予想問題", "データマイニング 期末 実践問題", "物理の世界と先端技術 講義内課題", "物理の世界と先端技術 小テスト3回目", "物理の世界と先端技術 小テスト4回目"]);
    if (process.argv.includes("--database-final")) {
      await checkOrderedSets(page, context, databaseFinalSets);
      assert.deepEqual(errors, []);
      console.log("PASS: database final and quizzes 3 and 4 order, all 106 answers and references, mobile guides, independent progress, offline reload");
      return;
    }
    if (process.argv.includes("--written-answers")) {
      await checkWrittenAnswers(page);
      assert.deepEqual(errors, []);
      console.log("PASS: Shift+Enter newline, Enter grading, IME guards, mobile layout and answer button");
      return;
    }
    if (process.argv.includes("--mining-final")) {
      await checkOrderedSets(page, context, miningFinalSets);
      assert.deepEqual(errors, []);
      console.log("PASS: mining final and quizzes 3 and 4 order, answers and references, mobile guides, offline reloads");
      return;
    }
    if (process.argv.includes("--physics-quiz4")) {
      await checkOrderedSets(page, context, physicsQuiz4Sets);
      assert.deepEqual(errors, []);
      console.log("PASS: physics quiz 4, 12 ordered questions, 3 short written answers, mobile guides and offline reload");
      return;
    }
    if (process.argv.includes("--final-practical")) {
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const battle = page.getByRole("link", { name: "対戦", exact: true });
        const bounds = await battle.boundingBox();
        assert.ok(bounds.width >= 86 && bounds.height >= 48 && bounds.x + bounds.width <= width);
        assert.equal(await battle.getAttribute("href"), "battle/");
      }
      await checkOrderedSets(page, context, finalPracticalSets);
      assert.deepEqual(errors, []);
      console.log("PASS: split database and mining exercises, battle link, mobile answers, references and offline reload");
      return;
    }
    await startSet(page, "データベース 小テスト");
    assert.equal(await page.locator("#activeSetName").innerText(), "データベース 小テスト");
    assert.equal(await page.evaluate(() => filtered().length), 28);
    assert.deepEqual(await page.evaluate(() => validationIssues), []);

    for (let index = 0; index < questions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      if (question.type === "single") {
        await page.locator("#choices select").selectOption(question.answer);
      } else {
        for (const answer of question.answer.split(/\s+\/\s+/)) {
          await page.locator("#choices").getByRole("button", { name: answer, exact: true }).click();
        }
      }
      await page.locator("#answerButton").click();
      assert((await page.locator("#feedback").innerText()).startsWith("正解"), question.id);
      await checkGuideDefault(page, question);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
    }

    await page.locator("#filterDetails summary").click();
    await page.locator("#sourceFilter").selectOption("データベース 小テスト1");
    assert.equal(await page.evaluate(() => filtered().length), 13);
    await page.locator("#sourceFilter").selectOption("データベース 小テスト2");
    assert.equal(await page.evaluate(() => filtered().length), 15);
    await page.locator("#firstSemesterTab").click();
    assert.equal(await page.locator("#setList h3").count(), 20);
    assert(!(await page.locator("#setList h3").allTextContents()).includes("データベース 小テスト"));
    await page.locator("#setList .set-card").filter({ has: page.getByRole("heading", { name: "知識工学 期末 過去問", exact: true }) })
      .getByRole("button", { name: "このセットで始める", exact: true }).click();
    await page.locator("#secondSemesterTab").click();
    assert.equal(await page.locator("#activeSetName").innerText(), "データベース 小テスト");
    assert.equal(await page.locator("#knownCount").innerText(), "28習得");
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "データベース 小テスト");

    await page.locator("#listMode").click();
    await page.locator("#toggleCategoryEditorButton").click();
    assert.equal(await page.locator("[data-category-row]").count(), 12);
    await page.locator("[data-category-name='database-quiz']").fill("データベース 後期");
    await page.locator("#saveCategoryNamesButton").click();
    assert.equal(await page.locator("#activeSetName").innerText(), "データベース 後期");
    await page.locator("#toggleCategoryEditorButton").click();
    await page.locator("#toggleDeleteModeButton").click();
    assert.equal(await page.locator("#categoryDeleteList button").count(), 12);
    await page.locator("#selectVisibleButton").click();
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator("#deleteSelectedButton").click();
    assert.equal(await page.evaluate(() => allQuestions.filter((q) => q.category === "database-quiz").length), 0);
    await page.evaluate(() => restoreDeletedQuestions());
    assert.equal(await page.evaluate(() => allQuestions.filter((q) => q.category === "physics-quiz3").length), 12);
    await startSet(page, "データベース 後期");
    await page.locator("#archiveActiveSetButton").click();
    assert.equal(await page.locator("#archivedSetList h3").innerText(), "データベース 後期");
    await page.getByRole("button", { name: "戻して始める", exact: true }).click();

    await page.locator("#quizMode").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { state.index = 7; state.revealed = false; render(); });
    await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await fs.mkdir(path.join(root, "output"), { recursive: true });
    await page.screenshot({ path: path.join(root, "output/database-mobile.png"), fullPage: true });
    await checkDetailedGuide(page, "database-quiz", "database-quiz2-004");
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "database-quiz", "database-quiz1-003");
    await page.locator("#changeSetButton").click();
    await page.screenshot({ path: path.join(root, "output/semester-desktop.png"), fullPage: true });

    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await page.waitForSelector("#prompt");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 28);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 12);
    await context.setOffline(false);

    await page.locator("#changeSetButton").click();
    await startSet(page, "データベース 予想問題");
    assert.equal(await page.evaluate(() => filtered().length), 205);
    await page.setViewportSize({ width: 390, height: 844 });
    for (let index = 0; index < databasePredictions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      await checkCurrentAnswer(page, question);
      if (question.lecture === 6) await checkGuideDefault(page, question);
      assert((await page.locator("#feedback").innerText()).includes(question.slideReference), question.id);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, question.id);
    }
    await page.locator("#filterDetails summary").click();
    for (const lecture of [1, 2, 3, 4, 5, 6]) {
      const source = databasePredictions.find((q) => q.lecture === lecture).source;
      await page.locator("#sourceFilter").selectOption(source);
      assert.equal(await page.evaluate(() => filtered().length), databasePredictions.filter((q) => q.source === source).length);
    }
    assert.equal(await page.locator("#sourceFilter option[value='FD・正規化 練習']").count(), 0);
    await page.locator("#sourceFilter").selectOption("all");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { state.index = filtered().findIndex((q) => q.images.length); state.revealed = false; render(); });
    await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(root, "output/database-prediction-mobile.png"), fullPage: true });
    await page.evaluate(() => { state.index = filtered().findIndex((q) => q.verification && q.verification.fixture === "staff"); state.revealed = false; render(); });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(root, "output/database-prediction-sql-mobile.png"), fullPage: true });
    for (const [name, topic] of [["cd", "ボーカル参加曲を検索"], ["outer", "販売リストの4種の結合"], ["er", "店舗・注文・顧客の多重度"]]) {
      await page.evaluate((value) => { state.index = filtered().findIndex((q) => q.topic === value); state.revealed = false; render(); }, topic);
      await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(root, `output/database-exercise-${name}-mobile.png`), fullPage: true });
    }
    await checkDetailedGuide(page, "database-prediction", "販売リストの4種の結合");
    await checkDetailedGuide(page, "database-prediction", "特定学生の得点と合否を更新");
    await checkDetailedGuide(page, "database-prediction", "受注明細の無損失分解");
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "database-prediction", "ボーカル参加曲を検索");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "データベース 予想問題");
    assert.equal(await page.evaluate(() => filtered().length), 205);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 12);
    await context.setOffline(false);

    await page.locator("#changeSetButton").click();
    await startSet(page, "FD・正規化 練習");
    assert.deepEqual(await page.evaluate(() => filtered().map((q) => q.id)), Array.from(fdPractice, (q) => q.id));
    await page.setViewportSize({ width: 320, height: 740 });
    for (let index = 0; index < fdPractice.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      await checkCurrentAnswer(page, question);
      assert((await page.locator("#feedback").innerText()).includes(question.slideReference), question.id);
      await checkGuideDefault(page, question);
    }
    await page.screenshot({ path: path.join(root, "output/database-fd-practice-mobile.png"), fullPage: true });
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "FD・正規化 練習");
    assert.equal(await page.evaluate(() => filtered().length), 8);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [aria-selected=true]").innerText(), "関数従属と分解");
    await context.setOffline(false);
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.locator("#changeSetButton").click();
    await startSet(page, "データマイニング 小テスト");
    assert.equal(await page.evaluate(() => filtered().length), 26);
    for (let index = 0; index < miningQuestions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      if (question.type === "single") {
        await page.locator("#choices select").selectOption(question.answer);
      } else if (question.type === "multiple") {
        for (const answer of question.answer.split(/\s+\/\s+/)) await page.locator("#choices").getByRole("button", { name: answer, exact: true }).click();
      } else if (question.type === "matching") {
        for (const pair of question.answer.split(/\s+\/\s+/)) {
          const [label, value] = pair.split(" = ");
          await page.getByLabel(`${label}の回答を選ぶ`, { exact: true }).selectOption(value);
        }
      } else {
        await page.locator("#choices textarea").fill(question.answer);
      }
      await page.locator("#answerButton").click();
      assert((await page.locator("#feedback").innerText()).startsWith("正解"), question.id);
      await checkGuideDefault(page, question);
    }
    await page.locator("#filterDetails summary").click();
    await page.locator("#sourceFilter").selectOption("データマイニング 小テスト1");
    assert.equal(await page.evaluate(() => filtered().length), 13);
    await page.locator("#sourceFilter").selectOption("データマイニング 小テスト2");
    assert.equal(await page.evaluate(() => filtered().length), 13);
    await page.locator("#sourceFilter").selectOption("all");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { state.index = filtered().findIndex((q) => q.id === "data-mining-quiz2-012"); render(); });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(root, "output/data-mining-mobile.png"), fullPage: true });
    await checkDetailedGuide(page, "data-mining-quiz", "data-mining-quiz2-011");
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "data-mining-quiz", "data-mining-quiz1-011");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "データマイニング 小テスト");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 26);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 9);
    await page.getByRole("tab", { name: "スライドまとめ", exact: true }).click();
    assert.equal(await page.locator("#detailed-guide-panel h4").count(), 6);
    await context.setOffline(false);

    await page.locator("#changeSetButton").click();
    await startSet(page, "データマイニング 予想問題");
    assert.equal(await page.evaluate(() => filtered().length), 167);
    assert.equal(await page.evaluate(() => filtered().every((q) => q.category === "data-mining-prediction")), true);
    for (let index = 0; index < miningPredictions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      await checkCurrentAnswer(page, question);
      assert((await page.locator("#feedback").innerText()).includes(question.slideReference), question.id);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, question.id);
    }
    await page.locator("#filterDetails summary").click();
    for (const lecture of [1, 2, 3, 4, 5]) {
      await page.locator("#sourceFilter").selectOption(miningPredictions.find((q) => q.lecture === lecture).source);
      assert.equal(await page.evaluate(() => filtered().length), miningPredictions.filter((q) => q.lecture === lecture).length);
    }
    await page.locator("#sourceFilter").selectOption("all");
    await page.locator("#filterDetails summary").click();
    for (const [name, topic] of [["dendrogram", "樹形図のクラスタ数"], ["mosaic", "モザイクの読取り"], ["calculation", "標準偏差から寄与率"], ["exercise-ppm", "飲料PPMの実図を読む"], ["exercise-scatter", "実習のラベル付き散布図"], ["exercise-code", "都市ラベルを色分けするコード"], ["exercise-snack", "お菓子の累積寄与率"]]) {
      await page.evaluate((value) => { state.index = filtered().findIndex((q) => q.topic === value); state.revealed = false; render(); }, topic);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
      const question = await page.evaluate(() => filtered()[state.index]);
      await checkCurrentAnswer(page, question);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(root, `output/data-mining-prediction-${name}-mobile.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: path.join(root, "output/data-mining-prediction-desktop.png"), fullPage: true });
    await checkDetailedGuide(page, "data-mining-prediction", "標準偏差から寄与率");
    await page.setViewportSize({ width: 390, height: 844 });
    await checkDetailedGuide(page, "data-mining-prediction", "標準偏差から寄与率");
    await page.evaluate(() => { state.index = filtered().findIndex((q) => q.topic === "実習得点を標準化"); state.revealed = false; render(); });
    for (const [input, expected] of [["0.840", true], [".84", true], ["８．４e−1", true], ["0.839551", false], ["0.85", false], ["", false], ["0.84点", false], ["0.84+0", false], ["Infinity", false]]) {
      await page.locator("#choices textarea").fill(input);
      await page.locator("#answerButton").click();
      assert.equal((await page.locator("#feedback").innerText()).startsWith("正解"), expected, input);
    }
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "データマイニング 予想問題");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 167);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 9);
    await context.setOffline(false);
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator("#archiveActiveSetButton").click();
    assert((await page.locator("#archivedSetList h3").allTextContents()).includes("データマイニング 予想問題"));
    assert(!(await page.locator("#setList h3").allTextContents()).includes("データマイニング 予想問題"));
    await page.locator("#archivedSetList .set-card").filter({ has: page.getByRole("heading", { name: "データマイニング 予想問題", exact: true }) })
      .getByRole("button", { name: "戻して始める", exact: true }).click();
    assert.equal(await page.evaluate(() => filtered().length), 167);

    await page.locator("#changeSetButton").click();
    await startSet(page, "データマイニング 要点30問");
    const originalMiningProgress = await page.evaluate(() => Object.fromEntries(Object.entries(state.progress).filter(([id]) => id.startsWith("data-mining-pred-"))));
    assert.equal(await page.evaluate(() => filtered().length), 30);
    assert.equal(await page.evaluate(() => filtered().every((q) => q.category === "data-mining-compact")), true);
    await page.setViewportSize({ width: 320, height: 740 });
    for (let index = 0; index < compactQuestions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      await checkCurrentAnswer(page, question);
      await checkGuideDefault(page, question);
      assert((await page.locator("#feedback").innerText()).includes(question.slideReference), question.id);
      await page.waitForFunction(() => [...document.querySelectorAll("#images img")].every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, question.id);
    }
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(state.progress).filter(([id]) => id.startsWith("data-mining-pred-")))), originalMiningProgress);
    await page.locator("#filterDetails summary").click();
    for (const lecture of [1, 2, 3, 4, 5, 6]) {
      await page.locator("#sourceFilter").selectOption(compactQuestions.find((q) => q.lecture === lecture).source);
      assert.equal(await page.evaluate(() => filtered().length), 5);
    }
    await page.locator("#sourceFilter").selectOption("all");
    await page.locator("#filterDetails summary").click();
    await checkDetailedGuide(page, "data-mining-compact", "樹形図のクラスタ数");
    await page.screenshot({ path: path.join(root, "output/data-mining-compact-mobile.png"), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "data-mining-compact", "回帰の用語");
    await page.screenshot({ path: path.join(root, "output/data-mining-compact-desktop.png"), fullPage: true });
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "データマイニング 要点30問");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 30);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    await page.getByRole("tab", { name: "スライドまとめ", exact: true }).click();
    assert.equal(await page.locator("#detailed-guide-panel h4").count(), 6);
    await context.setOffline(false);
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator("#archiveActiveSetButton").click();
    assert(!(await page.locator("#setList h3").allTextContents()).includes("データマイニング 要点30問"));
    assert((await page.locator("#archivedSetList h3").allTextContents()).includes("データマイニング 要点30問"));
    await page.locator("#archivedSetList .set-card").filter({ has: page.getByRole("heading", { name: "データマイニング 要点30問", exact: true }) })
      .getByRole("button", { name: "戻して始める", exact: true }).click();
    assert.equal(await page.evaluate(() => filtered().length), 30);
    await page.locator("#listMode").click();
    await page.locator("#toggleDeleteModeButton").click();
    await page.locator("#selectVisibleButton").click();
    await page.locator("#deleteSelectedButton").click();
    assert.equal(await page.evaluate(() => allQuestions.filter((q) => q.category === "data-mining-compact").length), 0);
    assert.equal(await page.evaluate(() => allQuestions.filter((q) => q.category === "data-mining-prediction").length), 167);
    await page.evaluate(() => restoreDeletedQuestions());
    await startSet(page, "データマイニング 要点30問");
    assert.equal(await page.evaluate(() => filtered().length), 30);
    await page.locator("#quizMode").click();
    await page.locator("#changeSetButton").click();
    await startSet(page, "物理の世界と先端技術 講義内課題");
    assert.equal(await page.evaluate(() => filtered().length), 12);
    for (let index = 0; index < physicsQuestions.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const question = await page.evaluate(() => filtered()[state.index]);
      if (question.type === "single") assert.equal(await page.locator("#choices select option").count(), 4);
      await checkCurrentAnswer(page, question);
      const feedback = await page.locator("#feedback").innerText();
      assert(feedback.includes(question.slideReference), question.id);
      for (const term of question.requiredTerms) assert(feedback.includes(term), question.id);
      await checkGuideDefault(page, question);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, question.id);
      if (question.type === "free") await page.screenshot({ path: path.join(root, `output/physics-lecture${question.lecture}-mobile.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 320, height: 740 });
    await checkDetailedGuide(page, "physics-advanced", "physics-advanced-04-004");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#filterDetails summary").click();
    for (const lecture of [4, 5, 6]) {
      await page.locator("#sourceFilter").selectOption(physicsQuestions.find((q) => q.lecture === lecture).source);
      assert.equal(await page.evaluate(() => filtered().length), 4);
    }
    await page.locator("#sourceFilter").selectOption("all");
    await page.locator("#filterDetails summary").click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "physics-advanced", "physics-advanced-06-004");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(root, "output/physics-desktop.png"), fullPage: true });
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "物理の世界と先端技術 講義内課題");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 12);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 6);
    await context.setOffline(false);
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator("#archiveActiveSetButton").click();
    assert(!(await page.locator("#setList h3").allTextContents()).includes("物理の世界と先端技術 講義内課題"));
    await page.locator("#archivedSetList .set-card").filter({ has: page.getByRole("heading", { name: "物理の世界と先端技術 講義内課題", exact: true }) })
      .getByRole("button", { name: "戻して始める", exact: true }).click();
    assert.equal(await page.evaluate(() => filtered().length), 12);
    await page.locator("#changeSetButton").click();
    await startSet(page, "物理の世界と先端技術 小テスト3回目");
    assert.equal(await page.evaluate(() => filtered().length), 12);
    assert.equal(await page.evaluate(() => filtered().every((q) => q.category === "physics-quiz3")), true);
    await page.setViewportSize({ width: 320, height: 740 });
    for (let index = 0; index < physicsQuiz3.length; index += 1) {
      await page.evaluate((value) => { state.index = value; state.revealed = false; render(); }, index);
      const q = await page.evaluate(() => filtered()[state.index]);
      if (q.type === "single") assert.equal(await page.locator("#choices select option").count(), 4);
      await checkCurrentAnswer(page, q);
      await checkGuideDefault(page, q);
      assert((await page.locator("#feedback").innerText()).includes(q.slideReference), q.id);
      if (q.type === "free") {
        for (const term of q.requiredTerms) assert((await page.locator("#feedback").innerText()).includes(term), q.id);
        await page.screenshot({ path: path.join(root, `output/physics-quiz3-lecture${q.lecture}-mobile.png`), fullPage: true });
      }
    }
    await page.locator("#filterDetails summary").click();
    for (const lecture of [7, 8, 9]) {
      await page.locator("#sourceFilter").selectOption(physicsQuiz3.find((q) => q.lecture === lecture).source);
      assert.equal(await page.evaluate(() => filtered().length), 4);
    }
    await page.locator("#sourceFilter").selectOption("all");
    await page.locator("#filterDetails summary").click();
    await checkDetailedGuide(page, "physics-quiz3", "physics-quiz3-08-004");
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDetailedGuide(page, "physics-quiz3", "physics-quiz3-09-004");
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.locator("#activeSetName").innerText(), "物理の世界と先端技術 小テスト3回目");
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#prompt");
    assert.equal(await page.evaluate(() => filtered().length), 12);
    await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
    await page.locator("#feedback .feedback-guide-toggle").click();
    assert.equal(await page.locator(".feedback-guide-tabs [role=tab]").count(), 3);
    await context.setOffline(false);
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator("#archiveActiveSetButton").click();
    assert(!(await page.locator("#setList h3").allTextContents()).includes("物理の世界と先端技術 小テスト3回目"));
    await page.locator("#archivedSetList .set-card").filter({ has: page.getByRole("heading", { name: "物理の世界と先端技術 小テスト3回目", exact: true }) })
      .getByRole("button", { name: "戻して始める", exact: true }).click();
    assert.equal(await page.evaluate(() => filtered().length), 12);
    await page.locator("#firstSemesterTab").click();
    if (!(await page.locator("#setList").isVisible())) await page.locator("#changeSetButton").click();
    assert(!(await page.locator("#setList h3").allTextContents()).includes("物理の世界と先端技術 小テスト3回目"));
    assert(!(await page.locator("#setList h3").allTextContents()).includes("物理の世界と先端技術 講義内課題"));
    for (const name of ["経済学 期末 予想問題", "音声工学 期末 過去問", "人間中心設計 期末 過去問"]) {
      if (!(await page.locator("#setList").isVisible())) await page.locator("#changeSetButton").click();
      await startSet(page, name);
      await checkCurrentAnswer(page, await page.evaluate(() => filtered()[state.index]));
      const toggle = page.locator("#feedback .feedback-guide-toggle");
      if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
      assert((await page.locator(".feedback-guide-section").count()) > 0, name);
      const selected = page.locator(".feedback-guide-tabs [aria-selected=true]");
      await selected.press("End");
      assert.equal(await selected.evaluate((element) => element === document.activeElement), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name);
    }

    const migrationContext = await browser.newContext();
    const legacyPage = await migrationContext.newPage();
    await legacyPage.addInitScript(() => {
      if (localStorage.getItem("test-seeded")) return;
      localStorage.setItem("test-seeded", "yes");
      localStorage.setItem("study-quiz-active-set-v1", "knowledge-final");
      localStorage.setItem("study-quiz-standalone-progress-v1", JSON.stringify({ "knowledge-final-2020-001": "known", "database-pred-06-023": "review" }));
      localStorage.setItem("study-quiz-standalone-category-labels-v1", JSON.stringify({ "knowledge-final": "以前の知識工学" }));
      localStorage.setItem("study-quiz-standalone-edits-v1", JSON.stringify({
        "knowledge-final-2020-001": { prompt: "保存していた問題文" },
        "database-pred-06-023": { category: "database-prediction", prompt: "保存していたFD問題文" }
      }));
      localStorage.setItem("study-quiz-archived-sets-v1", JSON.stringify(["audio"]));
    });
    await legacyPage.goto(url);
    await legacyPage.waitForSelector("#setList .set-card");
    assert.equal(await legacyPage.locator("#secondSemesterTab").getAttribute("aria-selected"), "true");
    await legacyPage.locator("#firstSemesterTab").click();
    assert((await legacyPage.locator("#archivedSetList h3").allTextContents()).includes("音声工学 中間"));
    await legacyPage.locator("#closeSetChooserButton").click();
    assert.equal(await legacyPage.locator("#activeSetName").innerText(), "以前の知識工学");
    assert.equal(await legacyPage.locator("#prompt").innerText(), "保存していた問題文");
    assert.equal(await legacyPage.locator("#knownCount").innerText(), "1習得");
    await legacyPage.locator("#secondSemesterTab").click();
    await startSet(legacyPage, "データベース 小テスト");
    await legacyPage.locator("#importDetails summary").click();
    await legacyPage.locator("#pasteInput").fill("Q: 追加テスト\nA: 確認済み");
    await legacyPage.locator("#pasteButton").click();
    assert.equal(await legacyPage.evaluate(() => filtered().length), 29);
    assert.equal(await legacyPage.locator("#secondSemesterTab").getAttribute("aria-selected"), "true");
    await legacyPage.locator("#firstSemesterTab").click();
    assert.equal(await legacyPage.locator("#activeSetName").innerText(), "以前の知識工学");
    assert.equal(await legacyPage.locator("#prompt").innerText(), "保存していた問題文");
    await legacyPage.locator("#secondSemesterTab").click();
    await legacyPage.locator("#changeSetButton").click();
    await startSet(legacyPage, "FD・正規化 練習");
    assert.equal(await legacyPage.evaluate(() => filtered().length), 8);
    assert.equal(await legacyPage.locator("#prompt").innerText(), "保存していたFD問題文");
    assert.equal(await legacyPage.evaluate(() => state.progress[filtered()[0].id]), "review");
    await checkOrderedSets(page, context, [...databaseFinalSets, ...miningFinalSets, ...physicsQuiz4Sets, ...finalPracticalSets]);
    await checkTextbooks(browser, url);
    await checkChapterPractice(browser, url);
    assert.deepEqual(errors, []);
    console.log("PASS: second-semester sets, ordered questions, progress isolation, guide defaults, keyboard navigation, source references, written-answer reveal, matching, semester isolation, filters, edits, deletion, archive/restore, import, mobile layout and offline reloads.");
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
