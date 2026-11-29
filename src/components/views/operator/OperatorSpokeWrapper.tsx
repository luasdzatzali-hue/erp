import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface OperatorSpokeWrapperProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  onBack: () => void;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Kontainer layar penuh terisolasi untuk setiap fitur (Spoke) dalam Mode Operator.
 * Menghilangkan Sidebar desktop dan menyediakan header lengket (sticky) yang ringkas
 * dengan tombol kembali berukuran ergonomis (>= 48px tinggi sentuh).
 */
export const OperatorSpokeWrapper: React.FC<OperatorSpokeWrapperProps> = ({
  title,
  subtitle,
  badgeText,
  onBack,
  rightAction,
  children
}) => {
  return (
    <div className="max-w-[1200px] mx-auto flex flex-col min-h-full">
      {/* Compact Sticky Spoke Header (respecting <= 15% aggregate mobile sticky cap) */}
      <div className="sticky -top-3 sm:-top-4 z-20 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2 mb-4 bg-surface/95 backdrop-blur-md border-b border-border-subtle shadow-sm">
        <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[48px] px-3.5 sm:px-4 rounded-xl bg-elevated hover:bg-cyan-600 border border-border-strong hover:border-cyan-500 text-ink-primary hover:text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition active:scale-95 whitespace-nowrap shrink-0 shadow-xs"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Kembali ke Menu Utama (Hub)</span>
              <span className="sm:hidden">Kembali ke Hub</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-ink-primary tracking-tight truncate">
                  {title}
                </h2>
                {badgeText && (
                  <span className="hidden md:inline font-mono text-[11px] font-bold text-brand whitespace-nowrap shrink-0">
                    · {badgeText}
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-[11px] text-ink-secondary truncate hidden sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {rightAction && <div className="shrink-0">{rightAction}</div>}
        </div>
      </div>

      {/* Isolated Spoke Content */}
      <div className="flex-1 space-y-4 pb-8">{children}</div>
    </div>
  );
};
