# 勤務表管理（kinmuhyou）

スマートフォンで日々の勤務を記録し、PCで既存のExcel勤務表を出力する個人向けWebアプリです。勤務記録と設定はSupabaseに保存されます。Excelテンプレートは各ブラウザーのIndexedDBに保存され、サーバーには送信しません。

## 技術と構成

HTML / CSS / Vanilla JavaScript（ES Modules）、Supabase Auth / PostgreSQL、JSZip、GitHub Pages、PWAを使用します。アプリの実行にビルドや独自サーバーは不要です。サードパーティのブラウザー用ライブラリと日本の祝日データは `vendor/` に同梱しています。

```text
index.html             画面
css/                   スタイル
js/                    認証、勤務管理、集計、Excel、テンプレート保存
icons/                 PWAアイコン
manifest.json, sw.js   PWA設定と静的ファイルのキャッシュ
supabase/schema.sql    テーブル、制約、RLS
tests/                 単体・Excel・実Supabase結合テスト
vendor/                同梱ライブラリ・祝日データとライセンス
```

## ローカル起動

このフォルダーで次を実行し、表示されたURLを開きます。`file://` ではES ModulesやService Workerが正常に動きません。

```powershell
python -m http.server 8000
```

ブラウザーで `http://localhost:8000/` を開きます。別端末で使う場合はGitHub PagesなどHTTPSで公開してください。

## Supabaseのセットアップ

1. Supabaseで新規プロジェクトを作成します。
2. SQL Editorで `supabase/schema.sql` の内容を実行します。このSQLは新規プロジェクト用で、既存テーブルへの移行スクリプトではありません。
3. Authentication → Users から個人用のメール・パスワードのユーザーを作成します。メール確認が必要な設定の場合は確認を完了してください。公開サインアップが不要な場合はAuthenticationの設定で無効にしてください。
4. この公開版には接続先と公開可能なpublishable keyが設定済みです。作成したユーザーでログインしてください。
5. 別のSupabaseプロジェクトを使う場合はConnect / API Keys画面でURLと **publishable key** または旧 **anon key** を確認し、ログイン画面の「Supabase接続設定」で変更します。変更はブラウザーごとに必要です。

接続情報とログイン状態はブラウザー内に保存されます。**service_roleキー、secretキー、パスワードをソースコードやGitに保存しないでください。** 公開用キーはアクセス制御の代わりではありません。必ずSQLのRLSを有効にし、実環境でも別ユーザーからアクセスできないことを確認してください。

## 勤務の記録

カレンダーの日付または「今日の勤務を登録」を選び、退社時刻などを入力して保存します。出勤・退社は同日内の時刻で、日をまたぐ勤務には対応していません。休憩は勤務時間以内の整数分です。「休み」は勤務時刻なしで保存されます。祝日・土日でも勤務として登録できます。

設定と月間備考はSupabaseに保存され、同じユーザーでログインした端末間で共有されます。月間目標の初期値は140時間です。通信に失敗した場合、保存は完了しません。オフライン時は保存・更新・削除できません。

祝日データは [holiday-jp/holiday_jp](https://github.com/holiday-jp/holiday_jp) の1970〜2050年版を同梱しています。法改正や新しい祝日に追随するにはデータの更新が必要です。対象範囲外の年月は選択できません。

## Excelテンプレートと出力

1. PCの「Excel出力」画面で、実績シートとサンプルシートを含む `.xlsx` テンプレートを選択します。
2. 実績シートを確認して選びます。サンプルシートは選べません。テンプレートは同じブラウザーに保存され、次回も使えます。変更はファイルを選び直し、削除は「テンプレートを削除」で行います。ブラウザーデータの消去でも削除されます。
3. 月間備考や設定を保存してから「対象月のExcelをダウンロード」を押します。

既存のセル書式や数式を維持するため、テンプレート内の実績シート・ブック設定・シート名のメタデータのみをOOXMLとして編集します。日付・曜日・実働・月合計の数式が指定セルにない場合は出力を中止します。Excelで開く際に再計算します。対象外の日の入力欄はクリアします。作業場所の入力先は実テンプレートから確実に特定できなかったため、既存セルを変更しません。

実際のExcelファイルや生成した勤務表はリポジトリにコミットしないでください。`.gitignore` はExcelファイルを除外しますが、`git add -f` は使用しないでください。

## GitHub Pagesで公開

設定・秘密情報・差分を確認した後、変更をコミットして `main` にpushします。GitHubリポジトリの Settings → Pages → Build and deployment で Source を「Deploy from a branch」、Branch を `main`、フォルダーを `/ (root)` に設定し保存してください。反映後は `https://<ユーザー名>.github.io/<リポジトリ名>/` で開けます。push・公開設定は所有者の承認後に行ってください。

公開後にアプリを更新する場合は、`sw.js` のキャッシュ名のバージョンも変更してください。Service Workerは明示した静的ファイルだけをキャッシュし、Supabaseの認証情報や勤務データはキャッシュしません。

## ホーム画面への追加

HTTPSの公開URLをスマートフォンで開き、AndroidのChromeではメニューから「アプリをインストール」または「ホーム画面に追加」を選びます。iPhoneのSafariでは共有ボタンから「ホーム画面に追加」を選びます。対応ブラウザーでstandalone表示になります。

## テスト

Node.jsを用意し、開発用の依存関係をインストールします。通常のアプリ起動にnpmは不要です。

```powershell
npm.cmd ci
npm.cmd test
```

実テンプレートも使う場合、外部に置いたファイルのパスを環境変数に指定して同じテストを実行します。テンプレートや出力結果をGitには追加しません。

```powershell
$env:KINMU_TEMPLATE = 'C:\path\to\template.xlsx'
npm.cmd test
```

実Supabaseでの認証・CRUD・重複制約・設定・RLSの結合テストには、SQL適用済みの**専用テストプロジェクト**と2人の専用テストユーザーが必要です。テストは設定と2049年12月のデータを一時的に変更します。本番ユーザーでは実行しないでください。以下の環境変数を設定して実行します。値をGitやチャットに貼らないでください。

```powershell
$env:SUPABASE_URL = 'https://PROJECT.supabase.co'
$env:SUPABASE_ANON_KEY = '<publishable-or-anon-key>'
$env:SUPABASE_TEST_EMAIL = '<test-user-1-email>'
$env:SUPABASE_TEST_PASSWORD = '<test-user-1-password>'
$env:SUPABASE_TEST_EMAIL_2 = '<test-user-2-email>'
$env:SUPABASE_TEST_PASSWORD_2 = '<test-user-2-password>'
npm.cmd run test:integration
```

環境変数が足りない場合は結合テストをスキップします。Excel自体での見た目や印刷結果は、実際にExcelで開いて確認してください。

## セキュリティ上の注意

- このリポジトリとGitHub Pagesは公開されます。顧客情報・勤務実績・Excelファイル・秘密鍵を配置しないでください。
- Supabaseの公開用キーとRLSを組み合わせます。RLSの変更後は必ず他ユーザーに対するアクセス拒否を再検証してください。
- 端末内のログイン状態とテンプレートは、その端末を利用できる人がアクセスできる場合があります。共用端末ではログアウトし、テンプレートとブラウザーデータを削除してください。
- 入力値はHTMLとして描画せず、Excel文字列は文字列セルとして書き込みます。Excelテンプレートは信頼できるものだけを選択してください。
