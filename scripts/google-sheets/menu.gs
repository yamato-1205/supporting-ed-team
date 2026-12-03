/**
 * さぽちむのスプレッドシート共通メニュー。
 * onOpen はプロジェクトに1つだけなので、ここだけに置く。
 *
 * - location-sync.gs … 「福祉」マップ
 * - sns-posts.gs … SNS掲載（別タブ）
 */

function onOpen() {
  addPlacesMenu_();
  addSnsMenu_();

  // 開いたときは管理列（A〜D）を折りたたみ、変更あり＋団体名を見やすくする
  try {
    var places = ensureDataSheet_();
    if (places) ensureAdminColumnsGroupedAndCollapsed_(places);
  } catch (e) {}
}
