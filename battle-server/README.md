# クイズ対戦サーバー

一人学習は従来どおり GitHub Pages が提供し、対戦部屋・出題・採点は別の Node サーバーが担当します。部屋作成時に既存セットを一つ以上選び、図や外部ファイルを参照しない問題を重複なく混ぜて出題します。任意で、数値・用語など自動採点できる短い記述を含められます。長い自由記述は含めません。

データベースとデータマイニングの期末実践問題も選べます。一人学習でSQLを書く問題は、対戦では同じ要件を満たすコードを選びます。プレイヤーが提出するコードをサーバーで実行することはありません。

## 手元で試す

```sh
npm ci --prefix battle-server
npm test --prefix battle-server
npm start --prefix battle-server
```

`http://localhost:4174/battle/` を開き、別のブラウザーまたはプライベートウィンドウで招待リンクを開きます。同じ Wi-Fi 内の別端末では、localhost の代わりにサーバーを起動した端末のプライベート IP を使います。

## 既存の Render Web Service を引き継ぐ

旧サービス `chibatoru-ws` の Settings を以下のように変更してデプロイします。新しい有料サービスを作る必要はありません。

| 設定 | 値 |
| --- | --- |
| Repository | `shosipaniti/benkyouuuuuu` |
| Branch | `main` |
| Root Directory | 空欄 |
| Build Command | `npm ci --prefix battle-server` |
| Start Command | `node battle-server/server.cjs` |
| Health Check Path | `/health` |

`https://chibatoru-ws.onrender.com/health` が `"service":"study-quiz-battle"` を返せば、GitHub Pages の対戦画面から接続できます。別のサービス URL に変える場合は `battle/client.js` の公開接続先も変更します。

部屋と得点はメモリ内にのみ保存します。タブの再読み込みや一時切断からは同じ部屋に復帰できますが、サーバーの再起動や再デプロイをまたいで試合は保存されません。部屋コードとニックネームで参加でき、アカウントや戦績は保存しません。

結果画面には、自分の回答履歴を出題順に全問表示します。不正解と未回答だけに絞ることもできます。再戦すると前の履歴は消えます。

制限時間は選択問題が45秒、記述問題が120秒です。同じ正解数なら、全問の回答にかかった合計時間が短い人が上位です。未回答はその問題の制限時間を加え、各問では最初に回答した人を表示します。速さの加点はありません。
