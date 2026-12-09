/**
 * Google Apps Script - EleazMead RSVP Web App
 *
 * HOW TO DEPLOY:
 * 1. Open the Google Sheet → Extensions → Apps Script
 * 2. Replace all code with this file's contents
 * 3. Click Deploy → New deployment
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy the Web App URL and paste it into:
 *    src/app/config/sheets.config.ts → gasWebAppUrl
 *
 * BINGO CARD SERIALS (src/app/bingo/cards): the secret behind the serial numbers is created
 * automatically in Script Properties the first time it is needed (BINGO_SERIAL_SECRET, plus
 * ADMIN_SESSION_SECRET for the admin session token). Deploy a NEW version after pulling these actions:
 *   verifyAdmin        - now also returns a signed 8 hour session token
 *   issueBingoSerials  - admin token required; returns signed serials for a new batch
 *   verifyBingoSerial  - open to everyone; says whether a serial was issued here
 * Never change or delete BINGO_SERIAL_SECRET after cards are printed: every serial stops verifying.
 *
 * HOW TO UPDATE:
 * 1. Edit this file in the repo
 * 2. Copy the updated contents into the Apps Script editor
 * 3. Deploy → New deployment (always a new deployment, not "Manage")
 * 4. Update gasWebAppUrl in sheets.config.ts if the URL changed
 *
 * SHEET COLUMN MAPPING (GuestList tab):
 *   A (1) - FullName
 *   B (2) - Guest1Name
 *   C (3) - Guest2Name
 *   D (4) - RSVP_Raw       (JSON)
 *   E (5) - RSVPTotal      (attending count, computed from merged entries)
 *   F (6) - RSVPBeef_Count
 *   G (7) - RSVPFish_Count
 *   H (8) - RSVPSubmittedAt
 *   I (9) - RSVPSubmittedBy
 *   J (10) - FullNameHash_MD5
 *   K (11) - Guest1FullName_MD5
 *   L (12) - Guest2FullName_MD5
 *   M (13) - LetterAddress
 *   N (14) - LetterMessage
 *   O (15) - LetterShowForAll
 *   P (16) - LetterSignedBy
 *   Q (17) - IPAddress       (written by trackAccess)
 *   R (18) - LastAccessedAt  (written by trackAccess)
 *   S (19) - UserAgent       (written by trackAccess)
 *   T (20) - ImageUrl        (public image link for the Guest Letter polaroid; blank = no photo)
 *   U (21) - ImageCaption    (short polaroid caption; blank = no caption)
 *   V (22) - International   (1 = overseas guest, 0 or blank = local; read by the website only,
 *                            to show or hide the Where To Stay section, the travel note and
 *                            which gift QR code is offered. Nothing in this script uses it)
 *
 * LOG COLUMN MAPPING (Log tab):
 *   A (1) - id
 *   B (2) - name
 *   C (3) - event
 *   D (4) - count
 *   E (5) - createdAt
 */

// Bumped to v2 when ImageUrl/ImageCaption (columns T/U) were added, so entries cached
// before those columns existed are never served. The cache stores whole sheet rows
// (getDataRange), so new columns flow through with no other change. The International
// column (V) came after v2: a row cached before it existed is short, the website reads a
// missing column as blank (local), and the cache lapses within 30 minutes, so no bump was
// needed. Bump the suffix again if a column ever has to be seen immediately.
const CACHE_KEY = 'guestList_v2';
const RSVP_DEADLINE_CACHE_KEY = 'rsvpDeadline_v1';
const ADMIN_HASH_CACHE_KEY = 'adminPasswordHash_v1';
const HASH_INDEX_GEN_KEY = 'hashIndexGen_v2';
const CACHE_TTL_SECONDS = 1800; // 30 minutes
const ADMIN_HASH_CACHE_TTL_SECONDS = 21600; // 6 hours (CacheService maximum)
const RSVP_DEADLINE_CACHE_TTL_SECONDS = 21600; // refreshed immediately when the deadline is set

// Paste your spreadsheet ID from the URL:
// https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
const SPREADSHEET_ID = '1t9JPJ29iSUEcVs6px3HBCIQcdZOSwAGo3Yr-qu2rzlU';

