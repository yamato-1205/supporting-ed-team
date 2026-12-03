/**
 * さぽちむ HP：トップの X / Instagram 埋め込み投稿
 *
 * 福祉マップと同じスプレッドシートの「SNS掲載」タブ。
 * ファイル名は sns-posts。このファイルを既存 Apps Script に追加する。
 * 既存の onOpen の末尾に addSnsMenu_(); を1行足す（onOpen は置き換えない）。
 *
 * 反映は featured-posts.json を main に保存する。それがサイトの直近URL。
 * シートが読めないビルドは、このファイルに残っているURLを使う。
 * 空欄や投稿以外のURLは無視し、直近のままにする。
 */

function addSnsMenu_() {
  SpreadsheetApp.getUi()
    .createMenu('SNS掲載')
    .addItem('サイトに反映', 'pushSnsPostsToSite')
    .addSeparator()
    .addSubMenu(
      SpreadsheetApp.getUi()
        .createMenu('準備')
        .addItem('シートを整える', 'setupSnsSheet')
        .addItem('設定（GitHubトークン）', 'openSnsSettings')
    )
    .addToUi();
}

var SNS_SHEET_NAME = 'SNS掲載';
var SNS_MARKER = 'sapochimu-sns-posts';
var SNS_REPO = 'yamato-1205/supporting-ed-team';
var SNS_JSON_PATH = 'src/data/featured-posts.json';
var SNS_BRANCH = 'main';
var SNS_TOKEN_KEY = 'SNS_GITHUB_TOKEN';

var SNS_ROW = {
  marker: 1,
  help: 2,
  x: 4,
  instagram: 5,
  savedX: 7,
  savedInstagram: 8,
  savedAt: 9,
  result: 10,
};

var SNS_SEED = {
  x: 'https://x.com/sapochimu/status/2065288911526740400',
  instagram: 'https://www.instagram.com/p/DW0jLfegRoj/',
};

