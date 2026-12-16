const { randomBytes, randomInt } = require("node:crypto");
const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { WebSocket, WebSocketServer } = require("ws");
const { loadCatalog, questionKey } = require("./catalog.cjs");
const { correctText } = require("./answers.cjs");

const ROOT = join(__dirname, "..");
const STUDY_URL = "https://shosipaniti.github.io/benkyouuuuuu/";
const PUBLIC_ORIGIN = new URL(STUDY_URL).origin;
const MAX_PLAYERS = 6;
const ROOM_CODES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_LIFETIME = 45 * 60_000;
const EMPTY_LIFETIME = 5 * 60_000;
const MAX_ROOMS = 200;
const MAX_CLIENTS = 1200;
const files = {
  "/quiz-question.css": ["quiz-question.css", "text/css"],
  "/battle/": ["battle/index.html", "text/html"],
  "/battle/client.js": ["battle/client.js", "text/javascript"],
  "/battle/style.css": ["battle/style.css", "text/css"]
};

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeDeck(sets, count) {
  const groups = shuffle(sets).map(set => ({ label: set.label, questions: shuffle(set.questions) }));
  if (count >= groups.length) groups.sort((a, b) => a.questions.length - b.questions.length);
  const seen = new Set();
  const deck = [];
  while (deck.length < count && groups.length) {
    for (const group of groups) {
      while (group.questions.length && seen.has(questionKey(group.questions.at(-1)))) group.questions.pop();
      if (!group.questions.length) continue;
      const question = group.questions.pop();
      seen.add(questionKey(question));
      deck.push({ ...question, choices: shuffle(question.choices), set: group.label });
      if (deck.length === count) break;
    }
    for (let i = groups.length - 1; i >= 0; i -= 1) {
      if (!groups[i].questions.length) groups.splice(i, 1);
    }
  }
  if (!deck.some(question => question.type === "text")) {
    const written = shuffle(sets.flatMap(set => set.questions.filter(question => question.type === "text")
      .map(question => ({ ...question, set: set.label }))))[0];
    if (written) {
      const samePrompt = deck.findIndex(question => questionKey(question) === questionKey(written));
      const sameSet = deck.findIndex(question => question.set === written.set);
      const replaceIndex = samePrompt >= 0 ? samePrompt : sameSet >= 0 ? sameSet : deck.length - 1;
      deck[replaceIndex] = written;
    }
  }
  return shuffle(deck);
}

