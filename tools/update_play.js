#!/usr/bin/env node
// tools/update_play.js — ブラウザ体験版 /play/ の置き直し
//
//   node tools/update_play.js <アプリのリポジトリのパス> [ref]
//   (ref の既定は origin/main)
//
// やること(アプリの版が上がったら流し直す。アプリ側のリポジトリには何も書かない):
//   1. アプリのリポジトリの <ref> から `git archive` で www/ を一時フォルダへ取り出す(作業ツリーは読まない)
//   2. play/ を空にして写す。体験版が読まない物(下の SKIP)は写さない
//   3. play/index.html を書き換える。どれも「ちょうど 1 か所」でなければ何も置かずに止まる
//        a. 体験版の旗  const WEB_DEMO = false;  →  true
//        b. 利用状況の送信先の設定を空にする(体験版は送らない)
//        c. <title> を体験版の物にし、description・canonical・アイコンを足す
//        d. 広告の識別子を空にし、課金の商品 ID と実績 ID の接頭辞を 'demo.' にする
//           (体験版は広告も課金も実績も動かさない)
//        e. 注釈を全部落とす(JS・CSS・HTML・SVG)
//           JS は acorn で注釈の位置を取り、そこだけを消す。消した後に、注釈のほかの字句が 1 つも変わっていないことを確かめる
//   4. 写した版を play/VERSION.json に書く(アプリのコミット・APP_VERSION)
//
// 依存: node と git と tar(Windows 10 以降は標準で入っている)。サイトに npm の依存は足さない。
//       注釈を落とすのに acorn が要る=アプリのリポジトリの node_modules/acorn を借りる(無ければ、そこで npm ci)。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SITE = path.join(__dirname, '..');
const PLAY = path.join(SITE, 'play');
const CANONICAL = 'https://ks-jf.github.io/harvest-world-site/play/';

// 体験版(WEB_DEMO=true)が読まない物。写さない(www/ からの相対パス。末尾 / はフォルダごと)
const SKIP = [
  'autoplay.js', // 開発用の自動プレイ。DEV_MODE の時だけ読む=体験版では閉じている
  'apps/',       // 「同じ作者のほかの作品」のカードの絵。体験版はカードを出さない
];

// 写してよい物(www/ からの相対パス)。SKIP にもここにも無いファイルが www/ に増えていたら止まる
// (公開のリポジトリなので、知らない物を黙って公開しない。増えた物を見てから、どちらかに足す)
const ALLOW = ['index.html', 'i18n.js', 'icon.svg'];
// 書き換えた後の index.html に出てきてよい https:// のホスト。ほかのホストの URL が
// 残っていたら止まる(知らない送信先を、気付かずに公開しないため)
const HOSTS_OK = ['apps.apple.com', 'itunes.apple.com', 'ks-jf.github.io'];

// 中に残っていたら止める語(最後の見張り。注釈を落とした後の全ファイルに当てる)
const MUST_NOT = [/script\.google/i, /com\.ksjf/i, /TODO|FIXME/, /アカウント(停止|凍結|BAN)/i];

function die(msg) { console.error('中止: ' + msg); process.exit(1); }
function run(cmd, args, opt) {
  const r = spawnSync(cmd, args, Object.assign({ encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, opt || {}));
  if (r.error) die(cmd + ' を実行できません: ' + r.error.message);
  if (r.status !== 0) die(cmd + ' ' + args.join(' ') + '\n' + (r.stderr || ''));
  return (r.stdout || '').trim();
}
// ちょうど 1 か所だけ置き換える。0 か所・2 か所以上なら止まる
function replaceOnce(src, re, to, what) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const n = (src.match(g) || []).length;
  if (n !== 1) die(what + ' が ' + n + ' か所(ちょうど 1 か所のはず)。アプリ側の書き方が変わっていないか確かめる');
  return src.replace(re, to);
}
function listFiles(dir, base) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) out = out.concat(listFiles(path.join(dir, e.name), rel));
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

