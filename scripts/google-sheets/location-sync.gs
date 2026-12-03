/**
 * さぽちむ 「福祉」マップ：Sheets ⟷ microCMS `location` 同期
 *
 * ===== セットアップ =====
 * 1. スプレッドシート → 拡張機能 → Apps Script
 * 2. ファイル名は location-sync。メニューの onOpen は menu.gs
 * 3. シートを再読み込み → メニュー「福祉」マップ
 * 4. 「設定を開く」でドメイン + APIキー（反映には POST / PATCH）
 * 5. 「シートを整える」→「microCMSから取り込む」
 *
 * ===== メンバー向け入口 =====
 * 「福祉」マップ → 新規「福祉」を追加（案内つき）
 * 「福祉」マップ → この行を案内つきで編集
 * 都道府県・分野・カテゴリだけのとき → この行のタグを編集
 *
 * 紫セルを選ぶとトーストで案内（サイドバー自動表示は GAS 制限で不可）。
 * 旧タブ名「居場所」は開いたとき / シート整備時に「福祉」へリネームする。
 *
 * ===== 権限 =====
 * A〜D列（ID / 確認済 / ステータス / 反映日時）と「選択肢」は保護。
 * E「変更あり」は編集者がチェック。反映は管理者メニュー。
 * H〜J（都道府県・分野・カテゴリ）は紫＝案内 / タグ編集専用。
 *
 * 列: A microCMS_ID | B 確認済 | C 反映ステータス | D 最終反映日時 | E 変更あり
 *     F 団体名 | G 住所 | H 都道府県 | I 分野 | J カテゴリ
 *     K 緯度 | L 経度 | M 一言解説 | N 詳細解説
 *     O note URL | P 公式サイト | Q X | R Instagram | S Facebook | T メモ
 *
 * getRange(row, column, numRows, numColumns) の第3・4引数は「行数・列数」。
 */

// ---------------------------------------------------------------------------
// 定数
// ---------------------------------------------------------------------------

var SHEET_NAME = '「福祉」';
/** 旧タブ名（自動リネーム対象） */
var SHEET_NAME_LEGACY = '居場所';
var MENU_NAME = '「福祉」マップ';
var RULES_SHEET_NAME = '記入ルール';
var OPTIONS_SHEET_NAME = '選択肢';
var BEGINNER_SHEET_NAME = 'はじめての方へ';
var PROTECTION_DESC = 'sapochimu-admin-lock';

var HEADER = [
  'microCMS_ID',
  '確認済',
  '反映ステータス',
  '最終反映日時',
  '変更あり',
  '団体名',
  '住所',
  '都道府県',
  '分野',
  'カテゴリ',
  '緯度',
  '経度',
  '一言解説',
  '詳細解説',
  'note URL',
  '公式サイト',
  'X',
  'Instagram',
  'Facebook',
  'メモ',
];

var COL = {
  id: 1,
  confirmed: 2,
  status: 3,
  syncedAt: 4,
  changed: 5,
  name: 6,
  address: 7,
  prefectures: 8,
  field: 9,
  genre: 10,
  lat: 11,
  lng: 12,
  explanation: 13,
  explanationLong: 14,
  note: 15,
  hp: 16,
  twitter: 17,
  instagram: 18,
  facebook: 19,
  memo: 20,
};

/** 手編集したら「未反映」「変更あり」にする列（管理列・タグ列は含めない） */
var CONTENT_COLS = [
  COL.name,
  COL.address,
  COL.lat,
  COL.lng,
  COL.explanation,
  COL.explanationLong,
  COL.note,
  COL.hp,
  COL.twitter,
  COL.instagram,
  COL.facebook,
  COL.memo,
];

/** サイドバー専用（直接入力させない） */
var TAG_COLS = [COL.prefectures, COL.field, COL.genre];

var ALL_PREFECTURES = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県',
  '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県',
  '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県',
  '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];

