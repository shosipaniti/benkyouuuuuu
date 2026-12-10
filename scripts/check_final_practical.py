import ast
import json
import math
from pathlib import Path
import sqlite3
import statistics
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]
node = sys.argv[1] if len(sys.argv) > 1 else "node"
database, mining = json.loads(subprocess.check_output([node, "-e", """
global.window = {};
require("./final_practical_questions.js");
console.log(JSON.stringify([
  window.DATABASE_FINAL_PRACTICAL_QUESTION_DATA, window.DATA_MINING_FINAL_PRACTICAL_QUESTION_DATA
]));
"""], cwd=ROOT))

for questions, count, groups in ((database, 42, 15), (mining, 42, 17)):
    assert len(questions) == count
    assert [q["number"] for q in questions] == list(range(1, count + 1))
    assert len({q["source"] for q in questions}) == groups
    assert len({q["id"] for q in questions}) == count
    assert len({q["prompt"] for q in questions}) == count
    assert [q["lecture"] for q in questions] == sorted(q["lecture"] for q in questions)
    for question in questions:
        assert not question["images"]
        assert not any(term in question["prompt"] for term in (".csv", "read.csv", "sample.db", "前問"))
        if question["type"] == "free":
            assert question["battle"]["choices"][0] == question["answer"]
            assert len(set(question["battle"]["choices"])) == 4
        if question["type"] == "single":
            assert question["choices"].count(question["answer"]) == 1

by_topic = {q["topic"]: q for q in database + mining}


def verify_query(connection, topic, expected, ordered=True):
    question = by_topic[topic]
    for code in question["battle"]["choices"]:
        rows = connection.execute(code).fetchall()
        if not ordered:
            rows = sorted(rows)
        assert (rows == expected) == (code == question["answer"]), (topic, code, rows)


with sqlite3.connect(":memory:") as conn:
    conn.executescript("""
    CREATE TABLE departments(id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE employees(id INTEGER PRIMARY KEY, name TEXT, department_id INTEGER, salary INTEGER);
    INSERT INTO departments VALUES (1,'書籍'), (2,'家電');
    INSERT INTO employees VALUES (101,'山下',1,12000), (102,'田中',1,8000), (103,'山田',2,15000);
    CREATE TABLE products(id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE orders(id INTEGER PRIMARY KEY, product_id INTEGER, ordered_on TEXT);
    INSERT INTO products VALUES (1,'ペン'), (2,'ノート'), (3,'定規');
    INSERT INTO orders VALUES (11,1,'2026-11-03'), (12,1,'2026-11-20'), (13,2,'2026-10-31');
    """)
    view = by_topic["社員一覧のビューを作るSQL"]
    expected = [("家電", 103, "山田"), ("書籍", 101, "山下"), ("書籍", 102, "田中")]
    for code in view["battle"]["choices"]:
        conn.execute(code)
        assert [r[1] for r in conn.execute("PRAGMA table_info(employee_directory)")] == [
            "department_name", "employee_id", "employee_name"
        ]
        assert (sorted(conn.execute("SELECT * FROM employee_directory").fetchall()) == expected) == (code == view["answer"])
        conn.execute("DROP VIEW employee_directory")
    conn.execute(view["answer"])
    verify_query(conn, "社員を絞り込むSQL", [(101, "山下")])
    assert by_topic["社員検索で残る行"]["answer"] == "(101, 山下)"

    order_rows = [("ペン", 2), ("ノート", 0), ("定規", 0)]
    verify_query(conn, "LEFT JOINで集計するSQL", order_rows)
    assert by_topic["LEFT JOINの注文数を読む"]["answer"] == "、".join(f"{n}件" for _, n in order_rows)
    # The next month's first order does not count toward the half-open date range.
    conn.execute("INSERT INTO orders VALUES (14, 3, '2026-12-01')")
    verify_query(conn, "LEFT JOINで集計するSQL", order_rows)

    conn.executescript("""
    ALTER TABLE products ADD price INTEGER;
    UPDATE products SET price = 180;
    CREATE TABLE rides(id INTEGER, name TEXT, area TEXT, waiting_time INTEGER);
    INSERT INTO rides VALUES (1,'スカイ','東',50), (2,'ボート','東',20),
                             (3,'タワー','西',60), (4,'バス','西',30), (5,'カート','西',10);
    """)
    update = by_topic["Pythonで更新するSQL"]
    for option in update["battle"]["choices"]:
        sql, parameters = map(ast.literal_eval, ast.parse(option).body[0].value.args)
        conn.execute("SAVEPOINT candidate")
        conn.execute(sql, parameters)
        values = conn.execute("SELECT id, price FROM products ORDER BY id").fetchall()
        assert (values == [(1, 180), (2, 180), (3, 240)]) == (option == update["answer"])
        conn.execute("ROLLBACK TO candidate")
        conn.execute("RELEASE candidate")

    sql, parameters = map(ast.literal_eval, ast.parse(update["answer"]).body[0].value.args)
    for commit, topic in ((False, "確定前のrollback"), (True, "確定後のrollback")):
        conn.execute("BEGIN")
        conn.execute(sql, parameters)
        price = "SELECT price FROM products WHERE id = 3"
        assert conn.execute(price).fetchone() == (240,)
        if commit:
            conn.commit()
        conn.rollback()
        assert str(conn.execute(price).fetchone()[0]) == by_topic[topic]["answer"]

    verify_query(conn, "エリア別の平均と最小値を出すSQL", [("東", 35, 20), ("西", 100/3, 10)], ordered=False)
    assert by_topic["エリア別集計の結果を読む"]["answer"] == f"東：(35, 20)、西：({100/3:.2f}, 10)"
    verify_query(conn, "全体平均を超える行を出すSQL", [("タワー",), ("スカイ",)])
    assert by_topic["全体平均を超える行を手で選ぶ"]["answer"] == "タワー、スカイ"

    conn.executescript("""
    CREATE TABLE members(id INTEGER, name TEXT, area TEXT);
    INSERT INTO members VALUES (1,'A','東'), (4,'B','東'), (5,'C','西');
    CREATE VIEW book_members AS SELECT id, name FROM members WHERE area='東';
    CREATE TABLE practice_slots(id INTEGER, teacher_id INTEGER);
    INSERT INTO practice_slots VALUES (1,10), (2,NULL);
    """)
    expansion = by_topic["ビューの検索を元表へ展開する"]
    target = conn.execute("SELECT name FROM book_members WHERE id>3").fetchall()
    for sql in expansion["choices"]:
        assert (conn.execute(sql).fetchall() == target) == (sql == expansion["answer"])
    try:
        conn.execute("UPDATE book_members SET name='D' WHERE id=4")
    except sqlite3.OperationalError:
        assert conn.execute("SELECT name FROM book_members WHERE id=4").fetchone() == ("B",)
    else:
        raise AssertionError("SQLite unexpectedly accepted an update to a plain view")
    nulls = by_topic["教員が未定の行を検索する"]
    for clause in nulls["choices"]:
        rows = conn.execute("SELECT id FROM practice_slots " + clause).fetchall()
        assert (rows == [(2,)]) == (clause == nulls["answer"])