function createBattleServer({
  catalog = loadCatalog(), roundMs = 45_000, writtenRoundMs = 120_000, development = !process.env.RENDER
} = {}) {
  const rooms = new Map();
  const questionNumbers = new Map();
  const numberFor = question => {
    const key = questionKey(question);
    if (!questionNumbers.has(key)) questionNumbers.set(key, questionNumbers.size + 1);
    return questionNumbers.get(key);
  };
  const sets = [...catalog.values()].map(set => ({
    id: set.id, label: set.label,
    questions: set.questions.map(numberFor), written: (set.written || []).map(numberFor)
  }));
  const maxQuestions = Math.max(30, sets.length);
  const http = createServer((req, res) => {
    const path = req.url.split("?")[0];
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET") return res.writeHead(405, { Allow: "GET" }).end();
    if (path === "/health") {
      return res.writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ ok: true, service: "study-quiz-battle", rooms: rooms.size, sets: sets.length }));
    }
    if (path === "/" || path === "/battle") {
      return res.writeHead(302, { Location: path === "/" ? STUDY_URL : "/battle/" }).end();
    }
    const file = Object.hasOwn(files, path) && files[path];
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": file[1] + "; charset=utf-8" }).end(readFileSync(join(ROOT, file[0])));
  });
  const ws = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const allowedOrigins = new Set([PUBLIC_ORIGIN, process.env.RENDER_EXTERNAL_URL].filter(Boolean));
  const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?$/;
  http.on("upgrade", (req, socket, head) => {
    const origin = req.headers.origin;
    if (req.url !== "/quiz" || ws.clients.size >= MAX_CLIENTS
      || !(allowedOrigins.has(origin) || (development && (!origin || localOrigin.test(origin))))) {
      return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
    ws.handleUpgrade(req, socket, head, client => ws.emit("connection", client));
  });

  const send = (client, data) => {
    if (client?.readyState === WebSocket.OPEN) client.send(JSON.stringify(data));
  };
  const error = (client, message, code = "INVALID") => send(client, { type: "error", code, message });
  const token = () => randomBytes(24).toString("base64url");
  const connected = room => [...room.players.values()].filter(player => player.client);
  const currentQuestion = room => room.deck[room.round];
  const answerText = (question, selection) => question.type === "text" ? selection : question.choices[selection] ?? null;

  function broadcast(room) {
    const question = currentQuestion(room);
    const reveal = room.phase === "review";
    const publicState = {
      type: "state", code: room.code, host: room.host, phase: room.phase,
      sets: room.sets.map(set => set.label), count: room.count, round: room.round + 1,
      allowWritten: room.allowWritten, deadline: room.deadline, now: Date.now(),
      players: [...room.players.values()].map(player => ({
        id: player.id, name: player.name, online: Boolean(player.client), score: player.score,
        answered: room.answers.has(player.id),
        ...(room.phase === "finished" ? { totalMs: player.totalMs } : {})
      })),
      question: room.phase === "question" || reveal ? {
        type: question.type || "single", prompt: question.prompt, choices: question.choices,
        ...(reveal ? {
          correct: question.choices.indexOf(question.answer),
          ...(question.type === "text" ? { answer: question.answer } : {}),
          explanation: question.explanation, reference: question.reference, set: question.set,
          fastest: room.fastest
        } : {})
      } : null
    };
    for (const player of connected(room)) {
      const recorded = room.answers.get(player.id);
      const state = { ...publicState, you: player.id, selection: recorded?.selection ?? null };
      if (reveal) state.correct = recorded?.correct ?? false;
      if (room.phase === "finished") {
        state.history = player.history.map(({ selection, correct }, index) => {
          const entry = room.deck[index];
          const { prompt, answer, explanation, reference, set } = entry;
          return { round: index + 1, prompt, answer, correct, selection: answerText(entry, selection), explanation, reference, set };
        });
      }
      send(player.client, state);
    }
  }

  function finishRound(room) {
    if (room.phase !== "question") return;
    clearTimeout(room.timer);
    room.deadline = null;
    room.phase = "review";
    room.updated = Date.now();
    let fastest = null;
    for (const player of room.players.values()) {
      const recorded = room.answers.get(player.id);
      player.totalMs += recorded?.ms ?? room.limitMs;
      if (recorded) {
        if (!fastest || recorded.ms < fastest.ms) fastest = { names: [player.name], ms: recorded.ms };
        else if (recorded.ms === fastest.ms) fastest.names.push(player.name);
      }
      if (recorded?.correct) player.score += 1;
      player.history.push({ selection: recorded?.selection ?? null, correct: recorded?.correct ?? false });
    }
    room.fastest = fastest;
    broadcast(room);
  }

  function beginRound(room) {
    room.phase = "question";
    room.answers = new Map();
    room.limitMs = currentQuestion(room).type === "text" ? writtenRoundMs : roundMs;
    room.startMs = performance.now();
    room.deadline = Date.now() + room.limitMs;
    room.timer = setTimeout(() => finishRound(room), room.limitMs);
    broadcast(room);
  }

  function updateHost(room) {
    if (!room.players.get(room.host)?.client) room.host = connected(room)[0]?.id ?? room.host;
  }

  function detach(client, leave = false) {
    const session = client.session;
    if (!session) return;
    client.session = null;
    const { room, player } = session;
    if (player.client !== client) return;
    player.client = null;
    room.updated = Date.now();
    if (leave) {
      room.players.delete(player.id);
      room.answers.delete(player.id);
    }
    if (!room.players.size) {
      clearTimeout(room.timer);
      rooms.delete(room.code);
      return;
    }
    updateHost(room);
    broadcast(room);
  }

  function attach(client, room, player) {
    if (player.client && player.client !== client) {
      const previous = player.client;
      previous.session = null;
      error(previous, "別の画面でこの部屋に入り直しました。", "REPLACED");
      previous.close(1008);
    }
    client.session = { room, player };
    player.client = client;
    room.updated = Date.now();
    updateHost(room);
    send(client, { type: "joined", code: room.code, token: player.token });
    broadcast(room);
  }

  function receive(client, data) {
    if (data.type === "resume" || data.type === "create" || data.type === "join") {
      if (client.session) return error(client, "すでに部屋に参加しています。");
      const code = typeof data.code === "string" ? data.code.trim().toUpperCase() : "";
      let room = rooms.get(code);
      if (data.type === "resume") {
        const player = room && [...room.players.values()].find(player => player.token === data.token);
        return player ? attach(client, room, player) : error(client, "前の部屋は終了しました。", "NO_SESSION");
      }
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (!name || [...name].length > 16 || /[\p{Cc}\p{Cf}]/u.test(name)) {
        return error(client, "名前を1〜16文字で入力してください。");
      }
      if (data.type === "create") {
        const ids = data.sets;
        if (!Array.isArray(ids) || !ids.length || ids.length > catalog.size
          || new Set(ids).size !== ids.length || ids.some(id => !catalog.has(id))) {
          return error(client, "出題する問題セットを選んでください。");
        }
        const allowWritten = data.allowWritten === true;
        const selectedSets = ids.map(id => {
          const set = catalog.get(id);
          return {
            label: set.label, questions: allowWritten ? [...set.questions, ...(set.written || [])] : set.questions
          };
        }).filter(set => set.questions.length);
        if (allowWritten && !selectedSets.some(set => set.questions.some(question => question.type === "text"))) {
          return error(client, "選んだセットには自動採点できる記述問題がありません。");
        }
        const available = new Set(selectedSets.flatMap(set => set.questions.map(questionKey))).size;
        if (!Number.isInteger(data.count) || data.count < 1 || data.count > Math.min(maxQuestions, available)) {
          return error(client, "問題セットと出題数を選んでください。");
        }
        if (rooms.size >= MAX_ROOMS) return error(client, "部屋が混み合っています。時間をおいて試してください。");
        let newCode;
        do {
          newCode = Array.from({ length: 6 }, () => ROOM_CODES[randomInt(ROOM_CODES.length)]).join("");
        } while (rooms.has(newCode));
        room = {
          code: newCode, sets: selectedSets, allowWritten, count: data.count, host: null, phase: "lobby", round: -1, deck: [],
          answers: new Map(), players: new Map(), deadline: null, timer: null, updated: Date.now()
        };
        rooms.set(newCode, room);
      } else {
        if (!room) return error(client, "部屋が見つかりません。コードを確かめてください。");
        if (room.phase !== "lobby") return error(client, "対戦が始まっています。次の対戦までお待ちください。");
        if (room.players.size >= MAX_PLAYERS) return error(client, "この部屋は満員です（最大6人）。");
      }
      const player = { id: randomBytes(8).toString("hex"), token: token(), name, score: 0, totalMs: 0, history: [], client: null };
      room.players.set(player.id, player);
      return attach(client, room, player);
    }

    if (!client.session) return error(client, "先に部屋に参加してください。");
    const { room, player } = client.session;
    if (data.type === "leave") {
      detach(client, true);
      return send(client, { type: "left" });
    }
    if (data.type === "answer") {
      if (room.phase !== "question" || data.round !== room.round + 1) return error(client, "この問題の回答は締め切りました。");
      const elapsed = performance.now() - room.startMs;
      if (elapsed >= room.limitMs) {
        finishRound(room);
        return error(client, "この問題の回答は締め切りました。");
      }
      if (room.answers.has(player.id)) return error(client, "この問題には回答済みです。");
      const question = currentQuestion(room);
      const written = question.type === "text";
      const selection = written ? (typeof data.text === "string" ? data.text.trim() : "") : data.choice;
      if (written && (!selection || selection.length > 160)) return error(client, "回答を1〜160文字で入力してください。");
      if (!written && (!Number.isInteger(selection) || selection < 0 || selection >= question.choices.length)) {
        return error(client, "選択肢を選んでください。");
      }
      const correct = written ? correctText(selection, question.answer) : question.choices[selection] === question.answer;
      room.answers.set(player.id, { selection, ms: Math.floor(elapsed), correct });
      if (room.answers.size === room.players.size) finishRound(room);
      else broadcast(room);
      return;
    }
    if (player.id !== room.host) return error(client, "部屋主だけが操作できます。");
    if (data.type === "start" && room.phase === "lobby") {
      if (connected(room).length < 2) return error(client, "対戦には2人以上必要です。");
      for (const [id, member] of room.players) if (!member.client) room.players.delete(id);
      room.deck = makeDeck(room.sets, room.count);
      room.round = 0;
      room.updated = Date.now();
      return beginRound(room);
    }
    if (data.type === "next" && room.phase === "review" && data.round === room.round + 1) {
      room.updated = Date.now();
      if (room.round + 1 < room.count) {
        room.round += 1;
        return beginRound(room);
      }
      room.phase = "finished";
      return broadcast(room);
    }
    if (data.type === "restart" && room.phase === "finished") {
      room.phase = "lobby";
      room.round = -1;
      room.deck = [];
      room.answers.clear();
      room.updated = Date.now();
      for (const member of room.players.values()) {
        member.score = 0;
        member.totalMs = 0;
        member.history.length = 0;
      }
      return broadcast(room);
    }
    return error(client, "今はその操作ができません。");
  }

  ws.on("connection", client => {
    client.alive = true;
    client.on("pong", () => { client.alive = true; });
    client.on("error", () => client.terminate());
    client.on("close", () => detach(client));
    let windowStart = 0;
    let messages = 0;
    client.on("message", (raw, binary) => {
      const now = Date.now();
      if (now - windowStart >= 10_000) { windowStart = now; messages = 0; }
      if (++messages > 45) return client.close(1008, "Too many messages");
      if (binary) return error(client, "対応していないメッセージです。");
      let data;
      try { data = JSON.parse(raw.toString()); } catch { return error(client, "送信できませんでした。"); }
      if (!data || typeof data.type !== "string") return error(client, "送信できませんでした。");
      receive(client, data);
    });
    send(client, {
      type: "hello", sets, maxQuestions, limit: MAX_PLAYERS,
      seconds: Math.ceil(roundMs / 1000), writtenSeconds: Math.ceil(writtenRoundMs / 1000)
    });
  });

  const sweep = setInterval(() => {
    for (const client of ws.clients) {
      if (!client.alive) { client.terminate(); continue; }
      client.alive = false;
      client.ping();
    }
    for (const room of rooms.values()) {
      const expired = Date.now() - room.updated > (connected(room).length ? ROOM_LIFETIME : EMPTY_LIFETIME);
      if (!expired) continue;
      clearTimeout(room.timer);
      rooms.delete(room.code);
      for (const player of connected(room)) {
        player.client.session = null;
        send(player.client, { type: "expired" });
      }
    }
  }, 30_000);
  sweep.unref();

  function close() {
    clearInterval(sweep);
    for (const room of rooms.values()) clearTimeout(room.timer);
    for (const client of ws.clients) client.terminate();
    ws.close();
    return new Promise((resolve, reject) => http.close(err => err ? reject(err) : resolve()));
  }
  return { http, close };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4174);
  createBattleServer().http.listen(port, "0.0.0.0", () => console.log("Study quiz battle listening on " + port));
}

module.exports = { createBattleServer };
