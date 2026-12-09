import argparse
import ast
from itertools import product
import json
from pathlib import Path
import sqlite3
import subprocess


ROOT = Path(__file__).resolve().parents[1]
QUIZ_TABLES = """
CREATE TABLE r(id INTEGER, name TEXT, department_id INTEGER, department_name TEXT);
INSERT INTO r VALUES
 (18001,'徳川家康',3,'知メ'), (18002,'紫式部',1,'未ロボ'),
 (18003,'豊臣秀吉',2,'生科'), (18004,'織田信長',3,'知メ'),
 (18005,'清少納言',1,'未ロボ'), (18006,'源頼朝',4,'情報'),
 (18007,'徳川家康',5,'経情');
CREATE TABLE s(id INTEGER, grade INTEGER, gender TEXT, team TEXT);
INSERT INTO s VALUES
 (18001,2,'男','A'), (18002,3,'女','B'), (18003,3,'男','B'),
 (18004,4,'男','A'), (18005,3,'女','C'), (18006,2,'男','C');
CREATE VIEW students AS SELECT * FROM r JOIN s USING(id);
CREATE TABLE orders(order_no, ordered_on, department, destination, product, quantity);
INSERT INTO orders VALUES
 (203,'2018/07/19','001','千葉','C003',300),
 (203,'2018/07/19','001','名古屋','A001',100),
 (305,'2018/09/20','002','名古屋','A001',20),
 (305,'2018/09/20','002','名古屋','A001',50),
 (401,'2018/09/27','008','川崎','K012',30);
"""
SESSION_TABLES = """
CREATE TABLE teachers(id INTEGER, name TEXT);
INSERT INTO teachers VALUES (10,'講師A'), (20,'講師B');
CREATE TABLE sessions(id INTEGER, teacher_id INTEGER);
INSERT INTO sessions VALUES (1,10), (2,NULL), (3,20);
"""
ORDER_PRODUCT_TABLES = """
CREATE TABLE orders(ordered_on TEXT, product_id TEXT, quantity INTEGER);
INSERT INTO orders VALUES
 ('2021-04-10','P2',120), ('2021-04-15','P1',100),
 ('2021-04-22','P4',50), ('2021-04-30','P8',80),
 ('2021-04-06','P1',100), ('2021-04-08','P3',70);
CREATE TABLE products(id TEXT PRIMARY KEY, name TEXT);
INSERT INTO products VALUES
 ('P1','PC'), ('P2','テレビ'), ('P3','掃除機'), ('P4','冷蔵庫'),
 ('P5','エアコン'), ('P6','電話機'), ('P7','時計');
"""


def rejoin(rows, *columns):
    projections = [{tuple(row[i] for i in group) for row in rows} for group in columns]
    values = [sorted(set(items)) for items in zip(*rows)]
    return {
        row for row in product(*values)
        if all(tuple(row[i] for i in group) in projection
               for group, projection in zip(columns, projections))
    }


def check_lossless_examples():
    independent = {(1, a, b) for a in ("SQL", "簿記") for b in ("あき", "ゆう")}
    assert rejoin(independent, (0, 1), (0, 2)) == independent
    paired = {("S", "ピアノ", "月曜"), ("S", "ギター", "木曜")}
    assert rejoin(paired, (0, 1), (0, 2)) - paired == {
        ("S", "ピアノ", "木曜"), ("S", "ギター", "月曜")
    }
    recordings = {("A", "X", 1), ("A", "X", 2), ("A", "Y", 1), ("B", "X", 2)}
    assert rejoin(recordings, (0, 1), (1, 2)) - recordings == {("B", "X", 1)}
    assert rejoin(recordings, (0, 1), (1, 2), (0, 2)) == recordings
    orders = {("d1", "P1", 120), ("d1", "P2", 70), ("d2", "P1", 70), ("d2", "P2", 120)}
    assert len({row[:2] for row in orders}) == len(orders)
    assert len(rejoin(orders, (0, 1), (1, 2), (0, 2)) - orders) == 4


def check_fd(db, question, relation, columns):
    holds = []
    for choice in question["choices"]:
        left, right = choice.split(" → ")
        labels = left.split("・")
        determinant = ", ".join(columns[label] for label in labels)
        table = relation if isinstance(relation, str) else relation(set([*labels, right]))
        counterexample = db.execute(
            f"SELECT 1 FROM {table} GROUP BY {determinant} "
            f"HAVING COUNT(DISTINCT {columns[right]}) > 1"
        ).fetchone()
        if counterexample is None:
            holds.append(choice)
    assert holds == question["answer"].split(" / "), (question["id"], holds)