function openSnsSettings() {
  assertSnsAdmin_();
  var props = PropertiesService.getScriptProperties();
  var ui = SpreadsheetApp.getUi();
  var current = props.getProperty(SNS_TOKEN_KEY) ? '設定済み' : '未設定';
  var res = ui.prompt(
    '設定: GitHubトークン',
    'さぽちむHP（' + SNS_REPO + '）の Contents を更新できるトークンです。\n' +
      '現在: ' +
      current +
      '\n空欄なら変更しません。',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return;
  var token = (res.getResponseText() || '').trim();
  if (!token) return;
  props.setProperty(SNS_TOKEN_KEY, token);
  ui.alert('保存しました', 'GitHubトークンを保存しました。シートには書いていません。', ui.ButtonSet.OK);
}

function pushSnsPostsToSite() {
  var ui = SpreadsheetApp.getUi();
  var token = PropertiesService.getScriptProperties().getProperty(SNS_TOKEN_KEY) || '';
  if (!token) {
    ui.alert(
      'GitHubトークンが未設定です',
      '準備 → 設定（GitHubトークン）を先に実行してください。\n' +
        'トークンがないと、直近のURLをサイト側に残せません。\n' +
        '対象リポジトリ: ' +
        SNS_REPO,
      ui.ButtonSet.OK
    );
    return;
  }

  var sheet;
  try {
    sheet = ensureSnsSheet_();
  } catch (error) {
    ui.alert('SNS掲載タブがありません', String(error.message || error), ui.ButtonSet.OK);
    return;
  }

  sheet.getRange(SNS_ROW.result, 2).setValue('反映中…');
  SpreadsheetApp.flush();

  var previous = previousSnsPosts_(sheet, token);
  var rawX = sheet.getRange(SNS_ROW.x, 2).getDisplayValue();
  var rawIg = sheet.getRange(SNS_ROW.instagram, 2).getDisplayValue();
  var nextX = normalizeSnsX_(rawX);
  var nextIg = normalizeSnsInstagram_(rawIg);
  var notes = [];

  if (String(rawX || '').trim() && !nextX) {
    notes.push('XのURLは投稿リンクではなかったので、直近のままにしました。');
    nextX = previous.x;
  } else if (!nextX) {
    nextX = previous.x;
  }

  if (String(rawIg || '').trim() && !nextIg) {
    notes.push('InstagramのURLは投稿リンクではなかったので、直近のままにしました。');
    nextIg = previous.instagram;
  } else if (!nextIg) {
    nextIg = previous.instagram;
  }

  var changed = nextX !== previous.x || nextIg !== previous.instagram;
  var commitStatus = 'unchanged';

  if (changed) {
    try {
      commitStatus = commitSnsPosts_(token, { x: nextX, instagram: nextIg });
    } catch (error) {
      var fail = 'サイトには反映できませんでした。直近URLは変えていません。\n' + (error.message || error);
      sheet.getRange(SNS_ROW.result, 2).setValue(fail);
      SpreadsheetApp.flush();
      ui.alert('反映できませんでした', fail, ui.ButtonSet.OK);
      return;
    }
  }

  // 成功時は黄色・直近を「採用したURL」に必ず揃える（正規化やフォールバック後）
  syncSnsSheetUrls_(sheet, nextX, nextIg);

  var message;
  if (!changed || commitStatus === 'unchanged') {
    message =
      '掲載中のURLと同じです。シートの黄色セルと直近を現在の掲載URLに揃えました。サイトはそのままです。';
  } else {
    message = '反映しました。GitHub に保存済みです。1〜2分でトップの埋め込みが入れ替わります。';
  }
  if (notes.length) message = notes.join('\n') + '\n' + message;
  message += '\n直近X: ' + nextX + '\n直近Instagram: ' + nextIg;

  sheet.getRange(SNS_ROW.result, 2).setValue(message.replace(/\n/g, ' / '));
  SpreadsheetApp.flush();
  ui.alert(changed && commitStatus !== 'unchanged' ? 'サイトに反映しました' : '同期しました', message, ui.ButtonSet.OK);
}

/** 黄色セルと直近行を、採用した正規化URLに揃える */
function syncSnsSheetUrls_(sheet, x, ig) {
  sheet.getRange(SNS_ROW.x, 2).setValue(x);
  sheet.getRange(SNS_ROW.instagram, 2).setValue(ig);
  sheet.getRange(SNS_ROW.savedX, 2).setValue(x);
  sheet.getRange(SNS_ROW.savedInstagram, 2).setValue(ig);
  sheet.getRange(SNS_ROW.savedAt, 2).setValue(
    Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm')
  );
}

/** location-sync の assertAdmin_ が無い単体貼り付けでも動く */
function assertSnsAdmin_() {
  if (typeof assertAdmin_ === 'function') {
    assertAdmin_();
    return;
  }
  var email = Session.getActiveUser().getEmail() || '';
  if (!email) {
    throw new Error('管理者のGoogleアカウントで開き直してください');
  }
}

function setupSnsSheet() {
  assertSnsAdmin_();
  var sheet = ensureSnsSheet_();
  var xCell = sheet.getRange(SNS_ROW.x, 2);
  var igCell = sheet.getRange(SNS_ROW.instagram, 2);
  if (!String(xCell.getDisplayValue() || '').trim()) xCell.setValue(SNS_SEED.x);
  if (!String(igCell.getDisplayValue() || '').trim()) igCell.setValue(SNS_SEED.instagram);

  var savedX = sheet.getRange(SNS_ROW.savedX, 2);
  var savedIg = sheet.getRange(SNS_ROW.savedInstagram, 2);
  if (!normalizeSnsX_(savedX.getDisplayValue())) savedX.setValue(SNS_SEED.x);
  if (!normalizeSnsInstagram_(savedIg.getDisplayValue())) savedIg.setValue(SNS_SEED.instagram);

  sheet.getRange(SNS_ROW.result, 2).setValue('シートを整えました。黄色のセルを編集して「サイトに反映」');
  SpreadsheetApp.getUi().alert(
    'SNS掲載のシートを整えました',
    '黄色のセルに投稿URLを貼り、「SNS掲載」→「サイトに反映」を押してください。\n' +
      'GitHubトークンが未設定なら「準備」→「設定」も先に行います。\n' +
      '対象リポジトリ: ' +
      SNS_REPO,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function ensureSnsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SNS_SHEET_NAME);
  var created = false;
  if (!sheet) {
    var existing = ss.getSheets();
    var lone = existing.length === 1 ? existing[0] : null;
    if (lone && lone.getLastRow() === 0) {
      lone.setName(SNS_SHEET_NAME);
      sheet = lone;
    } else {
      sheet = ss.insertSheet(SNS_SHEET_NAME);
      created = true;
    }
  }

  sheet.getRange(SNS_ROW.marker, 1, 1, 2).setValues([['種別', SNS_MARKER]]);
  sheet.getRange(SNS_ROW.help, 1, 1, 2).setValues([
    ['使い方', '黄色のセルに投稿URLを貼り、メニュー「SNS掲載」→「サイトに反映」'],
  ]);
  sheet.getRange(SNS_ROW.x, 1).setValue('Xの投稿URL');
  sheet.getRange(SNS_ROW.instagram, 1).setValue('Instagramの投稿URL');
  sheet.getRange(SNS_ROW.savedX, 1).setValue('直近のX');
  sheet.getRange(SNS_ROW.savedInstagram, 1).setValue('直近のInstagram');
  sheet.getRange(SNS_ROW.savedAt, 1).setValue('直近の反映日時');
  sheet.getRange(SNS_ROW.result, 1).setValue('結果');
  sheet.getRange(12, 1).setValue('投稿ページで「リンクをコピー」して、黄色のセルに貼る');
  sheet.getRange(13, 1).setValue('空欄や、投稿以外のURLは使わず、直近の投稿のままにする');

  sheet.setColumnWidth(1, 220);
  sheet.setColumnWidth(2, 560);
  sheet.getRange(SNS_ROW.x, 2, 2, 1).setBackground('#fff2cc');
  sheet.getRange(SNS_ROW.savedX, 1, 4, 2).setBackground('#f3f3f3');
  sheet.getRange('A12:A13').setFontColor('#666666');
  sheet.getRange(SNS_ROW.marker, 1, 1, 2).setFontColor('#888888');

  if (created) {
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(ss.getNumSheets());
  }
  return sheet;
}

function previousSnsPosts_(sheet, token) {
  var savedX = normalizeSnsX_(sheet.getRange(SNS_ROW.savedX, 2).getDisplayValue());
  var savedIg = normalizeSnsInstagram_(sheet.getRange(SNS_ROW.savedInstagram, 2).getDisplayValue());
  var remote = fetchRemoteSnsPosts_(token);
  return {
    x: (remote && remote.x) || savedX || SNS_SEED.x,
    instagram: (remote && remote.instagram) || savedIg || SNS_SEED.instagram,
  };
}

function fetchRemoteSnsPosts_(token) {
  try {
    var res = UrlFetchApp.fetch(snsGithubUrl_(), {
      headers: snsGithubHeaders_(token),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) return null;
    var meta = JSON.parse(res.getContentText());
    var data = JSON.parse(decodeSnsGithub_(meta.content));
    return {
      x: normalizeSnsX_(data.x) || '',
      instagram: normalizeSnsInstagram_(data.instagram) || '',
    };
  } catch (error) {
    return null;
  }
}

/** @returns {'updated'|'created'|'unchanged'} */
function commitSnsPosts_(token, posts) {
  var body =
    JSON.stringify(
      {
        x: posts.x,
        instagram: posts.instagram,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ) + '\n';

  var current = UrlFetchApp.fetch(snsGithubUrl_(), {
    headers: snsGithubHeaders_(token),
    muteHttpExceptions: true,
  });
  var code = current.getResponseCode();
  var sha = '';
  if (code === 200) {
    var meta = JSON.parse(current.getContentText());
    sha = meta.sha || '';
    var remote = JSON.parse(decodeSnsGithub_(meta.content));
    var remoteX = normalizeSnsX_(remote.x);
    var remoteIg = normalizeSnsInstagram_(remote.instagram);
    if (remoteX === posts.x && remoteIg === posts.instagram) return 'unchanged';
  } else if (code !== 404) {
    throw new Error(snsGithubError_('確認', current));
  }

  var payload = {
    message: 'SNS掲載の投稿URLを更新',
    content: encodeSnsGithub_(body),
    branch: SNS_BRANCH,
  };
  if (sha) payload.sha = sha;

  var saved = UrlFetchApp.fetch(snsGithubUrl_(), {
    method: 'put',
    contentType: 'application/json',
    headers: snsGithubHeaders_(token),
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  var savedCode = saved.getResponseCode();
  if (savedCode < 200 || savedCode >= 300) {
    throw new Error(snsGithubError_('保存', saved));
  }
  return sha ? 'updated' : 'created';
}

function snsGithubUrl_() {
  return (
    'https://api.github.com/repos/' +
    SNS_REPO +
    '/contents/' +
    SNS_JSON_PATH +
    '?ref=' +
    SNS_BRANCH
  );
}

function snsGithubHeaders_(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'sapochimu-hp',
  };
}

function encodeSnsGithub_(text) {
  return Utilities.base64Encode(text, Utilities.Charset.UTF_8).replace(/\s/g, '');
}

function decodeSnsGithub_(content) {
  var clean = String(content || '').replace(/\s/g, '');
  return Utilities.newBlob(Utilities.base64Decode(clean)).getDataAsString();
}

function snsGithubError_(action, response) {
  var detail = '';
  try {
    var data = JSON.parse(response.getContentText() || '{}');
    detail = data.message || '';
  } catch (error) {
    detail = '';
  }
  return 'GitHubへの' + action + 'に失敗しました（' + response.getResponseCode() + '）' + (detail ? ': ' + detail : '');
}

function normalizeSnsX_(input) {
  var text = String(input || '').trim();
  var matched = text.match(
    /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:i\/status\/(\d+)|([A-Za-z0-9_]+)\/status\/(\d+))/i
  );
  if (!matched) return '';
  if (matched[1]) return 'https://x.com/i/status/' + matched[1];
  return 'https://x.com/' + matched[2] + '/status/' + matched[3];
}

function normalizeSnsInstagram_(input) {
  var text = String(input || '').trim();
  var matched = text.match(
    /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/i
  );
  if (!matched) return '';
  return 'https://www.instagram.com/' + matched[1].toLowerCase() + '/' + matched[2] + '/';
}
