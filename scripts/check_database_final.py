import argparse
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
            if not check or "sampleResult" in check:
                continue
            rows = db.execute(check.get("query", question["answer"])).fetchall()
            expected = list(map(tuple, check["rows"])) if "rows" in check else [(int(question["answer"]),)]
            assert rows == expected, (question["id"], rows)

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
    print("PASS: quiz 3 functional dependencies, key and SQL; final prediction SQL on fixtures and sample.db")


if __name__ == "__main__":
    main()
