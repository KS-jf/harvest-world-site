// ══════════════════════════════════════════════════════════════════════════
//  i18n.js — v16 英語ローカライズ（日本語をキーにした対訳辞書）
// ══════════════════════════════════════════════════════════════════════════
//  ★index.html より **先に** 読み込むこと（<script src="i18n.js"> が本体 script の上）。
//
//  ■ 使い方は2つだけ
//    ① T('麦')                      … 静的な文字列。辞書に無ければ**原文をそのまま返す**（＝未翻訳でも壊れない）
//    ② tl`作業員あと${n}人で解放`     … 埋め込みつき。バッククォートの前に tl を付けるだけ。
//                                      キー=埋め込み位置を {} にした原文（作業員あと{}人で解放）、値="{0} more workers" 形式。
//
//  ■ 設計の肝＝「絞り込み点に1枚かける」
//    データ表（WORLD_THEMES 16テーマ×27語＝432語 / 実績 / 着せ替え）は個別に T() で包まない。
//    applyWorldTheme や描画の**手前1箇所**で辞書を通すので、データ表は日本語のまま置いておける。
//
//  ■ 未翻訳の扱い
//    辞書に無いキーは原文（日本語）で表示される。英語版に日本語が出るのは"抜け"であって"バグ"ではない。
//    抜けの洗い出しは tools/i18n_scan.js（未訳キーを列挙）で行う。
// ══════════════════════════════════════════════════════════════════════════

var LANG = 'ja';                    // 実行中の言語。setLang() で切り替える
var I18N_LANGS = ['ja', 'en'];

// ── 端末言語の判定（保存された設定が無いときの既定値）─────────────────
//   ★navigator.language は WebView でも端末の言語設定を反映する（Capacitor でも同じ）。
function i18nDetect() {
  try {
    var ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'ja'];
    for (var i = 0; i < ls.length; i++) {
      var l = String(ls[i] || '').toLowerCase();
      if (l.indexOf('ja') === 0) return 'ja';
      if (l.indexOf('en') === 0) return 'en';
    }
    // 日本語でも英語でもない端末は英語を出す（日本語より読める人が多い）
    return 'en';
  } catch (e) { return 'ja'; }
}

// ── ① 静的リテラル ────────────────────────────────────────────────
function T(s) {
  if (LANG === 'ja' || s == null) return s;
  var d = I18N[LANG];
  if (d) { var v = d[s]; if (v !== undefined) return v; }
  // ★UI辞書も引く。T() は**完全一致**なので、部分一致で誤爆する i18nText と違って
  //   どちらの辞書を引いても安全。textContent に直接入れる文言（モーダル見出しなど）は
  //   iconize を通らないので T() で包むが、その語は UI辞書側にあることが多い。
  var u = I18N_UI[LANG];
  if (u) { var w = u[s]; if (w !== undefined) return w; }
  return s;
}

// ── ② 埋め込みつき（タグ付きテンプレートリテラル）──────────────────
function tl(strings, ...vals) {
  var raw = strings.raw !== undefined ? strings.raw : strings;
  var join = function () {
    var out = '';
    for (var i = 0; i < raw.length; i++) { out += raw[i]; if (i < vals.length) out += (vals[i] != null ? vals[i] : ''); }
    return out;
  };
  if (LANG === 'ja') return join();
  var d = I18N_TL[LANG];
  if (!d) return join();
  var pat = d[raw.join('{}')];
  if (pat == null) return join();
  return pat.replace(/\{(\d+)\}/g, function (_, i) { var v = vals[+i]; return v != null ? v : ''; });
}

// ── ③ HTML断片の一括置換（UIの出口 iconize() から呼ぶ）──────────────
//   ★狙い= UI・モーダルの文字列は374個あり、1つずつ T() で包むと漏れる／差分が膨らむ。
//     **組み立て終わった HTML の出口**で、UI辞書にある文をまとめて置換する。
//   ★キーはすべて日本語なので、タグや属性(<div class="...">)にはマッチしない。
//   ★長いキーから順に並べた1本の正規表現にするので、長い文が短い文より先に当たる（最長一致）。
//
//   🚨**辞書を I18N（データ表）と I18N_UI（UIの文）で必ず分けること**。
//     一緒にすると部分一致で誤爆する。実測した例:「バランス調整」の中の「バラ」に
//     Rose が当たって「**Roseンス調整**」になった。作物名のような短い語は
//     applyWorldTheme / localizeTables が T() 経由で既に訳しているので、ここで引く必要はない。
var _i18nRe = null;
function i18nText(s) {
  if (LANG === 'ja' || s == null) return s;
  var d = I18N_UI[LANG]; if (!d) return s;
  if (_i18nRe === null) {
    var ks = Object.keys(d).sort(function (a, b) { return b.length - a.length; });
    if (!ks.length) { _i18nRe = false; return s; }
    _i18nRe = new RegExp(ks.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'g');
  }
  if (_i18nRe === false) return s;
  var out = String(s).replace(_i18nRe, function (m) { var v = d[m]; return v !== undefined ? v : m; });
  if (I18N_MISS) i18nMissCollect(out);
  return out;
}

// ── 未訳の洗い出し（tools/i18n_scan.js から使う）──────────────────────
//   ★ソースを正規表現で舐めるより確実。**置換したあとに残った日本語**＝実際に画面へ出る未訳だけが集まる。
//     文字列リテラルの境界判定やコメント除去で悩まなくて済む。
var I18N_MISS = null;   // 収集モードのときだけ配列にする（i18nScanStart() で開始）
function i18nScanStart() { I18N_MISS = []; return true; }
function i18nMissCollect(html) {
  String(html).replace(/<[^>]*>/g, '').split('').forEach(function (seg) {
    seg = seg.replace(/\s+/g, ' ').trim();
    if (seg && /[぀-ヿ一-龯]/.test(seg) && I18N_MISS.indexOf(seg) < 0) I18N_MISS.push(seg);
  });
}

// ── 語順が言語で変わるもの ──────────────────────────────────────
//   ★「作物名＋畑」は日本語だと後置、英語だと " Field" を後置(語順は同じだが空白が要る)。
//     こういう連結は必ず関数に逃がす。index.html 側に散らすと英語化のたびに探し直しになる。
function fieldNameOf(cropName){ return LANG==='en' ? (cropName+' Field') : (cropName+'畑'); }

// ── 静的HTMLのラベル差し替え ──────────────────────────────────────
//   ★index.html に直書きしてある文言は iconize() を通らないので、起動時と言語切替時に入れ替える。
//     対象は**プレイヤーに見えるものだけ**（デバッグパネルは本番ビルドで不可視なので日本語のまま）。
function localizeStaticDom() {
  var set = function (sel, ja, html) {
    var e = document.querySelector(sel); if (!e) return;
    if (html) e.innerHTML = T(ja); else e.textContent = T(ja);
  };
  set('#modal-close', '✕ 閉じる');
  set('#start-title', '大農場ワールド');
  set('#start-tap', 'タップしてスタート');
  set('#ad-banner', '広告');
  set('.rn-title', '縦向きでプレイしてください');
  set('.rn-sub', 'この農場は縦画面専用です。<br>スマホを縦にしてください。', true);
  var c = document.querySelector('.res-line .hud-name'); if (c) c.textContent = T('コイン');
  // ★HUD は buildHud() が**即時実行**で initLang より先に走るので、ここで入れ替える
  var bk = document.querySelector('#h-basket-line .hud-name'); if (bk) bk.textContent = T('かご');
  set('#prox-reopen', '建物メニューを開く');
}

// ── 言語の切替（設定タブ / 起動時）────────────────────────────────
//   ★切り替えたら「日本語で焼いたもの」を作り直す必要がある:
//     applyWorldTheme（KIND/CROP_DEFS/BLDG_DEFS/畑名/HUD）・アイコンキャッシュ・開いているモーダル。
function setLang(l) {
  if (I18N_LANGS.indexOf(l) < 0) l = 'ja';
  if (LANG === l) return;
  LANG = l;
  try { document.body.classList.toggle('lang-en', l === 'en'); } catch (e) {}
  try { if (typeof gs !== 'undefined' && gs && gs.settings) gs.settings.lang = l; } catch (e) {}
  _i18nRe = null;                                    // 辞書を引く正規表現を作り直す
  try { if (typeof localizeTables === 'function') localizeTables(); } catch (e) {}   // 実績/着せ替え/デコ/課金/ミッションの表示名を入れ替える
  try { if (typeof _signSpr !== 'undefined') _signSpr = {}; } catch (e) {}   // 看板は文字を焼き込んでいる
  try { if (typeof _icURL !== 'undefined') { for (var k in _icURL) delete _icURL[k]; } } catch (e) {}
  try { if (typeof applyWorldTheme === 'function') applyWorldTheme(); } catch (e) {}
  try { if (typeof renderUIIcons === 'function') renderUIIcons(); } catch (e) {}
  try { if (typeof updateHUD === 'function') updateHUD(); } catch (e) {}
  try { localizeStaticDom(); } catch (e) {}
  try { if (typeof save === 'function') save(); } catch (e) {}
}

// ══════════════════════════════════════════════════════════════════════════
//  対訳辞書
//   ★キーは日本語の原文そのまま。値が空文字なら「意図的に空」（原文を出さない）。
//   ★ここに無い語は原文のまま表示される。
// ══════════════════════════════════════════════════════════════════════════
var I18N    = { ja: {}, en: {} };   // T() 用＝データ表の語（作物/建物/実績/着せ替え…）
var I18N_UI = { ja: {}, en: {} };   // i18nText() 用＝UI の文・ラベル。★短い語を入れると部分一致で誤爆する
var I18N_TL = { ja: {}, en: {} };   // tl`` 用＝埋め込みつきの文

// ── ワールド16種のテーマ名 ─────────────────────────────────────────
Object.assign(I18N.en, {
  '主食畑': 'Staple Field', 'フルーツ果樹園': 'Fruit Orchard', 'トロピカル農園': 'Tropical Farm', '和の畑': 'Japanese Field',
  '森の恵み': 'Forest Bounty', 'スイーツ農園': 'Sweets Farm', '砂漠のオアシス': 'Desert Oasis', '雪国の畑': 'Snowy Field',
  'みんなの菜園': 'Home Garden', '真夏の果物畑': 'Summer Orchard', 'スパイス農園': 'Spice Farm', 'お花畑': 'Flower Field',
  'ハーブ庭園': 'Herb Garden', 'きのこ農園': 'Mushroom Farm', '秋の実り': 'Autumn Harvest', '柑橘の丘': 'Citrus Hill',
});