def check_lecture_12(predictions):
    questions = {q["number"]: q for q in predictions if q["lecture"] == 12}
    assert len(questions) == 16 and all(not q["images"] for q in questions.values())
    with sqlite3.connect(":memory:") as db:
        db.executescript("""
        CREATE TABLE products(id INTEGER PRIMARY KEY, name TEXT, price INTEGER);
        INSERT INTO products VALUES (2,'メモ帳',120);
        CREATE TABLE attractions(id INTEGER, name TEXT, area TEXT, waiting_time INTEGER, fastpass INTEGER);
        INSERT INTO attractions VALUES (1,'スカイ','北',40,0), (2,'ボート','北',20,1),
                                       (3,'スター','南',30,0), (4,'シアター','南',10,0);
        """)
        bound_select = ast.parse(questions[10]["answer"]).body[0].value
        assert len(bound_select.args[1].elts) == 1
        assert db.execute(ast.literal_eval(bound_select.args[0]), (2,)).fetchall() == [("メモ帳",)]

        price = "SELECT price FROM products WHERE id = 2"
        db.execute("BEGIN")
        for statement in ast.parse(questions[11]["answer"]).body:
            sql, parameters = map(ast.literal_eval, statement.value.args)
            db.execute(sql, parameters)
        assert db.execute(price).fetchone() == (150,)
        assert db.execute("SELECT name, price FROM products WHERE id = 4").fetchone() == ("消しゴム", 90)
        db.rollback()
        assert db.execute(price).fetchone() == (120,)
        assert db.execute("SELECT * FROM products WHERE id = 4").fetchone() is None
        db.execute("BEGIN")
        db.execute("UPDATE products SET price = 180 WHERE id = 2")
        db.commit()
        db.rollback()
        assert db.execute(price).fetchone() == (180,)

        expected_queries = {
            13: [("スカイ", 40), ("スター", 30)],
            14: [("北", 30, 20, 40), ("南", 20, 10, 30)],
            15: [(1, "スカイ"), (3, "スター")],
            16: [(2,)],
        }
        for number, expected in expected_queries.items():
            sql = questions[number]["answer"].split("\n\n結果：")[0]
            rows = db.execute(sql).fetchall()
            assert (sorted(rows) if number == 14 else rows) == expected, (number, rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("sample_db", type=Path, help="Path to the original, unmodified lecture sample.db")
    parser.add_argument("--node", default="node")
    args = parser.parse_args()
    quiz, predictions = json.loads(subprocess.check_output(
        [args.node, "-e", """
        global.window = {};
        require('./database_final_questions.js');
        process.stdout.write(JSON.stringify([
          window.DATABASE_QUIZ3_QUESTION_DATA, window.DATABASE_FINAL_PREDICTED_QUESTION_DATA
        ]));
        """], cwd=ROOT
    ))

    with sqlite3.connect(":memory:") as db:
        db.executescript(QUIZ_TABLES + SESSION_TABLES)
        check_fd(db, quiz[3], "orders", dict(zip(
            ["No.", "受注日", "部署名", "製品ID", "数量"],
            ["order_no", "ordered_on", "department", "product", "quantity"]
        )))
        def student_relation(labels):
            if labels <= {"学番", "氏名", "学科コード", "学科名"}:
                return "r"
            if labels <= {"学番", "学年", "性別", "所属"}:
                return "s"
            return "students"

        check_fd(db, quiz[8], student_relation, dict(zip(
            ["学番", "氏名", "学科コード", "学科名", "学年", "性別", "所属"],
            ["id", "name", "department_id", "department_name", "grade", "gender", "team"]
        )))
        assert db.execute("SELECT COUNT(*) = COUNT(DISTINCT id) FROM r").fetchone() == (1,)
        assert quiz[9]["answer"] == "学番"
        for question in quiz + predictions:
            check = question.get("sqlite")
            if not check or "sampleResult" in check or check.get("fixture") == "orders-products":
                continue
            rows = db.execute(check.get("query", question["answer"])).fetchall()
            expected = list(map(tuple, check["rows"])) if "rows" in check else [(int(question["answer"]),)]
            assert rows == expected, (question["id"], rows)

    with sqlite3.connect(":memory:") as db:
        db.executescript(ORDER_PRODUCT_TABLES)
        check = next(q["sqlite"] for q in predictions if q.get("sqlite", {}).get("fixture") == "orders-products")
        rows = db.execute(check["query"]).fetchall()
        assert sorted(rows) == sorted(map(tuple, check["rows"])), rows

    check_lossless_examples()
    check_lecture_12(predictions)

    with sqlite3.connect(args.sample_db.resolve().as_uri() + "?mode=ro", uri=True) as sample:
        for question in predictions:
            check = question.get("sqlite", {})
            if "sampleResult" not in check:
                continue
            with sqlite3.connect(":memory:") as db:
                sample.backup(db)
                if check.get("setupFromAnswer"):
                    db.execute(question["answer"])
                    view = db.execute("SELECT name FROM sqlite_schema WHERE type = 'view'").fetchone()[0]
                    columns = [row[1] for row in db.execute("SELECT * FROM pragma_table_info(?)", (view,))]
                    assert columns == check["columns"], (question["id"], columns)
                elif "setup" in check:
                    db.execute(check["setup"])
                cursor = db.execute(check.get("query", question["answer"]))
                result = cursor.fetchone()[0] if "query" in check else len(cursor.fetchall())
                assert result == check["sampleResult"], (question["id"], result)
    print("PASS: quiz 3 and final SQL, MVD and JD examples, lecture 12 binding, rollback, commit and aggregates")


if __name__ == "__main__":
    main()