var REGION_GROUPS = [
  { name: '北海道・東北', prefs: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'] },
  { name: '関東', prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'] },
  { name: '中部', prefs: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県'] },
  { name: '近畿', prefs: ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'] },
  { name: '中国', prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県'] },
  { name: '四国', prefs: ['徳島県', '香川県', '愛媛県', '高知県'] },
  { name: '九州・沖縄', prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'] },
];

var DEFAULT_FIELDS = ['地域'];
var DEFAULT_GENRES = ['阪大', '関西', 'コミュニティ', 'オンライン', '情報共有', '生きづらさ'];

// ---------------------------------------------------------------------------
// メニュー / トリガー
// ---------------------------------------------------------------------------

function addPlacesMenu_() {
  SpreadsheetApp.getUi()
    .createMenu(MENU_NAME)
    .addItem('新規「福祉」を追加（案内つき）', 'openNewPlaceWizard')
    .addItem('この行を案内つきで編集', 'openEditPlaceWizard')
    .addItem('この行のタグだけ編集', 'openTagEditor')
    .addSeparator()
    .addSubMenu(
      SpreadsheetApp.getUi()
        .createMenu('管理者メニュー')
        .addItem('シートを整える（保護も含む）', 'setupSheets')
        .addItem('見た目だけ整える', 'restyleSheets')
        .addItem('管理列を折りたたむ', 'collapseAdminColumns')
        .addItem('管理列をひらく', 'expandAdminColumns')
        .addItem('microCMSから取り込む', 'pullFromMicroCms')
        .addItem('確認済をmicroCMSへ反映（新規・更新）', 'pushConfirmedToMicroCms')
        .addItem('選択肢をCMSから更新', 'refreshOptionsFromMicroCms')
        .addItem('列の保護をかけ直す', 'reapplyProtections')
        .addItem('設定を開く', 'openSettings')
    )
    .addToUi();
}

/**
 * 紫セル選択時に案内（showSidebar は simple trigger から呼べない）。
 */
function onSelectionChange(e) {
  if (!e || !e.range) return;
  var range = e.range;
  if (range.getNumRows() !== 1 || range.getNumColumns() !== 1) return;
  var sheet = range.getSheet();
  if (!isDataSheetName_(sheet.getName())) return;
  if (range.getRow() < 2) return;
  if (TAG_COLS.indexOf(range.getColumn()) === -1) return;
  SpreadsheetApp.getActive().toast(
    'メニュー「' + MENU_NAME + ' → この行を案内つきで編集」か「タグだけ編集」から選んでください',
    'タグ列',
    6
  );
}

/**
 * - タグ列への直接入力は取り消して案内
 * - その他の内容列は「変更あり」オン
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var range = e.range;
  if (range.getNumRows() !== 1 || range.getNumColumns() !== 1) return;

  var sheet = range.getSheet();
  if (!isDataSheetName_(sheet.getName())) return;
  if (range.getRow() < 2) return;

  var col = range.getColumn();

  // 都道府県・分野・カテゴリはサイドバー専用
  if (TAG_COLS.indexOf(col) !== -1) {
    var oldVal = e.oldValue === undefined ? '' : e.oldValue;
    range.setValue(oldVal);
    SpreadsheetApp.getActive().toast(
      '「案内つきで編集」または「タグだけ編集」から選んでください',
      'タグ列はメニューから',
      8
    );
    return;
  }

  if (CONTENT_COLS.indexOf(col) === -1) return;

  try {
    sheet.getRange(range.getRow(), COL.changed).setValue(true);
  } catch (err) {}
  try {
    sheet.getRange(range.getRow(), COL.status).setValue('未反映');
  } catch (err2) {}
}

function openSettings() {
  assertAdmin_();
  var props = PropertiesService.getScriptProperties();
  var ui = SpreadsheetApp.getUi();

  var domain = props.getProperty('MICROCMS_SERVICE_DOMAIN') || 'sapochimu';
  var domainRes = ui.prompt(
    '設定: サービスドメイン',
    'https://{ここ}.microcms.io の {ここ}\n現在: ' + domain,
    ui.ButtonSet.OK_CANCEL
  );
  if (domainRes.getSelectedButton() !== ui.Button.OK) return;
  domain = (domainRes.getResponseText() || '').trim() || domain;

  var keyRes = ui.prompt(
    '設定: APIキー',
    'microCMS の API キー（空欄なら変更なし）\n取り込み: GET / 反映: POST + PATCH',
    ui.ButtonSet.OK_CANCEL
  );
  if (keyRes.getSelectedButton() !== ui.Button.OK) return;

  var admins = props.getProperty('ADMIN_EMAILS') || Session.getEffectiveUser().getEmail() || '';
  var adminRes = ui.prompt(
    '設定: 管理者メール',
    '確認済・ID・ステータスを触れる人のメール（カンマ区切り）\n現在: ' + admins,
    ui.ButtonSet.OK_CANCEL
  );
  if (adminRes.getSelectedButton() !== ui.Button.OK) return;

  props.setProperty('MICROCMS_SERVICE_DOMAIN', domain);
  var key = (keyRes.getResponseText() || '').trim();
  if (key) props.setProperty('MICROCMS_API_KEY', key);
  var adminText = (adminRes.getResponseText() || '').trim();
  if (adminText) props.setProperty('ADMIN_EMAILS', adminText);

  applyProtections_();

  ui.alert(
    '保存しました',
    'ドメイン: ' +
      domain +
      '\nAPIキー: ' +
      (props.getProperty('MICROCMS_API_KEY') ? '設定済み' : '未設定') +
      '\n管理者: ' +
      (props.getProperty('ADMIN_EMAILS') || '（未設定）') +
      '\n列の保護も更新しました。',
    ui.ButtonSet.OK
  );
}

// ---------------------------------------------------------------------------
// タグ編集サイドバー（複数選択の本命）
// ---------------------------------------------------------------------------

function openTagEditor() {
  var sheet = getPlacesSheet_();
  var row = sheet.getActiveRange().getRow();
  if (row < 2) {
    SpreadsheetApp.getUi().alert('データ行（2行目以降）を選択してから実行してください。');
    return;
  }

  var name = String(sheet.getRange(row, COL.name).getValue() || '').trim() || '（名称未設定）';
  var state = {
    row: row,
    name: name,
    prefectures: splitList_(sheet.getRange(row, COL.prefectures).getValue()),
    field: splitList_(sheet.getRange(row, COL.field).getValue()),
    genre: splitList_(sheet.getRange(row, COL.genre).getValue()),
    options: readOptions_(),
    regions: REGION_GROUPS,
  };

  var html = HtmlService.createHtmlOutput(buildTagEditorHtml_(state))
    .setTitle('タグを編集')
    .setWidth(360);
  SpreadsheetApp.getUi().showSidebar(html);
}

/** サイドバーから呼ばれる */
function saveTagSelection(payload) {
  var sheet = getPlacesSheet_();
  var row = Number(payload.row);
  if (!row || row < 2) throw new Error('行番号が不正です');

  sheet.getRange(row, COL.prefectures).setValue(joinList_(payload.prefectures || []));
  sheet.getRange(row, COL.field).setValue(joinList_(payload.field || []));
  sheet.getRange(row, COL.genre).setValue(joinList_(payload.genre || []));
  try {
    sheet.getRange(row, COL.changed).setValue(true);
  } catch (err) {}
  try {
    sheet.getRange(row, COL.status).setValue('未反映');
  } catch (err2) {}

  return {
    ok: true,
    message:
      row +
      '行目（' +
      (sheet.getRange(row, COL.name).getValue() || '') +
      '）のタグを更新しました。「変更あり」にチェックが入っているので、管理者に一声かけてください。',
  };
}

function buildTagEditorHtml_(state) {
  var json = JSON.stringify(state).replace(/</g, '\\u003c');
  return [
    '<!DOCTYPE html><html><head><base target="_top">',
    '<style>',
    'body{font:13px/1.45 system-ui,sans-serif;margin:12px;color:#222}',
    'h1{font-size:14px;margin:0 0 8px}',
    'h2{font-size:12px;margin:14px 0 6px;color:#1b5e20;border-bottom:1px solid #c8e6c9;padding-bottom:2px}',
    'h3{font-size:11px;margin:8px 0 4px;color:#555}',
    '.meta{font-size:12px;color:#555;margin-bottom:10px}',
    '.grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px}',
    'label{display:flex;gap:6px;align-items:flex-start;margin:2px 0;cursor:pointer}',
    'label span{word-break:break-all}',
    '.actions{position:sticky;bottom:0;background:#fff;padding:10px 0 4px;margin-top:12px;border-top:1px solid #ddd}',
    'button{width:100%;padding:10px;border:0;border-radius:8px;background:#2e7d32;color:#fff;font-weight:700;cursor:pointer}',
    'button:disabled{opacity:.6}',
    '.msg{margin-top:8px;font-size:12px;color:#1565c0}',
    '.err{color:#c62828}',
    '</style></head><body>',
    '<h1>タグを編集</h1>',
    '<div class="meta" id="meta"></div>',
    '<div id="root"></div>',
    '<div class="actions">',
    '<button type="button" id="save">シートに反映</button>',
    '<div class="msg" id="msg"></div>',
    '</div>',
    '<script>',
    'var STATE=' + json + ';',
    'function checkedSet(list){var s={};(list||[]).forEach(function(v){s[v]=true});return s;}',
    'function render(){',
    '  var pref=checkedSet(STATE.prefectures);',
    '  var field=checkedSet(STATE.field);',
    '  var genre=checkedSet(STATE.genre);',
    '  document.getElementById("meta").textContent=STATE.row+"行目 · "+STATE.name;',
    '  var html="";',
    '  html+="<h2>都道府県</h2>";',
    '  (STATE.regions||[]).forEach(function(g){',
    '    html+="<h3>"+esc(g.name)+"</h3><div class=\\"grid\\">";',
    '    (g.prefs||[]).forEach(function(p){',
    '      html+=item("pref",p,!!pref[p]);',
    '    });',
    '    html+="</div>";',
    '  });',
    '  html+="<h2>分野</h2><div class=\\"grid\\">";',
    '  (STATE.options.fields||[]).forEach(function(v){html+=item("field",v,!!field[v]);});',
    '  html+="</div>";',
    '  html+="<h2>カテゴリ</h2><div class=\\"grid\\">";',
    '  (STATE.options.genres||[]).forEach(function(v){html+=item("genre",v,!!genre[v]);});',
    '  html+="</div>";',
    '  document.getElementById("root").innerHTML=html;',
    '}',
    'function item(group,value,on){',
    '  return "<label><input type=\\"checkbox\\" data-g=\\""+group+"\\" value=\\""+escAttr(value)+"\\""+(on?" checked":"")+"><span>"+esc(value)+"</span></label>";',
    '}',
    'function esc(s){return String(s).replace(/[&<>]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});}',
    'function escAttr(s){return esc(s).replace(/"/g,"&quot;");}',
    'function collect(group){',
    '  return Array.prototype.map.call(document.querySelectorAll("input[data-g=\\""+group+"\\"]:checked"),function(el){return el.value;});',
    '}',
    'document.getElementById("save").onclick=function(){',
    '  var btn=this; var msg=document.getElementById("msg");',
    '  btn.disabled=true; msg.className="msg"; msg.textContent="保存中…";',
    '  google.script.run',
    '    .withSuccessHandler(function(res){ btn.disabled=false; msg.textContent=(res&&res.message)||"保存しました"; })',
    '    .withFailureHandler(function(err){ btn.disabled=false; msg.className="msg err"; msg.textContent=String(err&&err.message||err); })',
    '    .saveTagSelection({',
    '      row: STATE.row,',
    '      prefectures: collect("pref"),',
    '      field: collect("field"),',
    '      genre: collect("genre")',
    '    });',
    '};',
    'render();',
    '</script></body></html>',
  ].join('');
}

// ---------------------------------------------------------------------------
// 案内つきウィザード（新規追加 / 行編集）
// ---------------------------------------------------------------------------

function openNewPlaceWizard() {
  openPlaceWizard_({ mode: 'new' });
}

function openEditPlaceWizard() {
  var sheet = getPlacesSheet_();
  var row = sheet.getActiveRange().getRow();
  if (row < 2) {
    SpreadsheetApp.getUi().alert('データ行（2行目以降）を選択してから実行してください。');
    return;
  }
  openPlaceWizard_({ mode: 'edit', row: row });
}

function openPlaceWizard_(opts) {
  var sheet = getPlacesSheet_();
  var mode = opts.mode === 'edit' ? 'edit' : 'new';
  var row = mode === 'edit' ? Number(opts.row) : findAppendRow_(sheet);
  var draft = mode === 'edit' ? readPlaceDraft_(sheet, row) : emptyPlaceDraft_();
  var state = {
    mode: mode,
    row: row,
    draft: draft,
    options: readOptions_(),
    regions: REGION_GROUPS,
  };

  var title = mode === 'edit' ? '「福祉」を編集（案内つき）' : '新規「福祉」を追加（案内つき）';
  var html = HtmlService.createHtmlOutput(buildPlaceWizardHtml_(state))
    .setWidth(520)
    .setHeight(640);
  SpreadsheetApp.getUi().showModalDialog(html, title);
}

function emptyPlaceDraft_() {
  return {
    name: '',
    address: '',
    prefectures: [],
    field: [],
    genre: [],
    lat: '',
    lng: '',
    explanation: '',
    explanationLong: '',
    note: '',
    hp: '',
    twitter: '',
    instagram: '',
    facebook: '',
    memo: '',
  };
}

function readPlaceDraft_(sheet, row) {
  return {
    name: String(sheet.getRange(row, COL.name).getValue() || ''),
    address: String(sheet.getRange(row, COL.address).getValue() || ''),
    prefectures: splitList_(sheet.getRange(row, COL.prefectures).getValue()),
    field: splitList_(sheet.getRange(row, COL.field).getValue()),
    genre: splitList_(sheet.getRange(row, COL.genre).getValue()),
    lat: String(sheet.getRange(row, COL.lat).getValue() || ''),
    lng: String(sheet.getRange(row, COL.lng).getValue() || ''),
    explanation: String(sheet.getRange(row, COL.explanation).getValue() || ''),
    explanationLong: String(sheet.getRange(row, COL.explanationLong).getValue() || ''),
    note: String(sheet.getRange(row, COL.note).getValue() || ''),
    hp: String(sheet.getRange(row, COL.hp).getValue() || ''),
    twitter: String(sheet.getRange(row, COL.twitter).getValue() || ''),
    instagram: String(sheet.getRange(row, COL.instagram).getValue() || ''),
    facebook: String(sheet.getRange(row, COL.facebook).getValue() || ''),
    memo: String(sheet.getRange(row, COL.memo).getValue() || ''),
  };
}

/** 末尾の空行を再利用。なければ次の行。 */
function findAppendRow_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return 2;
  var names = sheet.getRange(2, COL.name, last - 1, 1).getValues();
  for (var i = names.length - 1; i >= 0; i--) {
    if (String(names[i][0] || '').trim()) {
      return i + 3; // データ開始が2行目、iは0始まり → 次行 = i+3
    }
  }
  return 2;
}

/** ウィザードから呼ばれる。新規なら行を確保して書き込み。 */
function savePlaceWizard(payload) {
  var sheet = getPlacesSheet_();
  var mode = payload.mode === 'edit' ? 'edit' : 'new';
  var draft = payload.draft || {};
  var name = String(draft.name || '').trim();
  if (!name) throw new Error('団体名は必須です');

  var row = mode === 'edit' ? Number(payload.row) : findAppendRow_(sheet);
  if (!row || row < 2) throw new Error('行番号が不正です');

  // 新規で既存行を踏まないよう、編集対象行に名前がある場合は末尾へ
  if (mode === 'new') {
    var existingName = String(sheet.getRange(row, COL.name).getValue() || '').trim();
    if (existingName) row = Math.max(sheet.getLastRow() + 1, row);
  }

  ensureRowCheckboxes_(sheet, row);

  sheet.getRange(row, COL.name).setValue(name);
  sheet.getRange(row, COL.address).setValue(String(draft.address || '').trim());
  sheet.getRange(row, COL.prefectures).setValue(joinList_(draft.prefectures || []));
  sheet.getRange(row, COL.field).setValue(joinList_(draft.field || []));
  sheet.getRange(row, COL.genre).setValue(joinList_(draft.genre || []));

  var latLng = normalizeLatLng_(draft.lat, draft.lng);
  sheet.getRange(row, COL.lat).setValue(latLng.lat === '' ? '' : latLng.lat);
  sheet.getRange(row, COL.lng).setValue(latLng.lng === '' ? '' : latLng.lng);

  sheet.getRange(row, COL.explanation).setValue(String(draft.explanation || '').trim());
  sheet.getRange(row, COL.explanationLong).setValue(String(draft.explanationLong || '').trim());
  sheet.getRange(row, COL.note).setValue(String(draft.note || '').trim());
  sheet.getRange(row, COL.hp).setValue(String(draft.hp || '').trim());
  sheet.getRange(row, COL.twitter).setValue(String(draft.twitter || '').trim());
  sheet.getRange(row, COL.instagram).setValue(String(draft.instagram || '').trim());
  sheet.getRange(row, COL.facebook).setValue(String(draft.facebook || '').trim());
  sheet.getRange(row, COL.memo).setValue(String(draft.memo || '').trim());

  try {
    sheet.getRange(row, COL.changed).setValue(true);
  } catch (err) {}
  try {
    sheet.getRange(row, COL.status).setValue('未反映');
  } catch (err2) {}

  sheet.setActiveRange(sheet.getRange(row, COL.name));

  return {
    ok: true,
    row: row,
    message:
      row +
      '行目「' +
      name +
      '」を保存しました。「変更あり」オンなので、管理者に一声かけてください。',
  };
}

function ensureRowCheckboxes_(sheet, row) {
  try {
    sheet.getRange(row, COL.confirmed).insertCheckboxes();
  } catch (e) {}
  try {
    sheet.getRange(row, COL.changed).insertCheckboxes();
  } catch (e2) {}
}

/** "35.1, 135.2" を片方に貼っても lat/lng に分ける */
function normalizeLatLng_(latRaw, lngRaw) {
  var lat = String(latRaw == null ? '' : latRaw).trim();
  var lng = String(lngRaw == null ? '' : lngRaw).trim();
  if (lat && !lng && /[,\s]/.test(lat)) {
    var parts = lat.split(/[,\s]+/).filter(Boolean);
    if (parts.length >= 2) {
      lat = parts[0];
      lng = parts[1];
    }
  }
  if (lng && !lat && /[,\s]/.test(lng)) {
    var parts2 = lng.split(/[,\s]+/).filter(Boolean);
    if (parts2.length >= 2) {
      lat = parts2[0];
      lng = parts2[1];
    }
  }
  var latN = toNumberOrNull_(lat);
  var lngN = toNumberOrNull_(lng);
  return {
    lat: latN == null ? (lat || '') : latN,
    lng: lngN == null ? (lng || '') : lngN,
  };
}

function buildPlaceWizardHtml_(state) {
  var json = JSON.stringify(state).replace(/</g, '\\u003c');
  return [
    '<!DOCTYPE html><html><head><base target="_top">',
    '<style>',
    'body{font:13px/1.45 system-ui,sans-serif;margin:0;color:#222;background:#f7faf7}',
    '.wrap{padding:14px 16px 18px}',
    '.steps{display:flex;gap:4px;margin-bottom:12px;flex-wrap:wrap}',
    '.step-dot{flex:1;min-width:48px;height:6px;border-radius:99px;background:#c8e6c9}',
    '.step-dot.on{background:#2e7d32}',
    '.step-dot.done{background:#81c784}',
    'h1{font-size:15px;margin:0 0 4px}',
    '.hint{font-size:12px;color:#555;margin:0 0 12px}',
    'label.field{display:block;margin:0 0 10px;font-size:12px;font-weight:600;color:#333;text-align:left}',
    'label.field .lab{display:block;text-align:left}',
    'input[type=text],textarea{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:8px 10px;border:1px solid #bdbdbd;border-radius:8px;font:13px/1.4 system-ui,sans-serif;font-weight:400;text-align:left;direction:ltr}',
    'textarea{min-height:72px;resize:vertical}',
    '.grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-weight:400}',
    '.check label{display:flex;gap:6px;align-items:flex-start;margin:2px 0;cursor:pointer;font-weight:400;font-size:12px}',
    'h3{font-size:11px;margin:8px 0 4px;color:#555;font-weight:600}',
    '.panel{background:#fff;border:1px solid #e0e0e0;border-radius:10px;padding:12px;max-height:360px;overflow:auto}',
    '.tip{background:#e8f5e9;border-radius:8px;padding:8px 10px;font-size:12px;color:#1b5e20;margin-bottom:10px}',
    '.tip a{color:#1b5e20;font-weight:700}',
    '.summary{font-size:12px;line-height:1.6}',
    '.summary b{display:inline-block;min-width:5.5em;color:#555;font-weight:600}',
    '.actions{display:flex;gap:8px;margin-top:14px}',
    '.actions button{flex:1;padding:11px 8px;border:0;border-radius:8px;font-weight:700;cursor:pointer}',
    '.btn-next{background:#2e7d32;color:#fff}',
    '.btn-back{background:#eee;color:#333}',
    '.btn-save{background:#1565c0;color:#fff}',
    'button:disabled{opacity:.55;cursor:default}',
    '.msg{margin-top:8px;font-size:12px;color:#1565c0;min-height:1.2em}',
    '.err{color:#c62828}',
    '.req{color:#c62828}',
    '</style></head><body><div class="wrap">',
    '<div class="steps" id="dots"></div>',
    '<h1 id="title"></h1>',
    '<p class="hint" id="hint"></p>',
    '<div id="body"></div>',
    '<div class="actions" id="actions"></div>',
    '<div class="msg" id="msg"></div>',
    '</div><script>',
    'var STATE=' + json + ';',
    'var STEP=0;',
    'var STEPS=[',
    '  {id:"basic",title:"① 名前と住所",hint:"まず団体名を入れてください。住所はあとからでも大丈夫です。"},',
    '  {id:"tags",title:"② 都道府県・分野・カテゴリ",hint:"当てはまるものにチェック。わからなければスキップ可。"},',
    '  {id:"map",title:"③ 地図の位置（緯度・経度）",hint:"ピンを置く数字です。わからなければ空欄のまま次へ。"},',
    '  {id:"text",title:"④ 解説",hint:"サイトに載る説明です。空欄でもOK。"},',
    '  {id:"links",title:"⑤ リンク・メモ",hint:"任意です。あるものだけ入れてください。"},',
    '  {id:"confirm",title:"⑥ 確認して保存",hint:"内容を確認して「シートに保存」を押すと完了です。"}',
    '];',
    'function esc(s){return String(s==null?"":s).replace(/[&<>]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});}',
    'function escAttr(s){return esc(s).replace(/"/g,"&quot;");}',
    'function checkedSet(list){var s={};(list||[]).forEach(function(v){s[v]=true});return s;}',
    'function collectChecks(group){',
    '  return Array.prototype.map.call(document.querySelectorAll("input[data-g=\\""+group+"\\"]:checked"),function(el){return el.value;});',
    '}',
    'function checkItem(group,value,on){',
    '  return "<label><input type=\\"checkbox\\" data-g=\\""+group+"\\" value=\\""+escAttr(value)+"\\""+(on?" checked":"")+"><span>"+esc(value)+"</span></label>";',
    '}',
    'function inputField(id,label,value,placeholder,required){',
    '  var ph=placeholder?(" placeholder=\\""+escAttr(placeholder)+"\\""):"";',
    '  var lab=esc(label)+(required?" <span class=\\"req\\">*</span>":"");',
    '  return "<label class=\\"field\\"><span class=\\"lab\\">"+lab+"</span><input id=\\""+id+"\\" type=\\"text\\" value=\\""+escAttr(value)+"\\""+ph+"></label>";',
    '}',
    'function areaField(id,label,value,placeholder){',
    '  var ph=placeholder?(" placeholder=\\""+escAttr(placeholder)+"\\""):"";',
    '  return "<label class=\\"field\\"><span class=\\"lab\\">"+esc(label)+"</span><textarea id=\\""+id+"\\""+ph+">"+esc(value)+"</textarea></label>";',
    '}',
    'function readBasic(){',
    '  var d=STATE.draft;',
    '  d.name=(document.getElementById("f_name")||{}).value||"";',
    '  d.address=(document.getElementById("f_address")||{}).value||"";',
    '}',
    'function readTags(){',
    '  STATE.draft.prefectures=collectChecks("pref");',
    '  STATE.draft.field=collectChecks("field");',
    '  STATE.draft.genre=collectChecks("genre");',
    '}',
    'function readMap(){',
    '  var d=STATE.draft;',
    '  d.lat=(document.getElementById("f_lat")||{}).value||"";',
    '  d.lng=(document.getElementById("f_lng")||{}).value||"";',
    '  if(d.lat && !d.lng && /[,\\s]/.test(d.lat)){',
    '    var p=d.lat.split(/[,\\s]+/).filter(Boolean);',
    '    if(p.length>=2){d.lat=p[0];d.lng=p[1];}',
    '  }',
    '}',
    'function readText(){',
    '  var d=STATE.draft;',
    '  d.explanation=(document.getElementById("f_exp")||{}).value||"";',
    '  d.explanationLong=(document.getElementById("f_expl")||{}).value||"";',
    '}',
    'function readLinks(){',
    '  var d=STATE.draft;',
    '  d.note=(document.getElementById("f_note")||{}).value||"";',
    '  d.hp=(document.getElementById("f_hp")||{}).value||"";',
    '  d.twitter=(document.getElementById("f_tw")||{}).value||"";',
    '  d.instagram=(document.getElementById("f_ig")||{}).value||"";',
    '  d.facebook=(document.getElementById("f_fb")||{}).value||"";',
    '  d.memo=(document.getElementById("f_memo")||{}).value||"";',
    '}',
    'function harvest(){',
    '  var id=STEPS[STEP].id;',
    '  if(id==="basic") readBasic();',
    '  if(id==="tags") readTags();',
    '  if(id==="map") readMap();',
    '  if(id==="text") readText();',
    '  if(id==="links") readLinks();',
    '}',
    'function validate(){',
    '  if(STEPS[STEP].id!=="basic") return true;',
    '  readBasic();',
    '  if(!String(STATE.draft.name||"").trim()){',
    '    setMsg("団体名を入れてから次へ進んでください", true);',
    '    return false;',
    '  }',
    '  return true;',
    '}',
    'function setMsg(t, err){ var el=document.getElementById("msg"); el.className=err?"msg err":"msg"; el.textContent=t||""; }',
    'function renderDots(){',
    '  document.getElementById("dots").innerHTML=STEPS.map(function(_,i){',
    '    var cls="step-dot"+(i===STEP?" on":(i<STEP?" done":""));',
    '    return "<div class=\\""+cls+"\\"></div>";',
    '  }).join("");',
    '}',
    'function render(){',
    '  var s=STEPS[STEP]; var d=STATE.draft;',
    '  document.getElementById("title").textContent=s.title;',
    '  document.getElementById("hint").textContent=s.hint;',
    '  setMsg("");',
    '  renderDots();',
    '  var html="";',
    '  if(s.id==="basic"){',
    '    html+=inputField("f_name","団体名",d.name,"例）さぽちむカフェ",true);',
    '    html+=inputField("f_address","住所",d.address,"例）大阪府吹田市…");',
    '  }',
    '  if(s.id==="tags"){',
    '    html+="<div class=\\"panel check\\">";',
    '    html+="<h3>都道府県</h3>";',
    '    var pref=checkedSet(d.prefectures);',
    '    (STATE.regions||[]).forEach(function(g){',
    '      html+="<h3>"+esc(g.name)+"</h3><div class=\\"grid\\">";',
    '      (g.prefs||[]).forEach(function(p){ html+=checkItem("pref",p,!!pref[p]); });',
    '      html+="</div>";',
    '    });',
    '    var field=checkedSet(d.field); var genre=checkedSet(d.genre);',
    '    html+="<h3>分野</h3><div class=\\"grid\\">";',
    '    (STATE.options.fields||[]).forEach(function(v){ html+=checkItem("field",v,!!field[v]); });',
    '    html+="</div><h3>カテゴリ</h3><div class=\\"grid\\">";',
    '    (STATE.options.genres||[]).forEach(function(v){ html+=checkItem("genre",v,!!genre[v]); });',
    '    html+="</div></div>";',
    '  }',
    '  if(s.id==="map"){',
    '    html+="<div class=\\"tip\\">1. <a href=\\"https://maps.google.com/\\" target=\\"_blank\\" rel=\\"noopener\\">Google マップ</a>で場所を探す<br>";',
    '    html+="2. ピンを<strong>右クリック</strong><br>";',
    '    html+="3. いちばん上の <code>35.xxxx, 135.xxxx</code> をコピー<br>";',
    '    html+="4. 緯度欄にそのまま貼ってもOK（自動で分けます）</div>";',
    '    html+=inputField("f_lat","緯度（または 緯度, 経度）",d.lat,"35.123456 または 35.12, 135.45");',
    '    html+=inputField("f_lng","経度",d.lng,"135.123456");',
    '  }',
    '  if(s.id==="text"){',
    '    html+=inputField("f_exp","一言解説",d.explanation,"一覧に出る短い説明");',
    '    html+=areaField("f_expl","詳細解説",d.explanationLong,"くわしい説明");',
    '  }',
    '  if(s.id==="links"){',
    '    html+=inputField("f_note","note URL",d.note,"");',
    '    html+=inputField("f_hp","公式サイト",d.hp,"");',
    '    html+=inputField("f_tw","X",d.twitter,"");',
    '    html+=inputField("f_ig","Instagram",d.instagram,"");',
    '    html+=inputField("f_fb","Facebook",d.facebook,"");',
    '    html+=inputField("f_memo","社内メモ（公開されない）",d.memo,"");',
    '  }',
    '  if(s.id==="confirm"){',
    '    var tags=[].concat(d.prefectures||[], d.field||[], d.genre||[]).join("、")||"（なし）";',
    '    html+="<div class=\\"panel summary\\">";',
    '    html+="<div><b>団体名</b>"+esc(d.name||"（未入力）")+"</div>";',
    '    html+="<div><b>住所</b>"+esc(d.address||"（なし）")+"</div>";',
    '    html+="<div><b>タグ</b>"+esc(tags)+"</div>";',
    '    html+="<div><b>緯度経度</b>"+esc((d.lat||d.lng)?(d.lat+" , "+d.lng):"（なし）")+"</div>";',
    '    html+="<div><b>一言</b>"+esc(d.explanation||"（なし）")+"</div>";',
    '    html+="<div><b>モード</b>"+(STATE.mode==="edit"?("行"+STATE.row+"を更新"):"新規行に追加")+"</div>";',
    '    html+="</div>";',
    '  }',
    '  document.getElementById("body").innerHTML=html;',
    '  var actions="";',
    '  if(STEP>0) actions+="<button type=\\"button\\" class=\\"btn-back\\" id=\\"back\\">戻る</button>";',
    '  if(STEP<STEPS.length-1) actions+="<button type=\\"button\\" class=\\"btn-next\\" id=\\"next\\">次へ</button>";',
    '  else actions+="<button type=\\"button\\" class=\\"btn-save\\" id=\\"save\\">シートに保存</button>";',
    '  document.getElementById("actions").innerHTML=actions;',
    '  var back=document.getElementById("back"); if(back) back.onclick=function(){ harvest(); STEP--; render(); };',
    '  var next=document.getElementById("next"); if(next) next.onclick=function(){ if(!validate()) return; harvest(); STEP++; render(); };',
    '  var save=document.getElementById("save"); if(save) save.onclick=doSave;',
    '}',
    'function doSave(){',
    '  harvest();',
    '  if(!String(STATE.draft.name||"").trim()){ setMsg("団体名が空です。①に戻って入力してください", true); return; }',
    '  var btn=document.getElementById("save");',
    '  btn.disabled=true; setMsg("保存中…");',
    '  google.script.run',
    '    .withSuccessHandler(function(res){',
    '      setMsg((res&&res.message)||"保存しました");',
    '      setTimeout(function(){ google.script.host.close(); }, 900);',
    '    })',
    '    .withFailureHandler(function(err){',
    '      btn.disabled=false;',
    '      setMsg(String(err&&err.message||err), true);',
    '    })',
    '    .savePlaceWizard({ mode: STATE.mode, row: STATE.row, draft: STATE.draft });',
    '}',
    'try{ render(); }catch(err){',
    '  document.getElementById("body").textContent="表示エラー: "+(err&&err.message||err);',
    '  document.getElementById("msg").className="msg err";',
    '  document.getElementById("msg").textContent=String(err&&err.message||err);',
    '}',
    '</script></body></html>',
  ].join('');
}

// ---------------------------------------------------------------------------
// シート整備
// ---------------------------------------------------------------------------

function setupSheets() {
  assertAdmin_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureDataSheet_() || ss.insertSheet(SHEET_NAME);
  sheet.setName(SHEET_NAME);

  // 保護があるとヘッダー更新などが失敗するため、いったん外す
  removeOurProtections_(sheet);
  migrateChangedColumnIfNeeded_(sheet);

  sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADER.length).setFontWeight('bold').setBackground('#E8F5E9');
  // 管理列の見た目
  sheet.getRange(1, 1, 1, 4).setBackground('#FFECB3');
  // 編集者チェック
  sheet.getRange(1, COL.changed).setBackground('#E3F2FD');

  var maxRows = Math.max(sheet.getMaxRows(), 200);
  var dataRows = maxRows - 1;
  sheet.getRange(2, COL.confirmed, dataRows, 1).insertCheckboxes();
  sheet.getRange(2, COL.changed, dataRows, 1).insertCheckboxes();

  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['未反映', '反映済', 'エラー'], true)
    .setAllowInvalid(true)
    .build();
  sheet.getRange(2, COL.status, dataRows, 1).setDataValidation(statusRule);

  sheet.getRange(2, COL.prefectures, dataRows, 1).clearDataValidations();
  sheet.getRange(2, COL.field, dataRows, 1).clearDataValidations();
  sheet.getRange(2, COL.genre, dataRows, 1).clearDataValidations();

  sheet.setColumnWidth(COL.id, 110);
  sheet.setColumnWidth(COL.confirmed, 70);
  sheet.setColumnWidth(COL.status, 100);
  sheet.setColumnWidth(COL.syncedAt, 140);
  sheet.setColumnWidth(COL.changed, 80);
  sheet.setColumnWidth(COL.name, 180);
  sheet.setColumnWidth(COL.address, 260);
  sheet.setColumnWidth(COL.prefectures, 140);
  sheet.setColumnWidth(COL.field, 100);
  sheet.setColumnWidth(COL.genre, 200);
  sheet.setColumnWidth(COL.lat, 100);
  sheet.setColumnWidth(COL.lng, 100);
  sheet.setColumnWidth(COL.explanation, 200);
  sheet.setColumnWidth(COL.explanationLong, 260);
  sheet.setColumnWidth(COL.memo, 140);

  sheet.getRange(1, COL.prefectures).setNote(
    '直接入力不可。「案内つきで編集」または「タグだけ編集」から'
  );
  sheet.getRange(1, COL.field).setNote('直接入力不可。「案内つきで編集」または「タグだけ編集」から');
  sheet.getRange(1, COL.genre).setNote('直接入力不可。「案内つきで編集」または「タグだけ編集」から');
  sheet.getRange(1, COL.id).setNote('管理者専用');
  sheet.getRange(1, COL.confirmed).setNote('管理者専用。内容確認後にチェック');
  sheet.getRange(1, COL.status).setNote('自動更新');
  sheet.getRange(1, COL.syncedAt).setNote('自動更新');
  sheet.getRange(1, COL.changed).setNote('編集したらオン。管理者への合図です');
  sheet.getRange(1, COL.lat).setNote('Googleマップで場所を右クリック → いちばん上の数字が緯度,経度');
  sheet.getRange(1, COL.lng).setNote('緯度の右隣の数字。右クリックでコピーできます');

  applyPlacesSheetDesign_(sheet);

  ensureOptionsSheet_(ss, [], []);
  ensureBeginnerSheet_(ss);
  ensureRulesSheet_(ss);
  trimEmptyTrailingRows_(sheet);
  rememberCurrentUserAsAdmin_();
  applyProtections_();

  SpreadsheetApp.getUi().alert(
    'シートを整えました',
    '・まずはメニュー「新規「福祉」を追加（案内つき）」\n' +
      '・データタブ名は「福祉」（旧「居場所」は自動でリネーム）\n' +
      '・黄色い列（A〜D）は管理者用です\n' +
      '・水色の「変更あり」は編集者用です\n' +
      '・紫色の列は案内つき編集 / タグ編集から\n' +
      '・くわしくは「はじめての方へ」タブへ',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * 「福祉」シートの見た目（色・交互行・条件付き書式・タブ色）
 * さぽちむっぽい緑基調で、列の役割が一目で分かるようにする。
 */
function applyPlacesSheetDesign_(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 200);
  var dataRows = maxRows - 1;
  var lastCol = HEADER.length;

  sheet.setTabColor('#43A047');
  var all = sheet.getRange(1, 1, maxRows, lastCol);
  all.setFontFamily('Arial');
  all.setFontSize(10);
  all.setVerticalAlignment('middle');

  var body = sheet.getRange(2, 1, dataRows, lastCol);
  body.setBackground('#FFFFFF');
  body.setFontColor('#333333');
  body.setWrap(true);

  var header = sheet.getRange(1, 1, 1, lastCol);
  header
    .setFontWeight('bold')
    .setFontSize(10)
    .setFontColor('#1B4332')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);

  // A〜D 管理者帯
  sheet.getRange(1, 1, 1, 4).setBackground('#F0C987').setFontColor('#5D4037');
  sheet.getRange(2, 1, dataRows, 4).setBackground('#FFF8E8');

  // E 変更あり
  sheet.getRange(1, COL.changed).setBackground('#64B5F6').setFontColor('#0D47A1');
  sheet.getRange(2, COL.changed, dataRows, 1).setBackground('#E3F2FD');

  // F〜 本文ヘッダー
  sheet
    .getRange(1, COL.name, 1, lastCol - COL.name + 1)
    .setBackground('#66BB6A')
    .setFontColor('#FFFFFF');

  // タグ列（紫）：メニュー「この行のタグを編集」専用
  sheet
    .getRange(1, COL.prefectures, 1, 3)
    .setBackground('#AB47BC')
    .setFontColor('#FFFFFF');
  sheet.getRange(2, COL.prefectures, dataRows, 3).setBackground('#F3E5F5').setFontColor('#6A1B9A');

  sheet.getRange(2, COL.name, dataRows, 1).setFontWeight('bold');

  // A〜D をグループ化してデフォルト折りたたみ。固定は「変更あり＋団体名」まで
  // （Sheets は左端からしか列固定できないため、A〜Dは畳んで邪魔にしない）
  ensureAdminColumnsGroupedAndCollapsed_(sheet);

  sheet.clearConditionalFormatRules();
  var rules = [];
  // タグ列は色を固定したいので、条件付き書式の対象から外す
  var editRanges = [
    sheet.getRange(2, COL.name, dataRows, 2),
    sheet.getRange(2, COL.lat, dataRows, lastCol - COL.lat + 1),
  ];
  var statusRange = sheet.getRange(2, COL.status, dataRows, 1);

  rules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=$E2=TRUE')
      .setBackground('#E8F5E9')
      .setRanges(editRanges)
      .build()
  );
  rules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=ISEVEN(ROW())')
      .setBackground('#F4FBF6')
      .setRanges(editRanges)
      .build()
  );
  rules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('エラー')
      .setBackground('#FFCDD2')
      .setFontColor('#B71C1C')
      .setRanges([statusRange])
      .build()
  );
  rules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('未反映')
      .setBackground('#FFE0B2')
      .setFontColor('#E65100')
      .setRanges([statusRange])
      .build()
  );
  rules.push(
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('反映済')
      .setBackground('#C8E6C9')
      .setFontColor('#1B5E20')
      .setRanges([statusRange])
      .build()
  );

  sheet.setConditionalFormatRules(rules);

  sheet.getRange(1, COL.name).setNote(
    '色の意味\nベージュ: 管理者用（通常は折りたたみ）\n水色: 変更あり（編集者）\n緑ヘッダー: 直接編集OK\n紫ヘッダー: タグ（メニューから）\n行が薄い緑: 変更ありオン\n\n列見出し左の「＋」で管理列（A〜D）をひらけます'
  );
}

