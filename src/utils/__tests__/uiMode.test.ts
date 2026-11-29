import { describe, expect, it } from 'vitest';
import {
  canRoleToggleUiMode,
  DESKTOP_ADMIN_BREAKPOINT_PX,
  OperatorSpokeId,
  resolveDefaultUiMode
} from '../uiMode';

describe('Dual-Mode UX resolution (uiMode)', () => {
  it('defaults to operator mode for OPERATOR regardless of viewport width', () => {
    expect(resolveDefaultUiMode('OPERATOR', 1440)).toBe('operator');
    expect(resolveDefaultUiMode('OPERATOR', 1024)).toBe('operator');
    expect(resolveDefaultUiMode('OPERATOR', 390)).toBe('operator');
  });

  it('defaults to operator mode for supervisory/admin roles when viewport < 1024px', () => {
    expect(resolveDefaultUiMode('ADMINISTRATOR', DESKTOP_ADMIN_BREAKPOINT_PX - 1)).toBe('operator');
    expect(resolveDefaultUiMode('SUPERVISOR', 768)).toBe('operator');
    expect(resolveDefaultUiMode('UNIT_HEAD', 390)).toBe('operator');
    expect(resolveDefaultUiMode('MANAGEMENT', 640)).toBe('operator');
  });

  it('defaults to admin command center mode for supervisory/admin roles when viewport >= 1024px', () => {
    expect(resolveDefaultUiMode('ADMINISTRATOR', DESKTOP_ADMIN_BREAKPOINT_PX)).toBe('admin');
    expect(resolveDefaultUiMode('OFFLINE_PIN_ADMIN', 1280)).toBe('admin');
    expect(resolveDefaultUiMode('SUPERVISOR', 1366)).toBe('admin');
    expect(resolveDefaultUiMode('UNIT_HEAD', 1920)).toBe('admin');
    expect(resolveDefaultUiMode('MANAGEMENT', 1280)).toBe('admin');
  });

  it('allows mode switching only for supervisory/admin roles', () => {
    expect(canRoleToggleUiMode('ADMINISTRATOR')).toBe(true);
    expect(canRoleToggleUiMode('OFFLINE_PIN_ADMIN')).toBe(true);
    expect(canRoleToggleUiMode('SUPERVISOR')).toBe(true);
    expect(canRoleToggleUiMode('UNIT_HEAD')).toBe(true);
    expect(canRoleToggleUiMode('OPERATOR')).toBe(false);
    expect(canRoleToggleUiMode('MANAGEMENT')).toBe(false);
  });

  it('includes handover-tank-audit in OperatorSpokeId', () => {
    const spoke: OperatorSpokeId = 'handover-tank-audit';
    expect(spoke).toBe('handover-tank-audit');
  });
});