/**
 * Reads the GuestList sheet, with a 30-minute in-memory cache via CacheService.
 * Returns rows as string arrays (same shape as getValues() but all values stringified).
 * Call invalidateGuestListCache() after any write to force a fresh read.
 */
function getGuestListCached() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  if (hit) return JSON.parse(hit);

  // LockService prevents concurrent cache-miss reads from all hitting the sheet simultaneously.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // Re-check cache after acquiring lock - another execution may have populated it.
    const hit2 = cache.get(CACHE_KEY);
    if (hit2) return JSON.parse(hit2);

    const values = SpreadsheetApp.openById(SPREADSHEET_ID)
      .getSheetByName('GuestList')
      .getDataRange()
      .getValues()
      .map(function(row) {
        return row.map(function(v) { return v === null || v === undefined ? '' : String(v); });
      });

    try {
      cache.put(CACHE_KEY, JSON.stringify(values), CACHE_TTL_SECONDS);
    } catch (_) {
      // Data exceeds 100KB cache limit - skip caching, serve fresh every time.
    }
    populateHashIndex(values);
    return values;
  } finally {
    lock.releaseLock();
  }
}

function invalidateGuestListCache() {
  const cache = CacheService.getScriptCache();
  cache.remove(CACHE_KEY);
  cache.remove(HASH_INDEX_GEN_KEY);
  // Individual hash entries expire naturally - their gen prefix makes them unreachable.
}

// Writes one cache entry per hash (columns J/K/L) so getGuestByHash is a single cache.get().
// Uses a generation ID so invalidateGuestListCache() can atomically retire all entries at once
// by removing just the gen key - no need to enumerate or pattern-delete individual hash entries.
function populateHashIndex(values) {
  const cache = CacheService.getScriptCache();
  const gen = String(Date.now());
  const entries = {};
  entries[HASH_INDEX_GEN_KEY] = gen;
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const payload = JSON.stringify({ row: row, rowIndex: i + 1 });
    [row[9], row[10], row[11]].forEach(function(h) {
      const key = String(h || '').trim().toLowerCase();
      if (key) entries['hash:' + gen + ':' + key] = payload;
    });
  }
  try {
    cache.putAll(entries, CACHE_TTL_SECONDS);
  } catch (_) {}
}

function getAdminPasswordHashCached() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(ADMIN_HASH_CACHE_KEY);
  if (hit) return hit;
  const hash = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD_HASH');
  if (hash) cache.put(ADMIN_HASH_CACHE_KEY, hash, ADMIN_HASH_CACHE_TTL_SECONDS);
  return hash;
}

function getRsvpDeadlineCached() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(RSVP_DEADLINE_CACHE_KEY);
  if (hit) return hit;
  const value = PropertiesService.getScriptProperties().getProperty('RSVP_DEADLINE');
  if (value && isValidIsoDate(value)) {
    cache.put(RSVP_DEADLINE_CACHE_KEY, value, RSVP_DEADLINE_CACHE_TTL_SECONDS);
    return value;
  }
  return null;
}

/**
 * Keep-warm. Set up a time-based trigger in the GAS editor:
 *   Triggers -> Add Trigger -> keepWarm -> Time-driven -> Minutes timer -> Every 5 minutes
 * This prevents the 5+ second cold-start delay guests would otherwise experience.
 * Also primes the CacheService so the first real request after idle hits the cache, not the sheet.
 */
function keepWarm() {
  getGuestListCached();
}

function onEdit(e) {
  if (e && e.source.getActiveSheet().getName() === 'GuestList') {
    invalidateGuestListCache();
  }
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Admin')
    .addItem('Set admin password', 'setupAdminPasswordHash')
    .addItem('Set RSVP deadline', 'setupRsvpDeadline')
    .addToUi();
}

// ---------------------------------------------------------------------------
// Bingo card serials and admin session tokens
//
// A card serial is EM + BATCH(4) + FREE(1) + SEQ(4) + MAC(8), all Crockford base32 characters
// (digits for SEQ). MAC is the first 40 bits of HMAC-SHA256(BINGO_SERIAL_SECRET, BATCH+FREE+SEQ).
// The secret lives only in Script Properties, so only this script can issue a serial that
// verifies. It is created automatically the first time it is needed.
// ---------------------------------------------------------------------------
const BINGO_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const BINGO_PREFIX = 'EM';
const BINGO_MAX_COUNT = 300;
const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

