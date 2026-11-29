(() => {
  const quiz = [];
  const prediction = [];
  const titles = { 8: "正規化", 9: "ビュー", 10: "設計演習" };
  const pages = (lecture, numbers) => `データベース工学 第${lecture}回 PDF p.${numbers.join(", ")}`;
  const asset = (number) => `assets/database-quiz3-figure${number}.png`;
  const students = ["assets/database-quiz1-table2.png", "assets/database-quiz1-table3.png"];
  const pairAnswer = (pairs) => pairs.map(([label, value]) => `${label} = ${value}`).join(" / ");
  const pairChoices = (values) => values.map((value, index) => `${String.fromCharCode(97 + index)}: ${value}`);

  function quizQuestion(number, lecture, reference, topic, prompt, answer, choices, explanation, extra = {}) {
    quiz.push({
      id: `database-quiz3-${String(number).padStart(2, "0")}`, category: "database-quiz3",
      source: "小テスト③", semester: "second", number, lecture, topic, prompt, answer, choices, explanation,
      type: "single", images: [], slideReference: `${reference} ／ 小テスト③ 問${number}`, ...extra
    });
  }

  quizQuestion(1, 8, pages(8, [28, 29, 33]), "第1正規形",
    "多値属性や構造化された属性を解消し、各セルに一つの値を持つように平坦化した表は何正規形か。",
    "第1正規形", ["非正規形", "第1正規形", "第2正規形", "第4正規形"],
    "一つのセルをリストや入れ子の表にせず、値を行や列に展開します。第2正規形以降は、さらに関数従属性を調べて判定します。");
  quizQuestion(2, 8, pages(8, [20, 21]), "関数従属性",
    "ある列の値から別の列の値が一つに決まる関係を何というか。",
    "関数従属性", ["スーパーキー", "内部キー", "外部キー", "リレーションキー", "一意関係", "正規形", "関数従属性"],
    "Xが同じ行では必ずYも同じなら X → Y です。逆に Y → X も成り立つとは限りません。");
  quizQuestion(3, 8, pages(8, [15, 17, 34, 54]), "正規化の目的",
    "データベースを正規化する目的として適切なものを選びなさい。",
    "データの冗長性を排除して保守性を高める", ["チェックサムで誤りを検出する", "データの冗長性を排除して保守性を高める", "文字コードを統一する", "データを暗号化する"],
    "一つの事実を重ねて保存すると、一部だけ更新したときに食い違います。正規化すると、そのような異常を防ぎやすくなります。");
  quizQuestion(4, 8, pages(8, [20, 21]), "表からFDを判定",
    "図のデータにおいて、成立する関数従属性を選びなさい。",
    "No. → 部署名", ["受注日 → 数量", "No. → 部署名", "部署名 → 数量", "製品ID → 受注日", "製品ID → 部署名"],
    "No. 203の部署は常に001、305は002、401は008です。一方、同じ受注日や部署で数量は異なり、製品A001は受注日も部署も複数あります。", { images: [asset(1)] });
  quizQuestion(5, 9, `${pages(5, [29, 31, 32, 40])} ／ ${pages(2, [35, 36])} ／ ${pages(9, [17, 18, 19, 20])}`, "関係の操作",
    "表に対する操作と名称を対応させなさい。",
    pairAnswer([["条件に合う行を取り出す", "選択"], ["指定した列を取り出す", "射影"], ["複数の表を条件で組み合わせる", "結合"], ["表に行を追加する", "挿入"]]),
    pairChoices(["選択", "射影", "結合", "商演算", "挿入"]),
    "選択は行、射影は列、結合は表をまたいで条件に合う行の組み合わせです。挿入は検索ではなくデータの更新です。", { type: "matching" });
  quizQuestion(6, 8, pages(8, [42, 46, 54]), "第3正規形にする理由",
    "リレーションを第3正規形にする目的として最も適切なものを選びなさい。",
    "冗長性を減らして更新時異常を回避する", ["必ず格納効率を最大にする", "制約を排除する", "冗長性を減らして更新時異常を回避する", "ロック待ちをなくす"],
    "例えば各学生の行に学科名を繰り返すと、改名時に一部を更新し忘れる恐れがあります。学科名は学科コードをキーとする表に分離できます。");
  quizQuestion(7, 9, pages(9, [17, 18]), "射影の判定",
    "関係rから属性βだけを取り出した関係を得る操作は何か。",
    "射影", ["選択", "射影", "結合", "商", "挿入"],
    "列を選ぶのが射影です。行を条件で絞る選択とは違います。SQLで集合として射影するときは、必要に応じてDISTINCTで重複を除きます。");
  quizQuestion(8, 9, pages(9, [31, 32, 33, 34]), "3層スキーマ",
    "図のA（利用者側）、B（中央）、C（物理格納側）に当てはまるスキーマを選びなさい。",
    pairAnswer([["A 利用者側", "外部スキーマ"], ["B 中央", "概念スキーマ"], ["C 物理格納側", "内部スキーマ"]]),
    pairChoices(["知識ベース", "知識スキーマ", "概念スキーマ", "関係スキーマ", "内部スキーマ", "外部スキーマ"]),
    "外部は利用者向けの見え方、概念はデータベース全体の論理構造、内部はデータを格納する仕組みです。", { type: "matching", images: [asset(2)] });
  quizQuestion(9, 8, pages(8, [20, 21, 39]), "学生表のFD",
    "図のr・sに示された実データで成り立つ関数従属性をすべて選びなさい。二つの表にまたがる属性は、対応する学番の行を結合して判定する。",
    "学科コード → 学科名 / 学番 → 所属 / 学番 → 学科名",
    ["学科コード → 学科名", "氏名 → 学科コード", "性別 → 所属", "学番 → 所属", "氏名 → 学番", "学番 → 学科名", "学年 → 性別", "学年・性別 → 所属"],
    "同じ学科コードなら学科名は同じで、学番ごとに所属・学科名は一つです。同姓同名の18001と18007は学科が異なります。また、2年・男の18001と18006は所属がAとCです。", { type: "multiple", images: students });
  quizQuestion(10, 8, pages(8, [39, 48]), "学生表の主キー",
    "図の関係rの主キーとして適切な属性はどれか。",
    "学番", ["学番", "学年", "氏名", "学科名", "性別", "所属", "学科コード"],
    "学番は学生を一意に識別します。氏名には同姓同名、学科名と学科コードには同じ学科の学生が複数います。", { images: [students[0]] });
  quizQuestion(11, 9, pages(5, [51, 52]), "学生表のCOUNT",
    "図の関係sに次のSQLを実行した結果はどれか。\n\nSELECT COUNT(*) FROM s WHERE gender = '女';",
    "2", ["1", "2", "3", "4", "5", "6"],
    "WHEREで女性の行に絞ると学番18002、18005の2行です。COUNT(*)は残った行を数えます。",
    { images: [students[1]], sqlite: { query: "SELECT COUNT(*) FROM s WHERE gender = '女';" } });
  quizQuestion(12, 9, `${pages(2, [13, 14])} ／ ${pages(5, [51, 66])}`, "学生表のMAXとOR",
    "図の関係sに次のSQLを実行した結果はどれか。\n\nSELECT MAX(id) FROM s WHERE team = 'B' OR grade = 4;",
    "18004", ["18001", "18002", "18003", "18004", "18005", "18006", "18007"],
    "所属Bは18002、18003、4年生は18004です。ORでいずれかを満たす3行を残し、その学番の最大値18004を返します。",
    { images: [students[1]], sqlite: { query: "SELECT MAX(id) FROM s WHERE team = 'B' OR grade = 4;" } });

  const counts = {};
  function add(lecture, topic, references, prompt, answer, choices, explanation, extra = {}) {
    const number = counts[lecture] = (counts[lecture] || 0) + 1;
    prediction.push({
      id: `database-final-pred-${lecture}-${String(number).padStart(2, "0")}`, category: "database-final-prediction",
      source: `予想 第${lecture}回 ${titles[lecture]}`, semester: "second", lecture, topic, number,
      prompt, answer, choices, explanation, type: "single", images: [],
      slideReference: pages(lecture, references), ...extra
    });
  }
  const select = (r, t, p, q, a, distractors, e, x) => add(r, t, p, q, a, [a, ...distractors], e, x);
  const written = (r, t, p, q, a, e, x) => add(r, t, p, q, a, [], e, { type: "free", ...x });
  const multi = (r, t, p, q, a, distractors, e) => add(r, t, p, q, a.join(" / "), [...a, ...distractors], e, { type: "multiple" });
  const match = (r, t, p, q, pairs, e) => add(r, t, p, q, pairAnswer(pairs), pairChoices([...new Set(pairs.map(([, value]) => value))]), e, { type: "matching" });
  const exercise = (lecture, refs, tasks) => ({ slideReference: `${pages(lecture, refs)} ／ 第${lecture}回 演習課題提出シート 課題${tasks.join("・")}` });
  function include(number, lecture, reviewPages = []) {
    const { topic, prompt, answer, choices, explanation, type, images, slideReference, sqlite } = quiz[number - 1];
    add(lecture, topic, reviewPages, prompt, answer, choices, explanation, {
      type, images, slideReference: reviewPages.length ? `${pages(lecture, reviewPages)} ／ ${slideReference}` : slideReference,
      ...(sqlite ? { sqlite } : {})
    });
  }

  select(8, "正規化の目的", [15, 17, 34, 54], "受注明細の各行に顧客住所を保存していたため、住所変更後も古い住所の行が残った。この問題を防ぐ設計はどれか。",
    "顧客の住所を顧客表で管理し、受注明細から顧客を参照する", ["各明細に同じ住所をもう1列追加する", "顧客名を受注明細の主キーにする", "文字コードを変更する"],
    "同一顧客の現在の住所は一つの事実です。顧客IDで参照すれば住所変更は顧客表の1行で済みます。注文時点の配送先を保存する要件なら、現在住所とは別の事実として扱います。", exercise(8, [17, 34, 54], [1]));
  include(2, 8);
  include(4, 8);
  select(8, "無損失分解", [19, 20, 21], "R(学番, 学科コード, 学科名)を R1(学番, 学科コード) と R2(学科コード, 学科名) に分解する。学科コード → 学科名 が成り立つとき、正しい説明はどれか。",
    "共通属性の学科コードがR2を決めるので、自然結合で元の関係を復元できる", ["二つに分けると常に元に戻せない", "学科名が主キーでなければ復元できない", "共通属性がないときだけ復元できる"],
    "二分解では、共通属性がどちらか一方の表の全属性を決定することが無損失の判定基準になります。各学科コードに学科名が一つなので、元にない組み合わせが増えません。");
  include(1, 8);
  written(8, "購入履歴の平坦化", [28, 29, 33, 35], "顧客C1が2026-10-02に商品P1を2個、P2を1個購入した。入れ子の購入欄を明細(顧客ID, 購入日, 商品ID, 数量)の行に平坦化しなさい。",
    "(C1, 2026-10-02, P1, 2)\n(C1, 2026-10-02, P2, 1)",
    "一つの購入商品を1行にし、明細に必要な顧客IDと購入日を各行に持たせます。これは第1正規形にする段階で、重複する事実の分離は次の段階です。", exercise(8, [28, 33, 35], [2]));
  match(8, "正規化の段階", [22, 23, 39, 42, 50], "講義で扱う正規形と、判定時に新しく確認する内容を対応させなさい。第2以降は前段階を満たしているものとする。",
    [["第1正規形", "多値や入れ子を解消する"], ["第2正規形", "非キー属性の部分関数従属を解消する"], ["第3正規形", "非キー属性の推移的関数従属を解消する"], ["BCNF", "非自明なFDの左辺がスーパーキーである"]],
    "複合キーの一部で決まれば部分従属、キーから別の非キー属性を経て決まれば推移従属を疑います。BCNFはFDの左辺に着目します。");
  written(8, "受注明細の第2正規形", [39, 40, 41, 63], "受注明細(受注ID, 行番号, 受注日, 商品ID, 数量)の唯一の候補キーは(受注ID, 行番号)。受注日は受注IDだけで決まる。他の非キー属性はキー全体で決まる。第2正規形に分解し、各主キーを示しなさい。",
    "受注(受注ID, 受注日)：主キーは受注ID。\n明細(受注ID, 行番号, 商品ID, 数量)：主キーは(受注ID, 行番号)。明細の受注IDは受注への外部キー。",
    "複合キーの一部である受注IDから受注日が決まるため部分従属です。受注日を受注表へ移し、共通の受注IDで結合できるようにします。", exercise(8, [39, 41, 63], [3]));
  written(8, "貸出表の第3正規形", [42, 43, 46, 64], "貸出明細(貸出ID, 行番号, 会員ID, 会員名, 資料ID)のキーは(貸出ID, 行番号)。貸出ID → 会員ID、会員ID → 会員名で、資料IDはキー全体で決まる。この表を第3正規形に分解しなさい。",
    "貸出(貸出ID, 会員ID)、会員(会員ID, 会員名)、貸出明細(貸出ID, 行番号, 資料ID)。主キーは順に貸出ID、会員ID、(貸出ID, 行番号)。",
    "まず貸出IDだけで決まる会員情報を明細から分離します。次に会員名が会員IDで決まるので会員表に移します。元の前提にないFDを追加して考える必要はありません。", exercise(8, [39, 42, 46, 64], [4]));
  select(8, "BCNFとの違い", [50, 51, 52, 53], "R(A,B,C)で候補キーがABとAC、FDが AB → C と C → B（およびそこから導けるもの）である。最高の正規形はどれか。各値は原子的とする。",
    "第3正規形だがBCNFではない", ["第1正規形まで", "第2正規形まで", "BCNFも満たす"],
    "C → B の左辺CはスーパーキーではないのでBCNFに反します。しかし右辺Bは候補キーABに含まれるため、第3正規形の条件は満たします。");
  match(8, "更新時異常", [54, 55], "事例を更新時異常の種類と対応させなさい。",
    [["明細がないと新商品を登録できない", "挿入時異常"], ["最後の明細を消すと商品名まで失われる", "削除時異常"], ["複数行にある商品名の一部だけを変更する", "変更時異常"]],
    "商品名が本来は商品IDで決まるのに明細へ重複して入っているため、異常が起こります。商品表を分ければ独立して更新できます。");
  select(8, "スーパータイプとサブタイプ", [57, 58, 60, 61, 62], "人には氏名があり、学生だけが学年、教員だけが担当分野を持つ。共通と固有の属性を分け、両方の役割を持つ人を許す設計はどれか。",
    "人(人ID,氏名)と、学生(人ID,学年)・教員(人ID,担当分野)に分ける", ["学生と教員で改名のたびに別の人IDを発行する", "学年を人の主キーにする", "すべての人に学年を登録する"],
    "人IDをサブタイプの主キー兼外部キーにすれば、一人の氏名を一か所で持ちながら、必要な役割だけを追加できます。");
  select(8, "正規形を見抜く", [39, 42, 50, 65], "受注明細(受注ID, 行番号, 商品ID, 商品名, 数量)の唯一の候補キーは(受注ID, 行番号)。部分従属はなく、商品ID → 商品名が成り立つ。最高の正規形はどれか。",
    "第2正規形", ["第1正規形", "第3正規形", "BCNF"],
    "非キー属性はキーの一部からは決まらないので第2正規形です。ただしキー → 商品ID → 商品名の推移従属があり、第3正規形ではありません。", exercise(8, [39, 42, 65], [5]));
  include(9, 8);

  const deptSelect = "SELECT d.name AS department_name, e.name AS employee_name, e.salary\nFROM employees e JOIN departments d ON e.manager_id = d.manager_id";
  const deptView = `CREATE VIEW department_employees AS\n${deptSelect};`;
  select(9, "ビューの基本", [14, 15, 16], "SQLiteの通常のビューは何を定義するか。",
    "名前を付けたSELECTの結果を表のように参照できるようにする", ["実行時点の結果を別テーブルに自動保存する", "物理ファイルへのアクセス権だけを設定する", "各元表の主キーを削除する"],
    "CREATE VIEWで保存するのはSELECTの定義です。通常のビューを参照すると、元表の現在の内容に基づく結果が得られます。");
  written(9, "射影ビューの作成", [17, 44], "employees(id, name, salary, manager_id, …)から、社員番号idと氏名nameだけを公開するビュー employee_names を作るSQLを書きなさい。",
    "CREATE VIEW employee_names AS\nSELECT id, name FROM employees;",
    "公開する列をSELECT句で指定します。条件を付けていないため、元表と同じ件数です。", { ...exercise(9, [17, 44], [1]), sqlite: { query: "SELECT COUNT(*) FROM employee_names;", columns: ["id", "name"], sampleResult: 58, setupFromAnswer: true } });
  written(9, "結合と選択のビュー", [18, 20, 44], "employees(e)とdepartments(d)をmanager_idの一致で結び、書籍売場の社員の全列（売場側の列は含めない）を表示するビュー book_employees を作りなさい。",
    "CREATE VIEW book_employees AS\nSELECT e.*\nFROM employees e JOIN departments d ON e.manager_id = d.manager_id\nWHERE d.name = '書籍';",
    "ONは社員と売場を結ぶ条件、WHEREは売場を絞る条件です。e.*で社員側の列だけを出します。講義用sample.dbでは3行です。", { ...exercise(9, [18, 20, 44], [1]), sqlite: { query: "SELECT COUNT(*) FROM book_employees;", columns: ["id", "name", "salary", "manager_id", "birth_year", "start_year"], sampleResult: 3, setupFromAnswer: true } });
  written(9, "売場別の共通ビュー", [20, 21, 22, 44], "employeesとdepartmentsをmanager_idで結合し、売場名 department_name、社員名 employee_name、給与 salary の3列を持つ department_employees を作りなさい。売場は絞り込まない。",
    deptView,
    "二つの表のnameを別名にすると、後からどの列で絞るか明確になります。一つのビューを様々な売場の検索に再利用できます。", { ...exercise(9, [19, 20, 44], [1]), sqlite: { query: "SELECT COUNT(*) FROM department_employees WHERE department_name = '家具';", columns: ["department_name", "employee_name", "salary"], sampleResult: 3, setupFromAnswer: true } });
  select(9, "問い合わせの展開", [26, 27, 28, 66, 67], "結合済みビュー department_employees(department_name, employee_name, salary) から、家具売場で社員名が「山」で始まる人の給与を求めるSQLはどれか。",
    "SELECT salary FROM department_employees WHERE department_name = '家具' AND employee_name LIKE '山%';",
    ["SELECT salary FROM department_employees WHERE department_name = '家具' OR employee_name LIKE '山%';", "SELECT salary FROM department_employees WHERE employee_name = '山%';", "SELECT salary FROM department_employees WHERE department_name = '山' AND employee_name LIKE '家具%';"],
    "売場と氏名の両方を満たすのでANDです。LIKE '山%'は先頭が「山」です。元表で書く場合はビューの結合を展開し、d.nameとe.nameで同じ条件を指定します。講義用sample.dbではこの両方を満たす人は0行です。",
    { ...exercise(9, [26, 28, 66, 67], [4, 5]), sqlite: { setup: deptView, sampleResult: 0 } });
  select(9, "SQLiteでのビュー更新", [29, 30], "INSTEAD OFトリガがないSQLiteの通常のビュー v に対し、UPDATE v SET … を実行するとどうなるか。",
    "直接更新できずエラーになる", ["常に対応する元表が自動で更新される", "ビューのデータだけが変わる", "ビューが実テーブルに変換される"],
    "SQLiteの通常のビューは読み取り専用です。元表を更新するか、必要に応じてINSTEAD OFトリガに更新方法を定義します。別のDBMSに同じ制約があるとは限りません。");
  include(8, 9);
  match(9, "データ独立性", [31, 33, 34, 35, 36, 37, 38, 39], "変更の種類と、その影響を抑えるデータ独立性を対応させなさい。",
    [["格納方法を変えても論理構造を保つ", "物理的データ独立性"], ["論理構造を変えても利用者向けの見え方を保つ", "論理的データ独立性"]],
    "利用者向けの列をビューで提供しておけば、元の表を分解してもビューの定義を変更することで見え方を保てる場合があります。");
  match(9, "ビューの管理", [40, 44, 45], "SQLiteで確認したい内容・行いたい操作とコマンドを対応させなさい。",
    [["表とビューの名前を一覧する", ".tables"], ["CREATE TABLEかCREATE VIEWかを確認する", ".schema"], ["元表のデータを残してビューvを削除する", "DROP VIEW v;"]],
    ".tablesではビューも名前が出ます。.schemaで定義を見れば表とビューを区別できます。ドットコマンドはSQLite CLIの命令で、SQL文ではありません。");
  select(9, "サブタイプをビューで表す", [42, 43], "persons(id, name, role) のうち教員だけを teachers として参照させたい。roleが 'teacher' の人だけを表示する定義はどれか。",
    "CREATE VIEW teachers AS SELECT id, name FROM persons WHERE role = 'teacher';", ["CREATE VIEW teachers AS SELECT id, name FROM persons;", "CREATE VIEW teachers AS SELECT role FROM persons;", "CREATE VIEW teachers AS SELECT id, name FROM persons WHERE role <> 'teacher';"],
    "条件で対象の行を選択し、表示する列を射影します。教員の氏名を別の実テーブルに複製する必要はありません。");
  written(9, "レシピ表の正規化", [48, 51, 53, 55, 56, 57, 58], "レシピ明細(料理ID, 食材ID, 料理名, 食材名, 分量)で、主キーは(料理ID, 食材ID)。料理ID → 料理名、食材ID → 食材名が成り立つ。分量はキー全体で決まる。分解後の表を書きなさい。",
    "料理(料理ID, 料理名)、食材(食材ID, 食材名)、レシピ明細(料理ID, 食材ID, 分量)。",
    "料理名と食材名は複合キーの片側だけから決まります。分量は料理と食材の組ごとの事実なので、明細に残します。必要なら3表を結合したビューを作れます。");
  multi(9, "非正規化の判断", [59, 60, 61, 62, 63, 64], "検索性能のために同じ値を意図的に複数箇所へ保存する場合、正しい説明をすべて選びなさい。",
    ["一部の検索で結合を省ける場合がある", "重複値を同期する更新手順が必要になる", "効果は実際の検索と更新を踏まえて検討する"], ["常にデータが少なくなる", "更新時異常が自動でなくなる"],
    "非正規化には読取りの利点と、保存量・更新の手間・不整合のリスクがあります。設計を先に正規化し、必要性を測ってから判断します。");
  written(9, "成績表の段階的な分解", [65], "成績(学番, 科目ID, 氏名, 学科ID, 学科名, 科目名, 得点)の唯一の候補キーは(学番, 科目ID)。学番 → 氏名・学科ID、学科ID → 学科名、科目ID → 科目名で、得点はキー全体で決まる。第3正規形に分解しなさい。",
    "学生(学番, 氏名, 学科ID)、学科(学科ID, 学科名)、科目(科目ID, 科目名)、成績(学番, 科目ID, 得点)。",
    "第2正規形では学番だけ・科目IDだけで決まる情報を成績から分けます。第3正規形では学生表に残る 学番 → 学科ID → 学科名 を解消し、学科名を学科表へ移します。",
    { slideReference: `${pages(9, [65])} ／ 第9回 演習課題提出シート 課題3 ／ ${pages(10, [13, 14, 15, 16])}` });
  include(11, 9);
  include(12, 9);

  match(10, "設計の進め方", [20, 21, 22, 23], "設計段階と、その段階で主に決めることを対応させなさい。",
    [["概念設計", "要件を明確にしエンティティと関係を整理する"], ["論理設計", "表、主キー、外部キーを決め正規化する"], ["物理設計", "格納や性能の要件に応じて実装方法を決める"]],
    "要件とデータの意味を先に決めます。設計中に要件の漏れに気付いた場合は、前の段階へ戻って見直します。");
  select(10, "エンティティと属性", [24, 25, 26, 27, 28], "教室は部屋番号だけでなく定員や設備情報を持ち、複数のレッスンが同じ教室を使う。教室をどう表すのが適切か。",
    "教室を独立したエンティティとし、レッスンから参照する", ["各レッスンに設備情報を毎回すべて書く", "教室をレッスン名の一部にして検索できなくする", "教室の定員をレッスンの主キーにする"],
    "他から参照され、独自の属性や管理単位を持つものはエンティティの候補です。反対に、独立して扱う必要のない単純な値は属性で表せます。");
  written(10, "要件の聞き取り", [31, 32, 33, 34, 38, 39, 40], "音楽教室で「生徒はレッスンに参加し、講師が教える」とだけ聞いた。表を決める前に確認すべき質問を、多重度または必須・任意に着目して三つ挙げなさい。",
    "例：1回のレッスンに複数の生徒が参加するか。生徒は複数のレッスンに登録できるか。1回のレッスンを複数の講師で担当することがあるか。",
    "多重度は実データの件数ではなく、要件上許される組み合わせで決まります。未登録や担当未確定を許すかも確認します。", exercise(10, [31, 38, 39, 40], [1]));
  written(10, "ER図から中間表へ", [41, 42, 43, 44, 46, 47], "生徒は複数の講座に登録でき、一つの講座にも複数の生徒が登録できる。同じ生徒・講座の登録は1件まで。生徒、講座、登録の表と主キー・外部キーを書きなさい。",
    "生徒(生徒ID)、講座(講座ID)、登録(生徒ID, 講座ID)。登録の主キーは(生徒ID, 講座ID)で、各列は生徒・講座を参照する外部キー。",
    "多対多の関係を中間表の二つの外部キーで表します。登録日など、関係そのものが持つ属性は登録表に置きます。", exercise(10, [41, 43, 46, 47], [1]));
  select(10, "人と役割の設計", [43, 44, 45], "同じ人物が講師と生徒の両方になる可能性がある。人物の連絡先は重複管理しない。適切な設計を選びなさい。",
    "人の連絡先を共通の人表に置き、講師・生徒の両表から同じ人IDを参照できるようにする", ["講師と生徒の氏名が同じなら必ず同一人物とみなす", "人の連絡先を役割の数だけ複製する", "人IDには必ず役割を1種類だけ入れる"],
    "同一人物の管理と役割の管理を分けます。氏名は一意とは限らず、人物を識別するIDを使います。");
  written(10, "教室一覧から参照キーへ", [46, 49, 50, 51, 52, 53], "レッスン表の教室欄に部屋名が入っている。部屋名が棟をまたいで重複する場合、room_idで参照する方式に移行する手順を書きなさい。",
    "教室表を作って一意なroom_idを割り当てる。棟と部屋名などでレッスンの教室を特定し、room_idを埋める。対応漏れや誤対応がないことを確認し、教室表への外部キーにする。",
    "既存の名称だけで結合すると、同名の教室に誤って対応させる恐れがあります。一意に特定できない行は業務データを追加で確認します。");
  select(10, "講座と開催回", [54, 55, 56], "毎週開催する講座で、日程変更や教室変更を特定の1回だけ記録したい。適切な設計はどれか。",
    "共通設定を講座に、開催日時とその回の教室を開催回に保存する", ["講座の日時を毎回上書きし過去の日時は残さない", "講座名を全開催回の主キーにする", "生徒表に各講座の開催日時を入れる"],
    "講座と各開催回は粒度が異なります。例外を特定の開催回だけ変更でき、全開催回の履歴も残せます。");
  select(10, "ER図の冗長な関係", [28, 29, 30, 58, 59], "各開催回は一つの講座、各講座は一つのコースに属する。開催回とコースの関係は常にこの経路で決まる。開催回に別のcourse_idも持たせる問題点はどれか。",
    "同じ関係を二通りに保存し、更新時に矛盾する可能性がある", ["多対多が必ず一対一に変わる", "開催回を一意に識別できなくなる", "経路が二つある設計は要件に関係なくすべて誤りである"],
    "経路から常に導ける同じ事実を無条件に複製しないのが基本です。二経路が別の意味を表す場合は、両方が必要なこともあります。");
  select(10, "任意の関連", [68, 69], "電話連絡を希望しない生徒も登録できる。電話番号は一人につき最大一つであり、未登録を許す。適切な方法はどれか。",
    "電話番号列のNULLを許す", ["未登録の電話番号に架空の値を割り当てる", "電話番号を全生徒の主キーにする", "電話番号を登録するまで生徒を記録しない"],
    "最大1件なら、NULLを許す列で未登録を表せます。複数の連絡先や履歴を扱うなら別の表を検討します。");
  select(10, "NULLの検索", [69, 70, 71], "講師がまだ決まっていない開催回を取得するSQLはどれか。未確定のteacher_idにはNULLが入る。",
    "SELECT id FROM sessions WHERE teacher_id IS NULL;", ["SELECT id FROM sessions WHERE teacher_id = NULL;", "SELECT id FROM sessions WHERE teacher_id = 'NULL';", "SELECT id FROM sessions WHERE teacher_id IS NOT NULL;"],
    "NULLとの等号比較は真にならないため、WHEREに通りません。未確定はIS NULL、確定済みはIS NOT NULLで判定します。", { sqlite: { fixture: "sessions", rows: [[2]] } });
  select(10, "外部結合の出力", [68, 70, 71], "講師が決まっていない開催回もすべて残して、講師名を表示したい。どのSQLを選ぶか。",
    "SELECT s.id, t.name FROM sessions s LEFT JOIN teachers t ON t.id = s.teacher_id ORDER BY s.id;", ["SELECT s.id, t.name FROM sessions s JOIN teachers t ON t.id = s.teacher_id ORDER BY s.id;", "SELECT s.id, t.name FROM sessions s LEFT JOIN teachers t ON t.id = s.teacher_id WHERE t.id IS NOT NULL ORDER BY s.id;", "SELECT s.id, t.name FROM sessions s JOIN teachers t ON t.id = s.id ORDER BY s.id;"],
    "LEFT JOINで左側のsessionsを全件残し、対応する講師がいない行ではt.nameがNULLになります。WHEREで右表のNULLを除くと未確定の行も消えます。", { sqlite: { fixture: "sessions", rows: [[1, "講師A"], [2, null], [3, "講師B"]] } });
  written(10, "複数の連絡先", [72, 73], "一人が連絡先を0件以上持てる。種類と値も保存したい。人表の電話1・電話2・電話3のような列を増やさずに設計しなさい。",
    "人(人ID, 氏名)と連絡先(連絡先ID, 人ID, 種類, 値)に分ける。人IDは人表を参照する外部キー。連絡先がない人には対応する行を作らない。",
    "連絡先を1件1行にすると上限を列数で固定せずに済みます。種類は一人の中で重複する場合もあるため、種類だけでは連絡先を一意に識別できません。");
  select(10, "CSVの取り込み", [74], "列名のないCSV（1行目からデータ）を、列順を確認済みの既存表 students へSQLite CLIで読み込むコマンドはどれか。",
    ".import --csv students.csv students", [".schema students.csv", ".tables students.csv", "CREATE VIEW students AS students.csv;"],
    ".importの引数は入力ファイル、取り込み先の順です。ヘッダ付きCSVを既存表へ入れる場合は --skip 1 を指定するなど、ヘッダの扱いも確認します。");
  written(10, "設計案を比較する", [38, 58, 66, 67, 75], "自案では『講座に教室を1つ登録』、別案では『開催回ごとに教室を登録』となった。どちらを採用するか、要件の違いを示して説明しなさい。",
    "全開催回が同じ教室で固定なら講座に教室を置ける。振替回などで教室が変わるなら、開催回の教室を個別に持たせる。既定の教室が必要なら、講座の既定値と各回の実際の割り当てを区別する。",
    "各表が何を一行とするか、値がどのキーで決まるかを確認します。設計案が違う場合は、想定した運用条件の違いから説明します。", exercise(10, [38, 55, 75], [2]));

  window.DATABASE_QUIZ3_QUESTION_DATA = quiz;
  window.DATABASE_FINAL_PREDICTED_QUESTION_DATA = prediction;
})();
