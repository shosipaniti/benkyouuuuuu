const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { WebSocket } = require("ws");
const { createBattleServer } = require("./server.cjs");
const { loadCatalog } = require("./catalog.cjs");
const { correctText, isGradableText } = require("./answers.cjs");

const fixture = new Map([["fixture", {
  id: "fixture", label: "練習問題",
  questions: Array.from({ length: 10 }, (_, n) => ({
    prompt: "問題 " + n, choices: ["正解", "不正解"], answer: "正解",
    explanation: "解説", reference: "参照"
  }))
}], ["extra", {
  id: "extra", label: "別のセット",
  questions: ["問題  0", "追加問題 1", "追加問題 2"].map(prompt => ({
    prompt, choices: ["正解", "不正解"], answer: "正解", explanation: "解説", reference: "参照"
  })),
  written: [{ type: "text", prompt: "計算結果を答えなさい。", choices: [], answer: "1.25", explanation: "計算の解説" }]
}]]);

function inbox(url) {
  const client = new WebSocket(url);
  const messages = [];
  let check = () => {};
  client.on("error", () => {});
  client.on("message", raw => {
    messages.push(JSON.parse(raw));
    check();
  });
  const take = (type, match = () => true) => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      check = () => {};
      reject(new Error("Timed out waiting for " + type + " after " + JSON.stringify(messages.at(-1))));
    }, 3000);
    check = () => {
      const index = messages.findIndex(message => message.type === type && match(message));
      if (index < 0) return;
      clearTimeout(timeout);
      check = () => {};
      resolve(messages.splice(0, index + 1).at(-1));
    };
    check();
  });
  return { client, take, send: data => client.send(JSON.stringify(data)) };
}

async function setup(t, options = {}) {
  const server = createBattleServer({ catalog: fixture, development: true, ...options });
  server.http.listen(0, "127.0.0.1");
  await once(server.http, "listening");
  t.after(() => server.close());
  const host = "127.0.0.1:" + server.http.address().port;
  return { ws: "ws://" + host + "/quiz", http: "http://" + host };
}
async function connect(url) {
  const box = inbox(url);
  await box.take("hello");
  return box;
}
async function create(host) {
  host.send({ type: "create", name: "部屋主", sets: ["fixture"], count: 5 });
  return host.take("joined");
}

test("built-in decks have unique questions and a valid single answer", () => {
  const sets = loadCatalog();
  for (const id of ["database-final-prediction", "data-mining-final-prediction", "database-quiz4", "data-mining-quiz4"]) {
    assert.ok(sets.get(id)?.questions.length >= 10, id);
  }
  assert.ok(sets.get("data-mining-quiz4").written.length >= 3);
  for (const { questions, written } of sets.values()) {
    assert.ok(questions.length + written.length >= 1);
    assert.equal(new Set(questions.map(q => q.prompt)).size, questions.length);
    for (const question of questions) {
      assert.equal(question.choices.filter(choice => question.answer === choice).length, 1);
    }
  }
});

test("short written answers accept numeric and full-width variations, but not a paraphrased essay", () => {
  assert.ok(correctText("０．７５０", "0.75"));
  assert.ok(correctText("−１０", "-10"));
  assert.ok(correctText("ＡＩ", "ai"));
  assert.equal(correctText("3/4", "0.75"), false);
  assert.equal(isGradableText("特徴を説明しなさい。", "例となる説明"), false);
  assert.equal(isGradableText("答えなさい。", "3"), true);
});

test("both practical sets are fully playable, turning code writing into code selection", () => {
  const catalog = loadCatalog();
  const database = catalog.get("database-final-practical");
  const mining = catalog.get("data-mining-final-practical");
  assert.equal(database.questions.length, 40);
  assert.equal(database.written.length, 2);
  assert.equal(mining.questions.length, 38);
  assert.equal(mining.written.length, 4);
  assert.ok(mining.questions.some(q => q.prompt.includes("入力x=(3,1,2)の勝者ノード")));
  assert.ok(mining.written.some(q => q.prompt.includes("コサイン類似度")));
  const codeQuestions = database.questions.filter(q => q.prompt.includes("この要件を満たすコードはどれか。"));
  assert.equal(codeQuestions.length, 6);
  assert.ok(codeQuestions.every(q => q.type === "single" && q.choices.includes(q.answer)));
});