// ── 注釈を落とす ──────────────────────────────────────────────
// JS: acorn が返す注釈の範囲だけを消す。行まるごと注釈の行は行ごと消す。行の途中の物は、
//     ブロック注釈なら空白 1 つ(改行を含むなら改行)に、行注釈なら何も残さない。
//     消した後にもう一度読み、注釈が 0 で、字句の並びが元と同じ(=動きが変わらない)ことを確かめる。
function lexJs(acorn, src, what) {
  const comments = [], tokens = [];
  try {
    acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true,
      onComment: (block, text, start, end) => comments.push({ block, start, end }),
      onToken: (t) => tokens.push(src.slice(t.start, t.end)) });
  } catch (e) { die(what + ' を JS として読めません: ' + e.message); }
  return { comments, tokens };
}
function stripJs(acorn, src, what) {
  const a = lexJs(acorn, src, what);
  let out = '', pos = 0;
  for (const c of a.comments) {
    let s = c.start, e = c.end;
    const ls = src.lastIndexOf('\n', s - 1) + 1;                      // この行の頭
    let le = src.indexOf('\n', e); if (le < 0) le = src.length;        // この行の終わり
    const alone = /^[ \t]*$/.test(src.slice(ls, s)) && /^[ \t\r]*$/.test(src.slice(e, le));
    if (alone && ls >= pos) { out += src.slice(pos, ls); pos = Math.min(le + 1, src.length); continue; }
    let s2 = s; while (s2 > pos && (src[s2 - 1] === ' ' || src[s2 - 1] === '\t')) s2--;   // 手前の空白も落とす
    out += src.slice(pos, s2);
    if (c.block) out += /\n/.test(src.slice(s, e)) ? '\n' : ' ';
    pos = e;
  }
  out += src.slice(pos);
  const b = lexJs(acorn, out, what + '(注釈を落とした後)');
  if (b.comments.length) die(what + ': 注釈が ' + b.comments.length + ' 個残っています');
  if (a.tokens.length !== b.tokens.length) die(what + ': 注釈を落としたら字句の数が変わりました(' + a.tokens.length + ' → ' + b.tokens.length + ')');
  for (let i = 0; i < a.tokens.length; i++) if (a.tokens[i] !== b.tokens[i]) die(what + ': 注釈を落としたら ' + i + ' 番目の字句が変わりました');
  return { text: out, removed: a.comments.length };
}
function stripCss(src) { return src.replace(/\/\*[\s\S]*?\*\//g, ''); }
function stripMarkup(src) { return src.replace(/[ \t]*<!--[\s\S]*?-->[ \t]*\r?\n?/g, ''); }
// index.html: <style>…</style> と、src の無い <script>…</script>(1 つだけ)と、そのほか(HTML)に分けて落とす
function stripHtml(acorn, html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
  if (m.length !== 1) die('src の無い <script> が ' + m.length + ' 個(ちょうど 1 個のはず)');
  const i0 = html.indexOf('<script>') + '<script>'.length, i1 = html.indexOf('</script>', i0);
  const js = stripJs(acorn, html.slice(i0, i1), 'index.html の <script>');
  const outside = (part) => stripMarkup(part.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_, a, css, z) => a + stripCss(css) + z));
  const text = outside(html.slice(0, i0)) + js.text + outside(html.slice(i1));
  if (/<!--/.test(outside(html.slice(0, i0))) || /<!--/.test(outside(html.slice(i1)))) die('HTML の注釈が残っています');
  return { text, removed: js.removed };
}

const appRepo = process.argv[2];
const ref = process.argv[3] || 'origin/main';
if (!appRepo) die('使い方: node tools/update_play.js <アプリのリポジトリのパス> [ref]');
if (!fs.existsSync(appRepo)) die('アプリのリポジトリが見つかりません: ' + appRepo);

let acorn;
try { acorn = require(path.join(path.resolve(appRepo), 'node_modules', 'acorn')); }
catch (e) { die('acorn が読めません(' + path.join(appRepo, 'node_modules', 'acorn') + ')。アプリのリポジトリで npm ci を流してから、もう一度'); }

