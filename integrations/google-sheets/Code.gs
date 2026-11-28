// Bind this file to the Fennel workbook using Extensions > Apps Script.
const FENNEL_COLUMNS = {
  Meals: ['id','date','meal','name','portion','servings','calories','protein_g','carbs_g','fat_g','source','source_url','barcode','entry_method','updated_at'],
  Goals: ['id','calories','protein_g','carbs_g','fat_g','updated_at']
};
const FENNEL_NUMBERS = ['servings','calories','protein_g','carbs_g','fat_g'];
const FENNEL_DELETIONS = '_Fennel deletions';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fennel')
    .addItem('Show connection key', 'showFennelKey')
    .addToUi();
}

// Direct edits in the Sheets UI also advance the row version.
function onEdit(e) {
  if (!e || !e.range) return;
  const range = e.range;
  const sheet = range.getSheet();
  const fields = FENNEL_COLUMNS[sheet.getName()];
  if (!fields || range.getColumn() >= fields.length || range.getLastRow() < 2) return;
  if (sheet.getRange(1,fields.length).getValue() !== 'updated_at') return;
  const first = Math.max(range.getRow(),2);
  const count = range.getLastRow()-first+1;
  const ids = sheet.getRange(first,1,count,1).getValues();
  const timestamp = new Date().toISOString();
  sheet.getRange(first,fields.length,count,1).setNumberFormat('@').setValues(ids.map(row => [row[0] ? timestamp : '']));
}

function showFennelKey() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  let key;
  lock.waitLock(10000);
  try {
    Object.keys(FENNEL_COLUMNS).forEach(name => fennelSheet_(spreadsheet, name));
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('workbook') !== spreadsheet.getId() || !props.getProperty('key')) {
      key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
      props.setProperties({workbook: spreadsheet.getId(), key: key});
    } else {
      key = props.getProperty('key');
    }
  } finally {
    lock.releaseLock();
  }
  // The key contains hexadecimal characters only.
  const dialog = HtmlService.createHtmlOutput('<p>Paste this key into Fennel’s Google Sheets settings.</p><input aria-label="Connection key" style="width:95%;font:15px monospace" readonly onclick="this.select()" value="' + key + '">')
    .setWidth(440).setHeight(110);
  ui.showModalDialog(dialog, 'Fennel connection key');
}

function doPost(e) {
  let lock;
  try {
    const contents = e && e.postData && e.postData.contents;
    if (typeof contents !== 'string' || contents.length > 20000) fennelFail_('INVALID', 'Invalid request body.');
    let request;
    try { request = JSON.parse(contents); } catch (_) { fennelFail_('INVALID', 'Expected JSON.'); }
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty('key');
    if (!key || !request || typeof request !== 'object' || !fennelEqualKey_(request.token, key)) {
      fennelFail_('UNAUTHORIZED', 'Check the workbook connection key.');
    }
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) fennelFail_('BUSY', 'Workbook is busy. Try again.');
    const book = SpreadsheetApp.openById(props.getProperty('workbook'));
    if (request.action === 'read') {
      return fennelJson_({ok:true, spreadsheetUrl:book.getUrl(), meals:fennelRows_(book,'Meals'), goals:fennelRows_(book,'Goals')});
    }
    if (request.action !== 'upsert' && request.action !== 'delete') fennelFail_('INVALID', 'Unknown action.');
    const result = fennelWrite_(book, request);
    SpreadsheetApp.flush();
    return fennelJson_(result);
  } catch (error) {
    return fennelJson_({ok:false,code:error.fennelCode || 'UNAVAILABLE',error:error.fennelCode ? error.message : 'Google Sheets could not complete the operation.'});
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function fennelEqualKey_(candidate, key) {
  if (typeof candidate !== 'string' || candidate.length !== key.length) return false;
  let different = 0;
  for (let i = 0; i < key.length; i++) different |= key.charCodeAt(i) ^ candidate.charCodeAt(i);
  return different === 0;
}

function fennelFail_(code, message) {
  const error = new Error(message);
  error.fennelCode = code;
  throw error;
}

function fennelJson_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function fennelSheet_(book, table) {
  if (!Object.prototype.hasOwnProperty.call(FENNEL_COLUMNS, table)) fennelFail_('INVALID', 'Unknown tab.');
  const sheet = book.getSheetByName(table);
  const columns = FENNEL_COLUMNS[table];
  if (!sheet || sheet.getMaxColumns() < columns.length ||
      sheet.getRange(1,1,1,columns.length).getDisplayValues()[0].some((value, i) => value !== columns[i])) {
    fennelFail_('INVALID', 'Restore the original headers in the ' + table + ' tab.');
  }
  return sheet;
}

function fennelRecord_(columns, values, zone) {
  const record = {};
  columns.forEach((key, i) => {
    let value = values[i];
    if (value instanceof Date) {
      value = key === 'date' ? Utilities.formatDate(value, zone, 'yyyy-MM-dd') : value.toISOString();
    }
    record[key] = value;
  });
  return record;
}

function fennelRows_(book, table) {
  const sheet = fennelSheet_(book, table);
  const columns = FENNEL_COLUMNS[table];
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  const zone = book.getSpreadsheetTimeZone();
  return sheet.getRange(2,1,count,columns.length).getValues()
    .filter(row => row[0] !== '')
    .map(row => fennelRecord_(columns,row,zone));
}

function fennelId_(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(id)) fennelFail_('INVALID', 'Invalid record ID.');
  return id;
}

