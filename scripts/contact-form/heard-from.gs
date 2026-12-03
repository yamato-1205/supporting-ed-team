/**
 * お問い合わせ GAS に足す関数。このファイル単体を Web アプリにしない。
 * doPost は既存のものを残し、記録行と通知メールの末尾に heardFrom_(e) を1列足す。
 * 既存の項目名とデプロイ URL は変えない。空欄でも列は出す。
 */
function heardFrom_(e) {
  var params = (e && e.parameter) || {};
  return params["なんで知ったか"] || "";
}
