const LEADS_BOOK = '1mSa7lWL2LTL1EA9r0LBGerMcqdCtyUJb-2UYlCQLnPs';
const META_EVENTS_URL = 'https://graph.facebook.com/v24.0/1594348069032790/events';
const SITE_ORIGIN = 'https://sinyanyoga.com.tw/';
const PAID_STATUSES = new Set(['已到店付費 $799', '已到店付費', '已升單']);
const FUNNEL_STATUSES = ['已點LINE未傳訊', '已傳訊詢價', '已預約待到店', '已到店付費', '已升單', '放鳥或封鎖'];
const OFFER_PATTERN = /^[A-Za-z0-9._-]{1,80}$/;
const CODE_PATTERN = /^#Y[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}(?:-UP\d{1,2})?$/;
const MANUAL_CODE_PATTERN = /^#M-\d{8}-\d{3,6}(?:-UP\d{1,2})?$/;
const FBC_PATTERN = /^fb\.\d+\.\d{13}\.[A-Za-z0-9_-]{8,512}$/;
const FBP_PATTERN = /^fb\.\d+\.\d{13}\.\d{1,24}$/;
const YOGA_V2_EXTRA_HEADERS = ['utm_source', 'utm_medium', 'utm_campaign', '通知狀態', 'request_id'];

const UNIFIED_HEADERS = [
  '時間戳記', '預約碼', '方案代碼', '姓名', '手機', '備註', '金額', '狀態',
  'fbc', 'fbp', 'event_id', 'CAPI回傳狀態', '實收時間', 'CAPI回傳時間',
  '通知狀態', 'request_id', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  'user_agent', '來源頁面'
];
const U_COL = Object.fromEntries(UNIFIED_HEADERS.map((name, i) => [name, i + 1]));

function isPaidStatus_(status) {
  return PAID_STATUSES.has(String(status || '').trim());
}

function leads_() {
  return SpreadsheetApp.openById(LEADS_BOOK).getSheetByName('Leads');
}

function isUnifiedLayout_(sheet) {
  return String(sheet.getRange(1, 1).getDisplayValue() || '').trim() === '時間戳記';
}

function plainCell_(value, maxLen) {
  const text = String(value || '').trim().slice(0, maxLen || 200);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function sha256_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function reply_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureYogaV2Headers_(sheet) {
  if (!sheet || isUnifiedLayout_(sheet)) return;
  const q1 = String(sheet.getRange(1, 17).getDisplayValue() || '').trim();
  if (q1 !== YOGA_V2_EXTRA_HEADERS[0]) {
    sheet.getRange(1, 17, 1, YOGA_V2_EXTRA_HEADERS.length).setValues([YOGA_V2_EXTRA_HEADERS]);
    const maxRows = Math.max(sheet.getMaxRows(), 2);
    if (maxRows > 1) {
      sheet.getRange(2, 21, maxRows - 1, 1).setNumberFormat('@');
    }
  }
}

function upgradeYogaSheetV2() {
  const sheet = leads_();
  const unified = isUnifiedLayout_(sheet);
  if (!unified) ensureYogaV2Headers_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 2);
  if (maxRows > 1) {
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(FUNNEL_STATUSES, true)
      .setAllowInvalid(true)
      .build();
    const statusCol = unified ? U_COL['狀態'] : 5;
    sheet.getRange(2, statusCol, maxRows - 1, 1).setDataValidation(rule);
  }
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert('已完成瑜珈試算表下拉選單升級（舊資料 0 變動）。');
}