// ── 作物・加工品（全16ワールド × 12品）────────────────────────────
//   ★同じ語が複数ワールドに出る（砂糖 / ジャム工房 など）ときは1エントリで両方に効く。
Object.assign(I18N.en, {
  // W1 主食畑
  'コイン': 'Coin',
  '麦': 'Wheat', '小麦粉': 'Flour', 'パン': 'Bread',
  '人参': 'Carrot', 'カット人参': 'Cut Carrot', '人参ジュース': 'Carrot Juice',
  'とうもろこし': 'Corn', 'コーン粉': 'Cornmeal', 'ポップコーン': 'Popcorn',
  'かぼちゃ': 'Pumpkin', 'カットかぼちゃ': 'Cut Pumpkin', 'かぼちゃパイ': 'Pumpkin Pie',
  // W2 フルーツ果樹園
  'いちご': 'Strawberry', 'いちごピューレ': 'Strawberry Purée', 'いちごジャム': 'Strawberry Jam',
  'ぶどう': 'Grapes', 'ぶどう果汁': 'Grape Must', 'ぶどうジュース': 'Grape Juice',
  'りんご': 'Apple', 'カットりんご': 'Apple Slices', 'アップルパイ': 'Apple Pie',
  'オレンジ': 'Orange', 'オレンジ果汁': 'Orange Pulp', 'マーマレード': 'Marmalade',
  // W3 トロピカル農園
  'バナナ': 'Banana', 'バナナピューレ': 'Banana Purée', 'バナナケーキ': 'Banana Cake',
  'パイナップル': 'Pineapple', 'パイン果汁': 'Pineapple Pulp', 'パインジュース': 'Pineapple Juice',
  'ココナッツ': 'Coconut', 'ココナッツ削り': 'Coconut Flakes', 'ココナッツパイ': 'Coconut Pie',
  'マンゴー': 'Mango', 'マンゴー果汁': 'Mango Pulp', 'マンゴープリン': 'Mango Pudding',
  // W4 和の畑
  '米': 'Rice', 'ごはん': 'Cooked Rice', 'おにぎり': 'Rice Ball',
  '大豆': 'Soybeans', '豆乳': 'Soy Milk', '豆腐': 'Tofu',
  'そば': 'Buckwheat', 'そば粉': 'Buckwheat Flour', 'ざるそば': 'Soba Noodles',
  '茶葉': 'Tea Leaves', '抹茶': 'Matcha', '抹茶ラテ': 'Matcha Latte',
  // W5 森の恵み
  'しいたけ': 'Shiitake', 'スライスしいたけ': 'Sliced Shiitake', 'きのこスープ': 'Mushroom Soup',
  '栗': 'Chestnut', 'むき栗': 'Peeled Chestnut', 'モンブラン': 'Mont Blanc',
  'くるみ': 'Walnut', 'むきくるみ': 'Walnut Kernels', 'くるみパン': 'Walnut Bread',
  '蜂の巣': 'Honeycomb', 'はちみつ': 'Honey', 'ハニートースト': 'Honey Toast',
  // W6 スイーツ農園
  'カカオ': 'Cacao', 'カカオマス': 'Cacao Mass', 'チョコレート': 'Chocolate',
  'さとうきび': 'Sugarcane', '砂糖': 'Sugar', 'キャンディ': 'Candy',
  'バニラ': 'Vanilla', 'バニラビーンズ': 'Vanilla Beans', 'バニラアイス': 'Vanilla Ice Cream',
  'ピーナッツ': 'Peanuts', 'むきピーナッツ': 'Peanut Kernels', 'ピーナッツバター': 'Peanut Butter',
  // W7 砂漠のオアシス
  'デーツ': 'Dates', '種ぬきデーツ': 'Pitted Dates', 'デーツシロップ': 'Date Syrup',
  'コーヒーの実': 'Coffee Cherries', '焙煎豆': 'Roasted Beans', 'コーヒー': 'Coffee',
  'オリーブ': 'Olives', 'つぶしオリーブ': 'Crushed Olives', 'オリーブ油': 'Olive Oil',
  'サボテンの実': 'Cactus Fruit', 'カット果肉': 'Cut Flesh', 'サボテンジュース': 'Cactus Juice',
  // W8 雪国の畑
  'じゃがいも': 'Potato', 'カットいも': 'Cut Potato', 'フライドポテト': 'Fries',
  'てんさい': 'Sugar Beet', 'てんさい汁': 'Beet Juice',
  'ライ麦': 'Rye', 'ライ麦粉': 'Rye Flour', 'ライ麦パン': 'Rye Bread',
  'クランベリー': 'Cranberry', 'ベリー果汁': 'Berry Juice', 'ベリージャム': 'Berry Jam',
  // W9 みんなの菜園
  'トマト': 'Tomato', 'トマトソース': 'Tomato Sauce', 'ケチャップ': 'Ketchup',
  'なす': 'Eggplant', '塩もみなす': 'Salted Eggplant', 'なす漬け': 'Pickled Eggplant',
  'キャベツ': 'Cabbage', 'せん切り': 'Shredded Cabbage', 'コールスロー': 'Coleslaw',
  'きゅうり': 'Cucumber', '輪切りきゅうり': 'Cucumber Slices', 'ピクルス': 'Pickles',
  // W10 真夏の果物畑
  'すいか': 'Watermelon', 'カットすいか': 'Cut Watermelon', 'すいかバー': 'Melon Bar',
  'メロン': 'Melon', 'メロン果肉': 'Melon Flesh', 'メロンソーダ': 'Melon Soda',
  'もも': 'Peach', 'ももシロップ': 'Peach Syrup', 'ももパフェ': 'Peach Parfait',
  'さくらんぼ': 'Cherries', '瓶詰チェリー': 'Jarred Cherries', 'チェリーパイ': 'Cherry Pie',
  // W11 スパイス農園
  '唐辛子': 'Chili', '一味唐辛子': 'Chili Powder', 'ラー油': 'Chili Oil',
  'しょうが': 'Ginger', 'おろししょうが': 'Grated Ginger', 'ジンジャーエール': 'Ginger Ale',
  'こしょう': 'Peppercorns', '黒こしょう': 'Black Pepper', 'ペッパーソース': 'Pepper Sauce',
  'にんにく': 'Garlic', '刻みにんにく': 'Minced Garlic', 'ガーリックオイル': 'Garlic Oil',
  // W12 お花畑
  'ひまわり': 'Sunflower', 'ひまわりの種': 'Sunflower Seeds', 'ひまわり油': 'Sunflower Oil',
  'ラベンダー': 'Lavender', '乾燥ラベンダー': 'Dried Lavender', 'ラベンダー精油': 'Lavender Oil',
  'バラ': 'Rose', 'バラの花びら': 'Rose Petals', 'ローズウォーター': 'Rose Water',
  'チューリップ': 'Tulip', 'チューリップの束': 'Tulip Bunch', '花束': 'Bouquet',
  // W13 ハーブ庭園
  'バジル': 'Basil', '刻みバジル': 'Chopped Basil', 'バジルソース': 'Basil Sauce',
  'ミント': 'Mint', '乾燥ミント': 'Dried Mint', 'ミントティー': 'Mint Tea',
  'ローズマリー': 'Rosemary', 'ローズマリー枝': 'Rosemary Sprigs', 'ローズマリー油': 'Rosemary Oil',
  'カモミール': 'Chamomile', '乾燥カモミール': 'Dried Chamomile', 'カモミールティー': 'Chamomile Tea',
  // W14 きのこ農園
  'マッシュルーム': 'Mushroom', 'スライスマッシュ': 'Sliced Mushroom', 'きのこグラタン': 'Mushroom Gratin',
  'まいたけ': 'Maitake', '裂きまいたけ': 'Torn Maitake', 'まいたけ天ぷら': 'Maitake Tempura',
  'エリンギ': 'King Oyster', '輪切りエリンギ': 'Sliced King Oyster', 'エリンギバター': 'Buttered King Oyster',
  'トリュフ': 'Truffle', '削りトリュフ': 'Shaved Truffle', 'トリュフ塩': 'Truffle Salt',
  // W15 秋の実り
  '柿': 'Persimmon', 'むき柿': 'Peeled Persimmon', '干し柿': 'Dried Persimmon',
  'いちじく': 'Fig', '半割りいちじく': 'Halved Fig', 'いちじくのコンポート': 'Fig Compote',
  'ざくろ': 'Pomegranate', 'ざくろの粒': 'Pomegranate Seeds', 'ざくろ酢': 'Pomegranate Vinegar',
  '洋梨': 'Pear', '洋梨のスライス': 'Pear Slices', '洋梨ゼリー': 'Pear Jelly',
  // W16 柑橘の丘
  'レモン': 'Lemon', '輪切りレモン': 'Lemon Slices', 'レモネード': 'Lemonade',
  'ライム': 'Lime', 'ライム果汁': 'Lime Juice', 'ライムソーダ': 'Lime Soda',
  'ゆず': 'Yuzu', 'ゆずの皮': 'Yuzu Peel', 'ゆず茶': 'Yuzu Tea',
  'みかん': 'Mandarin', 'むきみかん': 'Peeled Mandarin', 'みかんゼリー': 'Mandarin Jelly',
});

// ── 建物名（看板・メニュー見出し）────────────────────────────────
//   ★日本語は看板に収まる6文字が上限。英語は長さがまちまちなので **看板側で自動縮小** する。
Object.assign(I18N.en, {
  // 共通施設
  '朝市': 'Market', '納屋': 'Barn', '採用所': 'Hiring', 'おやつ市場': 'Snack Market',
  // W1
  '製粉所': 'Flour Mill', 'パン屋': 'Bakery', 'カット所': 'Cutter', '搾汁所': 'Juicer',
  'ポップ所': 'Popper', '粉砕所': 'Grinder', 'パイ屋': 'Pie Shop', '裁断所': 'Chopper',
  // W2
  'つぶし場': 'Masher', 'ジャム工房': 'Jam Works', 'ぶどう搾り': 'Grape Press', 'ジュース工房': 'Juice Works',
  'りんごカット': 'Apple Cutter', 'パイ工房': 'Pie Works', 'オレンジ搾り': 'Orange Press',
  '果実市': 'Fruit Market', 'スイーツ市': 'Sweets Market',
  // W3
  'バナナ潰し': 'Banana Masher', 'ケーキ工房': 'Cake Works', 'パイン搾り': 'Pine Press',
  'ヤシ削り場': 'Coco Grater', 'マンゴー搾り': 'Mango Press', 'プリン工房': 'Pudding Works',
  'トロピカル市': 'Tropic Market',
  // W4
  '精米所': 'Rice Mill', 'おにぎり屋': 'Rice Ball Shop', '豆乳しぼり': 'Soy Press', '豆腐工房': 'Tofu Works',
  'そば挽き': 'Soba Mill', 'そば打ち': 'Noodle Shop', '茶もみ場': 'Tea Roller', '抹茶工房': 'Matcha Works',
  '青空市': 'Open Market', '甘味処': 'Sweet Shop',
  // W5
  'スライス場': 'Slicer', 'スープ工房': 'Soup Works', '栗むき場': 'Nut Peeler', 'モンブラン店': 'Mont Blanc Shop',
  'くるみ割り場': 'Nutcracker', 'くるみパン店': 'Walnut Bakery', '採蜜場': 'Apiary', 'トースト工房': 'Toast Works',
  '森の市': 'Forest Market', '甘味市': 'Treat Market',
  // W6
  'カカオ焙煎': 'Cacao Roaster', 'チョコ工房': 'Choco Works', '製糖所': 'Sugar Mill', '飴工房': 'Candy Works',
  'バニラ乾燥': 'Vanilla Dryer', 'アイス工房': 'Ice Works', '殻むき場': 'Sheller', 'バター工房': 'Butter Works',
  'お菓子市': 'Candy Market', 'デザート市': 'Dessert Market',
  // W7
  '種ぬき場': 'Pitter', 'シロップ工房': 'Syrup Works', '焙煎所': 'Roastery', 'カフェ': 'Café',
  '搾油場': 'Oil Press', 'オイル工房': 'Oil Works', '皮むき場': 'Peeler', 'ジュース店': 'Juice Shop',
  'オアシス市': 'Oasis Market', '砂漠の市': 'Desert Market',
  // W8
  'カット場': 'Cutting Room', 'フライ工房': 'Fry Works', '搾り場': 'Press', 'パン工房': 'Bread Works',
  '搾汁場': 'Juice Press', '雪国市': 'Snow Market', '甘味の市': 'Sweet Market',
  // W9
  '煮込み場': 'Simmer Pot', 'ケチャップ店': 'Ketchup Shop', '塩もみ場': 'Salting Room', '漬物蔵': 'Pickle Cellar',
  'せん切り場': 'Shredder', 'サラダ店': 'Salad Shop', '輪切り場': 'Round Slicer', 'ピクルス店': 'Pickle Shop',
  'やさい市': 'Veggie Market', 'デリの市': 'Deli Market',
  // W10
  '切り分け場': 'Cutter', 'アイス屋': 'Ice Shop', 'くりぬき場': 'Scooper', 'ソーダ店': 'Soda Shop',
  'シロップ場': 'Syrup Pot', 'パフェ店': 'Parfait Shop', '瓶詰め場': 'Bottler',
  'くだもの市': 'Fruit Market', 'パーラー': 'Parlor',
  // W11
  '乾燥小屋': 'Drying Hut', 'ラー油店': 'Chili Oil Shop', 'おろし場': 'Grater', '粒挽き場': 'Pepper Mill',
  'ソース店': 'Sauce Shop', 'スパイス市': 'Spice Market', '香りの市': 'Aroma Market',
  // W12
  '種取り場': 'Seed Room', '搾油所': 'Oil Mill', '乾燥棚': 'Drying Rack', '蒸留所': 'Distillery',
  '花びら場': 'Petal Room', '香水店': 'Perfumery', '花切り場': 'Flower Cutter', '花束店': 'Florist',
  'フラワー市': 'Flower Market', '香りの店': 'Aroma Shop',
  // W13
  '刻み場': 'Chopping Room', 'お茶店': 'Tea Shop', '枝分け場': 'Sprig Room', 'オイル店': 'Oil Shop',
  '花摘み場': 'Flower Picker', 'ティー店': 'Tea House', 'ハーブ市': 'Herb Market', '癒しの店': 'Calm Shop',
  // W14
  '薄切り場': 'Thin Slicer', 'グラタン店': 'Gratin Shop', '裂き場': 'Tearing Room', '天ぷら店': 'Tempura Shop',
  'バター店': 'Butter Shop', '削り場': 'Shaver', 'トリュフ店': 'Truffle Shop',
  'きのこ市': 'Mushroom Market', 'うま味店': 'Umami Shop',
  // W15
  '皮むき所': 'Peeling Room', '干し場': 'Drying Yard', '半割り所': 'Halver', '煮込み所': 'Simmer Room',
  '粒とり所': 'Seeder', '醸造所': 'Brewery', '薄切り所': 'Thin Slicer', 'ゼリー房': 'Jelly Room',
  '実り市': 'Harvest Market', '秋の店': 'Autumn Shop',
  // W16
  '輪切り所': 'Round Slicer', 'レモン店': 'Lemon Shop', 'ライム搾り': 'Lime Press', '炭酸工房': 'Soda Works',
  '皮そぎ場': 'Peel Room', 'ゆず茶店': 'Yuzu Tea Shop', '房分け場': 'Segmenter', 'ゼリー店': 'Jelly Shop',
  '柑橘市': 'Citrus Market', '果汁の店': 'Juice Stand',
});

