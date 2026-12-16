"use strict";

const $ = id => document.getElementById(id);
const official = "https://shosipaniti.github.io/benkyouuuuuu/";
const publicEndpoint = "wss://chibatoru-ws.onrender.com/quiz";
const endpoint = location.hostname.endsWith(".github.io")
  ? publicEndpoint
  : (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/quiz";
if (!location.hostname.endsWith(".github.io")) $("study-link").href = official;

const url = new URL(location.href);
const invite = (url.searchParams.get("room") || "").toUpperCase();
if (/^[A-Z2-9]{6}$/.test(invite)) $("room-code").value = invite;
const storageKey = "study-quiz-battle-session";
let session;
try { session = JSON.parse(sessionStorage.getItem(storageKey)); } catch { session = null; }
if (invite && session?.code !== invite) session = null;

let socket;
let active = false;
let retry = 0;
let state = null;
let sets = [];
let maxQuestions = 30;
let roundSeconds = 45;
let writtenSeconds = 0;
let checkedSets = new Set();
let requestedCount = null;
let choice = null;
let sending = false;
let pending = false;
let displayedQuestion = "";
let displayedStage = "";
let serverOffset = 0;

function saveSession(value) {
  session = value;
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch { /* Browsers can disable tab storage. */ }
}
function updateRoomUrl(code) {
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  history.replaceState(null, "", url);
}
function notice(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
function send(data) {
  if (!active || socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(data));
  return true;
}
const includeWritten = () => writtenSeconds > 0 && $("allow-written").checked;
const offeredSets = () => sets.filter(set => set.questions.length || (includeWritten() && set.written?.length));
const pickedSets = () => offeredSets().filter(set => checkedSets.has(set.id));
const secondsText = ms => (ms / 1000).toLocaleString("ja-JP", {
  minimumFractionDigits: 2, maximumFractionDigits: 3
}) + "秒";
const comparePlayers = (a, b) => b.score - a.score || (a.totalMs ?? 0) - (b.totalMs ?? 0);

function updateCount() {
  const picked = pickedSets();
  const written = new Set(picked.flatMap(set => set.written || []));
  const eligible = new Set(picked.flatMap(set => set.questions));
  if (includeWritten()) for (const id of written) eligible.add(id);
  const size = eligible.size;
  const limit = Math.min(maxQuestions, size);
  $("set-summary").textContent = picked.length
    ? picked.length + "セット選択（" + size + "問）" : "セットを選ぶ";
  $("written-note").textContent = written.size
    ? "自動採点できる記述 " + written.size + "問 · 選択 " + roundSeconds + "秒／記述 " + writtenSeconds + "秒"
    : "選んだセットに自動採点できる記述問題はありません。";
  $("count").replaceChildren(...Array.from({ length: limit }, (_, n) => new Option((n + 1) + "問", n + 1)));
  if (limit) $("count").value = Math.min(limit, requestedCount ?? Math.max(5, picked.length));
  updateEntryControls();
}
function updateSetPicker() {
  const offered = offeredSets();
  checkedSets = new Set(offered.filter(set => checkedSets.has(set.id)).map(set => set.id));
  $("set-options").replaceChildren(...offered.map(set => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = set.id;
    input.checked = checkedSets.has(set.id);
    label.append(input, document.createTextNode(set.label));
    return label;
  }));
  updateCount();
}
function updateEntryControls() {
  const requiresWritten = includeWritten() && !pickedSets().some(set => set.written?.length);
  $("join-form").querySelector("button").disabled = !active || pending;
  $("create-room").disabled = !active || pending || !$("count").value || requiresWritten;
  $("select-all").disabled = checkedSets.size === offeredSets().length;
  $("clear-sets").disabled = !checkedSets.size;
  $("count").disabled = !$("count").value;
}
function setConnection(ready, text) {
  active = ready;
  $("connection").textContent = text;
  updateEntryControls();
  if (state) render();
}
function clearRoom() {
  saveSession(null);
  updateRoomUrl("");
  state = null;
  sending = false;
  pending = false;
  displayedQuestion = "";
  displayedStage = "";
  $("room").hidden = true;
  $("entry").hidden = false;
  $("invite-fallback").hidden = true;
  $("room-sets").open = false;
  updateEntryControls();
}

function connect() {
  let acknowledged = false;
  let replaced = false;
  let opening;
  try { opening = new WebSocket(endpoint); } catch {
    setConnection(false, "対戦サーバーに接続できませんでした。");
    return;
  }
  socket = opening;
  const timeout = setTimeout(() => {
    if (!acknowledged) opening.close();
  }, 15_000);

  opening.addEventListener("message", event => {
    const data = JSON.parse(event.data);
    switch (data.type) {
      case "hello": {
        acknowledged = true;
        retry = 0;
        clearTimeout(timeout);
        const initial = !sets.length;
        sets = data.sets;
        maxQuestions = data.maxQuestions;
        roundSeconds = data.seconds;
        writtenSeconds = data.writtenSeconds || 0;
        $("written-setting").hidden = !writtenSeconds;
        if (initial && sets.length) {
          const offered = offeredSets();
          const preferred = offered.find(set => set.id === url.searchParams.get("set")) || offered[0];
          if (preferred) checkedSets.add(preferred.id);
        }
        updateSetPicker();
        pending = Boolean(session);
        setConnection(true, "対戦サーバーに接続済み");
        if (session) send({ type: "resume", ...session });
        break;
      }
      case "joined":
        pending = false;
        saveSession({ code: data.code, token: data.token, reviews: session?.code === data.code ? session.reviews : [] });
        updateRoomUrl(data.code);
        $("room-code").value = data.code;
        notice("");
        break;
      case "state":
        // Older servers only send missed questions at the end of the match.
        if (session && data.phase === "lobby" && session.reviews?.length) saveSession({ ...session, reviews: [] });
        if (session && data.phase === "review") {
          const reviews = session.reviews || [];
          reviews[data.round - 1] = { round: data.round, prompt: data.question.prompt,
            correct: data.correct, ...reviewFields(data) };
          saveSession({ ...session, reviews });
        }
        if (data.phase === "finished" && !data.history && data.missed) {
          const reviews = [...(session?.reviews || [])];
          for (const item of data.missed) reviews[item.round - 1] = { ...item, correct: false };
          data.history = reviews.filter(Boolean);
        }
        if (state?.phase === "question" && data.phase === "review") sending = false;
        if (data.selection !== null) sending = false;
        state = data;
        serverOffset = data.now - Date.now();
        render();
        break;
      case "error":
        pending = false;
        sending = false;
        if (data.code === "REPLACED") replaced = true;
        if (data.code === "NO_SESSION" || replaced) clearRoom();
        setConnection(active, $("connection").textContent);
        notice(data.message);
        break;
      case "left":
      case "expired":
        clearRoom();
        notice(data.type === "expired" ? "しばらく操作がなかったため、部屋を閉じました。" : "");
        break;
    }
  });
  opening.addEventListener("close", () => {
    clearTimeout(timeout);
    pending = false;
    sending = false;
    if (replaced) {
      setConnection(false, "別の画面で接続中です。この画面でもう一度使うには再読み込みしてください。");
      return;
    }
    setConnection(false, session
      ? "接続が切れました。部屋に入り直しています…"
      : "対戦サーバーに接続中… 起動に1分ほどかかることがあります。");
    setTimeout(connect, Math.min(12_000, 1000 * 2 ** Math.min(retry++, 4)));
  });
}
function updateTimer() {
  if (state?.phase !== "question") return;
  const seconds = Math.max(0, Math.ceil((state.deadline - Date.now() - serverOffset) / 1000));
  $("timer").textContent = "残り " + seconds + " 秒";
  $("timer").classList.toggle("urgent", seconds <= 10);
  const selected = state.question?.type === "text" ? $("written-answer").value.trim().length > 0 : choice !== null;
  $("answer").disabled = !active || sending || !selected || state.selection !== null || seconds === 0;
}
function showText(id, text) {
  $(id).hidden = !text;
  $(id).textContent = text || "";
}
function reviewFields({ question, selection, sets }) {
  const written = question.type === "text";
  return {
    answer: written ? question.answer : question.choices[question.correct],
    selection: written ? selection : question.choices[selection] ?? null,
    explanation: question.explanation, reference: question.reference,
    set: sets.length > 1 ? question.set : ""
  };
}

function reviewDetail({ answer, selection, explanation, reference, set }) {
  const content = document.createDocumentFragment();
  const fields = document.createElement("dl");
  fields.className = "review-detail";
  for (const [label, value, extraClass] of [
    ["正解", answer], ["あなたの回答", selection ?? "未回答"], ["解説", explanation, " feedback-explanation"]
  ]) {
    if (!value) continue;
    const field = document.createElement("div");
    field.className = "feedback-answer" + (extraClass || "");
    const title = document.createElement("dt");
    title.className = "feedback-answer-label";
    title.textContent = label;
    const detail = document.createElement("dd");
    detail.className = "feedback-answer-value";
    detail.textContent = value;
    field.append(title, detail);
    fields.append(field);
  }
  content.append(fields);
  for (const [value, variant] of [[set && "出題セット：" + set, "review-set"], [reference, "review-reference"]]) {
    if (!value) continue;
    const source = document.createElement("p");
    source.className = "review-source " + variant;
    source.textContent = value;
    content.append(source);
  }
  return content;
}

function renderHistory(history) {
  const unanswered = history.filter(item => item.selection === null).length;
  const correct = history.filter(item => item.correct).length;
  $("missed-note").textContent = "正解 " + correct + "問 ／ 不正解 " + (history.length - correct - unanswered) + "問 ／ 未回答 " + unanswered + "問";
  const filter = $("missed-only");
  filter.checked = false;
  filter.parentElement.hidden = correct === history.length || correct === 0;
  $("missed-questions").replaceChildren(...history.map(item => {
    const li = document.createElement("li");
    li.classList.toggle("answered-correctly", item.correct);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const label = document.createElement("span");
    label.className = "missed-label";
    label.textContent = "第" + item.round + "問 · " + (item.selection === null ? "未回答" : item.correct ? "正解" : "不正解");
    const prompt = document.createElement("span");
    prompt.className = "question missed-prompt";
    prompt.textContent = item.prompt;
    const feedback = document.createElement("div");
    feedback.className = "feedback neutral";
    feedback.append(reviewDetail(item));
    summary.append(label, prompt);
    details.append(summary, feedback);
    li.append(details);
    return li;
  }));
}

function render() {
  if (!state) return;
  const { phase, players, you, host, round, count, code, question, selection } = state;
  const owner = you === host;
  const me = players.find(player => player.id === you);
  const liveCount = players.filter(player => player.online).length;
  const stageKey = [code, phase, round].join(":");
  const stageChanged = stageKey !== displayedStage;
  const isQuestion = phase === "question";
  const isReview = phase === "review";
  const isFinished = phase === "finished";
  const written = question?.type === "text";
  const ranks = [...players].sort(comparePlayers);
  const hasTimes = isFinished && ranks.every(player => Number.isFinite(player.totalMs));
  $("entry").hidden = true;
  $("room").hidden = false;
  $("set-name").textContent = state.sets.length === 1 ? state.sets[0] : "ミックス対戦";
  $("room-sets").hidden = phase !== "lobby";
  showText("room-rules", phase !== "lobby" ? "" : "選択 " + roundSeconds + "秒"
    + (state.allowWritten ? " ／ 記述 " + writtenSeconds + "秒" : ""));
  if (phase === "lobby" && stageChanged) {
    $("room-set-count").textContent = "（" + state.sets.length + "セット）";
    $("room-set-list").replaceChildren(...state.sets.map(name => {
      const li = document.createElement("li");
      li.textContent = name;
      return li;
    }));
  }
  $("code").textContent = code;
  $("leave").disabled = !active;
  $("copy").hidden = phase !== "lobby";
  if (phase !== "lobby") $("invite-fallback").hidden = true;
  $("stage").textContent = phase === "lobby" ? "参加待ち"
    : phase === "finished" ? "対戦結果"
    : round + " / " + count + " 問" + (written ? " · 記述" : "") + (isReview ? " · 答え合わせ" : "");
  $("timer").hidden = !isQuestion;
  showText("prompt", question?.prompt);
  $("answer-form").hidden = !question;
  $("choices").hidden = Boolean(written);
  $("written-answer").hidden = !written;
  $("written-answer").disabled = !isQuestion || !active || sending || selection !== null;
  $("answer").hidden = !isQuestion;
  $("review").hidden = !isReview;
  $("fastest").hidden = !(isReview && question.fastest);
  if (isReview && question.fastest) {
    $("fastest-time").textContent = question.fastest.names.join("・") + " ／ " + secondsText(question.fastest.ms);
  }
  $("scoring-note").hidden = !hasTimes;
  $("score-title").textContent = hasTimes ? "順位と回答合計" : "参加者と得点";
  $("result-review").hidden = !isFinished || !Array.isArray(state.history);
  if (isFinished && stageChanged && Array.isArray(state.history)) renderHistory(state.history);
  $("start").hidden = !owner || phase !== "lobby";
  $("start").disabled = !active || liveCount < 2;
  $("next").hidden = !owner || !isReview;
  $("next").disabled = !active;
  $("next").textContent = round === count ? "結果を見る" : "次の問題へ";
  $("restart").hidden = !owner || phase !== "finished";
  $("restart").disabled = !active;

  const questionKey = question ? code + ":" + round + ":" + question.prompt : "";
  if (displayedQuestion !== questionKey) {
    displayedQuestion = questionKey;
    choice = written ? null : selection;
    $("written-answer").value = written ? (selection ?? "") : "";
    sending = false;
    $("choices").replaceChildren(...(question?.choices || []).map((text, index) => {
      const label = document.createElement("label");
      label.className = "choice";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "answer";
      radio.value = index;
      label.append(radio, document.createTextNode(text));
      return label;
    }));
  }
  if (written && selection !== null && $("written-answer").value !== selection) $("written-answer").value = selection;
  [...$("choices").children].forEach((label, index) => {
    const input = label.firstChild;
    input.checked = index === (selection ?? choice);
    input.disabled = !isQuestion || !active || sending || selection !== null;
    label.classList.toggle("correct", isReview && index === question.correct);
    label.classList.toggle("incorrect", isReview && index === selection && index !== question.correct);
  });
  if (isReview && stageChanged) {
    const correct = state.correct ?? (selection === question.correct);
    $("review").className = "feedback " + (selection === null ? "neutral" : correct ? "ok" : "bad");
    $("verdict").textContent = selection === null ? "未回答" : correct ? "正解" : "不正解";
    $("review-detail").replaceChildren(reviewDetail(reviewFields(state)));
  }

  showText("waiting", phase === "lobby" ? liveCount + " / 6人が接続中" + (owner
    ? (liveCount < 2 ? "。あと1人で対戦できます。" : " · " + count + "問")
    : "。部屋主が始めるまでお待ちください。")
    : isQuestion && (selection !== null || sending) ? "全員の回答か時間切れを待っています。"
    : isReview && !owner ? "部屋主が進めるまでお待ちください。"
    : isFinished && me ? (comparePlayers(me, ranks[0]) === 0 ? "1位" + (ranks.filter(p => comparePlayers(p, me) === 0).length > 1 ? "（同率）" : "") + "！ " : "")
      + "あなたの得点：" + me.score + " / " + count + "点"
    : "");
  $("scores").replaceChildren(...ranks.map(player => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    const score = document.createElement("span");
    const meta = document.createElement("span");
    const rank = isFinished ? ranks.findIndex(p => comparePlayers(p, player) === 0) + 1 : 0;
    name.textContent = (rank ? rank + "位　" : "") + player.name;
    const points = document.createElement("span");
    points.textContent = player.score + "点";
    score.append(points);
    if (hasTimes) {
      const time = document.createElement("span");
      time.className = "score-time";
      time.textContent = secondsText(player.totalMs);
      score.append(time);
    }
    score.className = "score";
    meta.className = "score-meta";
    meta.textContent = [player.id === you && "あなた", player.id === host && "部屋主",
      !player.online ? "接続なし" : isQuestion ? (player.answered ? "回答済み" : "回答待ち") : null]
      .filter(Boolean).join(" · ");
    meta.hidden = !meta.textContent;
    li.append(name, score, meta);
    return li;
  }));
  updateTimer();
  if (stageChanged) {
    displayedStage = stageKey;
    $("stage").focus({ preventScroll: phase !== "finished" });
  }
}

