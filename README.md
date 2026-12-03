# ar2e-charasheet-helper

ゆとシートⅡ for AR2E とキャラクター保管所AR2Eの編集画面で、装備・スキル・アイテムの入力を補助する Chrome / Edge 向け拡張機能（Manifest V3）です。名称欄の候補ポップアップから選んで転記したり、拡張機能内のDB（データベース）を検索・編集してシートへ反映したりできます。

- 対応サイト:
  - `https://yutorize.work/ytsheet/ar2e/*`
  - `https://yutorize.2-d.jp/ytsheet/ar2e/*`
  - `https://charasheet.vampire-blood.net/ara2_pc_making.html*`
- 対応ブラウザ: Chrome / Edge などの Chromium 系（Firefox、Safari、スマートフォン版は対象外）
- 配布: [Chrome ウェブストア](https://chromewebstore.google.com/detail/pclnfiiddjkakjdepbjlnlhnmjmhaoig?hl=ja)（作者: [SIRUBEDON](https://sirubedon.com/)）
- 不具合報告・要望: [ご要望・不具合報告フォーム](https://docs.google.com/forms/d/e/1FAIpQLSd4gLBAP9_9WORN3IN29unHPx-6K9NL6qG4cjDqdvolUupSMQ/viewform)

この拡張機能はアリアンロッド2Eの非公式ファンツールです。ルールブックなどの本文データは同梱していません（同梱データは動作確認用のサンプルです）。

## 主な機能

- 装備名・スキル名欄への入力で、説明・効果を含む候補ポップアップを表示し、選択すると各項目を対象欄へ転記
- 右側パネルで装備／スキル／アイテムDBを切り替え、検索・絞り込み（全半角・ひらがな／カタカナの差を吸収）、転記、追加／編集／複製／削除、まとめて追加（表形式・JSON貼り付け）に対応
- 検索欄下のクイックチップで、よく使う条件（装備は転記先、スキルはタイミング、アイテムは種別、共通でお気に入り）を件数付きで表示し、1クリックで切り替え。詳しい条件は「絞り込み」から指定
- 結果カードは、タイミングなどの色付きバッジ、能力値の表、主な転記ボタンで構成。編集・複製・収支反映・削除はカード左下のアイコンボタンから操作でき、削除は通知の「元に戻す」で取り消し可能
- 転記とリセットに対する「元に戻す」（通知から直前の状態へ復元）
- 価格の収支反映（ゆとシートは専用ボタンから反映、キャラクター保管所は所持金から減算。二重計上防止付き）
- お気に入り（★）、装備Lvと現在Lvの照合警告、リンク装備の効果メモ転記
- データ管理: JSON書き出し（全体／現在の絞り込み結果）、取り込み（追加／置換、複数ファイル・ドラッグ＆ドロップ対応）、ファイル連携（File System Access API）、3世代＋長期保持枠のバックアップと復元、重複データの整理
- 効果やバフの自動反映は非対応（効果はメモとして保持）

利用者向けの詳しい操作仕様は、パネル内の表示と本READMEの「データ仕様」「制限」を参照してください。

## 開発者向けクイックスタート

### 必要なもの

- Node.js 22 以上
- npm
- パッケージング（`package:store`）用に Windows PowerShell
- 動作確認用に Chrome または Edge

### セットアップと読み込み

```powershell
git clone <このリポジトリ>
cd ar2e-charasheet-helper
npm install   # postinstall で Playwright 用 Chromium も入ります
```

ビルド工程はありません（プレーンな JavaScript をそのまま読み込みます）。

1. Chrome / Edge の拡張機能管理画面で「デベロッパーモード」を有効化
2. 「パッケージ化されていない拡張機能を読み込む」から、このフォルダーを選択
3. 対応サイトの編集画面を開き、右側に「データパレット」パネルが表示されれば読み込み完了

フォルダーを移動・削除するとブラウザから拡張機能を読み込めなくなるため、注意してください。

### コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run check` | 構文・参照整合性チェック（`scripts/check.js`）＋ESLint |
| `npm test` | 回帰テスト一式（Node 標準の test runner）。正規化・保存・復元・Undo などを検証 |
| `npm run test:audit-mutations` | 監査用変異テスト（テスト自体の検出力を測る） |
| `npm run lint` | ESLint（`src` と `scripts`） |
| `npm run package:store` | 配布用 ZIP を `dist/` に生成（後述） |

`npm test` は Node 標準機能で構文とデータ正規化を検証し、Playwright が見つかる環境ではローカル fixture で候補ポップアップと転記も確認します。

### 手動確認用 fixture

ブラウザで次のファイルを開くと、実サイトなしで画面まわりを確認できます。

- `test/fixture.html?mode=blanksheet`（ゆとシート相当）
- `test/hokanjo-fixture.html`（キャラクター保管所相当）

確認項目の例: 候補ポップアップ、装備／スキル／アイテムの転記、消去と Undo、検索・絞り込み、パネルの折りたたみ、データ管理のバックアップ復元・複数JSON取り込み。

## リポジトリ構成

```
manifest.json        拡張の定義。content script の読み込み順序もここが正
src/content/         本体（content script）
  main.js            入口
  api.js             ブラウザAPIまわりの薄いラッパ
  constants.js       定数
  state.js           実行時状態
  domain/            データの正規化・検証などの純粋ロジック
  storage/           chrome.storage.local への保存、バックアップ、取り込み、ファイル連携
  sheet/             対象サイトのシート読み書き（ゆとシート／保管所）
  app/               画面横断の処理（お気に入り、転記フロー等）
  ui/                パネル、候補ポップアップ、データ管理タブ等
  test-hooks.js      テスト用のフック
data/                同梱サンプルデータ（equipment.json / skills.json / items.json）
icons/               拡張アイコン
scripts/             チェック、テスト、パッケージング等の開発スクリプト
test/                手動確認用 fixture
docs/                設計・監査・修正ラウンドの記録
```

読み込み順序は `manifest.json` の `content_scripts` が正です。モジュールを追加・分割したら、manifest と `scripts/check.js` の整合性チェックに通るようそろえてください。

## アーキテクチャの要点

- **ビルドレス**: バンドラやトランスパイラは使わず、複数ファイルを manifest の順序で読み込む古典的な content script 構成です。
- **保存先**: 編集したDB・お気に入り・現在Lvなどは `chrome.storage.local` にミラー保存します。外部サーバーへは送信しません。
- **ファイル連携**: File System Access API が使える環境では、選んだJSONファイルへ直接保存できます。連携状態はページ内だけで保持し、再読み込み・置換後は選び直しが必要です。使えない環境ではJSONのダウンロード／取り込みにフォールバックします。
- **権限**: `storage` と対象サイトへのホスト権限のみです。`unlimitedStorage` は使いません。

## データ仕様

### 保存とバックアップ

- 初期データは `data/*.json` から読み込まれ、編集内容は `chrome.storage.local` に保存されます。
- 他タブで同じDBが更新された場合は、パネルで「再読込」か「この内容で上書き」を選べます（未保存の自動上書きはしません）。
- ファイルを開く／置換で取り込む／同梱データに戻す操作の直前に、ブラウザ保存へ3世代のバックアップを作ります。置換系の操作直前のデータには、追加系の操作で押し出されない「長期保持の保護枠」が1つあります。
- 読み込めないDBは保護され、元データの書き出しや別キーへの退避ができます。退避JSONは「退避JSONを復旧」から取り込み直せます。
- 「元に戻す」付き通知は最新3件まで保持され、通常の通知で押し出されません。

### 制限（仕様として確定しているもの）

- 保存容量は DB・設定・バックアップなどを合わせて通常 10MB（10,485,760 bytes）です。上限に達すると、必須バックアップが必要な置換などを実行できない場合があります（ファイルへ完全にバックアップを保存できた場合は続行できます）。
- 取り込み検査の基準: 空名不可、1回あたり1万件まで、JSONファイル10MBまで（貼り付けは1000行・1MBまで）。空名や未対応値は、不備一覧から「既定値に直して全件／該当レコードだけ除く／中止」を選べます。件数・行数・サイズの超過は確認後に続行でき、UTF-8以外や引用符未閉鎖は拒否されます。
- ただし、保存済みの旧版データの読み込み・復元は、空名や1万件超でも停止しません（既存データを守るため）。

### 装備JSON形式

```json
{
  "schemaVersion": 2,
  "equipment": [
    {
      "id": "uuid",
      "createdAt": "2026-07-02T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z",
      "name": "サンプル片手武器A",
      "slots": ["HandR", "HandL"],
      "region": "共通",
      "equipLevel": 1,
      "weight": 6,
      "acc": -1,
      "atk": 7,
      "eva": 0,
      "def": 0,
      "mdef": 0,
      "ini": 0,
      "move": 0,
      "price": 150,
      "range": "至近",
      "type": "長剣",
      "usage": "片",
      "magicItem": false,
      "classRestriction": "",
      "note": "",
      "effectMemo": "",
      "link": { "tag": "", "threshold": 0, "effect": "" }
    }
  ]
}
```

- `createdAt` / `updatedAt` は ISO 8601 文字列。既存の日時は日付として解釈できる文字列をそのまま保ち、ない・不正な場合は読み込み時に現在時刻で補完します。
- `slots` は `HandR`, `HandL`, `Head`, `Body`, `Sub`, `Other`。編集UIでは右手／左手のみ同時選択でき、それ以外は単独選択です。
- UI上の「説明・効果」は互換のため `note` に保存し、旧データの `effectMemo` も併せて表示します。
- `link.threshold` が 0なら条件判定なし、1以上なら同じ `link.tag` の装備が必要数以上そろったときに `link.effect` を有効なリンク効果として扱います。

### スキルJSON形式

```json
{
  "schemaVersion": 2,
  "skills": [
    {
      "id": "uuid",
      "createdAt": "2026-07-02T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z",
      "name": "サンプル攻撃スキル",
      "slMax": 1,
      "timing": "メジャー",
      "roll": "命中判定",
      "target": "単体",
      "range": "武器",
      "cost": 4,
      "reqd": "―",
      "source": "general",
      "raceName": "",
      "category": "",
      "effect": "動作確認用の攻撃スキル風ダミーテキスト。実データではありません。"
    }
  ]
}
```

- `slMax` はSL上限。未入力や不正値なら `1` に正規化し、旧形式の `lv` は読み込み時に `slMax` として扱います。`slMax` と `cost` は参照式も保持します。
- シートへ転記するときの取得LvはDBの値にかかわらず、対象欄が空なら `1` を入れ、すでに数字がある場合は上書きしません。
- `source` は `general`, `race`, `style`, `faith`, `geis`, `add`, `power`, `another` またはクラス名（日本語名のまま保持）。

### アイテムJSON形式

```json
{
  "schemaVersion": 2,
  "items": [
    {
      "id": "uuid",
      "createdAt": "2026-07-02T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z",
      "kind": "item",
      "name": "サンプル道具セット",
      "type": "道具",
      "level": 1,
      "weight": 5,
      "price": 10,
      "mountType": "",
      "effect": "動作確認用の道具セット風ダミーデータ。実データではありません。",
      "storage": { "mode": "none", "capacityBonus": 0, "targetType": "", "maxItemWeight": 0, "maxCount": 0, "note": "" }
    }
  ],
  "presets": [
    {
      "id": "uuid",
      "createdAt": "2026-07-02T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z",
      "name": "サンプル基本セット",
      "itemIds": ["item-id-1"],
      "itemNames": ["サンプル回復アイテム"],
      "note": ""
    }
  ]
}
```

- `kind` は `item` または `mount`。通常アイテムでは不正値の場合、`level` は `1`、`weight` は `0` に正規化します（マウントは `―` も保持可）。`price` は数値、`購入不可`、`―` を保持できます。
- `storage.mode` は `none` / `capacity`（携帯可能重量を `capacityBonus` 増やす）/ `zeroWeight`（条件に合うアイテムを `maxCount` 個まで重量0扱い）。
- `presets` は `itemIds` と `itemNames` の両方で参照でき、取り込み時に名称が一致したものは `itemIds` へ解決されます。

## パッケージング

```powershell
npm run package:store
```

`dist/ar2e-charasheet-helper-<version>.zip` を生成します（バージョンは `manifest.json` から取得）。ZIPに入るのは `manifest.json` と、manifest から参照される実行時ファイルだけです。生成後にZIP内のファイル一覧を検証し、不足や余分なファイルがあると失敗します。配布用ZIPは、改行コードのそろったクリーンなチェックアウトから作成してください。

## 変更するときの約束事

- 既存の保存データを壊さないこと。形式を変える場合は、旧形式の読み込み互換を残してください（日時の保持、旧キー `lv` → `slMax` のような移行が前例です）。
- 以前できていた操作ができなくならないようにすること。制限を追加する場合は代替手段を用意してください。
- 変更後は `npm run check` と `npm test` を通してください。保存・復元まわりを変更した場合は、関連する fixture での確認も併せて行ってください。

## ライセンス

MIT License（`LICENSE` ファイルを参照）。

Copyright (c) 2026 SIRUBEDON (しるべ)

## 作者・配布・不具合報告

- 作者: SIRUBEDON（しるべ） — <https://sirubedon.com/>
- 配布: [Chrome ウェブストア「ゆとシート/キャラクター保管所対応 AR2E データパレット」](https://chromewebstore.google.com/detail/pclnfiiddjkakjdepbjlnlhnmjmhaoig?hl=ja)
- 不具合報告・要望: [しるべどん屋｜ご要望・不具合報告フォーム](https://docs.google.com/forms/d/e/1FAIpQLSd4gLBAP9_9WORN3IN29unHPx-6K9NL6qG4cjDqdvolUupSMQ/viewform)

不具合や要望は、GitHub の Issue ではなく上記フォームへ送ってください。報告には、使用しているブラウザ、対象サイト（ゆとシート／キャラクター保管所）、拡張機能のバージョン、再現手順を記載していただけると調査が早くなります。
