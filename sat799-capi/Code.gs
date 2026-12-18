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

function plainCell_(value, maxLen) {
  const text = String(value || '').trim().slice(0, maxLen || 200);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function sha256_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function ensureYogaV2Headers_(sheet) {
  if (!sheet) return;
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
  ensureYogaV2Headers_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 2);
  if (maxRows > 1) {
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(FUNNEL_STATUSES, true)
      .setAllowInvalid(true)
      .build();
    sheet.getRange(2, 5, maxRows - 1, 1).setDataValidation(rule);
  }
  SpreadsheetApp.flush();
  try {
    SpreadsheetApp.getUi().alert('已完成瑜珈試算表 V2 封頂升級（往右新增 Q–U 欄與漏斗狀態下拉，舊資料 0 變動）。');
  } catch (_) {}
}

function isPaidStatus_(status) {
  return PAID_STATUSES.has(String(status || '').trim());
}

function leads_() {
  return SpreadsheetApp.openById(LEADS_BOOK).getSheetByName('Leads');
}

function reply_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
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
      ensureYogaV2Headers_(sheet);
      const last = sheet.getLastRow();
      const match = last > 1 ? sheet.getRange(2, 1, last - 1, 1).createTextFinder(record.code).matchEntireCell(true).findNext() : null;
      if (match) {
        const rowNum = match.getRow();
        const phoneCell = sheet.getRange(rowNum, 6);
        const notifyCell = sheet.getRange(rowNum, 20);
        const wasEmpty = !phoneCell.getValue();
        if (wasEmpty) phoneCell.setValue("'" + digits);
        if (record.request_id && !sheet.getRange(rowNum, 21).getValue()) {
          sheet.getRange(rowNum, 21).setValue("'" + plainCell_(record.request_id, 80));
        }
        SpreadsheetApp.flush();
        if (wasEmpty || notifyCell.getValue() !== '已通知') {
          try {
            const ownerEmail = Session.getEffectiveUser().getEmail();
            const offer = sheet.getRange(rowNum, 3).getValue() || 'sat_2class_799';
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
    ensureYogaV2Headers_(sheet);
    const last = sheet.getLastRow();
    if (last > 1 && sheet.getRange(2, 1, last - 1, 1).createTextFinder(record.code)
      .matchEntireCell(true).findNext()) return reply_(true);
    const reqId = plainCell_(record.request_id, 80);
    if (reqId && last > 1 && sheet.getRange(2, 21, last - 1, 1).createTextFinder(reqId)
      .matchEntireCell(true).findNext()) return reply_(true);
    const fbc = FBC_PATTERN.test(record.fbc || '') ? record.fbc : '';
    const fbp = FBP_PATTERN.test(record.fbp || '') ? record.fbp : '';
    const ua = typeof record.user_agent === 'string' ? record.user_agent.slice(0, 600) : '';
    const utmContent = plainCell_(record.utm_content, 200);
    const utmSource = plainCell_(record.utm_source, 120);
    const utmMedium = plainCell_(record.utm_medium, 120);
    const utmCampaign = plainCell_(record.utm_campaign, 200);
    sheet.appendRow([record.code, new Date(), record.offer, record.value, '已點LINE未傳訊', '',
      fbc, fbp, ua ? "'" + ua : '', '', '', record.code.slice(1) + '_purchase', '', record.page_url, '', utmContent,
      utmSource, utmMedium, utmCampaign, '已點LINE', reqId ? "'" + reqId : '']);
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
    .addItem('執行 V2 試算表安全補欄升級', 'upgradeYogaSheetV2')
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
  if (!e || e.range.getSheet().getName() !== 'Leads' ||
      e.range.getColumn() > 5 || e.range.getLastColumn() < 5 || e.range.getLastRow() < 2) return;
  const sheet = e.range.getSheet();
  const first = Math.max(2, e.range.getRow());
  const count = e.range.getLastRow() - first + 1;
  const entries = sheet.getRange(first, 1, count, 5).getValues();
  const paidAt = sheet.getRange(first, 13, count, 1);
  const times = paidAt.getValues();
  const now = new Date();
  paidAt.setValues(times.map(([value], i) => [
    value || (CODE_PATTERN.test(bookingCode_(entries[i][0])) && isPaidStatus_(entries[i][4]) ? now : '')
  ]));
}

function bookingCode_(value) {
  return String(value || '').trim().toUpperCase();
}

function phoneHash_(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  const normalized = digits.replace(/^09/, '8869');
  if (!/^8869\d{8}$/.test(normalized)) return '';
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normalized)
    .map(value => ((value + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function paidEvent_(row, now) {
  const [rawCode, created, offer, amount, status, phone, fbc, fbp, ua, capiStatus,
    , , recordedPaidAt] = row;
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
  if (Object.keys(userData).length === 0) return null;
  if (ua) userData.client_user_agent = String(ua).slice(0, 600);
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
    const last = sheet.getLastRow();
    const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 15).getValues();
    const codeCounts = new Map();
    for (const row of rows) {
      const code = bookingCode_(row[0]);
      codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
    }
    const now = new Date();
    for (let i = 0; i < rows.length && delivered + failed < 20; i++) {
      const row = rows[i];
      if (!isPaidStatus_(row[4]) || row[9] === '已送出') continue;
      if (codeCounts.get(bookingCode_(row[0])) > 1) {
        sheet.getRange(i + 2, 15).setValue('預約碼重複，請核對並保留同一筆成交紀錄');
        skipped++;
        continue;
      }
      const event = paidEvent_(row, now);
      if (!event) {
        sheet.getRange(i + 2, 15).setValue('請核對預約碼、建立時間、方案、金額、付款時間及手機或歸因資料');
        skipped++;
        continue;
      }
      if (row[12] === '' || row[12] == null) {
        sheet.getRange(i + 2, 13).setValue(now);
        SpreadsheetApp.flush();
      }
      try {
        sendMeta_(token, { data: [event] });
      } catch (error) {
        sheet.getRange(i + 2, 10).setValue('待重試');
        sheet.getRange(i + 2, 15).setValue(error.message.slice(0, 200));
        failed++;
        continue;
      }
      sheet.getRange(i + 2, 10, 1, 3).setValues([['已送出', new Date(), event.event_id]]);
      sheet.getRange(i + 2, 15).clearContent();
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
    ScriptApp.newTrigger('sendWeeklySummaryAuto')
      .timeBased()
      .onWeekDay(ScriptApp.WeekDay.MONDAY)
      .atHour(9)
      .create();
  }
  SpreadsheetApp.getUi().alert('已啟用每週一 09:00 自動結算報表！系統每週一會自動統計過去 7 天各方案表現，寫入「週報彙總」分頁並寄信給您。');
}

function generateWeeklySummary_(showUi) {
  const book = SpreadsheetApp.openById(LEADS_BOOK);
  const sheet = book.getSheetByName('Leads');
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, 6).getValues();
  const now = new Date();
  const start = new Date(now.getTime() - 7 * 86400000);
  const byOffer = {};
  let totalLeads = 0;
  let totalPhone = 0;
  let totalPaid = 0;
  let totalRevenue = 0;

  for (const row of rows) {
    const created = row[1];
    if (!(created instanceof Date) || created < start || created > now) continue;
    const offer = String(row[2] || '未分類').trim();
    const amount = Number(row[3]) || 0;
    const status = String(row[4] || '').trim();
    const phone = String(row[5] || '').trim();
    const paid = isPaidStatus_(status);

    if (!byOffer[offer]) {
      byOffer[offer] = { leads: 0, phone: 0, paid: 0, revenue: 0 };
    }
    byOffer[offer].leads += 1;
    totalLeads += 1;
    if (phone) {
      byOffer[offer].phone += 1;
      totalPhone += 1;
    }
    if (paid) {
      byOffer[offer].paid += 1;
      byOffer[offer].revenue += amount;
      totalPaid += 1;
      totalRevenue += amount;
    }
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
  const offerKeys = Object.keys(byOffer).sort();

  for (const offer of offerKeys) {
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
      '【各方案明細】\n' +
      (lines.length ? lines.join('\n') : '本週尚無新增預約碼資料。') + '\n\n' +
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