// ── 実績の説明（ユニーク43個。★同じ文面が16ワールドで使い回されている）──────
Object.assign(I18N.en, {
  '作物を初めて収穫する': 'Harvest your first crop',
  '果実を初めて収穫する': 'Harvest your first fruit',
  '加工品を売ってコインを得る': 'Sell a product for coins',
  '作物を売ってコインを得る': 'Sell a crop for coins',
  '果実加工品を売ってコインを得る': 'Sell a fruit product for coins',
  '強化を1回購入する': 'Buy one upgrade',
  '強化を合計10回購入する': 'Buy 10 upgrades in total',
  '作業員を1人雇う': 'Hire your first worker',
  '作業員を合計10人雇う': 'Hire 10 workers in total',
  '作業員を合計20人雇う': 'Hire 20 workers in total',
  '累計500個 収穫する': 'Harvest 500 in total',
  '累計10,000個 収穫する': 'Harvest 10,000 in total',
  '累計1万コインを稼ぐ': 'Earn 10,000 coins in total',
  '累計100万コインを稼ぐ': 'Earn 1,000,000 coins in total',
  '累計1億コインを稼ぐ': 'Earn 100 million coins in total',
  '累計500億コインを稼ぐ': 'Earn 50 billion coins in total',
  '2つ目の畑を解放する': 'Unlock your 2nd field',
  '3つ目の畑を解放する': 'Unlock your 3rd field',
  '4つ目の畑を解放する': 'Unlock your 4th field',
  'すべての畑を解放する': 'Unlock every field',
  '2つ目の果樹園を解放する': 'Unlock your 2nd orchard',
  '3つ目の果樹園を解放する': 'Unlock your 3rd orchard',
  '4つ目の果樹園を解放する': 'Unlock your 4th orchard',
  'すべての果樹園を解放する': 'Unlock every orchard',
  '人参畑を解放する': 'Unlock the Carrot Field',
  'とうもろこし畑を解放する': 'Unlock the Corn Field',
  'かぼちゃ畑を解放する': 'Unlock the Pumpkin Field',
  'パンを10個作る': 'Make 10 Bread',
  'いちごジャムを10個作る': 'Make 10 Strawberry Jam',
  'バナナケーキを10個作る': 'Make 10 Banana Cake',
  'おにぎりを10個作る': 'Make 10 Rice Balls',
  'きのこスープを10個作る': 'Make 10 Mushroom Soup',
  'チョコレートを10個作る': 'Make 10 Chocolate',
  'デーツシロップを10個作る': 'Make 10 Date Syrup',
  'フライドポテトを10個作る': 'Make 10 Fries',
  'ケチャップを10個作る': 'Make 10 Ketchup',
  'すいかバーを10個作る': 'Make 10 Melon Bars',
  'ラー油を10個作る': 'Make 10 Chili Oil',
  'ひまわり油を10個作る': 'Make 10 Sunflower Oil',
  'バジルソースを10個作る': 'Make 10 Basil Sauce',
  'きのこグラタンを10個作る': 'Make 10 Mushroom Gratin',
  '干し柿を10個作る': 'Make 10 Dried Persimmon',
  'レモネードを10個作る': 'Make 10 Lemonade',
});

// ── 実績の名前（16ワールド × 14〜19個）────────────────────────────
Object.assign(I18N.en, {
  // W1 主食畑
  'はじめの一刈り': 'First Swing', '初めての売上': 'First Sale', '設備投資': 'First Upgrade', 'パン職人': 'Baker',
  '畑を広げて': 'Expanding', '収穫の達人': 'Harvest Expert', '順調な経営': 'Steady Business', '強化マニア': 'Upgrade Fan',
  'はじめての雇用': 'First Hire', '人参農家': 'Carrot Farmer', '大農場主': 'Big Farmer', 'とうもろこし畑': 'Corn Field',
  'チーム農場': 'Team Farm', '豊穣': 'Abundance', 'かぼちゃ畑': 'Pumpkin Field', '全畑開拓': 'All Fields Open',
  '大農園': 'Great Estate', '億万長者': 'Millionaire', '大富豪': 'Tycoon',
  // W2 フルーツ果樹園
  '果実の摘みはじめ': 'First Picking', '初めての果実売上': 'First Fruit Sale', 'ジャムづくり': 'Jam Maker',
  '果樹園の達人': 'Orchard Expert', 'ぶどう園': 'Vineyard', '果樹園の経営': 'Orchard Business', 'りんご園': 'Apple Grove',
  'フルーツチーム': 'Fruit Team', 'オレンジ園': 'Orange Grove', '大豊穣の果樹園': 'Orchard Master',
  '果樹園を全開拓': 'Orchard Fully Open', 'フルーツ長者': 'Fruit Fortune', 'フルーツ億万長者': 'Fruit Millionaire', '果樹園王': 'Orchard King',
  // W3 トロピカル農園
  '南国の収穫はじめ': 'First Tropical Harvest', '南国の初売上': 'First Tropical Sale',
  'トロピカルの達人': 'Tropical Expert', 'パイナップル畑': 'Pineapple Patch', '南国の経営': 'Tropical Business',
  'ココナッツ林': 'Coconut Grove', 'トロピカルチーム': 'Tropical Team', 'マンゴー農園': 'Mango Farm',
  '大豊穣のトロピカル': 'Tropical Master', 'トロピカル全開拓': 'Tropics Fully Open', 'トロピカル長者': 'Tropical Fortune',
  'トロピカル億万長者': 'Tropical Millionaire', '常夏の王': 'King of Summer',
  // W4 和の畑
  '実りのはじめ': 'First Grain', '和の達人': 'Washoku Expert', '大豆畑': 'Soybean Field',
  '和の経営': 'Washoku Business', 'そば畑': 'Buckwheat Field', '和のチーム': 'Washoku Team', '茶畑': 'Tea Field',
  '大豊作の和': 'Washoku Master', '和の全開拓': 'Washoku Fully Open', '和の長者': 'Washoku Fortune',
  '和の億万長者': 'Washoku Millionaire', '和の大富豪': 'Washoku Tycoon',
  // W5 森の恵み
  '森の収穫はじめ': 'First Forage', '森の初売上': 'First Forest Sale', '森の達人': 'Forest Expert',
  '栗の森': 'Chestnut Wood', '森の経営': 'Forest Business', 'くるみの森': 'Walnut Wood', '森のチーム': 'Forest Team',
  'はちみつ農園': 'Honey Farm', '大豊穣の森': 'Forest Master', '森を全開拓': 'Forest Fully Open',
  '森の長者': 'Forest Fortune', '森の億万長者': 'Forest Millionaire', '森の大富豪': 'Forest Tycoon',
  // W6 スイーツ農園
  '甘い収穫はじめ': 'First Sweet Harvest', 'スイーツ初売上': 'First Sweets Sale', 'チョコ職人': 'Chocolatier',
  'スイーツの達人': 'Sweets Expert', 'さとうきび畑': 'Cane Field', 'スイーツ経営': 'Sweets Business', 'バニラ畑': 'Vanilla Field',
  'スイーツチーム': 'Sweets Team', 'ピーナッツ畑': 'Peanut Field', '大豊作のスイーツ': 'Sweets Master',
  'スイーツ全開拓': 'Sweets Fully Open', 'スイーツ長者': 'Sweets Fortune', 'スイーツ億万長者': 'Sweets Millionaire', 'スイーツ大富豪': 'Sweets Tycoon',
  // W7 砂漠のオアシス
  'オアシスの実り': 'First Oasis Harvest', '砂漠の初売上': 'First Desert Sale',
  'オアシスの達人': 'Oasis Expert', 'コーヒー農園': 'Coffee Farm', '砂漠の経営': 'Desert Business', 'オリーブ畑': 'Olive Grove',
  '砂漠のチーム': 'Desert Team', 'サボテン畑': 'Cactus Field', '大豊作のオアシス': 'Oasis Master',
  '砂漠を全開拓': 'Desert Fully Open', '砂漠の長者': 'Desert Fortune', '砂漠の億万長者': 'Desert Millionaire', '砂漠の大富豪': 'Desert Tycoon',
  // W8 雪国の畑
  '雪国の初収穫': 'First Snow Harvest', '雪国の初売上': 'First Snow Sale', 'ポテト職人': 'Fry Cook', '雪国の達人': 'Snowland Expert',
  'てんさい畑': 'Beet Field', '雪国の経営': 'Snowland Business', 'ライ麦畑': 'Rye Field', '雪国のチーム': 'Snowland Team',
  'クランベリー畑': 'Cranberry Bog', '大豊作の雪国': 'Snowland Master', '雪国を全開拓': 'Snowland Fully Open',
  '雪国の長者': 'Snowland Fortune', '雪国の億万長者': 'Snowland Millionaire', '雪国の大富豪': 'Snowland Tycoon',
  // W9 みんなの菜園
  '菜園の初収穫': 'First Garden Harvest', '菜園の初売上': 'First Garden Sale', 'ケチャップ職人': 'Ketchup Maker',
  '菜園の達人': 'Garden Expert', 'なす畑': 'Eggplant Patch', '菜園の経営': 'Garden Business', 'キャベツ畑': 'Cabbage Patch',
  '菜園のチーム': 'Garden Team', 'きゅうり畑': 'Cucumber Patch', '大豊作の菜園': 'Garden Master',
  '菜園を全開拓': 'Garden Fully Open', '菜園の長者': 'Garden Fortune', '菜園の億万長者': 'Garden Millionaire', '菜園の大富豪': 'Garden Tycoon',
  // W10 真夏の果物畑
  '真夏の初収穫': 'First Summer Harvest', '真夏の初売上': 'First Summer Sale', 'すいかバー職人': 'Ice Bar Maker',
  '真夏の達人': 'Summer Expert', 'メロン畑': 'Melon Patch', '真夏の経営': 'Summer Business', 'もも畑': 'Peach Grove',
  '真夏のチーム': 'Summer Team', 'さくらんぼ畑': 'Cherry Grove', '大豊作の果物畑': 'Summer Master',
  '真夏を全開拓': 'Summer Fully Open', '真夏の長者': 'Summer Fortune', '真夏の億万長者': 'Summer Millionaire', '真夏の大富豪': 'Summer Tycoon',
  // W11 スパイス農園
  'スパイスの初収穫': 'First Spice Harvest', 'スパイスの初売上': 'First Spice Sale', 'ラー油職人': 'Chili Oil Maker',
  'スパイスの達人': 'Spice Expert', 'しょうが畑': 'Ginger Field', 'スパイスの経営': 'Spice Business', 'こしょう畑': 'Pepper Vines',
  'スパイスのチーム': 'Spice Team', 'にんにく畑': 'Garlic Field', '大豊作のスパイス畑': 'Spice Master',
  'スパイスを全開拓': 'Spices Fully Open', 'スパイスの長者': 'Spice Fortune', 'スパイスの億万長者': 'Spice Millionaire', 'スパイスの大富豪': 'Spice Tycoon',
  // W12 お花畑
  'お花畑の初収穫': 'First Bloom', 'お花畑の初売上': 'First Flower Sale', '搾油職人': 'Oil Presser',
  'お花畑の達人': 'Flower Expert', 'ラベンダー畑': 'Lavender Field', 'お花畑の経営': 'Flower Business', 'バラ畑': 'Rose Garden',
  'お花畑のチーム': 'Flower Team', 'チューリップ畑': 'Tulip Field', '満開のお花畑': 'Flower Master',
  'お花畑を全開拓': 'Flowers Fully Open', 'お花畑の長者': 'Flower Fortune', 'お花畑の億万長者': 'Flower Millionaire', 'お花畑の大富豪': 'Flower Tycoon',
  // W13 ハーブ庭園
  'ハーブの初収穫': 'First Herb Harvest', 'ハーブの初売上': 'First Herb Sale', 'ソース職人': 'Sauce Maker',
  'ハーブの達人': 'Herb Expert', 'ミント畑': 'Mint Patch', 'ハーブの経営': 'Herb Business', 'ローズマリー畑': 'Rosemary Patch',
  'ハーブのチーム': 'Herb Team', 'カモミール畑': 'Chamomile Patch', 'ハーブ庭園の名手': 'Herb Master',
  'ハーブを全開拓': 'Herbs Fully Open', 'ハーブの長者': 'Herb Fortune', 'ハーブの億万長者': 'Herb Millionaire', 'ハーブの大富豪': 'Herb Tycoon',
  // W14 きのこ農園
  'きのこの初収穫': 'First Mushroom Harvest', 'きのこの初売上': 'First Mushroom Sale', 'グラタン職人': 'Gratin Cook',
  'きのこの達人': 'Mushroom Expert', 'まいたけ原木': 'Maitake Logs', 'きのこの経営': 'Mushroom Business', 'エリンギ棟': 'King Oyster Beds',
  'きのこのチーム': 'Mushroom Team', 'トリュフの森': 'Truffle Wood', 'きのこ農園の名手': 'Mushroom Master',
  'きのこを全開拓': 'Mushrooms Fully Open', 'きのこの長者': 'Mushroom Fortune', 'きのこの億万長者': 'Mushroom Millionaire', 'きのこの大富豪': 'Mushroom Tycoon',
  // W15 秋の実り
  '秋の初収穫': 'First Autumn Harvest', '秋の初売上': 'First Autumn Sale', '干し柿づくり': 'Persimmon Drier',
  '秋の達人': 'Autumn Expert', 'いちじく園': 'Fig Grove', '秋の経営': 'Autumn Business', 'ざくろの生垣': 'Pomegranate Hedge',
  '秋のチーム': 'Autumn Team', '洋梨の並木': 'Pear Row', '秋の実りの名手': 'Autumn Master',
  '秋を全開拓': 'Autumn Fully Open', '秋の長者': 'Autumn Fortune', '秋の億万長者': 'Autumn Millionaire', '秋の大富豪': 'Autumn Tycoon',
  // W16 柑橘の丘
  '柑橘の初収穫': 'First Citrus Harvest', '柑橘の初売上': 'First Citrus Sale', 'レモネードづくり': 'Lemonade Maker',
  '柑橘の達人': 'Citrus Expert', 'ライムの木立': 'Lime Grove', '柑橘の経営': 'Citrus Business', 'ゆずの生垣': 'Yuzu Hedge',
  '柑橘のチーム': 'Citrus Team', 'みかんの段々畑': 'Mandarin Terraces', '柑橘の丘の名手': 'Citrus Master',
  '丘を全開拓': 'Hills Fully Open', '柑橘の長者': 'Citrus Fortune', '柑橘の億万長者': 'Citrus Millionaire', '柑橘の大富豪': 'Citrus Tycoon',
});

