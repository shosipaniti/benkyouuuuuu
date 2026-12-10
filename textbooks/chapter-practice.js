(() => {
  const chapter = (title, questions, linkLabel) => ({ title, questions, linkLabel });
  const db = (...ids) => ids.map((id) => `database-final-pred-${id}`);
  const dbPractical = (...ids) => ids.map((id) => `database-final-practical-${id}`);
  const dm = (...ids) => ids.map((id) => `data-mining-final-${id}`);
  const dmPractical = (...ids) => ids.map((id) => `data-mining-final-practical-${id}`);
  const sqlitePractice = dbPractical("09", "09-2", "09-3");
  const aggregatePractice = dbPractical("10", "10-2", "10-3", "10-4");
  const somPractice = dmPractical("16", "16-2", "17", "17-2");

  window.TEXTBOOK_CHAPTERS = {
    database: {
      title: "データベース工学",
      chapters: {
        basics: chapter("鍵とSQLを思い出す", ["database-pred-01-018", "database-pred-01-020", "database-pred-05-010"]),
        fd: chapter("何が何を決めるか", ["database-pred-06-024", ...db("8-03", "8-04"), "database-pred-06-022"]),
        normalize: chapter("注文と商品を分ける", db("8-06", "8-08", "8-09", "8-13")),
        bcnf: chapter("分けた表だけで制約を守れるか", [...db("8-10"), "textbook-db-dependencies", ...db("8-11")]),
        views: chapter("分けた表から一覧を作る", db("9-02", "9-04", "9-05", "9-06")),
        layers: chapter("見え方と保存の仕方を分ける", [...db("9-07", "9-08", "9-12"), "textbook-db-left-count"]),
        design: chapter("音楽教室の1行を決める", db("10-03", "10-04", "10-07", "10-11")),
        "web-db": chapter("Webからデータベースを使う", db("11-03", "11-05", "11-08", "11-17")),
        "high-normal-forms": chapter("多値従属と第4正規形", [...db("11-09", "11-12", "11-13"), "textbook-db-4nf"]),
        "join-dependency": chapter("結合従属と第5正規形", db("11-14", "11-15", "11-19", "11-20")),
        preview: chapter("第12回の実践問題", [...dbPractical("14", "14-2", "14-3", "14-4"), ...sqlitePractice, ...aggregatePractice], "第12回の実践11問を解く"),
        sqlite: chapter("第12回の実践問題：PythonとSQLite", sqlitePractice, "PythonとSQLiteの実践3問を解く"),
        aggregate: chapter("第12回の実践問題：集計SQL", aggregatePractice, "集計SQLの実践4問を解く"),
        practice: chapter("設計とSQLを自分で説明する", db("8-14", "9-13", "10-14"))
      }
    },
    "data-mining": {
      title: "データマイニング",
      chapters: {
        basics: chapter("データの形と手法を見分ける", ["data-mining-compact-03-003", "data-mining-compact-03-015", "data-mining-compact-04-011", "data-mining-compact-05-023"]),
        proportion: chapter("同じ20%でも、確かさは違う", [...dm("8-02"), "data-mining-quiz3-13", ...dm("8-04", "8-05")]),
        aic: chapter("当てはめすぎたモデルを見分ける", dm("8-06", "8-09", "8-15", "8-11")),
        logistic: chapter("確率を求め、しきい値で分類する", [...dm("8-12", "8-16", "8-13"), "textbook-dm-recall"]),
        rules: chapter("「一緒に買う」を三つの分母で見る", dm("9-05", "9-06", "9-07", "9-08")),
        apriori: chapter("頻出集合からルールをしぼる", dm("9-10", "9-11", "9-12", "9-13")),
        mean: chapter("母平均を区間で推定する", dm("10-01", "10-02", "10-03", "10-04")),
        cart: chapter("分割でどれだけ混ざりが減るか", dm("10-06", "10-07", "10-08")),
        forest: chapter("木を小さくするか、複数本を組み合わせるか", dm("10-10", "10-12", "10-14", "10-16")),
        testing: chapter("バブルチャートとt検定", dm("11-01", "11-04", "11-06", "11-07")),
        importance: chapter("ワインの変数重要度", dm("11-08", "11-09", "11-10")),
        margin: chapter("SVMとマージン", [...dm("11-11"), "textbook-dm-svm", ...dm("11-14", "11-16")]),
        kernels: chapter("カーネルとXOR", dm("11-17", "11-18", "11-19", "11-20")),
        preview: chapter("第12回の実践問題", [...dmPractical("14", "14-2", "15", "15-2"), ...somPractice], "第12回の実践8問を解く"),
        som: chapter("第12回の実践問題：SOM", somPractice, "SOMの実践4問を解く"),
        practice: chapter("式を使う前に分母を決める", dm("8-15", "9-14", "10-08", "10-16"))
      }
    }
  };

  function question(id, source, slideReference, prompt, answer, distractors, explanation) {
    return {
      id: `textbook-${id}`, category: "textbook-practice", semester: "second", source,
      type: "single", prompt, answer, choices: [answer, ...distractors], explanation, slideReference
    };
  }

  window.TEXTBOOK_SUPPLEMENT_QUESTIONS = [
    question("db-dependencies", "第8回 BCNF", "データベース工学 第8回 PDF p.50–53 ／ 教科書 p.5",
      "R(A,B,C)には AB→C、C→B がある。R₁(C,B)に (c1,b1),(c2,b1)、R₂(A,C)に (a1,c1),(a1,c2) を入れた。各表で検査できるFDには反していない。Cで結合した結果について正しいものはどれか。",
      "AB→Cに反する。同じ(a1,b1)からc1とc2が得られる",
      ["C→Bに反する。同じc1から二つのBが得られる", "どちらのFDにも反しない", "共通属性CがあるのでAB→Cにも必ず従う"],
      "結合結果は (a1,b1,c1),(a1,b1,c2) です。左辺ABが同じでCが異なるので、元のFDは破られています。共通属性CがR₁を決めることによる無損失性と、分解先だけで元のFDを検査できることは別です。"),
    question("db-left-count", "第9回 ビュー／第10回 外部結合", "データベース工学 第5回 PDF p.51–57、第10回 PDF p.68–71 ／ 教科書 p.7",
      "売場D1には社員が2人、D2には0人いる。売場を左にLEFT JOINし、売場別に集計する。D2について COUNT(*) と COUNT(e.id) はそれぞれいくつか。実在する社員のidはNULLでないとする。",
      "COUNT(*)＝1、COUNT(e.id)＝0",
      ["どちらも0", "どちらも1", "COUNT(*)＝0、COUNT(e.id)＝1"],
      "D2は結合相手がなくても右側がNULLの行として1行残ります。COUNT(*)はその行も数え、COUNT(e.id)はNULLの行を数えません。社員のいない売場も残して社員数を出すなら後者を使います。"),
    question("db-4nf", "第11回 多値従属", "データベース工学 第11回 PDF p.47–49, 53–55 ／ 教科書 p.10",
      "生徒Sはピアノとギターを学ぶが、ピアノは月曜だけ、ギターは木曜だけ受講する。この二行を「生徒・楽器」と「生徒・曜日」に分け、生徒IDだけで結合すると何が起きるか。",
      "ピアノ・木曜とギター・月曜が余分にできるため、この分け方は適さない",
      ["元と同じ二行だけが戻る", "外部キーを付ければ余分な組はできない", "曜日が二つなので分解後は結合できない"],
      "分解すると、どの楽器がどの曜日に対応するかが消えます。同じ生徒の楽器2つと曜日2つは4通りに組み合わさります。二つの情報が独立しているときに限り、この分解で余分な組はできません。"),
    question("dm-recall", "知識工学の復習", "データマイニング 教科書 p.5 ／ 第10回 PDF p.75–76（学習用とテスト用の区別）",
      "テストデータでTP＝8、FP＝4、FN＝2、TN＝6だった。「実際に陽性だった観測のうち、どれだけ見逃さずに拾えたか」を表す指標と、その値を選びなさい。",
      "再現率。8÷(8＋2)＝0.80",
      ["適合率。8÷(8＋4)≈0.67", "正解率。(8＋6)÷20＝0.70", "再現率。8÷20＝0.40"],
      "実際の陽性はTPとFNの計10件です。拾えたのはTPの8件なので再現率は0.80です。『陽性と予測した中でどれだけ当たったか』なら、分母はTP＋FPとなり適合率を使います。"),
    question("dm-svm", "第11回 SVM", "データマイニング 第11回 PDF p.60, 65–66 ／ 教科書 p.13",
      "直線Aも直線Bも訓練データの二クラスを誤りなく分ける。境界と最も近い訓練点の距離は、Aが0.2、Bが0.6。最大マージンを重視するなら、二つのうちどちらを選ぶか。",
      "B。最も近い点までの余裕が大きい",
      ["A。最も近い点に境界を寄せるほどよい", "A。距離が小さいほどマージンは大きい", "訓練上の正解数が同じなのでどちらでも同じ"],
      "両者がデータを分けられるなら、境界近くの点までの距離が大きいBの方が余裕があります。境界の位置に効く近い点がサポートベクトルです。")
  ];
})();
