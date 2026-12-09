import { SERIAL_ALPHABET, formatSerial, parseSerial } from '../serial/bingo-serial';

// Apps Script's HMAC is synchronous, and the browser's own is not, so this is a plain SHA-256.
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256(data: Uint8Array): number[] {
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const length = data.length;
  const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[length] = 0x80;
  new DataView(padded.buffer).setUint32(padded.length - 4, length * 8, false);
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Array<number>(64);
  for (let block = 0; block < padded.length; block += 64) {
    const view = new DataView(padded.buffer, block, 64);
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 =
        (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  return h.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
}

function hmacSha256(key: Uint8Array, message: Uint8Array): number[] {
  const block = key.length > 64 ? Uint8Array.from(sha256(key)) : key;
  const inner = new Uint8Array(64 + message.length);
  const outer = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) {
    inner[i] = (block[i] ?? 0) ^ 0x36;
    outer[i] = (block[i] ?? 0) ^ 0x5c;
  }
  inner.set(message, 64);
  outer.set(sha256(inner), 64);
  return sha256(outer);
}

const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');

describe('test helper: HMAC-SHA256', () => {
  it('matches the published test vectors', () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(hex(sha256(text('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hex(hmacSha256(text('key'), text('The quick brown fox jumps over the lazy dog')))).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });
});

/**
 * Runs the real scripts/google-apps-script.js against small stand-ins for Google's services, so
 * the serial signing the backend does is tested together with the parsing the website does.
 */
interface Backend {
  issueBingoSerials(count: number, free: number): { batch: string; serials: string[] };
  verifyBingoSerial(serial: string): boolean;
  adminToken(expiresAt: number): string;
  isValidAdminToken(token: string, expiresAt: number): boolean;
  properties: Map<string, string>;
  cache: Map<string, string>;
}

interface NodeProcess {
  getBuiltinModule(name: 'node:fs'): { readFileSync(path: string, encoding: 'utf8'): string };
}

/** Reads the Apps Script file with Node's own fs (the unit tests run in Node, from the repo root). */
function readScript(): string {
  const { process } = globalThis as unknown as { process: NodeProcess };
  return process.getBuiltinModule('node:fs').readFileSync('scripts/google-apps-script.js', 'utf8');
}

function loadBackend(): Backend {
  const properties = new Map<string, string>([['ADMIN_PASSWORD_HASH', 'a'.repeat(64)]]);
  const cache = new Map<string, string>();
  const stand_ins = {
    Utilities: {
      getUuid: () => globalThis.crypto.randomUUID(),
      computeHmacSha256Signature: (message: string, key: string) =>
        hmacSha256(new TextEncoder().encode(key), new TextEncoder().encode(message)).map((b) =>
          b > 127 ? b - 256 : b,
        ),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => properties.get(k) ?? null,
        setProperty: (k: string, v: string) => void properties.set(k, v),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => void cache.set(k, v),
      }),
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }),
    },
  };
  const factory = new Function(
    ...Object.keys(stand_ins),
    `${readScript()}\nreturn { issueBingoSerials, verifyBingoSerial, adminToken, isValidAdminToken };`,
  );
  return { ...factory(...Object.values(stand_ins)), properties, cache } as Backend;
}

describe('Apps Script serial signing', () => {
  let backend: Backend;
  beforeEach(() => (backend = loadBackend()));

  it('issues serials the website can read, in one batch, numbered from 1', () => {
    const { batch, serials } = backend.issueBingoSerials(50, 7);
    expect(serials.length).toBe(50);
    serials.forEach((serial, index) => {
      const parts = parseSerial(serial);
      expect(parts).toEqual({ batch, free: 7, seq: index + 1, mac: serial.slice(11) });
    });
    expect(new Set(serials).size).toBe(50);
  });

  it('verifies the serials it issued, in any spacing or case', () => {
    const { serials } = backend.issueBingoSerials(20, 12);
    for (const serial of serials) {
      expect(backend.verifyBingoSerial(serial)).toBe(true);
      expect(backend.verifyBingoSerial(formatSerial(serial).toLowerCase())).toBe(true);
    }
  });

  it('refuses a serial with any character changed', () => {
    const [serial] = backend.issueBingoSerials(1, 12).serials;
    for (let i = 2; i < serial.length; i++) {
      for (const replacement of [...SERIAL_ALPHABET].filter((c) => c !== serial[i]).slice(0, 4)) {
        const forged = serial.slice(0, i) + replacement + serial.slice(i + 1);
        expect(backend.verifyBingoSerial(forged)).toBe(false);
      }
    }
  });

  it('refuses a made-up serial, a bumped card number and a different free slot', () => {
    const { batch, serials } = backend.issueBingoSerials(3, 12);
    expect(backend.verifyBingoSerial(`EM${batch}C00040000000000`)).toBe(false);
    const bumped = serials[0].replace(/(.{7})0001/, '$10002');
    expect(backend.verifyBingoSerial(bumped)).toBe(false);
    const moved = serials[0].slice(0, 6) + 'D' + serials[0].slice(7);
    expect(backend.verifyBingoSerial(moved)).toBe(false);
    for (const junk of ['', 'EM', 'hello', 'EM-XXXX-XXXXX-XXXX-XXXX', null as unknown as string]) {
      expect(backend.verifyBingoSerial(junk)).toBe(false);
    }
  });

  it('never reuses a batch code', () => {
    const batches = new Set<string>();
    for (let i = 0; i < 200; i++) batches.add(backend.issueBingoSerials(1, 0).batch);
    expect(batches.size).toBe(200);
  });

  it('stops accepting serials once its secret changes', () => {
    const { serials } = backend.issueBingoSerials(2, 12);
    backend.properties.set('BINGO_SERIAL_SECRET', 'a different secret');
    expect(backend.verifyBingoSerial(serials[0])).toBe(false);
  });

  it('keeps the secret in script properties and never in a serial', () => {
    const { serials } = backend.issueBingoSerials(1, 12);
    const secret = backend.properties.get('BINGO_SERIAL_SECRET')!;
    expect(secret.length).toBeGreaterThan(60);
    expect(serials[0]).not.toContain(secret.slice(0, 8));
  });

  describe('admin session token', () => {
    it('is valid for its own expiry and no other', () => {
      const expiresAt = Date.now() + 60_000;
      const token = backend.adminToken(expiresAt);
      expect(backend.isValidAdminToken(token, expiresAt)).toBe(true);
      expect(backend.isValidAdminToken(token, expiresAt + 1000)).toBe(false);
    });

    it('is refused once expired, empty or altered', () => {
      const past = Date.now() - 1000;
      expect(backend.isValidAdminToken(backend.adminToken(past), past)).toBe(false);
      const expiresAt = Date.now() + 60_000;
      const token = backend.adminToken(expiresAt);
      expect(backend.isValidAdminToken('', expiresAt)).toBe(false);
      expect(
        backend.isValidAdminToken(
          token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'),
          expiresAt,
        ),
      ).toBe(false);
    });

    it('stops working when the admin password changes', () => {
      const expiresAt = Date.now() + 60_000;
      const token = backend.adminToken(expiresAt);
      // What setupAdminPasswordHash() does: store the new hash and refresh its cache copy.
      backend.properties.set('ADMIN_PASSWORD_HASH', 'b'.repeat(64));
      backend.cache.set('adminPasswordHash_v1', 'b'.repeat(64));
      expect(backend.isValidAdminToken(token, expiresAt)).toBe(false);
    });
  });
});