// ── 着せ替え（全16ワールド × 8種 ＋ 課金の限定3セット）────────────────
Object.assign(I18N.en, {
  // W1 主食畑
  '麦わら帽子': 'Straw Hat', 'エプロン': 'Apron', '首タオル': 'Neck Towel', 'お花': 'Flower',
  'コック帽': 'Chef Hat', 'リボン': 'Ribbon', 'ワンピース': 'Dress', '丸メガネ': 'Round Glasses',
  // W2 フルーツ果樹園
  'いちご帽子': 'Strawberry Hat', '果樹園エプロン': 'Orchard Apron', 'バスケット飾り': 'Basket Charm', '花冠': 'Flower Crown',
  'ケーキ帽子': 'Cake Hat', 'フルーツワンピ': 'Fruit Dress', 'さくらんぼピアス': 'Cherry Earrings', 'つば広ハット': 'Wide Brim Hat',
  // W3 トロピカル農園
  'ヤシの葉ハット': 'Palm Leaf Hat', 'アロハシャツ': 'Aloha Shirt', 'サングラス': 'Sunglasses', '花レイ': 'Flower Lei',
  'サンバイザー': 'Sun Visor', 'ビーチハット': 'Beach Hat', '草スカート': 'Grass Skirt', 'ハイビスカス': 'Hibiscus',
  // W4 和の畑
  '菅笠': 'Sedge Hat', '作務衣': 'Samue Robe', '手ぬぐい': 'Tenugui Cloth', '扇子': 'Folding Fan',
  'ねじり鉢巻': 'Twisted Headband', '花かんざし': 'Flower Hairpin', '半纏': 'Hanten Coat', '巾着': 'Drawstring Pouch',
  // W5 森の恵み
  'きのこ帽子': 'Mushroom Hat', '葉っぱのマント': 'Leaf Cape', 'どんぐりバッジ': 'Acorn Badge', '木の葉の肩かけ': 'Leaf Shawl',
  'くまみみ帽子': 'Bear Ear Hat', 'みつばち服': 'Bee Outfit', 'きのこポーチ': 'Mushroom Pouch', 'まつぼっくりピアス': 'Pinecone Earrings',
  // W6 スイーツ農園
  'キャンディ帽': 'Candy Hat', 'チョコエプロン': 'Choco Apron', 'キャンディネックレス': 'Candy Necklace', 'ペロペロキャンディ': 'Lollipop',
  '生クリーム帽': 'Whipped Cream Hat', 'パティシエ服': 'Pâtissier Coat', 'マカロンポーチ': 'Macaron Pouch',
  // W7 砂漠のオアシス
  'ターバン': 'Turban', '砂漠のローブ': 'Desert Robe', '砂よけスカーフ': 'Sand Scarf', 'ヤシのうちわ': 'Palm Fan',
  '黄金のターバン': 'Golden Turban', 'オアシスの衣': 'Oasis Garb', 'デーツポーチ': 'Date Pouch', 'コーヒー豆ピアス': 'Coffee Bean Earrings',
  // W8 雪国の畑
  'ニット帽': 'Knit Cap', '雪国コート': 'Snow Coat', '毛糸のマフラー': 'Wool Scarf', '雪の結晶ピン': 'Snowflake Pin',
  'もこもこ帽子': 'Fluffy Hat', 'もこもこパーカー': 'Fluffy Hoodie', 'マフポーチ': 'Muff Pouch', 'スノーゴーグル': 'Snow Goggles',
  // W9 みんなの菜園
  'トマトぼうし': 'Tomato Hat', 'オーバーオール': 'Overalls', 'ミニトマトレイ': 'Tomato Lei', '軍手': 'Work Gloves',
  'キャベツハット': 'Cabbage Hat', 'ギンガムワンピ': 'Gingham Dress', 'ミニじょうろ': 'Mini Watering Can', 'きゅうりパック': 'Cucumber Mask',
  // W10 真夏の果物畑
  'すいかぼうし': 'Watermelon Hat', 'マリンシャツ': 'Sailor Shirt', 'チェリーピアス': 'Cherry Studs', 'すいかうきわ': 'Melon Float',
  'さくらんぼベレー': 'Cherry Beret', 'パーラーの制服': 'Parlor Uniform', 'フルーツレイ': 'Fruit Lei',
  // W11 スパイス農園
  'とうがらしハット': 'Chili Hat', 'スパイスエプロン': 'Spice Apron', 'とうがらしピアス': 'Chili Earrings', 'にんにくポシェット': 'Garlic Pouch',
  'スパイスバンダナ': 'Spice Bandana', '香辛料店の制服': 'Spice Shop Uniform', 'にんにくの三つ編み': 'Garlic Braid', 'こしょうミル': 'Pepper Grinder',
  // W12 お花畑
  'ひまわりハット': 'Sunflower Hat', 'お花のエプロン': 'Floral Apron', 'ラベンダーピアス': 'Lavender Earrings', 'お花のバスケット': 'Flower Basket',
  'ちょうちょのヘアピン': 'Butterfly Hairpin', 'ガーデナーの服': 'Gardener Outfit', 'バラのコサージュ': 'Rose Corsage', 'じょうろ': 'Watering Can',
  // W13 ハーブ庭園
  'バジルの葉冠': 'Basil Crown', 'ハーブエプロン': 'Herb Apron', 'ミントのピアス': 'Mint Earrings', 'ハーブバスケット': 'Herb Basket',
  'カモミールの花冠': 'Chamomile Crown', 'ハーバリストの服': 'Herbalist Outfit', 'ローズマリーの枝飾り': 'Rosemary Sprig', 'すりばち': 'Mortar',
  // W14 きのこ農園
  'マッシュルーム帽': 'Mushroom Cap', 'きのこエプロン': 'Mushroom Apron', 'トリュフのピアス': 'Truffle Earrings', 'きのこのかご': 'Mushroom Basket',
  'きのこの冠': 'Mushroom Crown', 'きのこ農家の服': 'Mushroom Grower Outfit', 'まいたけの肩飾り': 'Maitake Shoulder Piece', 'きのこナイフ': 'Mushroom Knife',
  // W15 秋の実り
  '柿のぼうし': 'Persimmon Hat', '実りのエプロン': 'Harvest Apron', 'ざくろのピアス': 'Pomegranate Earrings', '実りのかご': 'Harvest Basket',
  '落ち葉の冠': 'Fallen Leaf Crown', '秋色の上着': 'Autumn Coat', 'いちじくの肩飾り': 'Fig Shoulder Piece', '実りのはさみ': 'Harvest Shears',
  // W16 柑橘の丘
  'レモンのぼうし': 'Lemon Hat', '柑橘のエプロン': 'Citrus Apron', 'ライムのピアス': 'Lime Earrings', '柑橘のかご': 'Citrus Basket',
  '柑橘の花冠': 'Citrus Blossom Crown', '陽だまりの上着': 'Sunlit Coat', 'ゆずの肩飾り': 'Yuzu Shoulder Piece', '果汁しぼり器': 'Citrus Juicer',
  // 💎 限定セット(課金)
  'ティアラ': 'Tiara', '羽': 'Wings', 'ドレス': 'Gown', 'ステッキ': 'Wand',
  '王冠': 'Crown', 'マント': 'Cape', '金のベルト': 'Golden Belt', '王笏': 'Scepter',
  'とんがり帽': 'Pointed Hat', 'ローブ': 'Robe', '光る杖': 'Glowing Staff', '魔法陣': 'Magic Circle',
  'ミニパラソル': 'Mini Parasol',
});

// ── 農場デコ（14種）────────────────────────────────────────────────
Object.assign(I18N.en, {
  '柵': 'Fence', '花壇': 'Flower Bed', '庭石': 'Garden Stone', '灯籠': 'Stone Lantern', 'ベンチ': 'Bench',
  '案山子': 'Scarecrow', '井戸': 'Well', 'のぼり': 'Banner', '噴水': 'Fountain', 'かざぐるま': 'Pinwheel',
  'たき火': 'Campfire', 'ちょうちょ': 'Butterflies', 'こいのぼり': 'Koi Streamer', 'ホタルのびん': 'Firefly Jar',
});

// ── 課金商品 / 恒久強化 / 星ブースト / ミッション難易度 ─────────────────
Object.assign(I18N.en, {
  '星の種パック 小': 'Star Seed Pack S', '星の種パック 中': 'Star Seed Pack M',
  '星の種パック 大': 'Star Seed Pack L', '星の種パック 特大': 'Star Seed Pack XL',
  '広告フリーパス (7日)': 'Ad-Free Pass (7 days)', 'スターターパック': 'Starter Pack',
  '星の妖精セット': 'Star Fairy Set', '王さま農場主セット': 'Farm King Set',
  '魔法使いセット': 'Wizard Set', '動くデコセット': 'Animated Decor Set',
  '🌱 開始コイン': '🌱 Starting Coins', '👷 開始作業員': '👷 Starting Workers',
  '🧺 初期かご': '🧺 Starting Basket', '🏃 初期移動速度': '🏃 Starting Speed',
  '×3ブースト (15分)': '×3 Boost (15 min)', '×3ブースト (60分)': '×3 Boost (60 min)', '×3ブースト (3時間)': '×3 Boost (3 hours)',
  'かんたん': 'Easy', 'ふつう': 'Normal', 'むずかしい': 'Hard',
});