const commit = run('git', ['-C', appRepo, 'rev-parse', '--verify', ref + '^{commit}']);
const commitDate = run('git', ['-C', appRepo, 'log', '-1', '--format=%cI', commit]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-play-'));
try {
  // 1. 取り出す(改行は変換しない= git に入っている中身のまま)
  run('git', ['-C', appRepo, '-c', 'core.autocrlf=false', 'archive', '--format=tar', '-o', path.join(tmp, 'www.tar'), commit, 'www']);
  run('tar', ['-xf', 'www.tar'], { cwd: tmp }); // 相対パスで渡す(GNU tar は C: をホスト名と読む)
  const www = path.join(tmp, 'www');
  if (!fs.existsSync(path.join(www, 'index.html'))) die('www/index.html が ' + ref + ' にありません');

  // 3. index.html の書き換え(置く前に全部確かめる)
  let html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
  const decl = (html.match(/^[ \t]*const\s+WEB_DEMO\s*=/gm) || []).length;
  if (decl !== 1) die('WEB_DEMO の宣言が ' + decl + ' か所(ちょうど 1 か所のはず)');
  html = replaceOnce(html, /const WEB_DEMO = false;/, 'const WEB_DEMO = true;', '`const WEB_DEMO = false;`');
  html = replaceOnce(html, /^(const TELEMETRY_URL = )'[^'\r\n]*';/m, "$1'';", 'TELEMETRY_URL の行');
  html = replaceOnce(html, /^(const TELEMETRY_KEY = )'[^'\r\n]*';/m, "$1'';", 'TELEMETRY_KEY の行');
  html = replaceOnce(html, /^([ \t]*const APP_KEY = )'[^'\r\n]*';/m, "$1'';", '広告の APP_KEY の行');
  html = replaceOnce(html, /^([ \t]*const AD_UNIT = )'[^'\r\n]*';/m, "$1'';", '広告の AD_UNIT の行');
  html = replaceOnce(html, /^([ \t]*const BANNER_UNIT = )'[^'\r\n]*';/m, "$1'';", '広告の BANNER_UNIT の行');
  html = replaceOnce(html, /^(const GC_ACH_PREFIX=)'[^'\r\n]*';/m, "$1'demo.';", 'GC_ACH_PREFIX の行');
  html = replaceOnce(html, /^(const IAP_PID=)'[^'\r\n]*';/m, "$1'demo.';", 'IAP_PID の行');
  const head = [
    '<title>大農場ワールド ブラウザ体験版 / Harvest World: Idle Farm - Play in your browser</title>',
    '<meta name="description" content="放置農場ゲーム「大農場ワールド」をブラウザでそのまま試せます(ワールド2まで・登録不要)。 / Try Harvest World: Idle Farm right in your browser. The first two worlds, no sign-up.">',
    '<link rel="canonical" href="' + CANONICAL + '">',
    '<link rel="icon" href="../icon.png">',
    '<link rel="apple-touch-icon" href="../icon.png">',
  ].join('\n');
  html = replaceOnce(html, /<title>[^<]*<\/title>/, head, '<title>');
  const mv = html.match(/^const APP_VERSION = '([^']+)';/m);
  if (!mv) die('APP_VERSION が見つかりません');
  // 注釈を落とす(置く前。読めない・字句が変わる時はここで止まる)
  const sh = stripHtml(acorn, html); html = sh.text;
  const i18n = stripJs(acorn, fs.readFileSync(path.join(www, 'i18n.js'), 'utf8'), 'i18n.js');
  const svg = stripMarkup(fs.readFileSync(path.join(www, 'icon.svg'), 'utf8'));
  const outText = { 'index.html': html, 'i18n.js': i18n.text, 'icon.svg': svg };
  for (const name of Object.keys(outText)) for (const re of MUST_NOT) {
    const hit = outText[name].match(re);
    if (hit) die(name + ' に、残してはいけない語が残っています: ' + re + '(' + hit.index + ' 文字目)。台本の書き換えを足す');
  }
  // 外向きの URL の検査(置く前)
  if (/script\.google/i.test(html)) die('書き換えた後の index.html に script.google が残っています(送信先の書き方が変わった？)');
  const hosts = Array.from(new Set((html.match(/https?:\/\/[A-Za-z0-9.-]+/g) || []).map(u => u.replace(/^https?:\/\//, '').toLowerCase())));
  const badHosts = hosts.filter(h => !HOSTS_OK.includes(h));
  if (badHosts.length) die('index.html に知らないホストの URL があります: ' + badHosts.join(', ') + '\n  公開してよい物か確かめてから、台本の HOSTS_OK に足すか、空にする書き換えを足す');

  // 2. play/ を空にして写す
  const skip = (rel) => SKIP.some(s => s.endsWith('/') ? rel.startsWith(s) : rel === s);
  const files = listFiles(www, '').filter(rel => !skip(rel));
  const unknown = files.filter(rel => !ALLOW.includes(rel));
  if (unknown.length) die('www/ に知らないファイルがあります: ' + unknown.join(', ') + '\n  公開してよい物か確かめてから、台本の ALLOW か SKIP に足す');
  for (const need of ['index.html', 'i18n.js', 'icon.svg']) if (!files.includes(need)) die('www/' + need + ' がありません');
  fs.rmSync(PLAY, { recursive: true, force: true });
  let bytes = 0;
  for (const rel of files) {
    const dst = path.join(PLAY, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, outText[rel]);   // ALLOW の 3 つは、どれも注釈を落とした物を書く
    bytes += fs.statSync(dst).size;
  }

  // 4. 写した版
  const ver = { comments_stripped: true, app_version: mv[1], app_commit: commit, app_commit_date: commitDate, app_ref: ref, skipped: SKIP, files: files.slice().sort() };
  fs.writeFileSync(path.join(PLAY, 'VERSION.json'), JSON.stringify(ver, null, 2) + '\n');

  console.log('play/ を置き直しました: アプリ ' + mv[1] + ' (' + commit.slice(0, 7) + ' / ' + ref + ')');
  console.log('  ' + files.length + ' ファイル + VERSION.json・' + (bytes / 1048576).toFixed(2) + ' MB');
  console.log('  写さなかった物: ' + SKIP.join(', '));
  console.log('  落とした JS の注釈: index.html ' + sh.removed + ' 個・i18n.js ' + i18n.removed + ' 個');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}
