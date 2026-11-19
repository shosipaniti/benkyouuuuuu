#!/usr/bin/env python3
"""Verify the quiz-3 questions against the three final PDF assignment pages."""

import argparse
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--source-dir", type=Path, default=Path.home() / "Downloads")
args = parser.parse_args()
data = json.loads(subprocess.check_output([
    os.environ.get("NODE_BINARY", "node"), "-e",
    'global.window={};require("./physics_questions.js");require("./physics_quiz3_questions.js");require("./physics_guides.js");console.log(JSON.stringify({questions:window.PHYSICS_QUIZ3_QUESTION_DATA,old:window.PHYSICS_ADVANCED_QUESTION_DATA,guide:window.SECOND_SEMESTER_STUDY_GUIDES["physics-quiz3"]}));',
], cwd=ROOT))
from pypdf import PdfReader

expected = {
    7: {"page": 16, "answers": ["電磁誘導", "電磁波", "偏光"], "choices": [["静電気力", "電磁石", "電磁誘導"], ["オーロラ", "電磁波", "荷電粒子"], ["横波", "自然光", "偏光"]], "terms": ["電流", "電場", "磁場"], "tab": "waves"},
    8: {"page": 21, "answers": ["宇宙の晴れ上がり", "X線", "重力波"], "choices": [["ビッグバン", "宇宙の晴れ上がり", "超新星爆発"], ["マイクロ波", "赤外線", "X線"], ["熱放射", "重力レンズ効果", "重力波"]], "terms": ["波長", "熱放射", "プランク分布"], "tab": "radiation"},
    9: {"page": 20, "answers": ["電磁波", "ミューオン", "ローレンツ"], "choices": [["音波", "電磁波", "エーテル"], ["電子", "ミューオン", "水素原子核"], ["マイケルソン・モーリー", "アインシュタイン", "ローレンツ"]], "terms": ["水素", "燃焼", "核融合反応"], "tab": "relativity"},
}
questions, guide = data["questions"], data["guide"]
assert len(questions) == len({q["id"] for q in questions}) == len({q["prompt"] for q in questions}) == 12
assert not {q["id"] for q in questions} & {q["id"] for q in data["old"]}
assert [q["lecture"] for q in questions] == [7] * 4 + [8] * 4 + [9] * 4
assert set(guide["questionTabIds"]) == {q["id"] for q in questions}
assert len(guide["tabs"]) == 3
for lecture, spec in expected.items():
    pdf = PdfReader(args.source_dir / f"物理の世界と先端技術_{lecture:02}.pdf")
    assert len(pdf.pages) == spec["page"]
    assignment = pdf.pages[-1].extract_text()
    items = [q for q in questions if q["lecture"] == lecture]
    assert [q["number"] for q in items] == [1, 2, 3, 4]
    assert [q["answer"] for q in items[:3]] == spec["answers"]
    assert [q["choices"] for q in items[:3]] == spec["choices"]
    assert items[-1]["requiredTerms"] == spec["terms"]
    for q in items:
        assert q["id"] == f"physics-quiz3-{lecture:02}-{q['number']:03}"
        assert q["category"] == "physics-quiz3" and q["semester"] == "second"
        assert q["assignmentPage"] == spec["page"]
        assert q["pages"] and all(1 <= page < spec["page"] for page in q["pages"])
        assert all(q[field] for field in ["prompt", "answer", "explanation", "source", "slideReference"])
        assert f"p.{spec['page']}（講義内課題）" in q["slideReference"]
        assert not any(word in q["prompt"] for word in ["CITポータル", "クラスプロファイル", "解散"])
        assert guide["questionTabIds"][q["id"]] == spec["tab"]
        if q["number"] < 4:
            assert q["type"] == "single" and len(set(q["choices"])) == 3
            assert q["answer"] in q["choices"] and all(choice in assignment for choice in q["choices"])
        else:
            assert q["type"] == "free" and not q["choices"] and "自己採点" in q["explanation"]
            assert all(term in assignment and term in q["answer"] and term in q["prompt"] for term in spec["terms"])
    tab = next(t for t in guide["tabs"] if t["id"] == spec["tab"])
    assert tab["references"][0]["lecture"] == lecture
    assert all(1 <= page <= spec["page"] for page in tab["references"][0]["pages"])
    assert len(tab["sections"]) >= 4 and any(s.get("steps") for s in tab["sections"])
    assert all(tab[key] for key in ["sources", "lead", "related", "examTip"])

lines = ["# 物理の世界と先端技術 小テスト3回目", "",
         "第7〜9回の最終ページにある講義内課題を1セットに収録。穴埋め9問と記述3問の計12問。選択肢と指定語句は原資料を保持し、提出先や解散の指示は問題に含めない。記述の模範解答は一例として自己採点にする。", "",
         "参照ページはPDFの先頭を1とした番号。問題と基礎解説は、講義資料と以下の一次資料を照合した。新規セットのため既存の第4〜6回の問題や進捗を変更しない。", "",
         "- https://www.ligo.caltech.edu/page/press-release-gw150914",
         "- https://science.nasa.gov/sun/facts/",
         "- https://science.nasa.gov/mission/wmap/",
         "- https://science.nasa.gov/ems/07_infraredwaves/", "",
         "| 問題ID | 講義内課題のページ | 形式 | 解説の根拠 |", "| --- | --- | --- | --- |"]
lines.extend(f'| {q["id"]} | 第{q["lecture"]}回 p.{q["assignmentPage"]} | {q["type"]} | p.{", ".join(map(str, q["pages"]))} |' for q in questions)
(ROOT / "docs/physics-quiz3-coverage.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
print("PASS: quiz 3 has 12 questions, 9 original-choice answers, 3 required-term written answers, 3 guide tabs and valid references in all 3 source PDFs.")
