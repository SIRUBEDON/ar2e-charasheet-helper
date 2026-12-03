'use strict';

function parseDelimitedRows(text, delimiter) {
    text = String(text).replace(/\r\n?/g, '\n');
    if (text.length > 1024 * 1024 && !confirmLargeImport('貼り付けが1MBを超えています。')) throw new Error('取り込みを中止しました。');
    if (!delimiter) {
      const counts = { '\t': 0, ',': 0, '、': 0 };
      let quoted = false;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '"') { if (quoted && text[i + 1] === '"') i++; else quoted = !quoted; }
        else if (!quoted && text[i] === '\n') break;
        else if (!quoted && Object.hasOwn(counts, text[i])) counts[text[i]]++;
      }
      delimiter = counts['\t'] ? '\t' : counts[','] ? ',' : counts['、'] ? '、' : '\t';
    }
    const rows = [], row = [];
    let cell = '', quoted = false;
    const finishRow = () => {
      row.push(cell); cell = '';
      rows.push(row.splice(0));
    };
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"' && (quoted || !cell.trim())) {
        if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && char === delimiter) { row.push(cell); cell = ''; }
      else if (!quoted && char === '\n') finishRow();
      else cell += char;
    }
    if (quoted) throw new Error('引用符が閉じられていません。貼り付け内容を確認してください。');
    if (cell || row.length || !rows.length) finishRow();
    if (rows.length > 1000 && !confirmLargeImport('貼り付けが1000行を超えています。')) throw new Error('取り込みを中止しました。');
    return rows;
  }

function validateRecords(records, kind, options = {}) {
    for (const [index, record] of records.entries()) {
      if (!record || typeof record !== 'object' || Array.isArray(record) || !Object.hasOwn(record, 'name') || typeof record.name !== 'string' || (!options.stored && !record.name.trim())) throw new Error(`${kind}の${index + 1}件目に名前がありません。`);
      if (record.id != null && !['string', 'number'].includes(typeof record.id)) throw new Error(`${kind}の${index + 1}件目のIDは文字列にしてください。`);
    }
  }


function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'id-' + Math.random().toString(16).slice(2) + '-' + Date.now().toString(16);
  }

function nowIso() {
    return new Date().toISOString();
  }

function isValidIsoTimestamp(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed);
  }

function normalizeTimestamp(value, fallback) {
    return isValidIsoTimestamp(value) ? value : fallback;
  }

function confirmLargeImport(message) {
    return window.confirm(`${message} 件数が多く時間がかかります。続けますか？`);
  }

function stampNewRecord(record, timestamp = nowIso()) {
    record.createdAt = timestamp;
    record.updatedAt = timestamp;
    return record;
  }

function stampExistingRecord(record, raw, timestamp = nowIso()) {
    const createdAt = normalizeTimestamp(raw && raw.createdAt, timestamp);
    record.createdAt = createdAt;
    record.updatedAt = normalizeTimestamp(raw && raw.updatedAt, createdAt);
    return record;
  }



function cloneForDuplicate(record, timestamp = nowIso()) {
    const copy = clone(record);
    copy.id = generateId();
    copy.createdAt = timestamp;
    copy.updatedAt = timestamp;
    return copy;
  }

function normalizeText(value) {
    return String(value ?? '').trim();
  }

function normalizeBoolean(value) {
    if (value === true) return true;
    if (value === false || value == null) return false;
    const text = normalizeText(value).toLowerCase();
    return ['1', 'true', 'yes', 'on', 'y', '有', 'あり', 'はい', '○', 'マジック', 'マジックアイテム'].includes(text);
  }

function searchFold(value) {
    return String(value ?? '')
      .normalize('NFKC')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
      .normalize('NFC');
  }

function toInteger(value) {
    if (value === '' || value == null) return 0;
    const text = String(value).normalize('NFKC').trim().replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '').replace(/\s*G$/i, '');
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) {
      addRuntimeWarning('invalid-number', `数値「${value}」を読み取れず0として扱いました。入力を確認してください。`);
      return 0;
    }
    return Math.trunc(parsed);
  }

function toPositiveInteger(value, fallback) {
    const parsed = toInteger(value);
    return parsed > 0 ? parsed : fallback;
  }

function toNonNegativeInteger(value) {
    const parsed = toInteger(value);
    return parsed > 0 ? parsed : 0;
  }

function isDashMarker(value) {
    return /^[-ー―‐‑‒–—−－]+$/u.test(normalizeText(value));
  }

function formatUserError(error) {
    const message = String(error?.message || error || '');
    const name = String(error?.name || '');
    if (/context.*invalidated|extension context/i.test(message)) return '拡張が更新されました。ページを再読込してください。';
    if (/quota|capacity/i.test(message) || name === 'QuotaExceededError') return '保存容量が不足しています。JSONへ退避するか、バックアップ履歴を削除してください。';
    if (/user (gesture|activation)|transient activation/i.test(message)) return '保存先を選ぶまでに時間がかかり、操作の有効時間を過ぎました。もう一度ボタンを押して、すぐに保存先を選んでください。';
    if (/permission|denied/i.test(message) || ['NotAllowedError', 'SecurityError'].includes(name)) return 'ファイルへのアクセスが許可されていません。ファイルを選び直してください。';
    if (name === 'AbortError') return '操作をキャンセルしました。';
    if (name === 'NotFoundError') return 'ファイルが見つかりません。保存先を確認して選び直してください。';
    return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(message) ? message : '処理を完了できませんでした。入力と保存先を確認してください。';
  }
