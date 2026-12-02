import { describe, expect, it } from 'vitest';
import {
  BACKUP_CIPHER_HEADER,
  decodeLegacySimulatedBackup,
  decryptBackup,
  encryptBackup,
  isEncryptedBackupEnvelope
} from '../backupCrypto';

describe('backupCrypto (AES-GCM + PBKDF2)', () => {
  it('encrypts and decrypts a backup without leaking plaintext or passphrase', async () => {
    const plaintext = JSON.stringify({
      meta: { scope: 'ALL_DATA' },
      master: { materials: [{ id: 'mat_1', name: 'Gula Rafinasi' }] }
    });
    const passphrase = 'rahasia-pabrik-2026';

    const envelope = await encryptBackup(plaintext, passphrase);
    expect(envelope.cipherHeader).toBe(BACKUP_CIPHER_HEADER);
    expect(isEncryptedBackupEnvelope(envelope)).toBe(true);

    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain('Gula Rafinasi');
    expect(serialized).not.toContain(passphrase);
    expect(serialized).not.toContain('KEY_VERIFY');

    await expect(decryptBackup(envelope, passphrase)).resolves.toBe(plaintext);
  });

  it('rejects the wrong passphrase', async () => {
    const envelope = await encryptBackup('{"a":1}', 'rahasia-pabrik-2026');
    await expect(decryptBackup(envelope, 'rahasia-pabrik-2025')).rejects.toThrow(/Kunci sandi salah/);
  });

  it('rejects passphrases shorter than 8 characters', async () => {
    await expect(encryptBackup('{}', 'pendek')).rejects.toThrow(/minimal 8 karakter/);
  });

  it('rejects tampered ciphertext', async () => {
    const envelope = await encryptBackup('{"a":1}', 'rahasia-pabrik-2026');
    const tampered = { ...envelope, data: envelope.data.slice(0, -4) + 'AAAA' };
    await expect(decryptBackup(tampered, 'rahasia-pabrik-2026')).rejects.toThrow(/Kunci sandi salah/);
  });

  it('still reads legacy simulated backups so old files can be migrated', () => {
    const json = '{"meta":{"scope":"ALL_DATA"}}';
    const legacyKey = 'sandi-lama-2025';
    const legacyEnvelope = {
      data: btoa(unescape(encodeURIComponent(`${json}\n//KEY_VERIFY:${legacyKey}`)))
    };

    expect(decodeLegacySimulatedBackup(legacyEnvelope, legacyKey)).toBe(json);
    expect(() => decodeLegacySimulatedBackup(legacyEnvelope, 'sandi-lain')).toThrow(/Kunci sandi salah/);
  });
});