function fennelValidate_(table, incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) fennelFail_('INVALID', 'Missing record.');
  const fields = FENNEL_COLUMNS[table];
  const record = {};
  fields.forEach(key => {
    const value = incoming[key];
    if (FENNEL_NUMBERS.indexOf(key) >= 0) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (key === 'servings' && value === 0)) {
        fennelFail_('INVALID', 'Invalid ' + key + '.');
      }
      record[key] = value;
    } else {
      if (value == null && (key === 'barcode' || key === 'source_url')) { record[key] = ''; return; }
      if (typeof value !== 'string' || value.length > 3000) fennelFail_('INVALID','Invalid ' + key + '.');
      record[key] = value;
    }
  });
  fennelId_(record.id);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(record.updated_at) || !Number.isFinite(Date.parse(record.updated_at))) {
    fennelFail_('INVALID', 'Use a UTC ISO timestamp for updated_at.');
  }
  record.updated_at = new Date(record.updated_at).toISOString();
  if (table === 'Meals') {
    if (!/^\d{4}-\d\d-\d\d$/.test(record.date) || !Number.isFinite(Date.parse(record.date)) || new Date(record.date).toISOString().slice(0,10) !== record.date) {
      fennelFail_('INVALID', 'Use YYYY-MM-DD for date.');
    }
    if (!record.meal.trim() || !record.name.trim() || !record.portion.trim()) fennelFail_('INVALID','A meal, food name and portion are required.');
  }
  return record;
}

function fennelFindRow_(sheet, id) {
  const count = sheet.getLastRow() - 1;
  if (count < 1) return 0;
  const found = sheet.getRange(2,1,count,1).createTextFinder(id).matchCase(true).useRegularExpression(false).matchEntireCell(true).findAll();
  if (found.length > 1) fennelFail_('CONFLICT', 'More than one row has this ID.');
  return found.length ? found[0].getRow() : 0;
}

function fennelTombstones_(book, create) {
  let sheet = book.getSheetByName(FENNEL_DELETIONS);
  if (!sheet && create) {
    sheet = book.insertSheet(FENNEL_DELETIONS);
    sheet.getRange(1,1,1,2).setValues([['record_key','version']]);
    sheet.hideSheet();
  }
  if (sheet && sheet.getRange(1,1,1,2).getDisplayValues()[0].join('|') !== 'record_key|version') {
    fennelFail_('CONFLICT', 'Check the Fennel deletions tab.');
  }
  return sheet;
}

function fennelOutputRow_(sheet, columns, position, values) {
  if (position > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  const target = sheet.getRange(position,1,1,columns.length);
  const formats = columns.map(key => FENNEL_NUMBERS.indexOf(key) >= 0 ? '0.########' : '@');
  target.setNumberFormats([formats]);
  // Apps Script treats leading "=" as a formula. A quote forces a literal,
  // including a food label that itself starts with a quote.
  const safeValues = values.map(v => typeof v === 'string' && /^[=+'@-]/.test(v) ? "'" + v : v);
  target.setValues([safeValues]);
}

function fennelWrite_(book, request) {
  const table = request.table;
  const sheet = fennelSheet_(book,table);
  const record = request.action === 'upsert' ? fennelValidate_(table,request.record) : null;
  const id = fennelId_(record ? record.id : request.id);
  const columns = FENNEL_COLUMNS[table];
  const row = fennelFindRow_(sheet,id);
  const existing = row ? fennelRecord_(columns,sheet.getRange(row,1,1,columns.length).getValues()[0],book.getSpreadsheetTimeZone()) : null;
  const success = {ok:true,id:id};
  const key = table + ':' + id;
  const tombs = fennelTombstones_(book,!record && existing);
  const deletedRow = tombs ? fennelFindRow_(tombs,key) : 0;
  if (record && deletedRow) fennelFail_('CONFLICT', 'This record was deleted. Save a new entry instead.');
  if (record && existing && columns.every(c => existing[c] === record[c])) return success;
  if (!record && !existing) return success;
  if (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== (existing ? existing.updated_at : null)) {
    fennelFail_('CONFLICT','This record changed. Refresh your diary.');
  }
  if (record && existing && Date.parse(record.updated_at) <= Date.parse(existing.updated_at)) {
    fennelFail_('CONFLICT','A newer version of this record already exists.');
  }
  if (record) {
    fennelOutputRow_(sheet,columns,row || sheet.getLastRow()+1,columns.map(key => record[key]));
  } else {
    // Writing the marker first prevents a late retry from recreating this ID.
    if (!deletedRow) fennelOutputRow_(tombs,['record_key','version'],tombs.getLastRow()+1,[key,existing.updated_at]);
    sheet.getRange(row,1,1,columns.length).clearContent();
  }
  return success;
}
