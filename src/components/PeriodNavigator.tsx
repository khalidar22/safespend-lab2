import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Shared month / cycle navigator (P3-56).
 *
 * Direction rule (verified in the app, P3-54): "previous" sits on the START
 * side of the row and "next" on the END side, and each chevron points
 * outward. In Arabic (RTL) that means previous = right, next = left; in
 * English the reverse. Because the parent sets `dir`, the DOM order
 * (previous first, next second) and the icons below produce exactly that.
 *
 * Both buttons are at least 44x44px and always carry an accessible name.
 * `variant` only keeps each screen's existing look; behaviour is identical.
 */
export interface PeriodNavigatorProps {
  isAr: boolean;
  label: React.ReactNode;
  onPrevious: () => void;
  onNext: () => void;
  previousLabel: string;
  nextLabel: string;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  variant?: 'ledger' | 'reports';
  testId?: string;
  /** P3-67: when given, a «back to current period» button is shown under the row. */
  onGoToCurrent?: () => void;
  goToCurrentLabel?: string;
}

const PeriodNavigator: React.FC<PeriodNavigatorProps> = ({
  isAr,
  label,
  onPrevious,
  onNext,
  previousLabel,
  nextLabel,
  previousDisabled = false,
  nextDisabled = false,
  variant = 'ledger',
  testId = 'period-navigator',
  onGoToCurrent,
  goToCurrentLabel,
}) => {
  const isLedger = variant === 'ledger';
  const rootClass = isLedger
    ? 'bg-[#051613] p-1.5 rounded-2xl border border-emerald-950 flex justify-between items-center'
    : 'flex items-center justify-between gap-2 bg-[#051613] border border-emerald-950 rounded-2xl px-3 py-2';
  const btnClass = isLedger
    ? 'flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-400 hover:text-emerald-400 hover:bg-emerald-950/35 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent'
    : 'flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-emerald-400 hover:bg-emerald-900/30 transition-all disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent';
  const labelClass = isLedger
    ? 'text-xs font-bold text-white font-sans'
    : 'text-[11px] font-bold text-slate-200 text-center flex-1';

  return (
    <div className="mb-4 flex flex-col gap-2">
    <div className={rootClass} data-testid={testId}>
      <button
        type="button"
        onClick={onPrevious}
        disabled={previousDisabled}
        aria-label={previousLabel}
        title={isLedger ? undefined : previousLabel}
        data-testid={`${testId}-previous`}
        className={btnClass}
      >
        {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </button>
      <span className={labelClass} data-testid={`${testId}-label`}>{label}</span>
      <button
        type="button"
        onClick={onNext}
        disabled={nextDisabled}
        aria-label={nextLabel}
        title={isLedger ? undefined : nextLabel}
        data-testid={`${testId}-next`}
        className={btnClass}
      >
        {isAr ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
      </button>
    </div>
    {onGoToCurrent && (
      <button
        type="button"
        onClick={onGoToCurrent}
        data-testid={`${testId}-current`}
        className="self-center min-h-[44px] px-4 rounded-xl text-xs font-bold text-emerald-300 bg-emerald-950/40 border border-emerald-500/25 hover:bg-emerald-900/40 transition-colors"
      >
        {goToCurrentLabel}
      </button>
    )}
    </div>
  );
};

export default PeriodNavigator;
