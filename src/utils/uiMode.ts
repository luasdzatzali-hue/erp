import { UserRole } from '../types';
import { isSupervisoryOrAdminRole } from './roleAccess';

export type UiMode = 'operator' | 'admin';

export type OperatorSpokeId =
  | 'pemakaian-input'
  | 'wip-tanks'
  | 'downtime-changeover'
  | 'handover-tank-audit'
  | 'shift-history'
  | 'express-inbound'
  | null;

export const DESKTOP_ADMIN_BREAKPOINT_PX = 1024;

export function getViewportWidthSafe(): number {
  if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
    return window.innerWidth;
  }
  return 1280;
}

/**
 * Menentukan mode antarmuka default (Operator Hub-and-Spoke vs Admin Desktop Command Center).
 * - Operator ATAU layar < 1024px otomatis masuk ke 'operator'.
 * - Supervisor / Unit Head / Administrator / Management pada layar >= 1024px masuk ke 'admin'.
 */
export function resolveDefaultUiMode(role: UserRole, viewportWidth: number): UiMode {
  if (role === 'OPERATOR' || viewportWidth < DESKTOP_ADMIN_BREAKPOINT_PX) {
    return 'operator';
  }
  return 'admin';
}

export function canRoleToggleUiMode(role: UserRole): boolean {
  return isSupervisoryOrAdminRole(role);
}