function getOrCreateSecret(propertyName) {
  const props = PropertiesService.getScriptProperties();
  let value = props.getProperty(propertyName);
  if (!value) {
    value = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    props.setProperty(propertyName, value);
  }
  return value;
}

function bytesToHex(bytes) {
  return bytes.map((b) => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0')).join('');
}

function hmacBytes(message, key) {
  return Utilities.computeHmacSha256Signature(message, key);
}

/** First 40 bits of the signature as 8 base32 characters. */
function bingoMac(payload) {
  const bytes = hmacBytes(payload, getOrCreateSecret('BINGO_SERIAL_SECRET')).slice(0, 5);
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | (bytes[i] & 0xff);
    bits += 8;
    while (bits >= 5) {
      out += BINGO_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A login proof: HMAC of the expiry, keyed by a secret plus the current password hash. */
function adminToken(expiresAt) {
  const key = getOrCreateSecret('ADMIN_SESSION_SECRET') + ':' + getAdminPasswordHashCached();
  return bytesToHex(hmacBytes('admin:' + expiresAt, key));
}

function isValidAdminToken(token, expiresAt) {
  if (!token || !expiresAt || Number(expiresAt) < Date.now()) return false;
  return constantTimeEquals(String(token), adminToken(Number(expiresAt)));
}

function randomBatchCode() {
  let code = '';
  for (let i = 0; i < 4; i++) code += BINGO_ALPHABET[Math.floor(Math.random() * 32)];
  return code;
}

/** Reserves a batch code nobody has used, remembering it so two batches never share one. */
function reserveBatchCode() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const used = (props.getProperty('BINGO_BATCHES') || '').split(',').filter(Boolean);
    let code = randomBatchCode();
    for (let i = 0; i < 50 && used.indexOf(code) !== -1; i++) code = randomBatchCode();
    if (used.indexOf(code) !== -1) throw new Error('batch_codes_exhausted');
    used.push(code);
    props.setProperty('BINGO_BATCHES', used.join(','));
    return code;
  } finally {
    lock.releaseLock();
  }
}

function issueBingoSerials(count, free) {
  const batch = reserveBatchCode();
  const serials = [];
  for (let seq = 1; seq <= count; seq++) {
    const payload = batch + BINGO_ALPHABET[free] + String(seq).padStart(4, '0');
    serials.push(BINGO_PREFIX + payload + bingoMac(payload));
  }
  return { batch: batch, serials: serials };
}

function verifyBingoSerial(serial) {
  const normalized = String(serial || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (normalized.length !== 19 || normalized.indexOf(BINGO_PREFIX) !== 0) return false;
  const payload = normalized.slice(2, 11);
  for (let i = 0; i < payload.length; i++) {
    if (BINGO_ALPHABET.indexOf(payload[i]) === -1) return false;
  }
  if (!/^[0-9]{4}$/.test(payload.slice(5))) return false;
  if (BINGO_ALPHABET.indexOf(payload[4]) > 24) return false;
  return constantTimeEquals(normalized.slice(11), bingoMac(payload));
}

/**
 * Triggered from the Admin menu in the Google Sheet (not the Apps Script editor).
 * Refresh the sheet after saving this script to see the Admin menu appear.
 */
function setupAdminPasswordHash() {
  const password = Browser.inputBox('Admin Setup', 'Enter the admin password to hash and store:', Browser.Buttons.OK_CANCEL);
  if (!password || password === 'cancel') {
    Logger.log('Setup cancelled.');
    return;
  }
  const hash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    password,
    Utilities.Charset.UTF_8,
  )
    .map((b) => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0'))
    .join('');
  PropertiesService.getScriptProperties().setProperty('ADMIN_PASSWORD_HASH', hash);
  CacheService.getScriptCache().put(ADMIN_HASH_CACHE_KEY, hash, ADMIN_HASH_CACHE_TTL_SECONDS);
  Logger.log('Stored ADMIN_PASSWORD_HASH: ' + hash);
  Browser.msgBox('Done', 'Admin password hash stored successfully.', Browser.Buttons.OK);
}

/**
 * Triggered from the Admin menu in the Google Sheet.
 * Stores the last day guests can RSVP (inclusive, until 23:59 SGT) as YYYY-MM-DD in Script Properties.
 * The website locks RSVP submissions and updates once the Singapore date is after this day.
 */
function setupRsvpDeadline() {
  const current = PropertiesService.getScriptProperties().getProperty('RSVP_DEADLINE') || 'not set';
  const input = Browser.inputBox('RSVP Deadline', 'Enter the last day to RSVP (YYYY-MM-DD). Current: ' + current, Browser.Buttons.OK_CANCEL);
  if (!input || input === 'cancel') {
    Logger.log('Setup cancelled.');
    return;
  }
  const value = String(input).trim();
  if (!isValidIsoDate(value)) {
    Browser.msgBox('Invalid date', 'Please use the format YYYY-MM-DD, e.g. 2026-12-16.', Browser.Buttons.OK);
    return;
  }
  PropertiesService.getScriptProperties().setProperty('RSVP_DEADLINE', value);
  CacheService.getScriptCache().put(RSVP_DEADLINE_CACHE_KEY, value, RSVP_DEADLINE_CACHE_TTL_SECONDS);
  Logger.log('Stored RSVP_DEADLINE: ' + value);
  Browser.msgBox('Done', 'RSVP deadline set to ' + value + ' (inclusive, SGT).', Browser.Buttons.OK);
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function generateMd5Hash(input) {
  const value = String(input || '').trim();
  if (!value) return '';

  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, value, Utilities.Charset.UTF_8)
    .map((byte) => {
      const unsignedByte = byte < 0 ? byte + 256 : byte;
      return unsignedByte.toString(16).padStart(2, '0');
    })
    .join('');
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);

    if (payload.action === 'getGuestList') {
      const values = getGuestListCached();
      return ContentService.createTextOutput(JSON.stringify({ values })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (payload.action === 'getGuestByHash') {
      const hash = String(payload.hash || '').trim().toLowerCase();
      if (!hash) {
        return ContentService.createTextOutput(JSON.stringify({ found: false })).setMimeType(
          ContentService.MimeType.JSON,
        );
      }
      // Fast path: check the per-hash index populated by populateHashIndex().
      const cache = CacheService.getScriptCache();
      const gen = cache.get(HASH_INDEX_GEN_KEY);
      const indexed = gen ? cache.get('hash:' + gen + ':' + hash) : null;
      if (indexed) {
        const data = JSON.parse(indexed);
        return ContentService.createTextOutput(
          JSON.stringify({ found: true, row: data.row, rowIndex: data.rowIndex }),
        ).setMimeType(ContentService.MimeType.JSON);
      }
      // Slow path: index was cold or invalidated - reload sheet (repopulates index) then retry.
      const values = getGuestListCached();
      const gen2 = cache.get(HASH_INDEX_GEN_KEY);
      const indexed2 = gen2 ? cache.get('hash:' + gen2 + ':' + hash) : null;
      if (indexed2) {
        const data = JSON.parse(indexed2);
        return ContentService.createTextOutput(
          JSON.stringify({ found: true, row: data.row, rowIndex: data.rowIndex }),
        ).setMimeType(ContentService.MimeType.JSON);
      }
      // Final fallback: linear scan in case putAll failed and hash index was never populated.
      for (let i = 1; i < values.length; i++) {
        const row = values[i];
        const j = String(row[9] || '').trim().toLowerCase();
        const k = String(row[10] || '').trim().toLowerCase();
        const l = String(row[11] || '').trim().toLowerCase();
        if ((j && j === hash) || (k && k === hash) || (l && l === hash)) {
          return ContentService.createTextOutput(
            JSON.stringify({ found: true, row: row, rowIndex: i + 1 }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ found: false })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (payload.action === 'clearCache') {
      const stored = getAdminPasswordHashCached();
      const authorized = stored !== null && stored === payload.passwordHash;
      if (!authorized) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'unauthorized' })).setMimeType(
          ContentService.MimeType.JSON,
        );
      }
      invalidateGuestListCache();
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (payload.action === 'getRsvpDeadline') {
      return ContentService.createTextOutput(
        JSON.stringify({ deadline: getRsvpDeadlineCached() }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'verifyAdmin') {
      const stored = getAdminPasswordHashCached();
      const authorized = stored !== null && stored === payload.passwordHash;
      const result = { authorized: authorized };
      if (authorized) {
        result.expiresAt = Date.now() + ADMIN_TOKEN_TTL_MS;
        result.token = adminToken(result.expiresAt);
      }
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (payload.action === 'issueBingoSerials') {
      const count = Number(payload.count);
      const free = Number(payload.free);
      if (!isValidAdminToken(payload.token, payload.expiresAt)) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'unauthorized' })).setMimeType(
          ContentService.MimeType.JSON,
        );
      }
      if (!(count >= 1 && count <= BINGO_MAX_COUNT) || !(free >= 0 && free <= 24) || count % 1 || free % 1) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'bad_request' })).setMimeType(
          ContentService.MimeType.JSON,
        );
      }
      const issued = issueBingoSerials(count, free);
      return ContentService.createTextOutput(
        JSON.stringify({ status: 'ok', batch: issued.batch, serials: issued.serials }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'verifyBingoSerial') {
      return ContentService.createTextOutput(
        JSON.stringify({ valid: verifyBingoSerial(payload.serial) }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'trackAccess') {
      const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      const guestSheet = ss.getSheetByName('GuestList');
      const row = payload.rowIndex;
      guestSheet.getRange(row, 17).setValue(payload.ipAddress);    // Q - IPAddress
      guestSheet.getRange(row, 18).setValue(payload.lastAccessedAt); // R - LastAccessedAt
      guestSheet.getRange(row, 19).setValue(payload.userAgent);    // S - UserAgent

      const logSheet = ss.getSheetByName('Log');
      const event =
        'IP: [' +
        payload.ipAddress +
        '], LastAccessed: [' +
        payload.lastAccessedAt +
        '], UserAgent: [' +
        payload.userAgent +
        ']';
      logSheet.appendRow([Utilities.getUuid(), payload.name, event, 0, payload.lastAccessedAt]);

      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    if (payload.action === 'updateRsvp') {
      invalidateGuestListCache();
      const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
      const guestSheet = ss.getSheetByName('GuestList');
      const row = payload.rowIndex;

      // Compute grand total from merged rsvpRaw (source of truth)
      const allEntries = Object.values(JSON.parse(payload.rsvpRaw)).flat();
      const grandTotal = allEntries.filter((e) => e.RSVP).length;

      guestSheet.getRange(row, 4).setValue(payload.rsvpRaw); // D - RSVP_Raw
      guestSheet.getRange(row, 5).setValue(grandTotal); // E - RSVPTotal
      guestSheet.getRange(row, 6).setValue(payload.rsvpBeefCount); // F - RSVPBeef_Count
      guestSheet.getRange(row, 7).setValue(payload.rsvpFishCount); // G - RSVPFish_Count
      guestSheet.getRange(row, 8).setValue(payload.rsvpSubmittedAt); // H - RSVPSubmittedAt
      guestSheet.getRange(row, 9).setValue(payload.rsvpSubmittedBy); // I - RSVPSubmittedBy

      // Append log row
      const logSheet = ss.getSheetByName('Log');
      const log = payload.log;
      logSheet.appendRow([log.id, log.name, log.event, log.count, log.createdAt]);

      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(
        ContentService.MimeType.JSON,
      );
    }

    return ContentService.createTextOutput(
      JSON.stringify({ status: 'unknown_action' }),
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: 'error', message: err.message }),
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function findGenerateMd5HashCells() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const results = [];
  ss.getSheets().forEach(function(sheet) {
    const formulas = sheet.getDataRange().getFormulas();
    formulas.forEach(function(row, r) {
      row.forEach(function(formula, c) {
        if (formula.toLowerCase().includes('generatemd5hash')) {
          results.push(sheet.getName() + '!' + sheet.getRange(r + 1, c + 1).getA1Notation() + ': ' + formula);
        }
      });
    });
  });
  Logger.log(results.length ? results.join('\n') : 'None found');
}

function checkCacheSize() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet()
    .getSheetByName('GuestList')
    .getDataRange()
    .getValues();
  const json = JSON.stringify(sheet);
  Logger.log('Size: ' + json.length + ' bytes (' + (json.length / 1024).toFixed(1) + ' KB)');
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(
    ContentService.MimeType.JSON,
  );
}