// ══════════════════════════════════════════════════════════════════════════
//  UI の文（i18nText 用）★4文字以上だけを入れる
//   3文字以下（個/分/人/秒/回/日/服/顔/肩/腰…）は部分一致で誤爆するので**入れない**。
//   それらは tl`` 側で扱う。
// ══════════════════════════════════════════════════════════════════════════
Object.assign(I18N_UI.en, {
  // ── 強化・建物メニュー ──────────────────────────────────────────
  '移動速度': 'Move Speed', 'かご容量': 'Basket Size', '売値倍率': 'Price Multiplier', '勤務時間': 'Shift Length',
  '1株の取れ高': 'Yield per plant', '刈り取り幅': 'Cutting Width', 'キャラアップ': 'Zoom In',
  '移動速度UP': 'Move Speed +', 'かご容量UP': 'Basket Size +', '収穫範囲UP': 'Cutting Width +',
  '勤務時間UP': 'Shift Length +', '収穫量UP': 'Harvest Yield +', '産出量UP': 'Output +',
  '自動投入': 'Auto-feed', '自動で開く': 'Open automatically',
  '自動で開かない': 'Do not open automatically', '(ストック上限)': '(stock cap)', 'の自動投入': ' auto-feed',
  '有効: 自動搬送中': 'Active: auto-conveying', '有効: 完成品が自動で売れています': 'Active: finished goods sell themselves',
  '稼働中: 納屋ストックを加工場へ自動投入': 'Active: barn stock is fed to the workshop automatically',
  '納屋ストックを1次加工場へ自動投入(かごの往復が不要に)': 'Feeds barn stock to the first workshop (no more basket trips)',
  '売値UPを最大にすると解放(完成品が自動で売れる)': 'Unlocks when Sell Price + is maxed (finished goods sell themselves)',
  'この作物の強化(作業員以外)をすべてカンストで解放': 'Unlocks when every upgrade for this crop (except workers) is maxed',
  'コンベア(自動搬送)': 'Conveyor (auto-transport)', '自動販売(コンベア)': 'Auto-sell (conveyor)',
  '雇うと放置中も自動で収穫し、納屋に貯めてくれます': 'Workers keep harvesting while you are away and stock the barn',
  '建物内で加工物を受け取れます': 'Collect processed goods inside the building',
  '建物に近づくと自動で加工開始。': 'Processing starts automatically when you come close.',
  'メニューの「売る」でコイン獲得': 'Use "Sell" in the menu to earn coins',
  '在庫なし': 'Out of stock', 'まだ売る品物がありません': 'Nothing to sell yet',
  'まだ畑がありません': 'No fields yet', '手に付く': 'held in hand',
  // ── 収穫・移動のヒント ─────────────────────────────────────────
  '麦を刈ろう': 'Cut the wheat', 'に麦を納めよう': ' — deliver the wheat', 'でパンを焼こう': ' — bake bread',
  'でパンを売ろう！': ' — sell the bread!', '小麦粉を納めると焼けます': 'Deliver flour and it bakes',
  '畑の上を歩くと刈れます': 'Walk over the field to harvest', 'かごがいっぱいだと刈れません': 'You cannot harvest with a full basket',
  '建物に納めるか、市場で売ると空きます。': 'Deliver to a building or sell at the market to free it up.',
  '近づくと自動でかごに受け取ります': 'Come close and it goes into your basket automatically',
  '🧺 かごがいっぱい！建物に納めよう': '🧺 Basket full! Deliver it to a building',
  '押したままスライド': 'Press and slide', 'で移動。': ' to move.', '立っている': 'standing',
  'いまの持ちもの': 'What you are carrying',
  'コインと、かごの中身がここに出ます。': 'Your coins and basket contents show here.',
  'いまいる場所と、畑・建物の位置。': 'Where you are, and where the fields and buildings are.',
  'タップでたためます': 'Tap to collapse', 'タップで所持数の表示を切替': 'Tap to toggle the count display',
  '上のボタン': 'The buttons above', 'ズーム ／': 'Zoom / ',
  // ── スタート・チュートリアル ────────────────────────────────────
  '🌾 大農場ワールド': '🌾 Harvest World', 'タップしてスタート': 'Tap to start',
  '畑を耕しています…': 'Tilling the fields…', '納屋を整理しています…': 'Tidying the barn…',
  '作物に水をあげています…': 'Watering the crops…', '作業員を起こしています…': 'Waking the workers…',
  '新ワールドを探索中です…': 'Exploring the new world…',
  'はじめる': 'Start', 'スキップ': 'Skip', 'つづける': 'Continue', 'ステップ': 'Step',
  'あそびかたのまとめ': 'How to play', 'くわしくは、はじめて開いたときに説明します。': 'Details are explained the first time you open it.',
  // ── 畑・解放・卒業 ────────────────────────────────────────────
  'を開拓！': ' opened up!', '全畑解放！': 'All fields unlocked!', 'おめでとう！': 'Congratulations!',
  '畑を広げて生産を増やそう！': 'Expand your fields and grow your output!',
  '新しい作物の栽培ができるようになりました。': 'You can now grow a new crop.',
  '🛣️ 最後のエリアが開けたよ！': '🛣️ The last area is open!',
  '🧭 右下のマップで広がった農場を見渡そう！': '🧭 Use the map at the bottom right to see your whole farm!',
  '✨ ワールド転移装置が出現！': '✨ A world portal has appeared!', '✨ 新しいワープゲートが出現！': '✨ A new warp gate has appeared!',
  '🌀 ワールド転移装置': '🌀 World Portal', '新ワールドを発見！': 'New world discovered!', '新しい大地': 'a new land',
  '転移する': 'Travel', 'まだやめる': 'Not yet', 'ホームへ戻る': 'Go home', '（ホーム）': ' (home)',
  // v16.3 候補: 農場の絵はがき(inbox hw-261102-4)
  '農場の絵はがきを送る': 'Share a farm postcard', '農場の絵はがき': 'Farm Postcard', '画像を長押しすると保存できます。': 'Press and hold the image to save it.',
  '（観光）': ' (visiting)', '（ワールド': ' (World ', '）へ移動': ')', '🌍 既に': '🌍 Already ',
  '訪問（🌟': 'visited (🌟', '⭐ 全Lv最大＆全畑解放(卒業ゲート出現)': '⭐ Max every level & unlock every field (graduation gate appears)',
  // ── ミッション・ログイン ───────────────────────────────────────
  'デイリーミッション': 'Daily Missions', 'ミッション更新': 'Missions refreshed', 'ログインボーナス': 'Login Bonus',
  '連続ログイン': 'Login streak', '🌟 一括受取': '🌟 Claim all', '個プレゼント！': ' as a gift!',
  '今日のミッション（達成で🌟、日付が変わると入れ替わります）': 'Today\'s missions (clear them for 🌟; they change when the date rolls over)',
  'ここに毎日3つ出ます。達成して受け取ると🌟がもらえます。': 'Three appear here each day. Clear and claim them for 🌟.',
  '日付が変わると新しいものに入れ替わる': 'They are replaced when the date rolls over',
  'ので、その日のうちに受け取ってください。': ' so claim them the same day.',
  '「引き直す」': '"Reroll"', 'を押すと、そのミッションだけ別のものに変えられます（1日3回まで。無料1回のあとは広告つき）。':
    ' swaps just that mission for another one (up to 3 times a day; the first is free, then ad-supported).',
  '🎲 ミッションを引き直しました': '🎲 Mission rerolled', '今日の引き直しは使い切りました': 'No rerolls left today',
  '🎲 ミッションを引き直せるように': '🎲 Missions can now be rerolled',
  '🌱 今日のミッション更新！': '🌱 Today\'s missions are ready!',
  '新しいミッションとログインボーナスが届いてるよ。星の種を集めよう！': 'New missions and your login bonus are waiting. Go collect Star Seeds!',
  '今日のミッションとログインボーナス、受け取り忘れていない？': 'Did you forget today\'s missions and login bonus?',
  '🌱 ミッション、まだ間に合うよ': '🌱 There is still time for today\'s missions',
  // ── 星の種ストア・課金 ────────────────────────────────────────
  '星の種ストア': 'Star Seed Store', '星の種ストア ／': 'Star Seed Store / ', '🌟 星の種を': '🌟 Star Seeds are ',
  'ミッションやログイン、広告で貯まる🌟を使う場所です。': 'Spend the 🌟 you earn from missions, logins and ads here.',
  '星の種ショップ（🌟ボタン）で恒久強化・着せ替え・ブーストに使えます。': 'Use them in the Star Seed Store (🌟 button) for permanent upgrades, outfits and boosts.',
  '。着せ替えや、しばらく効くブーストも買えます。': '. You can also buy outfits and boosts that last a while.',
  '恒久強化': 'Permanent Upgrades', 'ブースト': 'Boosts', '💎おトク': '💎 Deals', '💎 限定': '💎 Limited',
  'インベントリ': 'Inventory', '恒久強化は次のワールドに行っても残ります': 'Permanent upgrades carry over to the next world',
  '次以降のワールド開始': 'the start of later worlds', 'を楽にします（リセットなし）': ' easier (nothing is reset)',
  '開始時 作業員なし': 'No workers at the start', '星の種が足りません': 'Not enough Star Seeds',
  '星の種 累計獲得': 'Star Seeds earned in total', '🌟 星の種=': '🌟 Star Seeds = ',
  '購入済み': 'Purchased', '購入済みです': 'Already purchased', '（1回かぎり）': ' (one time only)',
  '限定セット（買い切り・アニメつき）': 'Limited set (one-time purchase, animated)',
  '💎 星の種やべんりなパックを購入できます': '💎 Buy Star Seeds and handy packs',
  '購入を確認しています…': 'Checking your purchase…', '💎 購入を復元しました': '💎 Purchases restored',
  '復元できる購入はありませんでした': 'There were no purchases to restore',
  '購入の復元は ⚙️設定 から。価格はApp Storeの表示が正式です。': 'Restore purchases from ⚙️ Settings. App Store prices are authoritative.',
  '📡 購入できませんでした。通信を確認してね': '📡 Purchase failed. Please check your connection',
  '承認待ちです。承認されると自動で受け取れます': 'Waiting for approval. It will be granted automatically once approved',
  'ただいま準備中です': 'Not available yet', '取得中…': 'Loading…',
  '手刈り2倍': 'Hand harvest ×2', '作業員2倍': 'Workers ×2',
  '手刈りの収穫量を2倍': 'Doubles your hand-harvest yield', '作業員の収穫量を2倍': 'Doubles your workers\' yield',
  '大豊作ブースト 手刈り＆作業員の収穫量3倍 15分!': 'Bumper Crop Boost — hand harvest & workers ×3 for 15 min!',
  // ── 広告 ─────────────────────────────────────────────────────
  '広告を見る': 'Watch an ad', '広告で +': 'Ad for +', '広告みた回数': 'Ads watched', '視聴完了': 'Watched',
  '直前の売上を2倍': 'Double your last sale', '売上3倍チャンス！': 'Triple sale chance!',
  '📺 広告を見て直前の売上を2倍 (+': '📺 Watch an ad to double your last sale (+',
  '📺 最後まで見ると報酬がもらえるよ': '📺 Watch it through to get the reward',
  '🎬 広告視聴でブースト': '🎬 Watch an ad for a boost',
  '📡 広告を読み込めませんでした。今回はそのまま報酬をどうぞ！': '📡 Could not load an ad. Here is your reward anyway!',
  '📡 広告を再生できませんでした。今回はそのまま報酬をどうぞ！': '📡 Could not play the ad. Here is your reward anyway!',
  '📡 オフラインのようです。接続すると報酬を受け取れます': '📡 You seem to be offline. Reconnect to claim the reward',
  '🎁 いまは広告の準備中のため、そのまま受け取れます': '🎁 Ads are not ready yet, so take the reward as is',
  '広告フリーパスを7日間 有効にしました（広告が出なくなります）': 'Ad-Free Pass enabled for 7 days (no more ads)',
  '広告フリーパスを失効させました（広告が出ます）': 'Ad-Free Pass revoked (ads will show again)',
  '有効（残り': 'Active (', '取得不可: 設定>大農場ワールド>トラッキング を許可してください': 'Unavailable: allow Settings > Harvest World > Tracking',
  // ── 図鑑・実績・統計 ──────────────────────────────────────────
  '図鑑・実績・統計・設定': 'Collection, Achievements, Stats, Settings',
  '上のタブで切り替えます。': 'Switch with the tabs above.',
  '=出会ったアイテムや着せ替え、': ' = items and outfits you have met, ',
  '=達成の記録、': ' = your record of achievements, ',
  '=これまでの数字、': ' = the numbers so far, ',
  '=音やセーブの同期。図鑑と実績はそろえると🌟がもらえます。': ' = sound and save syncing. Completing the collection and achievements earns you 🌟.',
  '限定コレクションは図鑑コンプの対象外です（コンプ報酬は無料分だけで達成できます）。': 'The limited collection does not count toward completion (completion rewards are reachable with free content alone).',
  '🌟 アイテムコンプ報酬 受取済': '🌟 Item completion reward claimed',
  '🌟 着せ替えコンプ報酬 受取済': '🌟 Outfit completion reward claimed',
  '🌟 デココンプ報酬 受取済': '🌟 Decor completion reward claimed',
  '🏆 このワールドの実績を全解放（未受取）': '🏆 Unlock every achievement in this world (unclaimed)',
  '累計収穫数': 'Total harvested', '累計コイン': 'Total coins', '現在コイン': 'Coins now',
  '解放した畑': 'Fields unlocked', 'プレイ時間': 'Play time', '実績 解除': 'Achievements', '図鑑 発見': 'Collection found',
  '強化 購入数': 'Upgrades bought', '雇った作業員': 'Workers hired', '卒業した世界': 'Worlds graduated',
  '移動距離': 'Distance walked', '麦 収穫': 'Wheat harvested', '人参 収穫': 'Carrots harvested',
  'とうもろこし 収穫': 'Corn harvested', 'かぼちゃ 収穫': 'Pumpkins harvested',
  'パン 製造': 'Bread made', '小麦粉 製造': 'Flour made', 
  '着せ替え 所持': 'Outfits owned', '農場デコ 配置': 'Decor placed',
  '🌍 ぜんたいの記録（全ワールド）': '🌍 Lifetime record (all worlds)',
  'この枠の装飾は未所持（市場で購入）': 'You do not own an item for this slot yet (buy it at the market)',
  'まだ装飾品がありません。市場の装飾品タブで購入できます。': 'No outfits yet. Buy them from the outfit tab at the market.',
  // ── 農場デコ ─────────────────────────────────────────────────
  '🏞️ 農場デコ': '🏞️ Farm Decor', '動くデコ': 'Animated decor',
  '🏞️ 空き地タップで配置／デコをタップで選択・長押しで精密／ドラッグで移動':
    '🏞️ Tap open ground to place / tap decor to select, long-press for precision / drag to move',
  '下のメニューでデコを選んでね': 'Pick a decoration from the menu below',
  '🗑 削除するデコをタップ': '🗑 Tap the decoration you want to remove',
  '🗑 全削除する': '🗑 Remove all', '✓ 解除': '✓ Done', '🗑 削除': '🗑 Remove', '📋 複製': '📋 Duplicate',
  '配置済みのデコはありません': 'Nothing has been placed yet',
  'ここには置けません': 'You cannot place it here', '近くに複製できる場所がありません': 'No room nearby to duplicate it',
  '上限です(最大)': 'At the limit (max)', 'これ以上は増やせません（最大）': 'You cannot raise it any further (max)',
  '上限です。「枠+': 'At the limit. Use "Slots +', '」で増やせます': '" to raise it',
  '解放したデコの種類はなくなりません（また置けます）': 'Unlocked decoration types are never lost (you can place them again)',
  '農場デコはワールドをまたいで引き継がれます。': 'Farm decor carries over between worlds.',
  '💎 星の種ストア「おトク」の 動くデコセット で解放できます': '💎 Unlock it with the Animated Decor Set under "Deals" in the Star Seed Store',
  // ── 設定 ─────────────────────────────────────────────────────
  '効果音の種類ごとの設定': 'Per-sound settings', 'お知らせの種類ごとの設定': 'Per-notification settings',
  '鳴らしたくない効果音だけOFFにできます（全体の音量は上のスライダー）。': 'Turn off just the sounds you do not want (overall volume is the slider above).',
  '受け取りたいお知らせだけONにできます。「新バージョンのお知らせ」はアプリを起動したときに画面内でお知らせします。':
    'Turn on just the notifications you want. "New version" is shown inside the app when you launch it.',
  '投入・回収': 'Deliver & collect', '達成・解放': 'Achievements & unlocks',
  '作業員の収穫が満タン': 'Workers\' harvest is full', 'しばらく遊んでいないとき': 'When you have not played for a while',
  '新バージョンのお知らせ': 'New version', '作業員の収穫が満タンです。受け取りに戻ろう！': 'Your workers\' harvest is full. Head back to collect it!',
  '満杯！作業員はお休み中(受け取ると再開)': 'Full! Your workers are resting (collect to resume)',
  '☁️ iCloudを使う': '☁️ Use iCloud', '☁️ 同期中…': '☁️ Syncing…', '☁️ セーブデータの選択': '☁️ Choose a save',
  'iCloudの記録と、この端末の記録が食い違っています。': 'Your iCloud save and this device\'s save do not match.',
  '選ばなかった方はこの端末では失われます。': 'The one you do not pick will be lost on this device.',
  '📱 この端末': '📱 This device', '📱 この端末を使う': '📱 Use this device', '📱 この端末の記録を使います': '📱 Using this device\'s save',
  '（保存状態を復元）': ' (restores the saved state)', '（新規）': ' (new)',
  'メールアプリを開けませんでした': 'Could not open your mail app',
  '【お問い合わせ内容】(自由にご記入ください)\n\n\n': '[Your message] (write anything here)\n\n\n',
  '【発生状況・再現手順】(任意)\n\n\n': '[What happened / how to reproduce] (optional)\n\n\n',
  '※ 以下は開発者向けの情報です(個人情報は含まれません)。消さずに送っていただけると助かります。\n':
    '* The following is developer information (no personal data). Please leave it in when you send.\n',
  'リセットしますか？': 'Reset?', 'キャンセル': 'Cancel', 'バージョン': 'Version',
  // ── アップデート告知 ──────────────────────────────────────────
  // v16 ★RELEASE_NOTES の各行。index.html を差し替えたら**必ずここも足す**(iconize 経由で置換される)
  '新ワールド「柑橘の丘」': 'New world: Citrus Hill', '英語表示に対応しました': 'Now available in English',
  'アップデート記念！': 'Update celebration!', 'アップデートのお知らせ': 'Update available',
  '今回のアップデート': 'This update', 'が出ています！': ' is out!', '新しいバージョン': 'A new version',
  'アップデートありがとうございます！': 'Thank you for updating!', 'これからも楽しんでね。': 'Enjoy!',
  'App Store をひらく': 'Open the App Store', '更新してもデータは引き継がれます。': 'Your data carries over when you update.',
  'App Store から更新すると、新しいワールドや改善が遊べます。': 'Update from the App Store to play new worlds and improvements.',
  '✨ こまかな調整': '✨ Small refinements', 'ボーナス +': 'Bonus +',
  '🌾 農場はそのままだよ': '🌾 Your farm is just as you left it',
  '🌾 ひさしぶりに、のんびり畑仕事': '🌾 Time for some easy farming again',
  '育てた畑はそのままです。少しだけ続きをやりませんか。': 'The fields you grew are still there. How about picking up where you left off?',
  'の畑はそのまま残っています。新しいミッションとログインボーナスが待っています。': ' is still there, just as you left it. New missions and a login bonus are waiting.',
  // ── デバッグパネル（本番では非表示）────────────────────────────
  '🎨 刷り絵': '🎨 Print', '🎨 クラシック': '🎨 Classic', '🎨 刷り絵 (v15)': '🎨 Print (v15)', '🎨 クラシック (v14)': '🎨 Classic (v14)',
  '課金状態（開発用）': 'Purchase state (dev)', '💳 購入(テスト)': '💳 Buy (test)', '📺 広告(テスト)を視聴': '📺 Watch a test ad',
  '広告テスト:': 'Ad test: ', '広告の結果:': 'Ad result: ', '初回2倍を消化済み': 'First-time ×2 already used',
  '初回2倍がまだ残っている': 'First-time ×2 still available',
  '星パックは消耗型で所持の概念が無いため「初回2倍」の消化状態を出しています。':
    'Star packs are consumable and have no ownership, so the "first-time ×2" state is shown instead.',
  '課金は経由せず、セーブ上のフラグだけを切り替えます。': 'This does not go through billing; it only flips the flag in your save.',
  '📖 図鑑を全解放（アイテム/着せ替え/農場デコ/💎限定）': '📖 Unlock the whole collection (items / outfits / decor / 💎 limited)',
  '全補充！(1P＋星1000＋納屋強化MAX)': 'Refill everything! (1P + 1000 stars + barn upgrades maxed)',
  '📋 IDFAをコピー': '📋 Copy IDFA', '（タップでコピー）': ' (tap to copy)', '(実機ビルドのみ取得できます)': '(available on device builds only)',
  'Web(ダミー)': 'Web (dummy)', 'init 未完了': 'init incomplete', 'init OK / 在庫あり': 'init OK / inventory ready',
  'init OK / 在庫なし': 'init OK / no inventory', 'LevelPlay init失敗': 'LevelPlay init failed',
  'rewarded失敗': 'rewarded failed', 'banner失敗': 'banner failed',
  // ── 作画メモ由来（描画コードのラベル。UIには出ないが念のため）─────────
  '明るい土': 'light soil', '天使の輪': 'halo', '樽のフタ': 'barrel lid', '頬に貼り付いて': 'stuck to the cheek',
  'バターにきのこが刺さる': 'mushroom stuck in butter', '永続＆疎な木質作物': 'persistent, sparse woody crop', '茂み': 'bush',
});