test("six players finish five shared rounds, one score per answer, no answers before reveal", async t => {
  const server = await setup(t);
  const host = await connect(server.ws);
  const { code } = await create(host);
  host.send({ type: "start" });
  assert.match((await host.take("error")).message, /2人以上/);
  const players = [host];
  for (let i = 2; i <= 6; i += 1) {
    const guest = await connect(server.ws);
    guest.send({ type: "join", code, name: "参加者" + i });
    assert.equal((await guest.take("joined")).code, code);
    players.push(guest);
  }
  const outsider = await connect(server.ws);
  outsider.send({ type: "join", code, name: "参加者7" });
  assert.match((await outsider.take("error")).message, /満員/);
  players[1].send({ type: "start" });
  assert.match((await players[1].take("error")).message, /部屋主/);
  host.send({ type: "start" });
  const appeared = new Set();
  for (let n = 1; n <= 5; n += 1) {
    const states = await Promise.all(players.map(player => player.take("state", s => s.phase === "question" && s.round === n)));
    const q = states[0].question;
    assert.ok(!appeared.has(q.prompt));
    appeared.add(q.prompt);
    assert.equal(states[0].players.length, 6);
    assert.ok(!("correct" in q) && !("explanation" in q));
    for (const state of states) assert.deepEqual(state.question, q);
    const correct = q.choices.indexOf("正解");
    host.send({ type: "answer", round: n, choice: correct });
    const locked = await host.take("state", s => s.selection === correct);
    assert.equal(locked.players.find(p => p.id === locked.you).score, n - 1);
    host.send({ type: "answer", round: n, choice: 1 - correct });
    assert.match((await host.take("error")).message, /回答済み/);
    players.slice(1).forEach(player => player.send({ type: "answer", round: n, choice: 1 - correct }));
    const reviews = await Promise.all(players.map(player => player.take("state", s => s.phase === "review")));
    assert.equal(reviews[1].question.correct, correct);
    assert.equal(reviews[1].question.explanation, "解説");
    assert.ok(!("history" in reviews[1]));
    assert.equal(reviews[0].players.find(p => p.id === reviews[0].you).score, n);
    host.send({ type: "next", round: n });
  }
  const result = await host.take("state", s => s.phase === "finished");
  assert.deepEqual(result.players.map(p => p.score), [5, 0, 0, 0, 0, 0]);
  assert.equal(result.history.length, 5);
  assert.ok(result.history.every(item => item.correct && item.selection === item.answer));
  const guestResult = await players[1].take("state", s => s.phase === "finished");
  assert.ok(guestResult.history.every(item => !item.correct));
  assert.deepEqual(guestResult.history.map(item => [item.round, item.selection, item.answer]), [
    [1, "不正解", "正解"], [2, "不正解", "正解"], [3, "不正解", "正解"],
    [4, "不正解", "正解"], [5, "不正解", "正解"]
  ]);
  assert.ok(guestResult.players.every(player => !("history" in player)));
  host.send({ type: "restart" });
  const reset = await host.take("state", s => s.phase === "lobby");
  assert.ok(reset.players.every(p => p.score === 0));
});

test("disconnected player resumes, host is handed over, timeout reveals unanswered round", async t => {
  const server = await setup(t, { roundMs: 350 });
  const host = await connect(server.ws);
  const { code, token } = await create(host);
  const guest = await connect(server.ws);
  guest.send({ type: "join", code, name: "参加者" });
  await guest.take("joined");
  host.send({ type: "start" });
  const started = await guest.take("state", s => s.phase === "question");
  const closed = once(host.client, "close");
  host.client.close();
  await closed;
  await guest.take("state", s => s.host === started.you);
  const resumed = await connect(server.ws);
  resumed.send({ type: "resume", code, token });
  await resumed.take("joined");
  const review = await resumed.take("state", s => s.phase === "review");
  assert.equal(review.host, started.you);
  assert.equal(review.selection, null);
  assert.ok(review.players.every(p => p.score === 0));
  const late = await connect(server.ws);
  late.send({ type: "join", code, name: "途中参加" });
  assert.match((await late.take("error")).message, /始まっています/);
  guest.send({ type: "next", round: 1 });
  const second = await resumed.take("state", s => s.phase === "question" && s.round === 2);
  assert.equal(second.host, started.you);
});

test("mixed deck covers both sets, excludes shared questions, and supports a custom count", async t => {
  const server = await setup(t);
  const host = inbox(server.ws);
  const hello = await host.take("hello");
  assert.equal(hello.sets[0].questions[0], hello.sets[1].questions[0]);
  host.send({ type: "create", name: "部屋主", sets: [], count: 12 });
  assert.match((await host.take("error")).message, /セットを選んで/);
  host.send({ type: "create", name: "部屋主", sets: ["fixture", "other"], count: 12 });
  assert.match((await host.take("error")).message, /セットを選んで/);
  host.send({ type: "create", name: "部屋主", sets: ["fixture", "extra"], count: 13 });
  assert.match((await host.take("error")).message, /出題数/);
  host.send({ type: "create", name: "部屋主", sets: ["fixture", "extra"], count: 12 });
  const { code } = await host.take("joined");
  const guest = await connect(server.ws);
  guest.send({ type: "join", name: "参加者", code });
  await guest.take("joined");
  const lobby = await guest.take("state", s => s.phase === "lobby");
  assert.deepEqual(lobby.sets, ["練習問題", "別のセット"]);
  assert.equal(lobby.count, 12);
  host.send({ type: "start" });
  const prompts = new Set();
  const sources = new Set();
  for (let round = 1; round <= 12; round += 1) {
    const state = await host.take("state", s => s.phase === "question" && s.round === round);
    const signature = state.question.prompt.replace(/\s+/g, "");
    assert.ok(!prompts.has(signature), state.question.prompt);
    prompts.add(signature);
    for (const player of [host, guest]) player.send({ type: "answer", round, choice: 0 });
    const review = await host.take("state", s => s.phase === "review" && s.round === round);
    sources.add(review.question.set);
    host.send({ type: "next", round });
  }
  assert.equal(prompts.size, 12);
  assert.deepEqual(sources, new Set(lobby.sets));
  await host.take("state", s => s.phase === "finished");
});