function enter(event, type) {
  event.preventDefault();
  if (pending) return;
  const fields = new FormData(event.currentTarget);
  notice("");
  pending = send({ type, name: fields.get("name"), code: fields.get("code"),
    ...(type === "create" ? { sets: [...checkedSets], count: Number(fields.get("count")), allowWritten: includeWritten() } : {}) });
  setConnection(active, $("connection").textContent);
}
$("join-form").addEventListener("submit", event => enter(event, "join"));
$("create-form").addEventListener("submit", event => enter(event, "create"));
$("set-options").addEventListener("change", event => {
  const input = event.target;
  if (input.checked) checkedSets.add(input.value);
  else checkedSets.delete(input.value);
  updateCount();
});
$("select-all").addEventListener("click", () => {
  checkedSets = new Set(offeredSets().map(set => set.id));
  for (const input of $("set-options").querySelectorAll("input")) input.checked = true;
  updateCount();
});
$("clear-sets").addEventListener("click", () => {
  checkedSets.clear();
  for (const input of $("set-options").querySelectorAll("input")) input.checked = false;
  updateCount();
});
$("count").addEventListener("change", () => { requestedCount = Number($("count").value); });
$("allow-written").addEventListener("change", updateSetPicker);
$("written-answer").addEventListener("input", updateTimer);
$("choices").addEventListener("change", event => { choice = Number(event.target.value); updateTimer(); });
$("answer-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!state || state.phase !== "question" || $("answer").disabled) return;
  notice("");
  const picked = state.question?.type === "text" ? { text: $("written-answer").value.trim() } : { choice };
  sending = send({ type: "answer", round: state.round, ...picked });
  render();
});
for (const id of ["start", "next", "restart", "leave"]) {
  $(id).addEventListener("click", () => {
    notice("");
    send({ type: id, round: state?.round });
  });
}
$("copy").addEventListener("click", async () => {
  if (!state) return;
  const link = new URL(location.href);
  link.search = "";
  link.searchParams.set("room", state.code);
  try {
    await navigator.clipboard.writeText(link.href);
    notice("招待リンクをコピーしました。");
  } catch {
    $("invite-fallback").hidden = false;
    $("invite-url").value = link.href;
    $("invite-url").select();
  }
});
setInterval(updateTimer, 250);
connect();
