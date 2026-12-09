const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/;
const normalize = value => value.normalize("NFKC").trim().replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();

function isGradableText(prompt, answer) {
  if (numeric.test(normalize(answer))) return true;
  return /^[\p{L}0-9 \-]+$/u.test(answer) && answer.length <= 48
    && /何という|何と呼|何の略|何という.*の略|英語で省略せず|アルファベットで|何文字|仮名を書き/.test(prompt);
}

function correctText(selection, answer) {
  if (typeof selection !== "string") return false;
  const actual = normalize(selection);
  const expected = normalize(answer);
  if (actual === expected) return true;
  return numeric.test(actual) && numeric.test(expected)
    && Number.isFinite(Number(actual)) && Number(actual) === Number(expected);
}

module.exports = { correctText, isGradableText };
