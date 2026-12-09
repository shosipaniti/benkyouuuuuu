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

assert [len(database), len(mining)] == [10, 9]
for question in database + mining:
    assert not question["images"]
    assert not any(term in question["prompt"] for term in (".csv", "read.csv", "sample.db"))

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
    view_sql, query_sql = database[2]["answer"].split("\n\n結果：")[0].split("\n\n")
    conn.execute(view_sql)
    assert [row[1] for row in conn.execute("PRAGMA table_info(employee_directory)")] == [
        "department_name", "employee_id", "employee_name"
    ]
    assert conn.execute(query_sql).fetchall() == [(101, "山下")]
    outer_sql = database[3]["answer"].split("\n\n結果：")[0]
    assert conn.execute(outer_sql).fetchall() == [("ペン", 2), ("ノート", 0), ("定規", 0)]
    # The next month's first order does not count toward the half-open date range.
    conn.execute("INSERT INTO orders VALUES (14, 3, '2026-12-01')")
    assert conn.execute(outer_sql).fetchall()[-1] == ("定規", 0)

    conn.executescript("""
    ALTER TABLE products ADD price INTEGER;
    UPDATE products SET price = 180 WHERE id = 3;
    CREATE TABLE rides(id INTEGER, name TEXT, area TEXT, waiting_time INTEGER);
    INSERT INTO rides VALUES (1,'スカイ','東',50), (2,'ボート','東',20),
                             (3,'タワー','西',60), (4,'バス','西',30), (5,'カート','西',10);
    """)
    update = database[8]["answer"].splitlines()[0].removeprefix("① ")
    sql, parameters = map(ast.literal_eval, ast.parse(update).body[0].value.args)
    for commit in (False, True):
        conn.execute("BEGIN")
        conn.execute(sql, parameters)
        price = "SELECT price FROM products WHERE id = 3"
        assert conn.execute(price).fetchone() == (240,)
        if commit:
            conn.commit()
        conn.rollback()
        assert conn.execute(price).fetchone() == ((240 if commit else 180),)
    groups_sql, above_sql = (part.split("\n結果：")[0][2:]
                             for part in database[9]["answer"].split("\n\n"))
    assert sorted(conn.execute(groups_sql).fetchall()) == [("東", 35, 20), ("西", 100/3, 10)]
    assert conn.execute(above_sql).fetchall() == [("タワー",), ("スカイ",)]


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
for common, projection in (("S", "SD"), ("C", "CM"), ("D", "DN")):
    assert set(projection) <= closure(common, fds)
bcnf = [("SC", "T"), ("T", "C")]
assert closure("SC", bcnf) == closure("ST", bcnf) == set("SCT")
assert closure("T", bcnf) == set("TC")
assert closure("SC", [("T", "C")]) == set("SC")

center = 25 / 100
half_width = 1.96 * math.sqrt(center * (1 - center) / 100)
assert f"{center - half_width:.3f}〜{center + half_width:.3f}" in mining[1]["answer"]
assert f"{72 - 1.96*8/4:.2f}〜{72 + 1.96*8/4:.2f}" in mining[1]["answer"]
for ell, k in ((-52, 2), (-50.5, 4)):
    assert str(int(-2 * ell + 2 * k)) in mining[2]["answer"]
assert f"{1/(1+math.exp(-1)):.3f}" in mining[2]["answer"]
assert all(f"{v:.2f}" in mining[3]["answer"] for v in (6/20, 6/8, (6/8)/(10/20)))


def weighted_gini(groups):
    return sum(sum(g) * (1 - sum((n / sum(g)) ** 2 for n in g)) for g in groups) / 10


assert math.isclose(weighted_gini([(4, 1), (1, 4)]), 0.32)
assert math.isclose(weighted_gini([(2, 0), (3, 5)]), 0.375)
for seq, mean, sd in (([0.80, 0.88, 0.84], 0.84, 0.04), ([0.88, 0.90, 0.86], 0.88, 0.02)):
    assert math.isclose(statistics.mean(seq), mean)
    assert math.isclose(statistics.stdev(seq), sd)
assert 0.01 < 0.032 < 0.05
for normal, c, margin in (((1, 1), -5, 1/math.sqrt(2)), ((2, -1), -4, math.sqrt(5))):
    for x, y in [(5, 1), (1, 3)]:
        assert math.isclose(abs(normal[0]*x + normal[1]*y + c) / math.hypot(*normal), margin)
    assert f"{margin:.3f}" in mining[-1]["answer"]

print("PASS: self-contained sets, SQL results, FD closures and numerical answers")
