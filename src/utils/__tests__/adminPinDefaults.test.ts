import { describe, expect, it } from 'vitest';
import { getCleanBlankState, getSampleState } from '../storage';
import {
  isHashedSecret,
  isLegacyPlaintextSecret,
  LEGACY_DEFAULT_ADMIN_PIN
} from '../security';

describe('admin PIN defaults', () => {
  it('ships no usable factory PIN in the initial states', () => {
    expect(getCleanBlankState().adminPin).toBe('');
    expect(getSampleState().adminPin).toBe('');
  });

  it('flags the legacy factory PIN and plaintext secrets as needing migration', () => {
    expect(isLegacyPlaintextSecret(LEGACY_DEFAULT_ADMIN_PIN)).toBe(true);
    expect(isLegacyPlaintextSecret('sandi-lama-operator')).toBe(true);
    expect(isLegacyPlaintextSecret('')).toBe(false);
    expect(isLegacyPlaintextSecret('   ')).toBe(false);
  });

  it('does not treat a PBKDF2 hash as a plaintext secret', () => {
    const hashed = 'pbkdf2_sha256$210000$abcdef0123456789$deadbeef';
    expect(isHashedSecret(hashed)).toBe(true);
    expect(isLegacyPlaintextSecret(hashed)).toBe(false);
  });
});
