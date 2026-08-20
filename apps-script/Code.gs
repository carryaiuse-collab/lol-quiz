/**
 * LCP 鐵粉段位賽 — 排行榜後端
 *
 * 部署：試算表 → 擴充功能 → Apps Script → 貼上本檔 → 部署為網頁應用程式
 *   執行身分：我（擁有者）
 *   誰可以存取：所有人
 * 部署後的 /exec 網址填進 index.html 的 API 常數。
 *
 * 設計原則：對外只存在兩個動作 —— 讀排行榜、送出一筆成績。
 * 沒有刪除端點，所以外部無法清空排行榜（這是相對 Firestore 的主要優勢）。
 */

var SHEET_NAME = 'results';
var HEADERS = [
  'createdAt', 'playerName', 'score', 'rankName', 'rankIcon',
  'correctCount', 'totalQuestions', 'timeTakenSec', 'quizTitle', 'lang', 'answerDetail'
];

var MAX_NAME_LEN = 20;
var MAX_SCORE = 100;
var POINTS_PER_CORRECT = 10;
var TOTAL_QUESTIONS = 10;
var LEADERBOARD_LIMIT = 20;
var MAX_ROWS = 20000;        // 上限，避免無限成長
var DEDUPE_SECONDS = 60;     // 同一筆成績在這段時間內重複送出視為誤觸

// ---------------------------------------------------------------- endpoints

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'leaderboard';
    if (action !== 'leaderboard') return json({ ok: false, error: 'unknown_action' });
    var title = ((e.parameter && e.parameter.title) || '').toString().slice(0, 200);
    var limit = Math.min(Math.max(parseInt((e.parameter && e.parameter.limit) || LEADERBOARD_LIMIT, 10) || LEADERBOARD_LIMIT, 1), 100);
    var board = readLeaderboard_(title, limit);
    return json({ ok: true, rows: board.rows, total: board.total, serverTime: new Date().toISOString() });
  } catch (err) {
    return json({ ok: false, error: 'server_error', detail: String(err).slice(0, 200) });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return json({ ok: false, error: 'empty_body' });

    var body;
    try { body = JSON.parse(e.postData.contents); }
    catch (parseErr) { return json({ ok: false, error: 'bad_json' }); }

    var clean = validate_(body);
    if (clean.error) return json({ ok: false, error: clean.error });

    if (isDuplicate_(clean.data, clean.submissionId)) return json({ ok: true, deduped: true });

    appendResult_(clean.data);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: 'server_error', detail: String(err).slice(0, 200) });
  }
}

// ---------------------------------------------------------------- validation

/**
 * 端點是公開的，任何人都能直接對它送資料，所以前端送來的東西一律不可信。
 * 關鍵檢查是 score 必須等於 correctCount * 10 —— 擋掉「答對 0 題卻送 100 分」。
 */
function validate_(b) {
  if (!b || typeof b !== 'object') return { error: 'bad_payload' };

  var name = String(b.playerName == null ? '' : b.playerName)
    .replace(/[\u0000-\u001f\u007f]/g, '')   // 去掉控制字元
    .trim()
    .slice(0, MAX_NAME_LEN);

  var score = toInt_(b.score);
  var correct = toInt_(b.correctCount);
  var total = toInt_(b.totalQuestions);
  var secs = toInt_(b.timeTakenSec);

  if (score === null || correct === null || total === null || secs === null) return { error: 'not_integer' };
  if (total !== TOTAL_QUESTIONS) return { error: 'bad_total' };
  if (correct < 0 || correct > total) return { error: 'bad_correct' };
  if (score < 0 || score > MAX_SCORE) return { error: 'bad_score' };
  if (score !== correct * POINTS_PER_CORRECT) return { error: 'score_mismatch' };
  if (secs < 0 || secs > 86400) return { error: 'bad_time' };

  var lang = b.lang === 'en' ? 'en' : 'zh';
  var title = String(b.quizTitle == null ? '' : b.quizTitle).slice(0, 200);
  if (!title) return { error: 'bad_title' };

  var detail = '';
  if (b.answerDetail) {
    try { detail = JSON.stringify(b.answerDetail).slice(0, 20000); } catch (ignore) { detail = ''; }
  }

  var submissionId = String(b.submissionId == null ? '' : b.submissionId).slice(0, 64);

  return {
    submissionId: submissionId,
    data: {
      createdAt: new Date(),                 // 伺服器時鐘，不採用前端送的日期
      playerName: name,
      score: score,
      rankName: String(b.rankName == null ? '' : b.rankName).slice(0, 24),
      rankIcon: String(b.rankIcon == null ? '' : b.rankIcon).slice(0, 8),
      correctCount: correct,
      totalQuestions: total,
      timeTakenSec: secs,
      quizTitle: title,
      lang: lang,
      answerDetail: detail
    }
  };
}

function toInt_(v) {
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n) return null;
  return n;
}

/**
 * Catches a client retrying the same submission, not two people who happen to
 * match. The client sends a per-attempt submissionId; only if it is missing do
 * we fall back to hashing the result itself, which at a live event can collide
 * between two different people with short names and the same score and time.
 *
 * 刻意不做全域速率限制：活動現場很多人會在同一分鐘內答完，擋掉真實玩家比較嚴重。
 */
function isDuplicate_(d, submissionId) {
  var cache = CacheService.getScriptCache();
  var basis = submissionId
    ? 'id:' + submissionId
    : [d.playerName, d.score, d.timeTakenSec, d.quizTitle].join('|');
  var key = 'dup_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, basis)
  );
  if (cache.get(key)) return true;
  cache.put(key, '1', DEDUPE_SECONDS);
  return false;
}

// ---------------------------------------------------------------- storage

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function appendResult_(d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);   // a room full of people can finish at once
  try {
    var sh = sheet_();
    if (sh.getLastRow() > MAX_ROWS) throw new Error('sheet_full');
    sh.appendRow(HEADERS.map(function (h) { return d[h]; }));
  } finally {
    lock.releaseLock();
  }
}

function readLeaderboard_(title, limit) {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return { rows: [], total: 0 };

  var values = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  var idx = {};
  HEADERS.forEach(function (h, i) { idx[h] = i; });

  var rows = values
    .filter(function (r) { return !title || String(r[idx.quizTitle]) === title; })
    .map(function (r) {
      var ts = r[idx.createdAt];
      return {
        createdAt: ts instanceof Date ? ts.toISOString() : String(ts || ''),
        playerName: String(r[idx.playerName] || ''),
        score: Number(r[idx.score]) || 0,
        rankIcon: String(r[idx.rankIcon] || ''),
        correctCount: Number(r[idx.correctCount]) || 0,
        totalQuestions: Number(r[idx.totalQuestions]) || TOTAL_QUESTIONS,
        timeTakenSec: Number(r[idx.timeTakenSec]) || 0
      };
    });

  // 分數高者前，同分則用時短者前
  rows.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return a.timeTakenSec - b.timeTakenSec;
  });

  return { rows: rows.slice(0, limit || LEADERBOARD_LIMIT), total: rows.length };
}

// ---------------------------------------------------------------- helpers

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 從編輯器手動跑一次，建立 results 分頁與表頭。 */
function setup() {
  sheet_();
  SpreadsheetApp.getActive().toast('results 分頁已就緒');
}