// ── UI の文（第2弾）テンプレートリテラルの ${} で分断された断片のうち、
//    **単独で文として成立するもの**だけを入れる。
//    語順が変わるもの（「作業員あと{n}人で解放」など）は断片訳では壊れるので tl`` 側で扱う。
Object.assign(I18N_UI.en, {
  '着せ替え': 'Outfits', '農場デコ': 'Farm Decor', 'アイテム': 'Items', 'ストック': 'Stock',
  '引き直す': 'Reroll', 'すべて削除': 'Remove all', '(未解放)': '(locked)', '（市場で購入）': ' (buy at the market)',
  '（図鑑コンプ）': ' (collection complete)', '（星ショップで解放）': ' (unlock in the Star Store)',
  '限定コレクション': 'Limited Collection', '動きつづける農場デコ': 'Farm decor that keeps moving',
  '🌟 星の種': '🌟 Star Seeds', '🌟 星の種:': '🌟 Star Seeds:', '🌟 星の種 +': '🌟 Star Seeds +',
  '広告フリー': 'Ad-Free', '📺 広告フリーパス 有効': '📺 Ad-Free Pass active',
  '🌟 広告で星の種を獲得': '🌟 Earn Star Seeds by watching an ad',
  '大豊作ブースト (15分)': 'Bumper Crop Boost (15 min)',
  'ワープゲート': 'warp gate', '転移中…': 'Traveling…', '最終保存': 'Last saved', '✓ 完了': '✓ Done',
  '過去ワールド観光中': 'Visiting a past world', 'タップで現ワールドへ戻る': 'Tap to return to your own world',
  '🏆 実績解除:': '🏆 Achievement unlocked:', 'バージョン:': 'Version:', '📋 進行ログ': '📋 Progress log',
  '新しいエリア': 'A new area', '🛣️ 道が広がって': '🛣️ The road has widened', '🛣️ さらにエリアが拡大！': '🛣️ The area has grown even more!',
  '🧭 右下のマップでチェックしよう！': '🧭 Check the map at the bottom right!',
  '🧭 右下のマップで全体を確認してみよう！': '🧭 Take a look at the whole farm on the map at the bottom right!',
  '⚠️ 転移後は今のワールドには戻れません。': '⚠️ Once you travel, you cannot return to this world.',
  '新しい大地への': 'A ', 'が開きました。': ' to a new land has opened.',
  '●引き継ぐ': '● Carried over', '●リセット': '● Reset',
  ': 🌟星の種・恒久強化・着せ替え・農場デコ・図鑑・実績・設定': ': 🌟 Star Seeds, permanent upgrades, outfits, farm decor, collection, achievements, settings',
  ': コイン・恒久強化を除く各種強化・作業員・畑（最初に戻る）': ': coins, all upgrades except permanent ones, workers, fields (back to the start)',
  '星の種ストア（転移前に恒久強化を購入）': 'Star Seed Store (buy permanent upgrades before you travel)',
  'ドラッグで移動／長押しで精密(ルーペ)': 'Drag to move / long-press for precision (loupe)',
  'デココンプ報酬を受け取る': 'Claim the decor completion reward',
  'アイテムコンプ報酬を受け取る': 'Claim the item completion reward',
  '着せ替えコンプ報酬を受け取る': 'Claim the outfit completion reward',
  'デコを全種解放すると 🌟': 'Unlock every decoration for 🌟',
  '全アイテムを集めると 🌟': 'Collect every item for 🌟',
  'このワールドの着せ替えを全部そろえると 🌟': 'Collect every outfit in this world for 🌟',
  '点セット。きらめき・はばたきのアニメつき': '-piece set, with sparkle and flutter animations',
  '📅 明日もログインで': '📅 Log in again tomorrow for',
  '🧺 納屋から': '🧺 From the barn', '横に大きく': 'Wider',
  '📺 広告(テスト)を視聴': '📺 Watch a test ad', '件をコンソールに出力': ' entries printed to the console',
  '進行ログ(直近': 'Progress log (last ', '件をコピー': ' entries copied',
  '広告を見ずに即効果発動 ／ 残り': 'Activate now without an ad / remaining ',
  'で購入。スロット別に重ね着(帽子/服/小物)': '. Layer them by slot (hat / outfit / accessory)',
  '手刈り＆作業員の収穫量を': 'Hand harvest & worker yield ',
  '🏞️ 農場デコを置く（': '🏞️ Place farm decor (',
  '配置枠がいっぱいです（': 'No placement slots left (',
  '上限まで雇用済み(自動収穫 +': 'Fully hired (auto-harvest +',
  '🎉 星の種でブースト': '🎉 Boost with Star Seeds',
});

// ══════════════════════════════════════════════════════════════════════════
//  埋め込みつきの文（tl`` 用）
//   キー = 埋め込み位置を {} にした原文 ／ 値 = {0} {1} … で位置を指定した英文。
//   ★語順が変わるものはここでしか直せない（辞書の部分一致では品名が可変なので当たらない）。
//     例:「FlourをBakeryへ自動搬送」→「Auto-convey Flour to Bakery」
// ══════════════════════════════════════════════════════════════════════════
Object.assign(I18N_TL.en, {
  '{}を{}へ自動搬送': 'Auto-convey {0} to {1}',
  '完成 → コンベアで{}へ自動搬送': 'Finished → auto-conveyed to {0}',
  '完成 {} ×{}(近づくと回収)': 'Ready: {0} ×{1} (come close to collect)',
  '{} {} ({}🪙/個)': '{0} {1} ({2}🪙 each)',
  '在庫:{}個 → {}🪙': 'Stock: {0} → {1}🪙',
  '売る({}🪙)': 'Sell ({0}🪙)',
  '{} {}の作業員 ×{}/{}': '{0} {1} workers ×{2}/{3}',
});

