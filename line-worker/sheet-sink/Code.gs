const INQUIRY_TAB = '全通路LINE詢問';
const INQUIRY_COLUMNS = ['更新時間', '預約碼', '狀態', 'LINE 訊息', '來源頁面',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', '金額', 'LINE 事件 ID', '手機', 'LINE使用者ID',
  '姓名', '預約時段'];

const INBOX_BOOKS = {
  yoga: '1j3Aa79g_oJS_hbG7KAdRoH-TMQpGtVb0wfLJQjXMVHk',
  tw: '1bpHxvhuFEg_5p26tKIMtqLFShQQU-mgdNFyE5kMz--A',
};

function doPost(e) {
  const raw = e && e.postData && e.postData.contents;
  if (typeof raw !== 'string' || raw.length > 65536) return result_(false);
  let event;
  try { event = JSON.parse(raw); } catch (_) { return result_(false); }
  if (!event || !['tw', 'yoga'].includes(event.site)) return result_(false);
  if (event.kind === 'inbox') return recordInbox_(event);
  if (raw.length > 12000) return result_(false);
  const click = event.kind === 'click';
  if (!click && (!/^[A-Za-z0-9_-]{1,100}$/.test(event.eventId || '') ||
      typeof event.message !== 'string')) return result_(false);
  const properties = PropertiesService.getScriptProperties();
  const prefix = event.site.toUpperCase();
  const key = properties.getProperty(prefix + '_SINK_TOKEN');
  const bookId = properties.getProperty(prefix + '_BOOK_ID');
  if (!key || !bookId || !sameToken_(key, event.token)) return result_(false);
  const pattern = properties.getProperty(prefix + '_BOOKING_CODE_PATTERN');
  if (!pattern) return result_(false);
  const codes = bookingCodeRegex_(event.site, pattern);
  const data = event.data || {};
  const matches = [...new Set(String(click ? data.code || '' : event.message).match(codes) || [])];
  const code = matches.length === 1 ? matches[0] : '';
  if (click) {
    const origin = event.site === 'yoga' ? 'https://sinyanyoga.com.tw/' : 'https://bojin-expert.com/';
    if (!code || code !== data.code || typeof data.page_url !== 'string' ||
        !data.page_url.startsWith(origin) || data.page_url.length > 500) return result_(false);
    const path = data.page_url.slice(origin.length).split(/[?#]/)[0];
    if (event.site === 'yoga' && /^(sat-yoga-799|yoga-group-799|yoga-1on1-680|ai-observe-399)(?:\.html)?\/?$/.test(path)) {
      return result_(false);
    }
    if (data.action && data.action !== 'update_phone') return result_(false);
    if (data.action === 'update_phone' && !/^09\d{8}$/.test(String(data.phone || ''))) return result_(false);
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return result_(false);
  try {
    const book = SpreadsheetApp.openById(bookId);
    const sheet = book.getSheetByName(INQUIRY_TAB) || book.insertSheet(INQUIRY_TAB);
    if (!sheet.getLastRow()) sheet.appendRow(INQUIRY_COLUMNS);
    const aliases = {'LINE 事件 ID': 'LINE事件ID', '更新時間': '收到時間',
      '狀態': '跟進狀態', '來源頁面': 'LINE點擊頁'};
    const cols = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const col = name => (cols.includes(name) ? cols.indexOf(name) : cols.indexOf(aliases[name])) + 1;
    for (const name of INQUIRY_COLUMNS) {
      if (!col(name)) {
        if (cols.length >= sheet.getMaxColumns()) sheet.insertColumnAfter(sheet.getMaxColumns());
        sheet.getRange(1, cols.length + 1).setValue(name);
        cols.push(name);
      }
    }
    if (INQUIRY_COLUMNS.some(name => !col(name))) return result_(false);
    const last = sheet.getLastRow();
    const find = (name, value) => last > 1
      ? sheet.getRange(2, col(name), last - 1, 1).createTextFinder(value).matchEntireCell(true).findNext()
      : null;
    // Event IDs are kept on the same row as the update so a retry after a lost
    // response cannot append a second inquiry.
    const eventCells = last > 1
      ? sheet.getRange(2, col('LINE 事件 ID'), last - 1, 1).getValues() : [];
    if (!click && eventCells.some(row => String(row[0]).split('\n').includes(event.eventId))) return result_(true);
    const userId = !click && /^[A-Za-z0-9_-]{1,80}$/.test(String(event.userId || '')) ? String(event.userId) : '';
    const findLatest = (name, value) => {
      if (last <= 1 || !value) return null;
      const c = col(name);
      if (c <= 0) return null;
      const vals = sheet.getRange(2, c, last - 1, 1).getValues();
      for (let i = vals.length - 1; i >= 0; i--) {
        if (String(vals[i][0]).trim() === value) return i + 2;
      }
      return null;
    };
    const matchByCode = code ? find('預約碼', code) : null;
    const matchRow = matchByCode ? matchByCode.getRow() : (!click && !code && userId ? findLatest('LINE使用者ID', userId) : null);
    const match = matchRow !== null;
    if (click && data.action === 'update_phone' && !match) return result_(false);
    // 僅記錄「首次詢問」：
    // 1) 同客人／同預約碼若已記錄過首次 LINE 訊息，後續跟進閒聊一律略過（不改時間、不堆疊事件 ID）。
    // 2) 全新無碼訊息須命中新客詢問關鍵字才建列，過濾舊客回 Ok／好／謝謝等日常訊息。
    if (!click) {
      if (match) {
        const existingMsg = String(sheet.getRange(matchRow, col('LINE 訊息')).getValue() || '').trim();
        if (existingMsg) return result_(true);
      } else if (!code && !isFirstInquiryMessage_(event.site, event.message)) {
        return result_(true);
      }
    }
    const target = match ? matchRow : last + 1;
    const range = sheet.getRange(target, 1, 1, cols.length);
    const values = range.getValues()[0];
    const formulas = range.getFormulas()[0];
    const row = values.map((value, i) => formulas[i] || value);
    const set = (name, value) => { row[col(name) - 1] = value; };
    set('更新時間', new Date());
    if (code) set('預約碼', literal_(code));
    if (userId && !row[col('LINE使用者ID') - 1]) set('LINE使用者ID', literal_(userId));
    if (click) {
      if (data.action === 'update_phone') set('手機', literal_(data.phone));
      if (!row[col('狀態') - 1]) set('狀態', '已點LINE未傳訊');
      if (row[col('狀態') - 1] === '待核對來源') set('狀態', '已傳訊詢價');
      set('來源頁面', literal_(data.page_url));
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(name => {
        const value = String(data[name] || '').slice(0, 200);
        if (value) set(name, literal_(value));
      });
    } else {
      const hasSource = Boolean(row[col('來源頁面') - 1]) || Boolean(code);
      const curStatus = String(row[col('狀態') - 1] || '');
      if (hasSource) {
        if (!curStatus || curStatus === '待核對來源' || curStatus === '已點LINE未傳訊') set('狀態', '已傳訊詢價');
      } else if (!curStatus) {
        set('狀態', '待核對來源');
      }
      const prevMsg = String(row[col('LINE 訊息') - 1] || '');
      const cleanNew = event.message.trim();
      // 方案 A（極簡歸因帳本）：保留第 1 則起手式（或帶預約碼的訊息），後續閒聊不塞進文字欄，僅更新時間與自動擷取手機
      if (!prevMsg || matchByCode) {
        set('LINE 訊息', literal_(cleanNew.slice(0, 4000)));
      }
      const phoneMatch = cleanNew.replace(/[\s-]/g, '').match(/09\d{8}/);
      if (phoneMatch && !row[col('手機') - 1]) {
        set('手機', literal_(phoneMatch[0]));
      }
      if (!hasSource && !code) {
        const inferred = inferOfferFromMessage_(event.site, event.message);
        if (inferred) {
          const setIfExistsAndEmpty = (name, val) => {
            const c = col(name);
            if (c > 0 && !row[c - 1]) row[c - 1] = literal_(val);
          };
          setIfExistsAndEmpty('來源分類', inferred.category);
          setIfExistsAndEmpty('接觸方案', inferred.offer);
          setIfExistsAndEmpty('歸因狀態', '無碼自動辨識');
        }
      }
      const priorIds = row[col('LINE 事件 ID') - 1];
      set('LINE 事件 ID', literal_(priorIds ? priorIds + '\n' + event.eventId : event.eventId));
    }
    if (!match) set('金額', '');
    range.setValues([row]);
    SpreadsheetApp.flush();
    // 客人真的傳訊了：同步名單表狀態。失敗不影響詢問紀錄。
    if (!click && code) {
      try { markMessaged_(book, event.site, [code]); } catch (err) { console.error(err); }
    }
    return result_(true);
  } finally {
    lock.releaseLock();
  }
}

const LEAD_LAYOUT = {
  yoga: { tab: 'Leads', code: '預約碼', status: '狀態' },
  tw: { tab: '台灣撥筋成交與預約', code: '預約碼/訂單號', status: '跟進狀態' }
};

// 只把「已點LINE未傳訊」或空白往前推；已預約、已付費等一律不動。
function markMessaged_(book, site, codes) {
  const layout = LEAD_LAYOUT[site];
  const sheet = layout && book.getSheetByName(layout.tab);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(value => String(value).trim());
  const codeCol = head.indexOf(layout.code) + 1;
  const statusCol = head.indexOf(layout.status) + 1;
  if (!codeCol || !statusCol) return 0;
  const wanted = new Set(codes.map(value => String(value).trim().toUpperCase()));
  const values = sheet.getRange(2, codeCol, sheet.getLastRow() - 1, 1).getValues();
  let changed = 0;
  values.forEach((cells, i) => {
    if (!wanted.has(String(cells[0]).trim().toUpperCase())) return;
    const cell = sheet.getRange(i + 2, statusCol);
    const status = String(cell.getValue()).trim();
    if (status && status !== '已點LINE未傳訊') return;
    cell.setValue('已傳訊詢價');
    changed++;
  });
  return changed;
}

// 一次性補登：在編輯器手動執行，把改版前已傳訊的客人補上。
function backfillLeadStatus() {
  const properties = PropertiesService.getScriptProperties();
  ['yoga', 'tw'].forEach(site => {
    const prefix = site.toUpperCase();
    const bookId = properties.getProperty(prefix + '_BOOK_ID');
    const pattern = properties.getProperty(prefix + '_BOOKING_CODE_PATTERN');
    if (!bookId || !pattern) return;
    const book = SpreadsheetApp.openById(bookId);
    const inquiry = book.getSheetByName(INQUIRY_TAB);
    if (!inquiry || inquiry.getLastRow() < 2) return;
    const rows = inquiry.getDataRange().getValues();
    const message = rows[0].indexOf('LINE 訊息');
    if (message < 0) return;
    const codes = [];
    rows.slice(1).forEach(row => {
      const found = [...new Set(String(row[message]).match(bookingCodeRegex_(site, pattern)) || [])];
      if (found.length === 1) codes.push(found[0]);
    });
    console.log(site + ' 補登 ' + markMessaged_(book, site, codes) + ' 筆');
  });
}

function isFirstInquiryMessage_(site, message) {
  const text = String(message || '').trim();
  if (!text) return false;
  if (inferOfferFromMessage_(site, text)) return true;
  return /撥筋|眼周|臉部|頭部|體驗|預約|瑜珈|瑜伽|一對一|團課|課程|價格|價錢|費用|多少錢|收費|空檔|名額|時段|AI|評估|檢測|諮詢|詢問|報名|初學|零基礎/i.test(text);
}

function bookingCodeRegex_(site, propPattern) {
  if (site === 'tw') {
    return new RegExp('(?:' + propPattern + '|#TW\\d{3,4}-[A-Za-z0-9]{4,8})', 'g');
  }
  return new RegExp(propPattern, 'g');
}

function inferOfferFromMessage_(site, message) {
  const text = String(message || '');
  if (site === 'tw') {
    if (text.indexOf('眼周撥筋 30 分鐘') !== -1) return { category: '眼周699廣告（無碼）', offer: 'tw_eye_699' };
    if (text.indexOf('頭部撥筋 60 分鐘') !== -1) return { category: '頭部1280廣告（無碼）', offer: 'tw_head_1280' };
  }
  if (site === 'yoga') {
    if (text.indexOf('週六') !== -1 && text.indexOf('799') !== -1) return { category: '週六799廣告（無碼）', offer: 'sat_yoga_799' };
    if (text.indexOf('一對一') !== -1 && text.indexOf('680') !== -1) return { category: '一對一680廣告（無碼）', offer: 'yoga_1on1_680' };
    if (text.indexOf('AI') !== -1 && (text.indexOf('380') !== -1 || text.indexOf('399') !== -1)) return { category: 'AI觀察399廣告（無碼）', offer: 'ai_observe_399' };
  }
  return null;
}

function recordInbox_(event) {
  const bookId = INBOX_BOOKS[event.site];
  if (!bookId ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(event.eventId || '') ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(event.userId || '') ||
      !/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(event.messageType || '') ||
      !Number.isSafeInteger(event.receivedAt) || event.receivedAt <= 0 ||
      event.receivedAt > 8640000000000000 ||
      typeof event.message !== 'string' || event.message.length > 10000) return result_(false);
  const key = PropertiesService.getScriptProperties().getProperty(event.site.toUpperCase() + '_SINK_TOKEN');
  if (!key || !sameToken_(key, event.token)) return result_(false);

  // Keep the inbox lock separate from the existing inquiry script lock.
  const lock = LockService.getUserLock();
  if (!lock.tryLock(8000)) return result_(false);
  try {
    const sheet = SpreadsheetApp.openById(bookId).getSheetByName('訊息');
    if (!sheet) return result_(false);
    const last = sheet.getLastRow();
    // Keep the idempotency key in the same write as the message.
    const eventNote = 'LINE 事件 ID ' + event.eventId;
    if (last > 1 && sheet.getRange(2, 7, last - 1, 1).createTextFinder(eventNote)
      .matchEntireCell(true).matchCase(true).findNext()) return result_(true);
    sheet.appendRow([new Date(event.receivedAt), event.userId, '', event.messageType,
      event.message ? literal_(event.message) : '', '待處理', eventNote]);
    SpreadsheetApp.flush();
    return result_(true);
  } finally {
    lock.releaseLock();
  }
}

function literal_(text) {
  return "'" + text;
}

function sameToken_(expected, actual) {
  if (typeof actual !== 'string' || actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return diff === 0;
}

function result_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok })).setMimeType(ContentService.MimeType.JSON);
}