/**
 * A〜D（管理列）を1グループにし、折りたたんだうえで
 * 「変更あり」「団体名」までを固定列にする。
 */
function ensureAdminColumnsGroupedAndCollapsed_(sheet) {
  if (!sheet) return;

  try {
    sheet.expandAllColumnGroups();
  } catch (e) {}

  // 既存グループを外してから付け直す（setup のたびにネストしないため）
  for (var depth = 5; depth >= 1; depth--) {
    for (var col = 1; col <= 4; col++) {
      try {
        var existing = sheet.getColumnGroup(col, depth);
        if (existing) existing.remove();
      } catch (e2) {}
    }
  }

  sheet.getRange(1, 1, 1, 4).shiftColumnGroupDepth(1);
  try {
    var group = sheet.getColumnGroup(1, 1);
    if (group) group.collapse();
  } catch (e3) {}

  // 固定: A〜D（折りたたみ）+ 変更あり + 団体名
  sheet.setFrozenColumns(COL.name);
}

function collapseAdminColumns() {
  assertAdmin_();
  var sheet = getPlacesSheet_();
  ensureAdminColumnsGroupedAndCollapsed_(sheet);
  SpreadsheetApp.getActive().toast('管理列（A〜D）を折りたたみました', MENU_NAME, 5);
}