test("unanswered questions appear after results and survive a refresh", async t => {
  const server = await setup(t, { roundMs: 350 });
  const host = await connect(server.ws);
  host.send({ type: "create", name: "部屋主", sets: ["fixture"], count: 1 });
  const { code } = await host.take("joined");
  const guest = await connect(server.ws);
  guest.send({ type: "join", code, name: "参加者" });
  const { token } = await guest.take("joined");
  host.send({ type: "start" });
  const play = await host.take("state", s => s.phase === "question");
  host.send({ type: "answer", round: 1, choice: play.question.choices.indexOf("正解") });
  await host.take("state", s => s.phase === "review");
  host.send({ type: "next", round: 1 });
  const result = await guest.take("state", s => s.phase === "finished");
  assert.deepEqual(result.history, [{
    correct: false,
    round: 1, prompt: play.question.prompt, answer: "正解", selection: null,
    explanation: "解説", reference: "参照", set: "練習問題"
  }]);
  assert.equal(result.players.find(player => player.id === result.you).totalMs, 350);
  const resumed = await connect(server.ws);
  resumed.send({ type: "resume", code, token });
  await resumed.take("joined");
  assert.deepEqual((await resumed.take("state", s => s.phase === "finished")).history, result.history);
  host.send({ type: "restart" });
  await host.take("state", s => s.phase === "lobby");
  host.send({ type: "start" });
  const rematch = await host.take("state", s => s.phase === "question");
  for (const player of [host, resumed]) {
    player.send({ type: "answer", round: 1, choice: rematch.question.choices.indexOf("正解") });
  }
  await host.take("state", s => s.phase === "review");
  host.send({ type: "next", round: 1 });
  const history = (await resumed.take("state", s => s.phase === "finished")).history;
  assert.equal(history.length, 1);
  assert.equal(history[0].correct, true);
});

test("written question is opt-in, gets more time, and reports the fastest answer", async t => {
  const server = await setup(t, { roundMs: 700, writtenRoundMs: 2000 });
  const host = inbox(server.ws);
  const config = await host.take("hello");
  assert.ok(config.writtenSeconds > config.seconds);
  assert.equal(config.sets.find(set => set.id === "extra").written.length, 1);
  host.send({ type: "create", name: "部屋主", sets: ["extra"], count: 4 });
  assert.match((await host.take("error")).message, /出題数/);
  host.send({ type: "create", name: "部屋主", sets: ["extra"], count: 1, allowWritten: true });
  const { code } = await host.take("joined");
  const guest = await connect(server.ws);
  guest.send({ type: "join", code, name: "参加者" });
  await guest.take("joined");
  host.send({ type: "start" });
  const play = await guest.take("state", s => s.phase === "question");
  assert.equal(play.question.type, "text");
  assert.ok(play.deadline - play.now > 700);
  assert.ok(!("answer" in play.question) && !("fastest" in play.question));
  guest.send({ type: "answer", round: 1, text: "  " });
  assert.match((await guest.take("error")).message, /入力してください/);
  guest.send({ type: "answer", round: 1, text: "１．２５０" });
  await guest.take("state", s => s.selection === "１．２５０");
  await new Promise(resolve => setTimeout(resolve, 20));
  host.send({ type: "answer", round: 1, text: "1.25", ms: 0 });
  const review = await host.take("state", s => s.phase === "review");
  assert.equal(review.question.answer, "1.25");
  assert.deepEqual(review.question.fastest.names, ["参加者"]);
  host.send({ type: "next", round: 1 });
  const result = await host.take("state", s => s.phase === "finished");
  assert.deepEqual(result.players.map(player => player.score), [1, 1]);
  const [slower, faster] = result.players.map(player => player.totalMs);
  assert.equal(faster, review.question.fastest.ms);
  assert.ok(slower > faster);
});

test("health endpoint and production browser-origin policy", async t => {
  const server = await setup(t, { development: false });
  const response = await fetch(server.http + "/health");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).service, "study-quiz-battle");
  const rejected = new WebSocket(server.ws, { origin: "https://example.org" });
  rejected.on("error", () => {});
  const [http] = await once(rejected, "unexpected-response").then(([, res]) => {
    res.resume();
    rejected.terminate();
    return [res];
  });
  assert.equal(http.statusCode, 403);
  const accepted = new WebSocket(server.ws, { origin: "https://shosipaniti.github.io" });
  accepted.on("error", () => {});
  const [message] = await once(accepted, "message");
  assert.equal(JSON.parse(message).type, "hello");
});