// ── UI の文（第3弾）実行時スキャン（tools/i18n_scan.js）で拾った残り ─────
Object.assign(I18N_UI.en, {
  // 設定タブの固定ラベル（複数行のテンプレートリテラル内にあり、ソース走査では取りこぼしていた）
  '効果音 (SE)': 'Sound Effects (SE)', '触覚フィードバック': 'Haptics', 'お知らせ通知': 'Notifications',   // ★2文字の「振動/通知/送信」は部分一致で誤爆するので入れない(個別に T() で包む)
  '匿名の利用状況を送信': 'Send anonymous usage data', '💎 購入の復元': '💎 Restore purchases',
  // v16.1 iCloud 同期の設定欄(実機でしか表示されない＝ブラウザの i18n_scan では一度も見えていなかった)
  'iCloudでセーブを同期': 'Sync save with iCloud', '今すぐ同期': 'Sync now',
  '同じApple IDの端末どうしでセーブを引き継げます。iPhone本体がiCloudにサインインしている必要があります。': 'Carry your save over between devices signed in to the same Apple ID. Your iPhone must be signed in to iCloud. ',
  '2台で別々に進めたときは、どちらを残すか選ぶ画面が出ます。': 'If you play on two devices separately, you will be asked which save to keep.',
  '問合せ(ログ送信)': 'Contact us (sends logs)',
  '右上の🔊ボタンで全体ミュートも切替できます。触覚はiPhone本体の設定がOFFだと出ません。':
    'The 🔊 button at the top right toggles mute for everything. Haptics need to be enabled in your iPhone settings.',
  'iPhone本体の通知許可がOFFだと出ません。': 'Nothing is shown if notifications are off in your iPhone settings.',
  '不具合の発見やバランス調整のため、匿名の利用状況(進行・エラー)を開発者に送ります。個人を特定する情報・広告IDは含みません。OFFにすると一切送信しません。':
    'Anonymous usage data (progress and errors) is sent to the developer to find bugs and tune balance. It contains no personally identifying information and no advertising ID. Turn this off to send nothing at all.',
  '機種変更などのとき、スターターパックの購入記録を引き継ぎます（星の種パックなど使い切りの商品は対象外です）。':
    'Carries your Starter Pack purchase over to a new device (consumables such as Star Seed packs are not included).',
  'お問い合わせはこちらから。ゲーム内のログを含めていただくと開発者の役に立ちます。ログに個人情報は含まれません。':
    'Get in touch here. Including the in-game log helps the developer. The log contains no personal information.',
  // チュートリアル・案内
  'からいつでも見られます': ' — you can open it any time',
  '近づくと投入 ／ 待機中': 'Come close to deliver / idle',
  'メニューの': 'In the menu, ', 'が開けたよ！': ' has opened up!', 'なりました。': '.',
  'へようこそ！': 'Welcome to ', 'が登場したよ。': ' has appeared.',
  ': コインでレベルアップ！': ': level up with coins!',
  ': コインを稼ぐと開拓が進むかも？': ': earn coins and the land may open up further',
  ': タッチしたまま行きたい方向へスライド': ': hold and slide toward where you want to go',
  ': 実った作物の上を歩くだけ。かごが一杯になったら建物へ': ': just walk over ripe crops. Head to a building when your basket is full',
  ': 近づいて作物を投入し加工、市場で販売してコインをゲット！': ': come close to deliver and process crops, then sell them at the market for coins!',
  ': Watch an adと一定時間ボーナスが付与される？！': ': watch an ad for a timed bonus!',
  '🏪Market・👥採用所が': '🏪 Market and 👥 Hiring ',
  '大農場ワールド': 'Harvest World', '🌾 大農場ワールド': '🌾 Harvest World',
});

// ── 埋め込みつき（第2弾）───────────────────────────────────────
Object.assign(I18N_TL.en, {
  '{} 収穫': '{0} harvested',
  '{}分{}秒': '{0}m {1}s',
  '解除 {}/{}': '{0}/{1} unlocked',
});

// ── 強化の名前と説明（procWord() の連結で作られるので、組み合わせを辞書に持つ）──
Object.assign(I18N_UI.en, {
  '製粉速度UP': 'Milling Speed +', '焼き速度UP': 'Baking Speed +', 'カット速度UP': 'Cutting Speed +',
  '搾汁速度UP': 'Juicing Speed +', '粉砕速度UP': 'Grinding Speed +', 'ポップ速度UP': 'Popping Speed +',
  '裁断速度UP': 'Slicing Speed +', '加工速度UP': 'Processing Speed +',
  '製粉時間': 'Milling time', '焼き時間': 'Baking time', 'カット時間': 'Cutting time',
  '搾汁時間': 'Juicing time', '粉砕時間': 'Grinding time', 'ポップ時間': 'Popping time',
  '裁断時間': 'Slicing time', '加工時間': 'Processing time',
  '産出量': 'Output', 'プレイ時間': 'Play time', '（クリア済み）': ' (cleared)',
  '言語 / Language': 'Language',
});
Object.assign(I18N_TL.en, {
  '{} の記録': '{0} record',
  '自動収穫 +{}/秒 → +{}/秒': 'Auto-harvest +{0}/s → +{1}/s',
  '約{}秒': 'about {0}s', '約{}分{}秒': 'about {0}m {1}s', '約{}分': 'about {0}m',
});

// ── 単位の出し分け ────────────────────────────────────────────────
//   ★「15個→20個」のような単位つきの数値は辞書で拾えない（数値が可変）。
//     かといって「個」の1文字を辞書に入れると部分一致で誤爆する。**その場で出し分ける**。
function U_(ja, en) { return LANG === 'en' ? en : ja; }

// ── 追補 ──────────────────────────────────────────────────────
Object.assign(I18N_UI.en, {
  '売値UP': 'Sell Price +',
  ': 広告を見ると一定時間ボーナスが付与される？！': ': watch an ad for a timed bonus!',
});

// ── 短いラベル（★T() は完全一致なので短くても安全。i18nText の部分一致だけが危険）──
Object.assign(I18N.en, {
  '収穫': 'Harvest', '加工': 'Processing', '売却': 'Selling', '投入・回収': 'Deliver & collect', '達成・解放': 'Unlocks',
  '振動': 'Vibration', '通知': 'Notifications', '送信': 'Send', '同期': 'Sync',
  'ミッション更新': 'Mission refresh', '作業員の収穫が満タン': 'Workers full',
  'しばらく遊んでいないとき': 'When away for a while', '新バージョンのお知らせ': 'New version',
});

Object.assign(I18N.en, { '販売数': 'Items sold', '作業員': 'Workers' });

Object.assign(I18N.en, { '移動': 'Move', '建物': 'Buildings', '強化': 'Upgrades', '開拓': 'Expand' });

Object.assign(I18N.en, { '図鑑': 'Collection', '実績': 'Achievements', '統計': 'Stats', '設定': 'Settings' });

// ── 埋め込みつき（第3弾）祝い事・ミッション・ブースト ──────────────
Object.assign(I18N_TL.en, {
  '作物を {} 個 収穫する': 'Harvest {0} crops',
  '商品を {} 個 売る': 'Sell {0} products',
  '加工品を {} 個 作る': 'Make {0} goods',
  '約{}歩 あるく': 'Walk about {0} steps',
  '{}日 連続ログイン！': 'Day {0} login streak!',
  '明日は 🌟{}個 もらえます': 'Tomorrow you get 🌟{0}',
  '🌟 {}個 獲得': 'Claim 🌟{0}',
  '本日 残り {}/{}': 'Today: {0}/{1} left',
  '{}2倍 {}分!': '{0} ×2 for {1} min!',
  '引き直し 残り {}回（無料 {} ／ 広告 {}）': '{0} rerolls left (free {1} / ad {2})',
});
Object.assign(I18N.en, {
  '手刈り': 'Hand harvest', ' ／ 📺パス有効=広告を見ずにOK': ' / 📺 Pass active — no ad needed',
  '本日終了': 'Done for today', 'うけとる': 'Claim', '広告': 'Ad',
  '昨日': 'Yesterday', '本日': 'Today', '明日': 'Tomorrow', '1日目': 'Day 1',
});

Object.assign(I18N_TL.en, {
  '{} ({}分)': '{0} ({1} min)', '{}日目': 'Day {0}', '🌟 {}個': '🌟 {0}',
  ' ／ 発動中 残り {}': ' / active, {0} left',
  '手刈り＆作業員の収穫量を<b>{}倍</b>': 'Hand harvest & worker yield <b>×{0}</b>',
});
Object.assign(I18N.en, { '発動中': 'Active' });

Object.assign(I18N.en, { '手刈り＆作業員の収穫量をまとめて3倍！': 'Hand harvest & worker yield ×3 all at once!' });

Object.assign(I18N_TL.en, {
  '🛣️ 道が広がって <b>新しいエリア</b> が開けたよ！<br>🏪{}・👥{}が <b>横に大きく</b> なりました。<br>🧭 右下のマップで全体を確認してみよう！':
    '🛣️ The road has widened — <b>a new area</b> has opened!<br>🏪 {0} and 👥 {1} are now <b>twice as wide</b>.<br>🧭 Take a look at the whole farm on the map at the bottom right!',
  '🛣️ さらにエリアが拡大！<b>🏪{}</b> が登場したよ。<br>🧭 右下のマップでチェックしよう！':
    '🛣️ The area has grown again — <b>🏪 {0}</b> has appeared.<br>🧭 Check it on the map at the bottom right!',
});

Object.assign(I18N.en, { '自動で開く': 'Open automatically', '自動で開かない': 'Do not open automatically' });

Object.assign(I18N.en, {
  '✕ 閉じる': '✕ Close', '広告': 'Ad',
  '縦向きでプレイしてください': 'Please play in portrait',
  'この農場は縦画面専用です。<br>スマホを縦にしてください。': 'This farm is portrait only.<br>Please hold your phone upright.',
});

// ── 実機の目視で見つかった未訳（canvas直描き / textContent / 静的HTML）──────
Object.assign(I18N.en, {
  'かご': 'Basket', ' 星の種ストア': ' Star Seed Store',
  '帽子': 'Hat', '服': 'Outfit', '顔': 'Face', '肩': 'Shoulder', '腰': 'Waist', 'その他': 'Other',
  '着る': 'Wear', '外す': 'Remove', '装備': 'Equip', '装備中': 'Equipped',
  '開始時 作業員なし': 'No workers at the start',
});
Object.assign(I18N_TL.en, {
  '✓ {}個 完成': '✓ {0} ready',
  '{}の強化をあと{}回': '{1} more {0} upgrades',
  '累計{}コイン (現在{})': '{0} coins total (now {1})',
  '初回2倍! 🌟{}→{}': 'First time ×2! 🌟{0}→{1}',
  '🏞️ 農場デコを置く（{}個 設置中）': '🏞️ Place farm decor ({0} placed)',
  '{} / 所持済み': '{0} / owned', '{} / 未所持': '{0} / not owned',
  '開始時 +{}🪙': 'Start with +{0}🪙',
  '開始時 各作物に作業員{}人': '{0} worker(s) per crop at the start',
  'かご 開始Lv{}': 'Basket starts at Lv{0}',
  '移動 開始Lv{}': 'Move speed starts at Lv{0}',
});

Object.assign(I18N_TL.en, { '生産中 {}%': 'Producing {0}%' });

Object.assign(I18N.en, { '解除済みの星の種をまとめて受け取る': 'Claim all unlocked Star Seeds at once' });
Object.assign(I18N_TL.en, { '🌟 星の種 +{}（実績{}件を一括受取）': '🌟 Star Seeds +{0} ({1} achievements claimed)' });

Object.assign(I18N_TL.en, { '🧺 納屋から {}個 受け取り': '🧺 Collected {0} from the barn' });

Object.assign(I18N.en, { '地図': 'Map' });
Object.assign(I18N_TL.en, { '{}の畑はそのまま残っています。新しいミッションとログインボーナスが待っています。': 'Your {0} fields are just as you left them. New missions and a login bonus are waiting.' });

// ── チュートリアルの4文（初見が最初に読む＝タグ込みで丸ごとキーにする）──────
//   ★断片に割ると「麦畑で」「画面を」のような3文字が必要になり、誤爆リスクが上がる。
//     4本しかないので全文をキーにするほうが確実で、英訳も自然に書ける。
Object.assign(I18N_UI.en, {
  '麦畑で<b>麦を刈ろう</b>！<br>画面を<b>押したままスライド</b>で移動。<br>畑の上を歩くと刈れます':
    'Harvest <b>wheat</b> in the wheat field!<br><b>Press and slide</b> anywhere to move.<br>Walk over the crops to cut them.',
  '<b>製粉所</b>に麦を納めよう<br>建物に近づくと自動で加工開始。<br>建物内で加工物を受け取れます':
    'Deliver wheat to the <b>Flour Mill</b><br>Processing starts when you come close.<br>Collect the goods inside the building.',
  '<b>パン屋</b>でパンを焼こう<br>小麦粉を納めると焼けます':
    'Bake bread at the <b>Bakery</b><br>Deliver flour and it bakes.',
  '<b>朝市</b>でパンを売ろう！<br>メニューの「売る」でコイン獲得':
    'Sell your bread at the <b>Market</b>!<br>Use "Sell" in the menu to earn coins.',
});
Object.assign(I18N_TL.en, {
  '<b>ステップ {}/{}</b>': '<b>Step {0}/{1}</b>',
  '<div class="wov-txt">{}<br>ワールド{} へようこそ</div>': '<div class="wov-txt">{0}<br>Welcome to World {1}</div>',
});

Object.assign(I18N.en, { '建物メニューを開く': 'Open building menu' });
Object.assign(I18N_TL.en, { '{}×{} 投入': 'Delivered {0} ×{1}', '{}×{} 回収': 'Collected {0} ×{1}' });

Object.assign(I18N.en, { '受取済': 'Claimed' });
Object.assign(I18N_TL.en, { '<div class="ach-rew" style="color:#6a8a4a">🌟{} 受取済</div>': '<div class="ach-rew" style="color:#6a8a4a">🌟{0} claimed</div>' });

Object.assign(I18N.en, {
  'キャラアップ': 'Character', '自動投入': 'Auto-feed', '販売': 'Sell', '装飾品': 'Outfits',
  '待機中': 'Idle', 'コンベアで自動投入': 'Auto-fed by conveyor', '近づくと投入': 'Come close to deliver',
});
Object.assign(I18N_TL.en, { '処理中… 残り {}': 'Processing — {0} left' });