def closure(attributes, dependencies):
    result = set(attributes)
    while True:
        added = {right for left, right in dependencies if set(left) <= result}
        if added <= result:
            return result
        result |= added


fds = [("S", "D"), ("D", "N"), ("C", "M"), ("SC", "G")]
assert closure("SC", fds) == set("SCDNMG")
assert all(closure(attr, fds) != set("SCDNMG") for attr in "SC")
assert by_topic["履修記録の候補キー"]["answer"] == "(学生ID, 科目ID)"
bcnf = [("SC", "T"), ("T", "C")]
assert closure("SC", bcnf) == closure("ST", bcnf) == set("SCT")
assert closure("T", bcnf) == set("TC")
assert closure("SC", [("T", "C")]) == set("SC")
assert by_topic["担当表の候補キー"]["answer"] == "(S, C) と (S, T)"
assert by_topic["無損失と従属性保存の違い"]["answer"] == "無損失だが、SC → T は保存されない"

center = 25 / 100
half_width = 1.96 * math.sqrt(center * (1 - center) / 100)
assert float(by_topic["母比率の点推定を計算する"]["answer"]) == center
assert by_topic["母比率の95%信頼区間"]["answer"] == f"{center - half_width:.3f}〜{center + half_width:.3f}"
assert by_topic["母平均の95%信頼区間"]["answer"] == f"{72 - 1.96*8/4:.2f}〜{72 + 1.96*8/4:.2f}"
a, b = [int(-2 * ell + 2 * k) for ell, k in ((-52, 2), (-50.5, 4))]
assert by_topic["AICでモデルを選ぶ"]["answer"] == f"A：{a}、B：{b}。Aを選ぶ" and a < b
p = 1 / (1 + math.exp(-1))
assert by_topic["ロジスティック回帰の確率と分類"]["answer"] == f"約{p:.3f}、クラス{int(p >= 0.5)}"
assert float(by_topic["相関ルールの支持度"]["answer"]) == 6/20
assert by_topic["確信度とリフト"]["answer"] == f"{6/8:.2f}、{(6/8)/(10/20):.2f}"
assert float(by_topic["不偏分散を手で計算する"]["answer"]) == statistics.variance([2, 4, 6])


def weighted_gini(groups):
    return sum(sum(g) * (1 - sum((n / sum(g)) ** 2 for n in g)) for g in groups) / 10


g1 = weighted_gini([(4, 1), (1, 4)])
g2 = weighted_gini([(2, 0), (3, 5)])
assert by_topic["分割後の加重ジニ不純度"]["answer"] == f"{g1:.2f}、{g2:.3f}"
rates = ([0.80, 0.88, 0.84], [0.88, 0.90, 0.86])
assert by_topic["分類精度の平均を比べる"]["answer"] == "、".join(f"{statistics.mean(seq):.2f}" for seq in rates)
s1, s2 = [statistics.stdev(seq) for seq in rates]
assert by_topic["試行間のばらつきを比べる"]["answer"] == f"決定木{s1:.2f}、ランダムフォレスト{s2:.2f}。ランダムフォレストの方が小さい"
assert 0.01 < 0.032 < 0.05
margins = [min(abs(a*x + b*y + c) / math.hypot(a, b) for x, y in ((5, 1), (1, 3)))
           for a, b, c in ((1, 1, -5), (2, -1, -4))]
assert margins[1] > margins[0]
assert by_topic["SVMのマージンを比べる"]["answer"] == f"候補b。片側の距離は√5（約{margins[1]:.3f}）"

print("PASS: split exercises, SQL and alternative choices, FD closures and numerical answers")
