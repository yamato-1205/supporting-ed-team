# 伝言: GAS 整理（「福祉」マップ / お問い合わせ）

日付: 2026-11-07（2026-11-15: 名称を「福祉」に更新）  
発信: 運用整理セッション（LINE bot / yamato_ai 全廃止後）

## 背景

- LINE チャネル・yamato_ai の GAS / スプレッドシートは削除済み
- Google 側に**さぽちむ用だけ**残っている想定:
  1. **「福祉」マップ**（Sheets ↔ microCMS 同期）← このディレクトリの正本
  2. **お問い合わせフォーム**（`PUBLIC_CONTACT_FORM_URL` → GAS Web アプリ）

「いい感じに整理したい」＝スクリプト・デプロイ・命名・ドキュメントをさぽちむ HP リポジトリ側で揃えたい、という依頼。

## このリポジトリでの作業候補（次のエージェント向け）

1. **棚卸し**
   - script.google.com にさぽちむ関連が何本あるか（「福祉」マップ / お問い合わせ / 幽霊）
   - デプロイ URL と `.env` の `PUBLIC_CONTACT_FORM_URL` が一致するか
2. **お問い合わせ GAS**
   - ソースが repo に無いなら `scripts/contact-form/` 等へ正本を置く（「福祉」と同様）
   - README に「貼り付け手順・権限・送信先メール」を短く書く
3. **「福祉」マップ**
   - 既存 `location-sync.gs` / README を現状デプロイと突き合わせ
   - プロジェクト名を「sapochimu-welfare」「sapochimu-contact」など分かりやすい名前に
4. **やらないこと**
   - bot 用・個人用 GAS を復活させない
   - 秘密（API キー）を commit しない

## 参照

- 「福祉」マップ: `scripts/google-sheets/README.md`
- フォーム URL: `.env.example` の `PUBLIC_CONTACT_FORM_URL`
- サイト側: `src/components/Contact.astro`