function expandAdminColumns() {
  assertAdmin_();
  var sheet = getPlacesSheet_();
  try {
    var group = sheet.getColumnGroup(1, 1);
    if (group) group.expand();
    else ensureAdminColumnsGroupedAndCollapsed_(sheet);
  } catch (e) {
    ensureAdminColumnsGroupedAndCollapsed_(sheet);
    try {
      sheet.getColumnGroup(1, 1).expand();
    } catch (e2) {}
  }
  sheet.setFrozenColumns(COL.name);
  SpreadsheetApp.getActive().toast('管理列（A〜D）をひらきました', MENU_NAME, 5);
}

/** 旧レイアウト（E列が団体名）なら「変更あり」列を挿入してずらす */
function migrateChangedColumnIfNeeded_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var hasChanged = false;
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim() === '変更あり') {
      hasChanged = true;
      break;
    }
  }
  if (hasChanged) return;
  if (String(headers[4] || '').trim() === '団体名') {
    sheet.insertColumnBefore(5);
  }
}

function reapplyProtections() {
  assertAdmin_();
  rememberCurrentUserAsAdmin_();
  applyProtections_();
  SpreadsheetApp.getUi().alert('保護をかけ直しました。黄色い列（A〜D）と「選択肢」は管理者のみ編集できます。');
}

