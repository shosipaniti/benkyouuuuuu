const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { isGradableText } = require("./answers.cjs");

const banks = [
  "questions", "predicted_questions", "study_extra_questions",
  "database_questions", "database_prediction_questions", "database_final_questions",
  "database_quiz4_questions", "data_mining_questions", "data_mining_quiz3_questions",
  "data_mining_quiz4_questions", "data_mining_prediction_questions",
  "data_mining_final_questions", "data_mining_compact_questions", "final_practical_questions", "physics_questions",
  "physics_quiz3_questions", "physics_quiz4_questions"
];

const labels = {
  "database-final-prediction": "データベース 期末 予想問題",
  "database-final-practical": "データベース 期末 実践問題",
  "database-quiz4": "データベース 小テスト4",
  "database-quiz3": "データベース 小テスト3",
  "database-quiz": "データベース 小テスト（中間）",
  "database-prediction": "データベース 中間 予想問題",
  "database-fd-practice": "FD・正規化 練習",
  "data-mining-final-prediction": "データマイニング 期末 予想問題",
  "data-mining-final-practical": "データマイニング 期末 実践問題",
  "data-mining-quiz4": "データマイニング 小テスト4",
  "data-mining-quiz3": "データマイニング 小テスト3",
  "data-mining-quiz": "データマイニング 小テスト（中間）",
  "data-mining-prediction": "データマイニング 中間 予想問題",
  "data-mining-compact": "データマイニング 要点30問",
  "physics-quiz4": "物理の世界と先端技術 小テスト4回目",
  "physics-quiz3": "物理の世界と先端技術 小テスト3回目",
  "physics-advanced": "物理の世界と先端技術 講義内課題",
  "knowledge-final": "知識工学 期末 過去問",
  "knowledge-final-quiz": "知識工学 小テスト 期末",
  "knowledge": "知識工学 中間",
  "knowledge-quiz": "知識工学 小テスト",
  "knowledge-review": "知識工学 中間 補強",
  "knowledge-prediction": "知識工学 中間 予想問題",
  "audio-final": "音声工学 期末 過去問",
  "audio-final-prediction": "音声工学 期末 予想問題",
  "audio": "音声工学 中間",
  "audio-prediction": "音声工学 中間 予想問題",
  "acoustics-final": "音響工学 期末 過去問",
  "acoustics-final-prediction": "音響工学 期末 予想問題",
  "human-centered-final": "人間中心設計 期末 過去問",
  "machine-learning": "機械学習 中間",
  "machine-learning-prediction": "機械学習 中間 予想問題",
  "machine-learning-final": "機械学習 期末 過去問",
  "quiz": "経済学 中間 小テスト",
  "prediction": "経済学 中間 予想問題",
  "economics-final": "経済学 期末 過去問",
  "economics-final-prediction": "経済学 期末 予想問題"
};

const questionKey = question => question.prompt.replace(/\s+/g, "");

function loadCatalog() {
  const context = vm.createContext({ window: {} });
  for (const bank of banks) {
    vm.runInContext(readFileSync(join(__dirname, "..", bank + ".js"), "utf8"), context, {
      filename: bank + ".js",
      timeout: 2000
    });
  }
  const sets = new Map(Object.entries(labels).map(([id, label]) => [id, { id, label, questions: [], written: [], seen: new Set() }]));
  for (const [key, rows] of Object.entries(context.window)) {
    if (!key.endsWith("_QUESTION_DATA") || !Array.isArray(rows)) continue;
    for (const original of rows) {
      const row = original.type === "free" && original.battle
        ? { ...original, ...original.battle, type: "single" } : original;
      const set = sets.get(row.category || (key === "PREDICTED_QUESTION_DATA" ? "prediction" : "quiz"));
      const type = row.type || "single";
      if (!set || !["single", "text"].includes(type) || row.images?.length
        || row.image || typeof row.prompt !== "string" || !row.prompt.trim()) continue;
      const answer = typeof row.answer === "string" ? row.answer.trim() : "";
      if (!answer) continue;
      // Avoid references to missing figures, tables or files even if no image was attached.
      const prompt = row.prompt.trim();
      if (/図[表Ａ-ＺA-Z０-９0-9]|(図|表|画像)(を参照|を見て|に示す|から読み)|画像\s*[Ａ-ＺA-Z０-９0-9]|\.(csv|xlsx|db)\b|上の(図|表)|下の(図|表)|前問/.test(prompt)) continue;
      let choices = [];
      if (type === "text") {
        if (!isGradableText(prompt, answer)) continue;
      } else {
        if (!Array.isArray(row.choices) || row.choices.some(choice => typeof choice !== "string" || !choice.trim())) continue;
        choices = Array.from(new Set(row.choices.map(choice => choice.trim())));
        if (choices.length < 2 || !choices.includes(answer)
          || choices.some(choice => /^(上記|以下|下記|いずれ|以上|すべて|全て|どれも)|^[1-9１-９][、と又]|[①②③④⑤⑥]+(と|、)/.test(choice))) continue;
      }
      const signature = type + ":" + questionKey({ prompt });
      if (set.seen.has(signature)) continue;
      set.seen.add(signature);
      (type === "text" ? set.written : set.questions).push({
        type, prompt, choices, answer, explanation: String(row.explanation || ""),
        reference: String(row.slideReference || row.reference || "")
      });
    }
  }
  return new Map([...sets].filter(([, set]) => set.questions.length || set.written.length).map(([id, { seen, ...set }]) => [id, set]));
}

module.exports = { loadCatalog, questionKey };
