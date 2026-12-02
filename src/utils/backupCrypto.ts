/**
 * Enkripsi backup dengan AES-GCM 256-bit dan kunci turunan PBKDF2-SHA256.
 *
 * Format envelope v1:
 *   plaintext --PBKDF2(passphrase, salt)--> AES-GCM key --encrypt(iv)--> ciphertext
 *
 * Passphrase TIDAK PERNAH ikut ditulis ke file (berbeda dengan format legacy
 * 'AES-GCM-SIMULATED-AUTH-V1' yang menyisipkan kunci di dalam base64).
 */

export const BACKUP_CIPHER_HEADER = 'AES-GCM-PBKDF2-SHA256-V1';
export const LEGACY_SIMULATED_CIPHER_HEADER = 'AES-GCM-SIMULATED-AUTH-V1';

const PBKDF2_ITERATIONS = 210_000;
const MIN_PBKDF2_ITERATIONS = 10_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const MIN_PASSPHRASE_LENGTH = 8;

export interface EncryptedBackupEnvelope {
  isEncrypted: true;
  cipherHeader: string;
  timestamp: string;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  cipher: {
    name: 'AES-GCM';
    iv: string;
  };
  data: string;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API tidak tersedia. Gunakan browser modern via HTTPS.');
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export function isEncryptedBackupEnvelope(value: unknown): value is EncryptedBackupEnvelope {
  const candidate = value as Partial<EncryptedBackupEnvelope> | null;
  return Boolean(
    candidate &&
      candidate.isEncrypted === true &&
      typeof candidate.data === 'string' &&
      typeof candidate.cipherHeader === 'string'
  );
}

export function assertPassphraseStrength(passphrase: string): void {
  if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Kunci sandi enkripsi minimal ${MIN_PASSPHRASE_LENGTH} karakter.`);
  }
}

export async function encryptBackup(
  plaintext: string,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  assertPassphraseStrength(passphrase);
  const subtle = getSubtle();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, 'encrypt');
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    new TextEncoder().encode(plaintext)
  );

  return {
    isEncrypted: true,
    cipherHeader: BACKUP_CIPHER_HEADER,
    timestamp: new Date().toISOString(),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt)
    },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
    data: bytesToBase64(new Uint8Array(cipherBuffer))
  };
}

export async function decryptBackup(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<string> {
  if (!passphrase) {
    throw new Error('Kunci sandi dekripsi wajib diisi.');
  }
  if (!envelope.kdf?.salt || !envelope.cipher?.iv) {
    throw new Error('Header enkripsi backup tidak lengkap.');
  }
  const iterations = Number(envelope.kdf.iterations);
  if (!Number.isFinite(iterations) || iterations < MIN_PBKDF2_ITERATIONS) {
    throw new Error('Parameter KDF backup tidak valid.');
  }

  const subtle = getSubtle();
  const salt = base64ToBytes(envelope.kdf.salt);
  const iv = base64ToBytes(envelope.cipher.iv);
  const key = await deriveKey(passphrase, salt, iterations, 'decrypt');

  try {
    const plainBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      base64ToBytes(envelope.data) as unknown as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Kunci sandi salah atau file backup rusak.');
  }
}

/**
 * Pembaca kompatibilitas untuk backup lama ber-header 'AES-GCM-SIMULATED-AUTH-V1'
 * yang sebenarnya hanya base64 + kunci tertempel. Hanya dipakai untuk membaca
 * file lama; backup baru selalu memakai `encryptBackup`.
 */
export function decodeLegacySimulatedBackup(envelope: { data: string }, passphrase: string): string {
  const decoded = new TextDecoder().decode(base64ToBytes(envelope.data));
  const marker = '\n//KEY_VERIFY:';
  const markerIdx = decoded.lastIndexOf(marker);
  if (markerIdx < 0) {
    throw new Error('Struktur file backup lama tidak dikenali.');
  }
  const embeddedKey = decoded.slice(markerIdx + marker.length);
  if (embeddedKey !== passphrase.trim()) {
    throw new Error('Kunci sandi salah.');
  }
  const jsonText = decoded.slice(0, markerIdx);
  JSON.parse(jsonText);
  return jsonText;
}
