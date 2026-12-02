import { useCallback, useEffect, useRef } from 'react';
import { AppState } from '../types';
import { auth } from '../utils/firebaseSync';
import {
  createSecurityAuditEntry,
  hashPasswordSlow,
  isLegacyPlaintextSecret,
  LEGACY_DEFAULT_ADMIN_PIN,
  validatePasswordStrength
} from '../utils/security';

interface UseAdminPinMigrationParams {
  adminPin: string;
  setState: (updater: (prev: AppState) => AppState) => void;
  showToast: (msg: string, isError?: boolean) => void;
  stateRef: React.MutableRefObject<AppState>;
}

export interface AdminPinManagement {
  handleChangePin: (newPin: string) => Promise<void>;
}

/**
 * Migrasi PIN administrator lama:
 * - PIN default pabrik ('12345678') dibuang total.
 * - PIN plaintext lain di-hash ke PBKDF2 sekali saat state dimuat.
 * Sekaligus menyediakan handler ganti PIN agar tidak menumpuk di hook UI induk.
 */
export function useAdminPinMigration({
  adminPin,
  setState,
  showToast,
  stateRef
}: UseAdminPinMigrationParams): AdminPinManagement {
  const noticeShownRef = useRef(false);

  useEffect(() => {
    if (!isLegacyPlaintextSecret(adminPin)) return;

    if (adminPin.trim() === LEGACY_DEFAULT_ADMIN_PIN) {
      setState(prev => (prev.adminPin === adminPin ? { ...prev, adminPin: '' } : prev));
      if (!noticeShownRef.current) {
        noticeShownRef.current = true;
        showToast('PIN default pabrik dinonaktifkan. Atur PIN administrator baru lewat menu Admin.', true);
      }
      return;
    }

    let cancelled = false;
    void hashPasswordSlow(adminPin)
      .then(hashed => {
        if (cancelled) return;
        setState(prev => (prev.adminPin === adminPin ? { ...prev, adminPin: hashed } : prev));
      })
      .catch(() => {
        if (cancelled) return;
        showToast('Gagal memigrasikan PIN lama ke hash PBKDF2. Set ulang PIN administrator.', true);
      });

    return () => {
      cancelled = true;
    };
  }, [adminPin, setState, showToast]);

  const handleChangePin = useCallback(
    async (newPin: string) => {
      const check = validatePasswordStrength(newPin);
      if (!check.isValid) {
        showToast(check.message || 'PIN/Password minimal 8 karakter.', true);
        return;
      }
      const hashed = await hashPasswordSlow(newPin);
      const audit = createSecurityAuditEntry({
        eventType: 'PASSWORD_CHANGE',
        userEmail:
          stateRef.current.currentAdminUser?.email || auth.currentUser?.email || 'admin',
        role: 'ADMINISTRATOR',
        notes: 'PIN/Password Administrator diperbarui (PBKDF2-SHA256)'
      });
      setState(prev => ({
        ...prev,
        adminPin: hashed,
        securityLogs: [audit, ...(prev.securityLogs || [])].slice(0, 100)
      }));
    },
    [setState, showToast, stateRef]
  );

  return { handleChangePin };
}