Object.assign(I18N.en, {
  'とじる': 'Close', '滞在中': 'Staying', '現在地': 'You are here',
  '（広告を見ずに即効果発動）': ' (takes effect at once, no ad needed)',
  ' ・達成！': ' — done!',
  '観光中：まずホームへ戻ります（無料）。別の過去ワールドへは、戻ってから改めて転移します':
    'Visiting: you go home first (free). To visit another past world, travel again after returning.',
  '（新規）': ' (new)', '（保存状態を復元）': ' (saved state restored)',
});
Object.assign(I18N_TL.en, {
  '広告フリー{}日間': 'Ad-free for {0} days',
  '動きつづける農場デコ{}種セット': 'A set of {0} animated farm decorations',
  '着せ替え（所持 {}）': 'Outfits ({0} owned)',
  '星 🌟{} で +{}個に増やして複製しますか？（所持 🌟{}）': 'Duplicate and raise the cap by {1} for 🌟{0}? (you have 🌟{2})',
  '過去のワールドへ観光できます（1回の転移につき 🌟{}・帰宅は無料）': 'You can visit past worlds (🌟{0} per trip; coming home is free)',
  'ワールド{}': 'World {0}',
  '卒業した世界 {}／{}': 'Worlds graduated {0}/{1}', '星の種 {}': 'Stellar Seeds {0}',
  '{}（ワールド{}）を卒業しました！ #大農場ワールド': 'Graduated from {0} (World {1})! #HarvestWorld',
  'ワールド{}「{}」／ プレイ {}': 'World {0} "{1}" / played {2}',
  '🌍 {}（ワールド{}）へ移動': '🌍 Moved to {0} (World {1})',
});

Object.assign(I18N.en, {
  '選択中': 'Selected', '選ぶ': 'Select', '💎セット': '💎 Set',
  '💥 全削除': '💥 Remove all', '🗑 削除': '🗑 Remove', '🗑 削除中': '🗑 Removing',
});
Object.assign(I18N_TL.en, {
  '<span>🏞️ デコ <b>{}/{}</b>{} ／ 🌟 {}</span>': '<span>🏞️ Decor <b>{0}/{1}</b>{2} / 🌟 {3}</span>',
  '配置枠 +{}（{}個まで）': 'Placement slots +{0} (up to {1})',
  '{} を解放！': '{0} unlocked!',
});

Object.assign(I18N.en, { '購入しました': 'Purchased', ' → 全部着せ替えました！': ' → everything is on!', '視聴完了': 'Watched' });
Object.assign(I18N_TL.en, {
  '🗑 デコを {}個 すべて削除しました': '🗑 Removed all {0} decorations',
  '{} 解放！': '{0} unlocked!',
  'ボーナス +{}🪙': 'Bonus +{0}🪙',
  '{} を購入＆装備！': 'Bought and equipped {0}!',
  '{} を外した': 'Removed {0}', '{} を装備': 'Equipped {0}',
  '{}に作業員を雇用': 'Hired a worker for the {0}',
  '💎 {}{}': '💎 {0}{1}',
  '🌟 星の種 +{}': '🌟 Star Seeds +{0}',
  '🌟 星の種を{}つプレゼント！': '🌟 Here are {0} Star Seeds to start with!',
  '🎓 {}(ワールド{}) へ ／ 🌟+{}': '🎓 On to {0} (World {1}) ／ 🌟+{2}',
  '🌟 星の種 +{}（ミッション達成）': '🌟 Star Seeds +{0} (mission complete)',
  '×{}ブースト {}分!': '×{0} boost for {1} min!',
  '🌟 星の種 +{}（{}）': '🌟 Star Seeds +{0} ({1})',
  '🌟 星の種 +{}（図鑑コンプ）': '🌟 Star Seeds +{0} (collection complete)',
  '🏆 実績解除: {}': '🏆 Achievement unlocked: {0}',
  '🌾 +{}個 収穫＆加工': '🌾 +{0} harvested & processed',
  '🌍 既に {}': '🌍 Already in {0}',
  '🌟 星の種={}': '🌟 Star Seeds = {0}',
  '📋 進行ログ{}件をコピー': '📋 Copied {0} log entries',
  'ログ{}件をコンソールに出力': 'Printed {0} log entries to the console',
  '広告テスト: {}': 'Ad test: {0}', '広告の結果: {}': 'Ad result: {0}',
  '上限です。「枠+{}」で増やせます': 'At the limit — use "Slots +{0}" to raise it',
});

Object.assign(I18N.en, { 'つぎへ': 'Next', 'はじめる': 'Start', 'スキップ': 'Skip' });

// ── v16.3 「農事ごよみ」(二十四節気の日の一言。inbox hw-261130-2) ──────────────────
//   ★名前も一言も T() の完全一致で引く(I18N)。トーストは組み立てた後の英語が iconize を通るだけ=部分一致の誤爆なし。
Object.assign(I18N.en, {
  '農事ごよみ': 'Farm Almanac:',
  '小寒': 'Minor Cold', '寒の入り。畑は土の下で力をためています。': 'The cold sets in. Under the soil, the fields are gathering strength.',
  '大寒': 'Major Cold', '一年でいちばん寒いころ。納屋であたたかい一杯を。': 'The coldest days of the year. Time for something warm in the barn.',
  '立春': 'Start of Spring', '暦の上では春。種まきの支度を。': 'Spring begins on the calendar. Time to ready the seeds.',
  '雨水': 'Rain Water', '雪が雨に変わるころ。土がゆるみはじめます。': 'Snow turns to rain, and the soil begins to soften.',
  '啓蟄': 'Awakening of Insects', '土の中の虫たちが目を覚まします。': 'The insects in the soil are waking up.',
  '春分': 'Spring Equinox', '昼と夜が同じ長さに。畑仕事の季節です。': 'Day and night are equal. The farming season is here.',
  '清明': 'Clear and Bright', '草木が芽吹き、すべてが明るく見えるころ。': 'Buds open, and everything looks fresh and bright.',
  '穀雨': 'Grain Rain', '穀物をうるおす春の雨。種まきの好機です。': 'Spring rain for the grain. A fine time to sow.',
  '立夏': 'Start of Summer', '暦の上では夏。畑の緑が濃くなります。': 'Summer begins on the calendar. The fields turn deep green.',
  '小満': 'Grain Buds', '麦の穂がふくらみ、畑が満ちてくるころ。': 'The wheat ears swell, and the fields begin to fill.',
  '芒種': 'Grain in Ear', '穂のある穀物をまくころ。田植えの季節です。': 'Time to sow the grains. Planting season is here.',
  '夏至': 'Summer Solstice', '一年でいちばん昼が長い日。たっぷり収穫を。': 'The longest day of the year. Plenty of light for harvesting.',
  '小暑': 'Minor Heat', '暑さが増してくるころ。こまめに休みながら。': 'The heat is building. Take it easy out there.',
  '大暑': 'Major Heat', '一年でいちばん暑いころ。日陰でひと休みを。': 'The hottest days of the year. Take a rest in the shade.',
  '立秋': 'Start of Autumn', '暦の上では秋。朝夕の風が変わります。': 'Autumn begins on the calendar. The evening breeze is changing.',
  '処暑': 'End of Heat', '暑さがやわらぐころ。実りが近づいています。': 'The heat eases off. Harvest time is drawing near.',
  '白露': 'White Dew', '草の葉に朝露が光るころ。': 'Morning dew shines on the grass.',
  '秋分': 'Autumn Equinox', '昼と夜が同じ長さに。実りの秋です。': 'Day and night are equal. The harvest season is here.',
  '寒露': 'Cold Dew', '露が冷たくなるころ。収穫の盛りです。': 'The dew turns cold. Harvest is at its peak.',
  '霜降': 'Frost Falls', '朝に霜が降りはじめます。冬支度を。': 'The first frost arrives. Time to prepare for winter.',
  '立冬': 'Start of Winter', '暦の上では冬。納屋をいっぱいにしておきましょう。': 'Winter begins on the calendar. Fill the barn while you can.',
  '小雪': 'Minor Snow', '雪がちらつきはじめるころ。': 'The first light snow is on its way.',
  '大雪': 'Major Snow', '山が雪におおわれるころ。あたたかくして。': 'Snow covers the hills. Keep warm.',
  '冬至': 'Winter Solstice', '一年でいちばん夜が長い日。ゆず湯であたたまろう。': 'The longest night of the year. Warm up with a yuzu bath.',
});

// ── v16.2 ⑦ 冬の期間限定「ウィンター・ハーベスト」(12/19〜1/6) ──────────────────
//   ★UI の文は I18N_UI(iconize の出口で置換)、埋め込みつきは I18N_TL、着せ替えの名前は I18N(T() 完全一致)。
Object.assign(I18N.en, { 'ふわふわマフラー': 'Fluffy Scarf', '受け取る': 'Claim' });
Object.assign(I18N_UI.en, {
  'ウィンター・ハーベスト 開催中（1月6日まで）': 'Winter Harvest is on (until Jan 6)',
  'ウィンター・ハーベスト開催中！ ミッションから限定の着せ替えに挑戦': 'Winter Harvest is on! Open Missions to earn a limited outfit',
  'ふわふわマフラーを手に入れました！ 星ショップのインベントリ（クローゼット）で着られます': 'You got the Fluffy Scarf! Wear it from the Star Shop inventory (closet)',
});
Object.assign(I18N_TL.en, {
  '冬の作物を {} 個 収穫する': 'Harvest {0} winter crops',
  '達成で限定の着せ替え「ふわふわマフラー」と 🌟{}': 'Reward: the limited "Fluffy Scarf" + 🌟{0}',
});
// ── ブラウザ体験版(WEB_DEMO・inbox hw-261201-1)。旗が立った写しでしか出ない文 ──────────────────
Object.assign(I18N_UI.en, {
  '体験版はここまで！': "That's the end of the demo!",
  '体験版のデータはアプリへ引き継がれません。': 'Demo progress does not carry over to the app.',
  'App Store でつづきを遊ぶ': 'Keep playing on the App Store',
  '農場にもどる': 'Back to the farm',
  '💎 アプリ版の限定セットです': '💎 A limited set in the full app',
  'ミッションやログインで貯まる🌟を使う場所です。': 'Spend the 🌟 you earn from missions and logins here.',
  'を押すと、そのミッションだけ別のものに変えられます（1日1回まで）。': ' swaps just that mission for another one (once a day).',
});
Object.assign(I18N_TL.en, {
  'ワールド{}のクリア、おめでとうございます！': 'Congratulations on clearing World {0}!',
  'この先のワールド{}〜{}は、アプリ版で遊べます。': 'Worlds {0}–{1} continue in the full app.',
  '引き直し 残り {}回': '{0} rerolls left',
});

// ── v16.3 置いておく農場=ながら見モード(inbox hw-261123-2) ──────────────────
//   ★#ambient の文は textContent に直に入れるので T()(完全一致)と tl。設定のボタンと説明・トーストは iconize を通る=I18N_UI。
Object.assign(I18N.en, {
  '人を雇うと動き続けます': 'Hire workers to keep the farm running',
  '観光中は農場が進みません。ホームのワールドで使ってください': 'The farm is paused while visiting. Use this in your home world',
  'この端末では画面が自動で消えることがあります': 'On this device the screen may still turn off by itself',
  '画面をタップで戻る ・ 充電しながらがおすすめ': 'Tap to return ・ Best while charging',
});
Object.assign(I18N_UI.en, {
  '置いておく農場（ながら見）': 'Desk Farm (watch mode)',
  'ボタンや数字をしまって、動く農場と時計だけにします。画面は消えません。充電しながら机に立てておくのがおすすめです。画面をタップで戻ります。': 'Hides the buttons and numbers and leaves just the living farm and a clock. The screen stays on. Best on a stand while charging. Tap the screen to return.',
  'チュートリアルが終わると使えます': 'Available after the tutorial',
  'デコの編集を終えてから使えます': 'Finish editing decorations first',
});
// v16.3 同じ作者のほかの作品(inbox hw-261129-2)。見出しだけ辞書。作品の名前と一言は index.html の OTHER_APPS_DATA が日英を持つ
Object.assign(I18N_UI.en, {
  '同じ作者のほかの作品': 'More from this developer',
});
Object.assign(I18N_TL.en, {
  '今日の収穫 {} 個': 'Harvested today: {0}',
});

// ── v16.3 旧正月の期間限定「春節の市」(2027-01-30〜02-14) ──────────────────
Object.assign(I18N.en, { 'みかんの首飾り': 'Mandarin Garland' });
Object.assign(I18N_UI.en, {
  '春節の市 開催中（2月14日まで）': 'Lunar New Year Market is on (until Feb 14)',
  '春節の市 開催中！ ミッションから限定の着せ替えに挑戦': 'Lunar New Year Market is on! Open Missions to earn a limited outfit',
  'みかんの首飾りを手に入れました！ 星ショップのインベントリ（クローゼット）で着られます': 'You got the Mandarin Garland! Wear it from the Star Shop inventory (closet)',
});
Object.assign(I18N_TL.en, {
  '市に出す作物を {} 個 収穫する': 'Harvest {0} crops for the market',
  '達成で限定の着せ替え「みかんの首飾り」と 🌟{}': 'Reward: the limited "Mandarin Garland" + 🌟{0}',
});