function restyleSheets() {
  assertAdmin_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getPlacesSheet_();
  removeOurProtections_(sheet);
  applyPlacesSheetDesign_(sheet);
  ensureBeginnerSheet_(ss);
  ensureRulesSheet_(ss);
  var opt = ss.getSheetByName(OPTIONS_SHEET_NAME);
  if (opt) styleOptionsSheet_(opt);
  applyProtections_();
  SpreadsheetApp.getUi().alert('見た目を整えました（色・条件付き書式・タブ色）。');
}

function refreshOptionsFromMicroCms() {
  assertAdmin_();
  var cfg = getConfigOrThrow_();
  var contents = fetchAllLocations_(cfg);
  var collected = collectOptionsFromContents_(contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  removeOurProtections_(ss.getSheetByName(OPTIONS_SHEET_NAME));
  ensureOptionsSheet_(ss, collected.fields, collected.genres);
  applyProtections_();
  SpreadsheetApp.getUi().alert(
    '選択肢を更新しました',
    '分野 ' + collected.fields.length + ' / カテゴリ ' + collected.genres.length + ' 件',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function ensureOptionsSheet_(ss, extraFields, extraGenres) {
  var sheet = ss.getSheetByName(OPTIONS_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(OPTIONS_SHEET_NAME);
  removeOurProtections_(sheet);

  var existing = readOptionsFromSheet_(sheet);
  var fields = uniqueSorted_(DEFAULT_FIELDS.concat(existing.fields, extraFields || []));
  var genres = uniqueSorted_(DEFAULT_GENRES.concat(existing.genres, extraGenres || []));
  var prefs = ALL_PREFECTURES.slice();
  var height = Math.max(prefs.length, fields.length, genres.length, 1);

  sheet.clear();
  sheet.getRange(1, 1, 1, 3).setValues([['都道府県', '分野', 'カテゴリ']]);
  sheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#E3F2FD');
  sheet.setFrozenRows(1);

  var rows = [];
  for (var i = 0; i < height; i++) {
    rows.push([prefs[i] || '', fields[i] || '', genres[i] || '']);
  }
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
  sheet.setColumnWidth(1, 120);
  sheet.setColumnWidth(2, 140);
  sheet.setColumnWidth(3, 160);
  sheet.getRange(height + 3, 1).setValue(
    '※ 管理者専用。タグ編集の候補です。語を増やしたら microCMS のセレクトにも同じ語を追加してください。'
  );
  styleOptionsSheet_(sheet);
}

function styleOptionsSheet_(sheet) {
  sheet.setTabColor('#42A5F5');
  var last = Math.max(sheet.getLastRow(), 1);
  sheet.getRange(1, 1, 1, 3)
    .setFontWeight('bold')
    .setBackground('#42A5F5')
    .setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');
  if (last >= 2) {
    sheet.getRange(2, 1, last - 1, 3).setBackground('#F5FBFF');
  }
}

function ensureBeginnerSheet_(ss) {
  var sheet = ss.getSheetByName(BEGINNER_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(BEGINNER_SHEET_NAME, 0);
  removeOurProtections_(sheet);
  sheet.clear();

  var lines = [
    ['はじめての方へ（「福祉」シート）'],
    [''],
    ['サイトに載せる「福祉」の情報を、いっしょに整えていくシートです。'],
    ['説明書を全部読む必要はありません。メニューの案内に従ってください。'],
    [''],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    ['いちばんかんたん（おすすめ）'],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    [''],
    ['■ 新しく足すとき'],
    ['　上メニュー「福祉」マップ → 新規「福祉」を追加（案内つき）'],
    ['　画面の指示どおりに「次へ」で進め、最後に「シートに保存」'],
    [''],
    ['■ すでにある行を直すとき'],
    ['　直したい行をクリック'],
    ['　「福祉」マップ → この行を案内つきで編集'],
    [''],
    ['■ 都道府県・分野・カテゴリだけ直すとき'],
    ['　その行をクリック → この行のタグだけ編集'],
    ['　（紫色の列には直接書きません）'],
    [''],
    ['保存すると「変更あり」がオンになります。管理者に一声かけてください。'],
    ['欲しい分野・カテゴリがリストにないときは、やまちゃんに連絡してください。'],
    [''],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    ['セルを直接いじる場合'],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    [''],
    ['白いセル（団体名、住所、解説、URL、メモなど）は直接編集できます。'],
    ['編集したら青い「変更あり」がオンになっているか確認 → 管理者に連絡。'],
    [''],
    ['緯度・経度は案内つき編集の③でも入れられます。'],
    ['手元でやるなら Google マップで場所を右クリック → いちばん上の数字をコピー。'],
    ['「35.xxxx, 135.xxxx」を緯度欄にそのまま貼ってもOKです。'],
    [''],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    ['黄色い列について'],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    [''],
    ['microCMS_ID / 確認済 / 反映ステータス / 最終反映日時 は管理用です。'],
    ['ここは触らなくて大丈夫です（管理者だけが使います）。'],
    [''],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    ['新しい「福祉」を足すとき'],
    ['━━━━━━━━━━━━━━━━━━━━━━━━'],
    [''],
    ['「福祉」マップ → 新規「福祉」を追加（案内つき）がおすすめです。'],
    ['（microCMS_ID は空のままで大丈夫です）'],
    [''],
    ['困ったときは、近くの人や管理者に気軽に聞いてください。'],
  ];
  sheet.getRange(1, 1, lines.length, 1).setValues(lines);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(14).setFontColor('#1B5E20');
  sheet.getRange(1, 1, lines.length, 1).setFontFamily('Arial').setFontSize(11);
  sheet.getRange(1, 1).setFontSize(16);
  sheet.setColumnWidth(1, 760);
  sheet.setTabColor('#81C784');
  sheet.setRowHeight(1, 32);
}

function ensureRulesSheet_(ss) {
  var sheet = ss.getSheetByName(RULES_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(RULES_SHEET_NAME);
  removeOurProtections_(sheet);
  sheet.clear();
  var lines = [
    ['【メンバー】「はじめての方へ」タブを見てください'],
    [''],
    ['【管理者の流れ】'],
    ['1. 「変更あり」がオンの行を確認'],
    ['2. 内容OKなら黄色い「確認済」にチェック'],
    ['3. 管理者メニュー → 確認済をmicroCMSへ反映'],
    ['4. （任意）本番は Cloudflare の再ビルド or Deploy Hook'],
    [''],
    ['・A〜D列と「選択肢」は保護。E「変更あり」は編集者用'],
    ['・反映成功時、「確認済」「変更あり」は自動でオフ'],
    ['・選択肢に語を足したら microCMS のセレクトにも追加'],
    ['・IDあり=更新(PATCH) / ID空=新規(POST)'],
  ];
  sheet.getRange(1, 1, lines.length, 1).setValues(lines);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(13).setFontColor('#5D4037');
  sheet.setColumnWidth(1, 720);
  sheet.setTabColor('#BCAAA4');
}

/** 中身のない確認済だけの行を末尾から削る（見た目のノイズ対策） */
function trimEmptyTrailingRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return;
  var values = sheet.getRange(2, 1, last - 1, HEADER.length).getValues();
  var keep = values.length;
  while (keep > 0) {
    var row = values[keep - 1];
    var hasContent = false;
    for (var c = 0; c < row.length; c++) {
      if (c === COL.confirmed - 1 || c === COL.changed - 1) continue;
      if (row[c] !== '' && row[c] !== null && row[c] !== false) {
        hasContent = true;
        break;
      }
    }
    if (hasContent) break;
    keep--;
  }
  // 余白は残しつつ、表示上はデータ範囲だけ意識。削除は行が多すぎるときのみ
  var trailing = values.length - keep;
  if (trailing > 20) {
    sheet.deleteRows(keep + 2, trailing);
  }
}

// ---------------------------------------------------------------------------
// 同期
// ---------------------------------------------------------------------------

function pullFromMicroCms() {
  assertAdmin_();
  var cfg = getConfigOrThrow_();
  var contents = fetchAllLocations_(cfg);
  var sheet = getPlacesSheet_();
  removeOurProtections_(sheet);
  migrateChangedColumnIfNeeded_(sheet);
  sheet.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);

  var memoById = {};
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existingRows = lastRow - 1;
    var existing = sheet.getRange(2, 1, existingRows, HEADER.length).getValues();
    existing.forEach(function (row) {
      var id = String(row[COL.id - 1] || '').trim();
      var memo = row[COL.memo - 1];
      if (id && memo) memoById[id] = memo;
    });
    sheet.getRange(2, 1, existingRows, HEADER.length).clearContent();
    sheet.getRange(2, COL.confirmed, existingRows, 1).insertCheckboxes();
    sheet.getRange(2, COL.changed, existingRows, 1).insertCheckboxes();
  }

  if (!contents.length) {
    applyProtections_();
    SpreadsheetApp.getUi().alert('microCMS に location がありませんでした。');
    return;
  }

  var rows = contents.map(function (c) {
    return [
      c.id || '',
      false,
      '反映済',
      '',
      false,
      c.locationName || '',
      c.address || '',
      joinList_(c.prefectures),
      joinList_(c.field),
      joinList_(c.genre),
      c.lat != null ? c.lat : '',
      c.lng != null ? c.lng : '',
      c.explanation || '',
      c.explanationLong || '',
      c.note || '',
      c.hp || '',
      c.twitter || '',
      c.instagram || '',
      c.facebook || '',
      memoById[c.id] || '',
    ];
  });

  sheet.getRange(2, 1, rows.length, HEADER.length).setValues(rows);
  sheet.getRange(2, COL.confirmed, rows.length, 1).insertCheckboxes();
  sheet.getRange(2, COL.changed, rows.length, 1).insertCheckboxes();

  var collected = collectOptionsFromContents_(contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureOptionsSheet_(ss, collected.fields, collected.genres);
  applyProtections_();

  SpreadsheetApp.getUi().alert(
    '取り込み完了',
    contents.length + ' 件を取り込みました。保護も再適用済みです。',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function pushConfirmedToMicroCms() {
  assertAdmin_();
  var cfg = getConfigOrThrow_();
  var sheet = getPlacesSheet_();
  removeOurProtections_(sheet);

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    applyProtections_();
    SpreadsheetApp.getUi().alert('データ行がありません。');
    return;
  }

  var dataRows = lastRow - 1;
  var values = sheet.getRange(2, 1, dataRows, HEADER.length).getValues();
  var now = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm:ss');
  var ok = 0;
  var fail = 0;
  var messages = [];
  var pending = [];

  values.forEach(function (row, i) {
    var confirmed = row[COL.confirmed - 1] === true || row[COL.confirmed - 1] === 'TRUE';
    if (!confirmed) return;
    pending.push({ row: row, sheetRow: i + 2 });
  });

  if (!pending.length) {
    applyProtections_();
    SpreadsheetApp.getUi().alert('確認済の行がありません。B列にチェックを入れてから実行してください。');
    return;
  }

  pending.forEach(function (item, idx) {
    var row = item.row;
    var sheetRow = item.sheetRow;
    var id = String(row[COL.id - 1] || '').trim();
    var body = buildLocationBody_(row);

    if (!body.locationName) {
      fail++;
      messages.push('行' + sheetRow + ': 団体名が空です');
      sheet.getRange(sheetRow, COL.status).setValue('エラー');
      return;
    }

    try {
      var action;
      if (id) {
        microCmsRequest_(cfg, 'patch', '/api/v1/location/' + encodeURIComponent(id), body);
        action = '更新';
      } else {
        var result = microCmsRequest_(cfg, 'post', '/api/v1/location', body);
        if (result && result.id) {
          sheet.getRange(sheetRow, COL.id).setValue(result.id);
          id = result.id;
        }
        action = '新規';
      }
      sheet.getRange(sheetRow, COL.status).setValue('反映済');
      sheet.getRange(sheetRow, COL.syncedAt).setValue(now);
      sheet.getRange(sheetRow, COL.confirmed).setValue(false);
      sheet.getRange(sheetRow, COL.changed).setValue(false);
      ok++;
      messages.push('行' + sheetRow + ': ' + action + ' OK' + (id ? ' (' + id + ')' : ''));
    } catch (err) {
      fail++;
      messages.push('行' + sheetRow + ': ' + err.message);
      sheet.getRange(sheetRow, COL.status).setValue('エラー');
    }

    if (idx < pending.length - 1) {
      Utilities.sleep(350);
    }
  });

  applyProtections_();

  var summary = '成功 ' + ok + ' 件 / 失敗 ' + fail + ' 件';
  if (messages.length) summary += '\n\n' + messages.slice(0, 20).join('\n');
  SpreadsheetApp.getUi().alert('反映結果', summary, SpreadsheetApp.getUi().ButtonSet.OK);
}

function buildLocationBody_(row) {
  var body = {
    locationName: String(row[COL.name - 1] || '').trim(),
    address: String(row[COL.address - 1] || '').trim(),
    prefectures: splitList_(row[COL.prefectures - 1]),
    field: splitList_(row[COL.field - 1]),
    genre: splitList_(row[COL.genre - 1]),
  };

  var lat = toNumberOrNull_(row[COL.lat - 1]);
  var lng = toNumberOrNull_(row[COL.lng - 1]);
  if (lat != null) body.lat = lat;
  if (lng != null) body.lng = lng;

  setIfText_(body, 'explanation', row[COL.explanation - 1], true);
  setIfText_(body, 'explanationLong', row[COL.explanationLong - 1], true);
  setIfText_(body, 'note', row[COL.note - 1], true);
  setIfText_(body, 'hp', row[COL.hp - 1], true);
  setIfText_(body, 'twitter', row[COL.twitter - 1], true);
  setIfText_(body, 'instagram', row[COL.instagram - 1], true);
  setIfText_(body, 'facebook', row[COL.facebook - 1], true);

  return body;
}

// ---------------------------------------------------------------------------
// microCMS
// ---------------------------------------------------------------------------

function fetchAllLocations_(cfg) {
  var limit = 100;
  var offset = 0;
  var all = [];
  while (true) {
    var data = microCmsRequest_(cfg, 'get', '/api/v1/location?limit=' + limit + '&offset=' + offset, null);
    var contents = (data && data.contents) || [];
    all = all.concat(contents);
    if (contents.length < limit) break;
    offset += limit;
    if (offset > 5000) break;
  }
  return all;
}

function microCmsRequest_(cfg, method, path, body) {
  var url = 'https://' + cfg.domain + '.microcms.io' + path;
  var options = {
    method: method,
    headers: { 'X-MICROCMS-API-KEY': cfg.apiKey },
    muteHttpExceptions: true,
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  var res = UrlFetchApp.fetch(url, options);
  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('HTTP ' + code + ' ' + text.slice(0, 300));
  }
  if (!text) return {};
  return JSON.parse(text);
}

function getConfigOrThrow_() {
  var props = PropertiesService.getScriptProperties();
  var domain = (props.getProperty('MICROCMS_SERVICE_DOMAIN') || '').trim();
  var apiKey = (props.getProperty('MICROCMS_API_KEY') || '').trim();
  if (!domain || !apiKey) {
    SpreadsheetApp.getUi().alert('先に「設定を開く」でドメインと API キーを保存してください。');
    throw new Error('設定不足');
  }
  return { domain: domain, apiKey: apiKey };
}

// ---------------------------------------------------------------------------
// 管理者・保護
// ---------------------------------------------------------------------------

function assertAdmin_() {
  if (isAdminUser_()) return;
  SpreadsheetApp.getUi().alert(
    '管理者専用です',
    'この操作は管理者だけが実行できます。\nメンバーの方は「はじめての方へ」タブの手順で編集し、管理者に連絡してください。',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
  throw new Error('管理者以外');
}

function isAdminUser_() {
  var email = getCurrentEmail_().toLowerCase();
  var admins = getAdminEmails_();
  if (email && admins.indexOf(email) >= 0) return true;

  try {
    var owner = SpreadsheetApp.getActiveSpreadsheet().getOwner();
    if (owner && email && owner.getEmail().toLowerCase() === email) return true;
  } catch (e) {}

  if (!email) {
    try {
      var sheet = ensureDataSheet_();
      if (!sheet) return true;
      var cell = sheet.getRange(1, COL.id);
      var v = cell.getValue();
      cell.setValue(v);
      return true;
    } catch (e2) {
      return false;
    }
  }
  return false;
}

function getCurrentEmail_() {
  try {
    return Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    return '';
  }
}

function getAdminEmails_() {
  var raw = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '';
  return uniqueSorted_(
    raw
      .split(/[,、\s]+/)
      .filter(Boolean)
      .map(function (s) {
        return s.toLowerCase();
      })
  );
}

function rememberCurrentUserAsAdmin_() {
  var email = getCurrentEmail_();
  if (!email) return;
  var props = PropertiesService.getScriptProperties();
  var list = getAdminEmails_();
  if (list.indexOf(email.toLowerCase()) === -1) {
    list.push(email.toLowerCase());
    props.setProperty('ADMIN_EMAILS', list.join(','));
  }
}

function applyProtections_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var places = ensureDataSheet_();
  if (places) {
    removeOurProtections_(places);
    var lastRow = Math.max(places.getMaxRows(), 2);
    var range = places.getRange(1, 1, lastRow, 4);
    protectRangeForAdmins_(range);
  }

  var opt = ss.getSheetByName(OPTIONS_SHEET_NAME);
  if (opt) {
    removeOurProtections_(opt);
    protectSheetForAdmins_(opt);
  }

  var beginner = ss.getSheetByName(BEGINNER_SHEET_NAME);
  if (beginner) {
    removeOurProtections_(beginner);
    protectSheetForAdmins_(beginner);
  }

  var rules = ss.getSheetByName(RULES_SHEET_NAME);
  if (rules) {
    removeOurProtections_(rules);
    protectSheetForAdmins_(rules);
  }
}

function protectRangeForAdmins_(range) {
  var p = range.protect().setDescription(PROTECTION_DESC);
  p.setWarningOnly(false);
  configureProtectionEditors_(p);
}

function protectSheetForAdmins_(sheet) {
  var p = sheet.protect().setDescription(PROTECTION_DESC);
  p.setWarningOnly(false);
  configureProtectionEditors_(p);
}

function configureProtectionEditors_(protection) {
  var emails = getAdminEmails_();
  var me = getCurrentEmail_();
  if (me) emails = uniqueSorted_(emails.concat([me.toLowerCase()]));

  try {
    var editors = protection.getEditors();
    for (var i = 0; i < editors.length; i++) {
      try {
        protection.removeEditor(editors[i]);
      } catch (e) {}
    }
  } catch (e2) {}

  for (var j = 0; j < emails.length; j++) {
    try {
      protection.addEditor(emails[j]);
    } catch (e3) {}
  }

  try {
    if (protection.canDomainEdit()) protection.setDomainEdit(false);
  } catch (e4) {}
}

function removeOurProtections_(sheet) {
  if (!sheet) return;
  try {
    var sheetPs = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    for (var i = 0; i < sheetPs.length; i++) {
      if (sheetPs[i].getDescription() === PROTECTION_DESC && sheetPs[i].canEdit()) {
        sheetPs[i].remove();
      }
    }
  } catch (e) {}
  try {
    var rangePs = sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE);
    for (var j = 0; j < rangePs.length; j++) {
      if (rangePs[j].getDescription() === PROTECTION_DESC && rangePs[j].canEdit()) {
        rangePs[j].remove();
      }
    }
  } catch (e2) {}
}

// ---------------------------------------------------------------------------
// ヘルパー
// ---------------------------------------------------------------------------

/** 旧名「居場所」があれば「福祉」にリネームして返す */
function ensureDataSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (sheet) return sheet;
  var legacy = ss.getSheetByName(SHEET_NAME_LEGACY);
  if (legacy) {
    legacy.setName(SHEET_NAME);
    return legacy;
  }
  return null;
}

function isDataSheetName_(name) {
  return name === SHEET_NAME || name === SHEET_NAME_LEGACY;
}

function getPlacesSheet_() {
  var sheet = ensureDataSheet_();
  if (!sheet) {
    SpreadsheetApp.getUi().alert(
      '「' + SHEET_NAME + '」シートがありません。「シートを整える」を先に実行してください。'
    );
    throw new Error('シートなし');
  }
  return sheet;
}

function readOptions_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(OPTIONS_SHEET_NAME);
  if (!sheet) {
    return { fields: DEFAULT_FIELDS.slice(), genres: DEFAULT_GENRES.slice() };
  }
  return readOptionsFromSheet_(sheet);
}

function readOptionsFromSheet_(sheet) {
  var fields = [];
  var genres = [];
  if (sheet.getLastRow() >= 2) {
    var n = sheet.getLastRow() - 1;
    var existing = sheet.getRange(2, 1, n, 3).getValues();
    existing.forEach(function (row) {
      if (row[1]) fields.push(String(row[1]).trim());
      if (row[2]) genres.push(String(row[2]).trim());
    });
  }
  return {
    fields: uniqueSorted_(DEFAULT_FIELDS.concat(fields)),
    genres: uniqueSorted_(DEFAULT_GENRES.concat(genres)),
  };
}

function collectOptionsFromContents_(contents) {
  var fields = [];
  var genres = [];
  (contents || []).forEach(function (c) {
    (c.field || []).forEach(function (v) {
      fields.push(String(v).trim());
    });
    (c.genre || []).forEach(function (v) {
      genres.push(String(v).trim());
    });
  });
  return { fields: uniqueSorted_(fields), genres: uniqueSorted_(genres) };
}

function uniqueSorted_(arr) {
  var seen = {};
  var out = [];
  (arr || []).forEach(function (v) {
    var s = String(v || '').trim();
    if (!s || seen[s]) return;
    seen[s] = true;
    out.push(s);
  });
  out.sort(function (a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return out;
}

function joinList_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Array]') {
    return v
      .map(function (x) {
        return String(x).trim();
      })
      .filter(Boolean)
      .join(', ');
  }
  return String(v);
}

function splitList_(v) {
  if (v == null || v === '') return [];
  return String(v)
    .split(/[,、]/)
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

function toNumberOrNull_(v) {
  if (v === '' || v == null) return null;
  var n = Number(v);
  return isNaN(n) ? null : n;
}

function setIfText_(obj, key, v, allowEmpty) {
  var s = v == null ? '' : String(v).trim();
  if (s || allowEmpty) obj[key] = s;
}