function migrateYogaLeadsToUnifiedV3() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    SpreadsheetApp.getUi().alert('系統忙碌中，請稍後再試一次。');
    return;
  }
  try {
    const book = SpreadsheetApp.openById(LEADS_BOOK);
    const sheet = book.getSheetByName('Leads');
    if (!sheet) throw new Error('找不到 Leads 分頁');
    let backup = book.getSheetByName('Leads_舊版備份');
    if (isUnifiedLayout_(sheet) && sheet.getLastRow() > 2 && (!backup || sheet.getLastRow() >= backup.getLastRow())) {
      SpreadsheetApp.getUi().alert('這張試算表已經是最新「統一精簡排版」了！');
      return;
    }
    if (!backup) {
      backup = sheet.copyTo(book);
      backup.setName('Leads_舊版備份');
    }
    const sourceSheet = backup;
    const lastRow = sourceSheet.getLastRow();
    const lastCol = Math.max(sourceSheet.getLastColumn(), 23);
    const oldRows = lastRow >= 2 ? sourceSheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
    const newRows = oldRows.map(r => {
      const phone = String(r[5] || '').trim();
      const phoneText = phone ? "'" + phone.replace(/^'/, '') : '';
      const reqId = String(r[20] || '').trim();
      const noteCombined = [r[14], r[22]].map(v => String(v || '').trim()).filter(Boolean).join('｜');
      return [
        r[1] || '',                           // A: 時間戳記
        r[0] || '',                           // B: 預約碼
        r[2] || '',                           // C: 方案代碼
        r[21] || '',                          // D: 姓名 (原 V 欄)
        phoneText,                            // E: 手機
        noteCombined,                         // F: 備註 (原 O 欄 + W 欄合併一格)
        r[3] || '',                           // G: 金額
        r[4] || '',                           // H: 狀態
        r[6] || '',                           // I: fbc
        r[7] || '',                           // J: fbp
        r[11] || '',                          // K: event_id
        r[9] || '',                           // L: CAPI回傳狀態
        r[12] || '',                          // M: 實收時間
        r[10] || '',                          // N: CAPI回傳時間
        r[19] || '',                          // O: 通知狀態
        reqId ? "'" + reqId.replace(/^'/, '') : '', // P: request_id
        r[16] || '',                          // Q: utm_source
        r[17] || '',                          // R: utm_medium
        r[18] || '',                          // S: utm_campaign
        r[15] || '',                          // T: utm_content
        r[8] || '',                           // U: user_agent
        r[13] || ''                           // V: 來源頁面
      ];
    });

    sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).clearDataValidations();
    sheet.clear();
    sheet.getRange(1, 1, 1, UNIFIED_HEADERS.length).setValues([UNIFIED_HEADERS]);
    sheet.getRange(1, 1, 1, UNIFIED_HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    if (newRows.length) {
      sheet.getRange(2, 1, newRows.length, UNIFIED_HEADERS.length).setValues(newRows);
    }
    const maxRows = Math.max(sheet.getMaxRows(), 2);
    if (maxRows > 1) {
      for (const colIdx of [U_COL['預約碼'], U_COL['手機'], U_COL['request_id']]) {
        sheet.getRange(2, colIdx, maxRows - 1, 1).setNumberFormat('@');
      }
      const rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(FUNNEL_STATUSES, true)
        .setAllowInvalid(true)
        .build();
      sheet.getRange(2, U_COL['狀態'], maxRows - 1, 1).setDataValidation(rule);
    }
    SpreadsheetApp.flush();
    SpreadsheetApp.getUi().alert('🎉 搬家成功！\n已自動備份原表到「Leads_舊版備份」，並將前面 8 欄調整為「時間戳記｜預約碼｜方案｜姓名｜手機｜備註｜金額｜狀態」（共 ' + newRows.length + ' 筆舊資料完整保留）。');
  } finally {
    lock.releaseLock();
  }
}

// Public endpoint only accepts interest records. Staff controls payment and Meta upload.
function doPost(e) {
  const raw = e && e.postData && e.postData.contents;
  if (typeof raw !== 'string' || raw.length > 4000) return reply_(false);
  let record;
  try { record = JSON.parse(raw); } catch (_) { return reply_(false); }
  if (!record || typeof record.code !== 'string' || !CODE_PATTERN.test(record.code) ||
      typeof record.page_url !== 'string' || !record.page_url.startsWith(SITE_ORIGIN) || record.page_url.length > 500) {
    return reply_(false);
  }
  if (record.action === 'update_phone') {
    const digits = String(record.phone || '').replace(/[^0-9]/g, '');
    if (!/^09\d{8}$/.test(digits)) return reply_(false);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return reply_(false);
    try {
      const sheet = leads_();
      const unified = isUnifiedLayout_(sheet);
      if (!unified) ensureYogaV2Headers_(sheet);
      const last = sheet.getLastRow();
      const codeCol = unified ? U_COL['預約碼'] : 1;
      const phoneCol = unified ? U_COL['手機'] : 6;
      const offerCol = unified ? U_COL['方案代碼'] : 3;
      const notifyCol = unified ? U_COL['通知狀態'] : 20;
      const reqCol = unified ? U_COL['request_id'] : 21;
      const match = last > 1 ? sheet.getRange(2, codeCol, last - 1, 1).createTextFinder(record.code).matchEntireCell(true).findNext() : null;
      if (match) {
        const rowNum = match.getRow();
        const phoneCell = sheet.getRange(rowNum, phoneCol);
        const notifyCell = sheet.getRange(rowNum, notifyCol);
        const wasEmpty = !phoneCell.getValue();
        if (wasEmpty) phoneCell.setValue("'" + digits);
        if (record.request_id && !sheet.getRange(rowNum, reqCol).getValue()) {
          sheet.getRange(rowNum, reqCol).setValue("'" + plainCell_(record.request_id, 80));
        }
        SpreadsheetApp.flush();
        if (wasEmpty || notifyCell.getValue() !== '已通知') {
          try {
            const ownerEmail = Session.getEffectiveUser().getEmail();
            const offer = sheet.getRange(rowNum, offerCol).getValue() || 'sat_2class_799';
            if (ownerEmail) {
              MailApp.sendEmail({
                to: ownerEmail,
                subject: '🔥 鑫彥瑜珈新名單留手機：' + digits + '（' + record.code + '）',
                body: '有客人從 FB/IG 內建瀏覽器預約彈窗留下手機號碼，請盡快加她的 LINE 確認名額！\n\n' +
                  '預約碼：' + record.code + '\n' +
                  '手機號碼：' + digits + '\n' +
                  '方案：' + offer + '\n' +
                  '來源頁面：' + record.page_url + '\n' +
                  '試算表：https://docs.google.com/spreadsheets/d/' + LEADS_BOOK + '/edit#gid=0'
              });
              notifyCell.setValue('已通知');
            }
          } catch (_) {
            notifyCell.setValue('通知失敗，請查試算表');
          }
        }
        return reply_(true);
      }
      return reply_(false);
    } finally {
      lock.releaseLock();
    }
  }
  if (typeof record.offer !== 'string' || !OFFER_PATTERN.test(record.offer) ||
      typeof record.value !== 'number' || !Number.isFinite(record.value) || record.value <= 0 || record.value > 100000) {
    return reply_(false);
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return reply_(false);
  try {
    const sheet = leads_();
    const unified = isUnifiedLayout_(sheet);
    if (!unified) ensureYogaV2Headers_(sheet);
    const last = sheet.getLastRow();
    const codeCol = unified ? U_COL['預約碼'] : 1;
    const reqCol = unified ? U_COL['request_id'] : 21;
    if (last > 1 && sheet.getRange(2, codeCol, last - 1, 1).createTextFinder(record.code)
      .matchEntireCell(true).findNext()) return reply_(true);
    const reqId = plainCell_(record.request_id, 80);
    if (reqId && last > 1 && sheet.getRange(2, reqCol, last - 1, 1).createTextFinder(reqId)
      .matchEntireCell(true).findNext()) return reply_(true);
    const fbc = FBC_PATTERN.test(record.fbc || '') ? record.fbc : '';
    const fbp = FBP_PATTERN.test(record.fbp || '') ? record.fbp : '';
    const ua = typeof record.user_agent === 'string' ? record.user_agent.slice(0, 600) : '';
    const utmContent = plainCell_(record.utm_content, 200);
    const utmSource = plainCell_(record.utm_source, 120);
    const utmMedium = plainCell_(record.utm_medium, 120);
    const utmCampaign = plainCell_(record.utm_campaign, 200);
    if (unified) {
      sheet.appendRow([
        new Date(), record.code, record.offer, '', '', '', record.value, '已點LINE未傳訊',
        fbc, fbp, record.code.slice(1) + '_purchase', '', '', '',
        '已點LINE', reqId ? "'" + reqId : '', utmSource, utmMedium, utmCampaign, utmContent,
        ua ? "'" + ua : '', record.page_url
      ]);
    } else {
      sheet.appendRow([record.code, new Date(), record.offer, record.value, '已點LINE未傳訊', '',
        fbc, fbp, ua ? "'" + ua : '', '', '', record.code.slice(1) + '_purchase', '', record.page_url, '', utmContent,
        utmSource, utmMedium, utmCampaign, '已點LINE', reqId ? "'" + reqId : '']);
    }
    SpreadsheetApp.flush();
    return reply_(true);
  } finally {
    lock.releaseLock();
  }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Meta CAPI')
    .addItem('測試 Purchase（不回傳正式成交）', 'sendTestPurchase')
    .addItem('回傳已成交名單到 Meta CAPI', 'sendPaidPurchases')
    .addItem('啟用每日 22:00 自動回傳', 'setupDailyAutoSendTrigger')
    .addItem('立即產出／寄送本週結算報表', 'sendWeeklySummaryReport')
    .addItem('啟用每週一 09:00 自動結算報表', 'setupWeeklySummaryTrigger')
    .addItem('測試寄送「客人留手機」即時通知信', 'testPhoneNotifyEmail')
    .addSeparator()
    .addItem('一鍵安全升級為撥筋統一排版（姓名與備註移前）', 'migrateYogaLeadsToUnifiedV3')
    .addToUi();
}

function testPhoneNotifyEmail() {
  const ownerEmail = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({
    to: ownerEmail,
    subject: '✅ 測試成功｜鑫彥瑜珈「客人留手機」0 秒即時通知已開通',
    body: '這是一封測試通知信！\n\n之後只要有客人從 FB/IG 內建瀏覽器預約彈窗留下手機號碼，您會像現在這樣在 0 秒內收到通知信，第一時間加她的 LINE！\n\n試算表：https://docs.google.com/spreadsheets/d/' + LEADS_BOOK + '/edit#gid=0'
  });
  SpreadsheetApp.getUi().alert('已寄出測試通知信到：' + ownerEmail + '\n請檢查手機 Gmail 是否已收到！');
}

function onEdit(e) {
  if (!e || e.range.getSheet().getName() !== 'Leads' || e.range.getLastRow() < 2) return;
  const sheet = e.range.getSheet();
  const unified = isUnifiedLayout_(sheet);
  const statusCol = unified ? U_COL['狀態'] : 5;
  const codeCol = unified ? U_COL['預約碼'] : 1;
  const paidAtCol = unified ? U_COL['實收時間'] : 13;
  if (e.range.getColumn() > statusCol || e.range.getLastColumn() < statusCol) return;
  const first = Math.max(2, e.range.getRow());
  const count = e.range.getLastRow() - first + 1;
  const codes = sheet.getRange(first, codeCol, count, 1).getValues();
  const statuses = sheet.getRange(first, statusCol, count, 1).getValues();
  const paidAt = sheet.getRange(first, paidAtCol, count, 1);
  const times = paidAt.getValues();
  const now = new Date();
  paidAt.setValues(times.map(([value], i) => [
    value || (CODE_PATTERN.test(bookingCode_(codes[i][0])) && isPaidStatus_(statuses[i][0]) ? now : '')
  ]));
}

function bookingCode_(value) {
  return String(value || '').trim().toUpperCase();
}

function phoneHash_(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  const normalized = digits.replace(/^09/, '8869').replace(/^9(\d{8})$/, '8869$1');
  if (!/^8869\d{8}$/.test(normalized)) return '';
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normalized)
    .map(value => ((value + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function paidEventFromFields_(fields, now) {
  const { rawCode, created, offer, amount, status, rawName, phone, fbc, fbp, ua, capiStatus, recordedPaidAt } = fields;
  const code = bookingCode_(rawCode);
  const offerSlug = String(offer || '').trim();
  const numAmount = Number(amount);
  const manual = MANUAL_CODE_PATTERN.test(code);
  if ((!manual && !CODE_PATTERN.test(code)) || !OFFER_PATTERN.test(offerSlug) ||
      !Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 100000 ||
      !isPaidStatus_(status) || capiStatus === '已送出' ||
      !(created instanceof Date) || !Number.isFinite(created.getTime()) || created > now) return null;
  const missingPaidAt = recordedPaidAt === '' || recordedPaidAt == null;
  const paidAt = !manual && missingPaidAt ? now : recordedPaidAt;
  if (!(paidAt instanceof Date) || !Number.isFinite(paidAt.getTime())) return null;
  const age = now.getTime() - paidAt.getTime();
  if (age < 0 || age >= 7 * 86400000 || (!manual && paidAt < created)) return null;
  const userData = {};
  if (FBC_PATTERN.test(fbc || '')) userData.fbc = fbc;
  if (FBP_PATTERN.test(fbp || '')) userData.fbp = fbp;
  const hash = phoneHash_(phone);
  if (manual && !hash) return null;
  if (hash) userData.ph = [hash];
  const nameNorm = String(rawName || '').trim().toLowerCase().replace(/\s+/g, '');
  if (nameNorm) userData.fn = [sha256_(nameNorm)];
  if (Object.keys(userData).length === 0) return null;
  if (ua) userData.client_user_agent = String(ua).replace(/^'/, '').slice(0, 600);
  userData.country = [sha256_('tw')];
  userData.external_id = [sha256_(code)];
  return {
    event_name: 'Purchase',
    event_time: Math.floor(paidAt.getTime() / 1000),
    action_source: 'physical_store',
    event_id: code.slice(1) + '_purchase',
    user_data: userData,
    custom_data: { currency: 'TWD', value: numAmount, content_name: offerSlug }
  };
}

function sendMeta_(token, payload) {
  const response = UrlFetchApp.fetch(META_EVENTS_URL, {
    method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  let body = {};
  try { body = JSON.parse(response.getContentText()); } catch (_) {}
  if (response.getResponseCode() >= 200 && response.getResponseCode() < 300 && body.events_received === 1) return;
  const error = body.error || {};
  throw new Error('Meta HTTP ' + response.getResponseCode() + ' / ' +
    [error.code, error.error_subcode, error.fbtrace_id].filter(Boolean).join(' / '));
}

function sendTestPurchase() {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty('META_CAPI_TOKEN');
  const testCode = properties.getProperty('META_CAPI_TEST_EVENT_CODE');
  if (!token || !/^TEST[A-Za-z0-9_-]+$/.test(testCode || '')) {
    throw new Error('請先在指令碼屬性設定 META_CAPI_TOKEN 和 META_CAPI_TEST_EVENT_CODE。');
  }
  const now = Date.now();
  sendMeta_(token, { test_event_code: testCode, data: [{
    event_name: 'Purchase', event_time: Math.floor(now / 1000), action_source: 'physical_store',
    event_id: 'sat799-test-' + now, user_data: { fbp: 'fb.1.' + now + '.1234567890' },
    custom_data: { currency: 'TWD', value: 799, content_name: 'sat-yoga-799-test' }
  }] });
  SpreadsheetApp.getUi().alert('Meta 已接收測試請求。請到事件管理工具確認看到伺服器 Purchase。');
}

function sendPaidPurchases() {
  sendPaidPurchasesCore_(true);
}

function sendPaidPurchasesAuto() {
  sendPaidPurchasesCore_(false);
}

function setupDailyAutoSendTrigger() {
  const existing = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sendPaidPurchasesAuto');
  if (!existing) {
    ScriptApp.newTrigger('sendPaidPurchasesAuto').timeBased().everyDays(1).atHour(22).create();
  }
  SpreadsheetApp.getUi().alert('已啟用每日 22:00 自動回傳！之後只要改好試算表狀態，系統每晚會自動送出尚未回傳的已付費名單。');
}

function sendPaidPurchasesCore_(showUi) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty('META_CAPI_TOKEN');
  if (!token || properties.getProperty('META_CAPI_LIVE') !== 'true') {
    if (showUi) throw new Error('請先完成測試驗收，再設定 META_CAPI_LIVE=true。');
    return;
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    if (showUi) throw new Error('另一個回傳執行中，請稍後重試。');
    return;
  }
  let delivered = 0;
  let failed = 0;
  let skipped = 0;
  try {
    const sheet = leads_();
    const unified = isUnifiedLayout_(sheet);
    const last = sheet.getLastRow();
    const colCount = unified ? UNIFIED_HEADERS.length : 15;
    const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, colCount).getValues();
    const codeCounts = new Map();
    for (const row of rows) {
      const code = bookingCode_(unified ? row[1] : row[0]);
      codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
    }
    const now = new Date();
    const noteCol = unified ? U_COL['備註'] : 15;
    const paidAtCol = unified ? U_COL['實收時間'] : 13;
    const capiStatusCol = unified ? U_COL['CAPI回傳狀態'] : 10;
    for (let i = 0; i < rows.length && delivered + failed < 20; i++) {
      const row = rows[i];
      const fields = unified ? {
        rawCode: row[1], created: row[0], offer: row[2], amount: row[6], status: row[7],
        rawName: row[3], phone: row[4], fbc: row[8], fbp: row[9], ua: row[20], capiStatus: row[11], recordedPaidAt: row[12]
      } : {
        rawCode: row[0], created: row[1], offer: row[2], amount: row[3], status: row[4],
        rawName: '', phone: row[5], fbc: row[6], fbp: row[7], ua: row[8], capiStatus: row[9], recordedPaidAt: row[12]
      };
      if (!isPaidStatus_(fields.status) || fields.capiStatus === '已送出') continue;
      if (codeCounts.get(bookingCode_(fields.rawCode)) > 1) {
        sheet.getRange(i + 2, noteCol).setValue('預約碼重複，請核對並保留同一筆成交紀錄');
        skipped++;
        continue;
      }
      const event = paidEventFromFields_(fields, now);
      if (!event) {
        sheet.getRange(i + 2, noteCol).setValue('請核對預約碼、建立時間、方案、金額、付款時間及手機或歸因資料');
        skipped++;
        continue;
      }
      if (fields.recordedPaidAt === '' || fields.recordedPaidAt == null) {
        sheet.getRange(i + 2, paidAtCol).setValue(now);
        SpreadsheetApp.flush();
      }
      try {
        sendMeta_(token, { data: [event] });
      } catch (error) {
        sheet.getRange(i + 2, capiStatusCol).setValue('待重試');
        sheet.getRange(i + 2, noteCol).setValue(error.message.slice(0, 200));
        failed++;
        continue;
      }
      if (unified) {
        sheet.getRange(i + 2, U_COL['CAPI回傳狀態']).setValue('已送出');
        sheet.getRange(i + 2, U_COL['CAPI回傳時間']).setValue(new Date());
        sheet.getRange(i + 2, U_COL['event_id']).setValue(event.event_id);
      } else {
        sheet.getRange(i + 2, 10, 1, 3).setValues([['已送出', new Date(), event.event_id]]);
      }
      sheet.getRange(i + 2, noteCol).clearContent();
      SpreadsheetApp.flush();
      delivered++;
    }
  } finally {
    lock.releaseLock();
  }
  if (showUi) {
    SpreadsheetApp.getUi().alert('成功 ' + delivered + ' 筆，待重試 ' + failed + ' 筆，需核對 ' + skipped + ' 筆。每次最多嘗試 20 筆。');
  }
}

function sendWeeklySummaryReport() {
  generateWeeklySummary_(true);
}

function sendWeeklySummaryAuto() {
  generateWeeklySummary_(false);
}

function setupWeeklySummaryTrigger() {
  const existing = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sendWeeklySummaryAuto');
  if (!existing) {
    ScriptApp.newTrigger('sendWeeklySummaryAuto').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).create();
  }
  SpreadsheetApp.getUi().alert('已啟用每週一 09:00 自動結算報表！系統每週一會自動統計過去 7 天各方案表現，寫入「週報彙總」分頁並寄信給您。');
}

function generateWeeklySummary_(showUi) {
  const book = SpreadsheetApp.openById(LEADS_BOOK);
  const sheet = book.getSheetByName('Leads');
  const unified = isUnifiedLayout_(sheet);
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, unified ? 8 : 6).getValues();
  const now = new Date();
  const start = new Date(now.getTime() - 7 * 86400000);
  const byOffer = {};
  let totalLeads = 0, totalPhone = 0, totalPaid = 0, totalRevenue = 0;

  for (const row of rows) {
    const created = unified ? row[0] : row[1];
    if (!(created instanceof Date) || created < start || created > now) continue;
    const offer = String(row[2] || '未分類').trim();
    const amount = Number(unified ? row[6] : row[3]) || 0;
    const status = String(unified ? row[7] : row[4]).trim();
    const phone = String(unified ? row[4] : row[5]).trim();
    const paid = isPaidStatus_(status);

    if (!byOffer[offer]) byOffer[offer] = { leads: 0, phone: 0, paid: 0, revenue: 0 };
    byOffer[offer].leads += 1;
    totalLeads += 1;
    if (phone) { byOffer[offer].phone += 1; totalPhone += 1; }
    if (paid) { byOffer[offer].paid += 1; byOffer[offer].revenue += amount; totalPaid += 1; totalRevenue += amount; }
  }

  let summarySheet = book.getSheetByName('週報彙總');
  if (!summarySheet) {
    summarySheet = book.insertSheet('週報彙總');
    summarySheet.appendRow(['結算時間', '統計區間', '方案', '預約碼筆數', '留手機數', '已到店付費數', '到店率', '已成交金額 (TWD)']);
    summarySheet.setFrozenRows(1);
  }

  const tz = Session.getScriptTimeZone() || 'Asia/Taipei';
  const periodLabel = Utilities.formatDate(start, tz, 'yyyy/MM/dd') + ' ~ ' + Utilities.formatDate(now, tz, 'yyyy/MM/dd');
  const lines = [];
  for (const offer of Object.keys(byOffer).sort()) {
    const s = byOffer[offer];
    const rate = s.leads > 0 ? ((s.paid / s.leads) * 100).toFixed(1) + '%' : '0.0%';
    summarySheet.appendRow([now, periodLabel, offer, s.leads, s.phone, s.paid, rate, s.revenue]);
    lines.push('• ' + offer + '：預約碼 ' + s.leads + ' 筆｜留手機 ' + s.phone + ' 筆｜已到店 ' + s.paid + ' 位（' + rate + '）｜成交 NT$' + s.revenue);
  }
  const totalRate = totalLeads > 0 ? ((totalPaid / totalLeads) * 100).toFixed(1) + '%' : '0.0%';
  summarySheet.appendRow([now, periodLabel, '【合計】', totalLeads, totalPhone, totalPaid, totalRate, totalRevenue]);

  const ownerEmail = Session.getEffectiveUser().getEmail();
  if (ownerEmail) {
    const body = '鑫彥瑜珈每週預約與到店自動結算報表（' + periodLabel + '）\n\n' +
      '【全方案合計】\n' +
      '• 預約碼總筆數：' + totalLeads + ' 筆\n' +
      '• 留手機補登：' + totalPhone + ' 筆\n' +
      '• 已到店付費：' + totalPaid + ' 位（到店率 ' + totalRate + '）\n' +
      '• 已成交金額：NT$' + totalRevenue + '\n\n' +
      '【各方案明細】\n' + (lines.length ? lines.join('\n') : '本週尚無新增預約碼資料。') + '\n\n' +
      '試算表：https://docs.google.com/spreadsheets/d/' + LEADS_BOOK + '/edit';
    MailApp.sendEmail({
      to: ownerEmail,
      subject: '📊 鑫彥瑜珈週報（' + periodLabel + '）：預約 ' + totalLeads + ' 筆 / 到店 ' + totalPaid + ' 位',
      body: body
    });
  }
  if (showUi) {
    SpreadsheetApp.getUi().alert('已完成本週結算！\n預約碼 ' + totalLeads + ' 筆、留手機 ' + totalPhone + ' 筆、已到店 ' + totalPaid + ' 位（NT$' + totalRevenue + '），已寫入「週報彙總」分頁並寄信至 ' + ownerEmail);
  }
}
