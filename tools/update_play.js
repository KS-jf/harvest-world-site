#!/usr/bin/env node
// tools/update_play.js — ブラウザ体験版 /play/ の置き直し(inbox hw-261201-2)
//
//   node tools/update_play.js <アプリのリポジトリのパス> [ref]
//   例: node tools/update_play.js F:/dev/harvest-world_dev            (ref の既定は origin/main)
//
// やること(アプリの版が上がったら流し直す。アプリ側のリポジトリには何も書かない):
//   1. アプリのリポジトリの <ref> から `git archive` で www/ を一時フォルダへ取り出す(作業ツリーは読まない)
//   2. play/ を空にして写す。体験版が読まない物(下の SKIP)は写さない
//   3. play/index.html を書き換える。どれも「ちょうど 1 か所」でなければ何も置かずに止まる
//        a. 体験版の旗  const WEB_DEMO = false;  →  true
//        b. テレメトリの送信先と合言葉を空にする(体験版は送らないので、公開のリポジトリに値を置かない)
//        c. <title> を体験版の物にし、description・canonical・アイコンを足す
//   4. 写した版を play/VERSION.json に書く(アプリのコミット・APP_VERSION)
//
// 依存: node と git と tar(Windows 10 以降は標準で入っている)。npm の依存は無い。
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
// 書き換えた後の index.html に出てきてよい https:// のホスト。ほかのホストや Apps Script の URL が
// 残っていたら止まる(アプリ側に別名の送信先が増えた時に、気付かずに公開しないため)
const HOSTS_OK = ['apps.apple.com', 'itunes.apple.com', 'eco.mtk.nao.ac.jp', 'ks-jf.github.io'];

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

const appRepo = process.argv[2];
const ref = process.argv[3] || 'origin/main';
if (!appRepo) die('使い方: node tools/update_play.js <アプリのリポジトリのパス> [ref]');
if (!fs.existsSync(appRepo)) die('アプリのリポジトリが見つかりません: ' + appRepo);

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
    if (rel === 'index.html') fs.writeFileSync(dst, html);
    else fs.copyFileSync(path.join(www, rel), dst);
    bytes += fs.statSync(dst).size;
  }

  // 4. 写した版
  const ver = { app_version: mv[1], app_commit: commit, app_commit_date: commitDate, app_ref: ref, skipped: SKIP, files: files.slice().sort() };
  fs.writeFileSync(path.join(PLAY, 'VERSION.json'), JSON.stringify(ver, null, 2) + '\n');

  console.log('play/ を置き直しました: アプリ ' + mv[1] + ' (' + commit.slice(0, 7) + ' / ' + ref + ')');
  console.log('  ' + files.length + ' ファイル + VERSION.json・' + (bytes / 1048576).toFixed(2) + ' MB');
  console.log('  写さなかった物: ' + SKIP.join(', '));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}
