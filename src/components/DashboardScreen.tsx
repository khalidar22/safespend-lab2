import { shouldShowBackupReminder, daysSinceBackup, snoozeBackupReminder } from '../backup';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Bell, 
  Eye, 
  EyeOff, 
  TrendingUp, 
  TrendingDown, 
  ChevronRight, 
  ChevronLeft,
  Coffee,
  Car,
  Home,
  ShoppingBag,
  Zap,
  Wifi,
  Plus,
  AlertTriangle,
  Flame,
  Sparkles,
  User
} from 'lucide-react';
import { Transaction, SavingBox, Commitment, FamilyMember, AppLanguage, Installment } from '../types';
import { parseLocalDateOnly, formatMoney, getCommitmentDueDateInCycle, computeLiveSpent, sumAmounts, getCommitmentsAdvice, sortCommitmentsByDueProximity, getDueReminders, getInstallmentPaymentRows, formatDaysLate, getCommitmentCarriedRows, formatLongDate } from '../utils';

interface DashboardScreenProps {
  lang: AppLanguage;
  userName: string;
  userSalary: number;
  currency: string;
  availableToday: number;
  daysToSalary: number;
  upcomingSum: number;
  paidSum: number;
  transactions: Transaction[];
  savingBoxes: SavingBox[];
  commitments: Commitment[];
  onNavigate: (screenId: any) => void;
  showBalances: boolean;
  toggleShowBalances: () => void;
  salaryDay: number;
  lastSeenAlertState: string;
  leftPoolTotal: number;
  familyMembers: FamilyMember[];
  installments?: Installment[];
  /** P3-67: shown after a plain Save of an expense dated before today. */
  savedDateNotice?: string | null;
  onViewSavedExpense?: () => void;
  onDismissSavedNotice?: () => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  lang,
  userName,
  userSalary,
  currency,
  availableToday,
  daysToSalary,
  upcomingSum,
  paidSum,
  transactions,
  savingBoxes,
  commitments,
  onNavigate,
  savedDateNotice,
  onViewSavedExpense,
  onDismissSavedNotice,
  showBalances,
  toggleShowBalances,
  salaryDay,
  lastSeenAlertState,
  leftPoolTotal,
  familyMembers,
  installments = []
}) => {
  const isAr = lang === 'ar';
  const [backupTick, setBackupTick] = React.useState(0);
  // P3-68: the «saved on <date>» notice hides itself after SAVED_NOTICE_MS. The timer runs only while Home is
  // showing it (so it starts after the form closed), and pauses while the user touches/focuses it.
  const SAVED_NOTICE_MS = 8000;
  const [savedNoticePaused, setSavedNoticePaused] = useState(false);
  // The callback lives in a ref: App passes a new function every render, which must NOT restart the timer.
  const dismissSavedRef = useRef(onDismissSavedNotice);
  dismissSavedRef.current = onDismissSavedNotice;
  useEffect(() => {
    if (!savedDateNotice) { setSavedNoticePaused(false); return; } // an unmounted notice can't fire blur/pointerup
    if (savedNoticePaused) return;
    const t = setTimeout(() => dismissSavedRef.current?.(), SAVED_NOTICE_MS);
    return () => clearTimeout(t);
  }, [savedDateNotice, savedNoticePaused]);

  const todayDate = new Date();
  const currentMonthIndex = todayDate.getMonth();
  const arabicMonths = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
  ];
  const englishMonths = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const curMonthAr = arabicMonths[currentMonthIndex];
  const curMonthEn = englishMonths[currentMonthIndex];

  // Format date using Intl
  const formattedDate = new Intl.DateTimeFormat(isAr ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(todayDate);

  // Calculate spent today dynamically from transactions
  const spentToday = sumAmounts(
    transactions.filter(t => {
      if (t.type !== 'expense') return false;
      const tDate = parseLocalDateOnly(t.date);
      return tDate.getDate() === todayDate.getDate() &&
             tDate.getMonth() === todayDate.getMonth() &&
             tDate.getFullYear() === todayDate.getFullYear();
    })
  );

  const totalSafeToday = spentToday + availableToday;
  const strokeDashoffsetValue = totalSafeToday > 0 
    ? 427 * (1 - (availableToday / totalSafeToday))
    : 0;

  // Live-computed spending per category for the current salary cycle (not accumulated box.spent)
  const liveSavingBoxes = computeLiveSpent(savingBoxes, transactions, salaryDay);

  // The advice card: always the commitments advice (the persona picker was removed).
  const personaInsight = getCommitmentsAdvice(commitments);

  // Find if there's an active leakage dynamically based on actual spending in saving boxes
  const spentBoxes = liveSavingBoxes.filter(b => b.limit > 0 && b.spent > 0);
  const highestBox = spentBoxes.length > 0 
    ? spentBoxes.reduce((prev, current) => (current.spent / current.limit) > (prev.spent / prev.limit) ? current : prev)
    : null;

  const totalSpentAll = liveSavingBoxes.reduce((sum, b) => sum + b.spent, 0);

  // M6 fix: highestBox.spent and .limit can each be the result of many chained
  // float additions (via computeLiveSpent / sumAmounts elsewhere), so a user
  // who has genuinely spent EXACTLY their limit could get a raw ratio like
  // 1.0000000000000002 from pure IEEE754 rounding drift — not a real cent of
  // overspend — which would wrongly flip isOverLimit to true below. Round to
  // 4 decimal places (0.01% precision, far finer than anything ever
  // displayed) to absorb that float noise while still catching any real
  // overspend.
  const rawLeakRatio = highestBox && highestBox.limit > 0
    ? highestBox.spent / highestBox.limit
    : 0;
  const leakRatio = Math.round(rawLeakRatio * 10000) / 10000;

  // الإنذار الفعلي الوحيد: تجاوز الحد. ما دون 100% فالمستخدم داخل حدوده.
  const isOverLimit = leakRatio > 1.0;
  // إشارة بصرية هادئة عند الاقتراب — لا تُصنَّف كإنذار ولا تغيّر النص أو الأيقونة
  // P1-07: a category with spending but NO limit can never be "over" or "within" its limit,
  // so it must not be reported as «ممتاز». Show it with an invitation to set a limit.
  const unlimitedBox = liveSavingBoxes
    .filter(b => !(b.limit > 0) && b.spent > 0)
    .reduce<typeof liveSavingBoxes[number] | null>((prev, cur) => (!prev || cur.spent > prev.spent ? cur : prev), null);
  const noLimitMode = !isOverLimit && !!unlimitedBox;
  const isNearLimit = (!isOverLimit && leakRatio >= 0.90) || noLimitMode;

  const leakPercent = noLimitMode
    ? (isAr ? "بلا حد" : "No limit")
    : highestBox && highestBox.limit > 0
    ? `${Math.round(leakRatio * 100)}%`
    : "0%";

  const unlimitedAmt = unlimitedBox ? (showBalances ? formatMoney(unlimitedBox.spent, lang, currency) : '•••') : '';
  const leakCategoryAr = isOverLimit && highestBox ? highestBox.titleAr : noLimitMode && unlimitedBox ? unlimitedBox.titleAr : "الوضع المالي ممتاز";
  const leakCategoryEn = isOverLimit && highestBox ? highestBox.titleEn : noLimitMode && unlimitedBox ? unlimitedBox.titleEn : "Perfect Financial Status";

  const leakLabelAr = isOverLimit ? "تجاوزت الميزانية!" : noLimitMode ? "حدّد حداً شهرياً لهذه الفئة" : "إنفاقك ضمن الحدود";
  const leakLabelEn = isOverLimit ? "Budget Exceeded!" : noLimitMode ? "Set a monthly limit for this category" : "Spending Within Limits";

  const subTextAr = isOverLimit
    ? "تجاوزت الحد المسموح به لهذا البند."
    : noLimitMode
    ? `${unlimitedAmt} (بلا حد) — اضغط لتحديد حد`
    : "لا توجد فئة تجاوزت حدها الشهري.";

  const subTextEn = isOverLimit
    ? "You have exceeded the designated limit."
    : noLimitMode
    ? `${unlimitedAmt} (no limit) — tap to set one`
    : "No category has passed its monthly limit.";

  // M5 fix: the "available today" balance calculation (App.tsx) and the other
  // commitment lists (utils.ts, ExpenseAndLeakageScreens.tsx) all exclude
  // deactivated commitments via `c.active !== false`. This dashboard counter
  // and preview list used to filter only by `!c.paid`, so a deactivated-but-
  // unpaid commitment (e.g. one restored via a JSON import) could still be
  // counted/shown here while correctly being excluded from the balance math
  // — making the badge count disagree with what's actually deducted.
  const allUnpaidCommitments = commitments.filter(c => c.active !== false && !c.paid);
  // H16 fix: this preview only shows the first 3 items, so if they aren't
  // sorted by due-date proximity first, "top 3" can show 3 arbitrary/old
  // entries while hiding the one that's actually due soonest. Sorting before
  // slicing guarantees the 3 shown here are truly the 3 most urgent, and
  // matches the order used on the full "Upcoming Commitments" screen.
  const unpaidCommitments = sortCommitmentsByDueProximity<Commitment>(allUnpaidCommitments, salaryDay).slice(0, 3);
  // Use the REAL live remaining balance instead of an approximated
  // (dailyAmount × daysLeft) multiplication — accurate even when today's
  // safe-spend ceiling is frozen for the day (rollover budgeting model).
  // P1-09: a negative balance is a DEFICIT — show it (red) instead of hiding it as 0.
  const isDeficit = leftPoolTotal < 0;
  const remainingSalary = Math.abs(leftPoolTotal);

  return (
    <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Top Status Bar & Header */}
      <div className="px-5 pt-5 pb-4 bg-gradient-to-b from-[#061814] to-[#030d0a] border-b border-emerald-950/40">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center font-bold text-white border border-emerald-400/20 shadow-md">
              {userName ? Array.from(userName).slice(0, 2).join('').toUpperCase() : <User size={20} aria-hidden="true" />}
            </div>
            <div>
              <div className="text-xs text-emerald-500/70 font-medium">
                {userName ? (isAr ? 'مرحباً،' : 'Welcome back,') : (isAr ? 'أهلاً بك في' : 'Welcome to')}
              </div>
              <h2 className="text-base font-bold text-slate-100 tracking-tight leading-tight">
                {userName || (isAr ? 'الصرف الآمن' : 'SafeSpend')}
              </h2>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={toggleShowBalances}
              className="p-2 rounded-xl bg-emerald-950/50 border border-emerald-900/40 text-emerald-400 hover:bg-emerald-900/40 transition-colors"
              title={isAr ? "إظهار/إخفاء المبالغ" : "Show/Hide Balances"}
              aria-label={isAr ? "إظهار/إخفاء المبالغ" : "Show/Hide Balances"}
            >
              {showBalances ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            <button
              onClick={() => onNavigate('notifications')}
              className="p-2 rounded-xl bg-emerald-950/50 border border-emerald-900/40 text-emerald-400 hover:bg-emerald-900/40 transition-colors relative"
              title={isAr ? "التنبيهات والإنذارات" : "Alerts & Notifications"}
              aria-label={isAr ? "التنبيهات والإنذارات" : "Alerts & Notifications"}
            >
              <Bell size={16} />
              {(() => {
                // The dot reflects "is there a NEW negative condition I haven't seen yet?" —
                // not "is a problem still active". It disappears the moment the user opens
                // the notifications panel (App.tsx snapshots the state as lastSeenAlertState
                // at that moment), and reappears only when today's real condition differs
                // from that last-seen snapshot — e.g. a fresh unpaid bill or a leak that
                // newly crossed the threshold after the last time the panel was opened.
                // Track EVERY over-budget category by id (not just the single highest one),
                // so the fingerprint changes when: an existing category crosses 70% for the
                // first time, a brand-new category is created and immediately over budget,
                // or the specific set of over-budget categories changes in any way —
                // even while some other category remains over budget the whole time.
                const overBudgetIds = savingBoxes
                  .filter(b => b.limit > 0 && (b.spent / b.limit) > 0.70)
                  .map(b => b.id)
                  .sort()
                  .join(',');
                const hasLeakForBell = overBudgetIds.length > 0;
                const hasUnpaidForBell = commitments.some(c => !c.paid || (c.carried && c.carried.length > 0));
                const currentAlertState = `${overBudgetIds}|${hasUnpaidForBell}`;
                const hasActiveIssue = hasLeakForBell || hasUnpaidForBell;
                const isUnseen = currentAlertState !== lastSeenAlertState;
                return (hasActiveIssue && isUnseen) ? (
                  <span className="absolute top-1 right-1 w-2 h-2 bg-rose-500 rounded-full border border-[#030d0a]"></span>
                ) : null;
              })()}
            </button>
          </div>
        </div>

        {/* Date line */}
        {/* M46 fix: text-emerald-500/50 on this screen's dark background
            measured ~2.5:1 contrast, below the WCAG AA 4.5:1 minimum for
            normal-size text. Dropping the /50 opacity (full-strength
            emerald-500, the same shade already used at full opacity
            elsewhere in the app) restores adequate contrast without
            changing the color itself. */}
        <div className="mt-3 flex items-center justify-between text-[11px] text-emerald-500">
          <div>{formattedDate}</div>
          <div className="flex items-center gap-1">
            {/* H3 fix: this app has no server/cloud backend (verified: no fetch/axios
                anywhere in src) — "Live Sync" falsely implied data syncs somewhere.
                It only ever meant "your changes are saved on this device", so say that. */}
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping"></span>
            <span>{isAr ? "محفوظ تلقائياً على جهازك" : "Auto-Saved on This Device"}</span>
          </div>
        </div>
      </div>

      {/* Due-day reminder: shown only while an unpaid commitment is due today
          or overdue; disappears as soon as it is marked paid. Draft texts. */}
      {(() => {
        // Item 1 + 2 (lab): installments join the same reminder, tagged
        // "(قسط)". This month's overdue payment reads "(موعده يوم N)" like a
        // commitment; a payment carried from an earlier month reads
        // "متأخر N أيام · المبلغ". Overdue rows are ordered by date.
        type DueRow = { id: string; titleAr: string; titleEn: string; amount: number; dueDate: string; paid: boolean; active?: boolean; isInst?: boolean; carriedDays?: number; sortTime: number };
        const now = new Date();
        const thisMonthTime = (day: string) => new Date(now.getFullYear(), now.getMonth(), Math.min(Math.max(parseInt(day, 10) || 1, 1), new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())).getTime();
        const commRows: DueRow[] = commitments.map(c => ({ id: c.id, titleAr: c.titleAr, titleEn: c.titleEn, amount: c.amount, dueDate: c.dueDate, paid: c.paid, active: c.active, sortTime: getCommitmentDueDateInCycle(c.dueDate, salaryDay).getTime() }));
        const cr = getDueReminders<DueRow>(commRows, now, salaryDay);
        const instRows = getInstallmentPaymentRows(installments, now);
        const toRow = (r: ReturnType<typeof getInstallmentPaymentRows>[number]): DueRow => ({
          id: r.key, titleAr: r.titleAr, titleEn: r.titleEn, amount: r.amount, dueDate: String(r.dueDay), paid: false, isInst: true,
          carriedDays: (r.status === 'overdue' && (r.kind === 'carried' || r.extendedTo)) ? r.daysLate : undefined, sortTime: (r.extendedTo || r.dueDate).getTime() });
        // Item 2d (lab): carried commitment payments join the reminder. They read
        // "متأخر N يوماً · المبلغ" (they are from an earlier cycle, or extended).
        const carriedComm = getCommitmentCarriedRows(commitments, now);
        const toCommRow = (r: ReturnType<typeof getCommitmentCarriedRows>[number]): DueRow => ({
          id: r.key, titleAr: r.titleAr, titleEn: r.titleEn, amount: r.amount, dueDate: String(r.dueDate.getDate()), paid: false,
          carriedDays: r.status === 'overdue' ? r.daysLate : undefined, sortTime: (r.extendedTo || r.dueDate).getTime() });
        const dueToday = [...cr.dueToday, ...carriedComm.filter(r => r.status === 'dueToday').map(toCommRow), ...instRows.filter(r => r.status === 'dueToday').map(toRow)];
        const overdue = [...cr.overdue, ...carriedComm.filter(r => r.status === 'overdue').map(toCommRow), ...instRows.filter(r => r.status === 'overdue').map(toRow)].sort((a, b) => a.sortTime - b.sortTime);
        if (dueToday.length === 0 && overdue.length === 0) return null;
        const MAX_ROWS = 2;
        const renderRows = (list: DueRow[], isLate: boolean) => {
          const shown = list.slice(0, MAX_ROWS);
          const extra = list.length - shown.length;
          return (
            <>
              {shown.map(c => (
                <div key={c.id} className="text-xs text-slate-100 font-bold">
                  {isAr ? c.titleAr : c.titleEn}
                  {' — '}
                  {c.carriedDays !== undefined ? `${formatDaysLate(c.carriedDays, lang)} · ` : ''}
                  {showBalances ? formatMoney(c.amount, lang, currency) : '•••'}
                  {c.isInst ? (isAr ? ' (قسط)' : ' (installment)') : ''}
                  {isLate && c.carriedDays === undefined ? (isAr ? ` (موعده يوم ${parseInt(c.dueDate, 10)})` : ` (due on day ${parseInt(c.dueDate, 10)})`) : ''}
                </div>
              ))}
              {extra > 0 ? (
                <div className="text-[11px] text-slate-300">{isAr ? `+ ${extra} أخرى` : `+ ${extra} more`}</div>
              ) : null}
            </>
          );
        };
        return (
          <div className="px-4 pt-4" id="due-reminder" data-testid="due-reminder">
            <div className="rounded-2xl p-3.5 border bg-amber-500/10 border-amber-500/40 flex flex-col gap-2">
              {dueToday.length > 0 ? (
                <div data-testid="due-today">
                  <div className="text-xs font-bold text-amber-400 mb-1">{isAr ? 'موعد دفع اليوم' : 'Payment due today'}</div>
                  {renderRows(dueToday, false)}
                </div>
              ) : null}
              {overdue.length > 0 ? (
                <div data-testid="due-overdue">
                  <div className="text-xs font-bold text-rose-400 mb-1">{isAr ? 'التزام متأخر' : 'Overdue commitment'}</div>
                  {renderRows(overdue, true)}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => onNavigate('upcoming')}
                className="self-start text-xs font-bold px-3 py-1.5 rounded-xl bg-amber-500 text-[#030d0a]"
              >
                {isAr ? 'سجّل الدفع' : 'Record payment'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* P3-67 — a back-dated expense was just saved: say which date, and offer to open its cycle */}
      {savedDateNotice && (() => {
        const shown = formatLongDate(savedDateNotice, isAr);
        if (!shown) return null;
        return (
          <div
            className="px-4 pt-3" data-testid="saved-date-notice" role="status"
            onPointerDown={() => setSavedNoticePaused(true)}
            onPointerUp={() => setSavedNoticePaused(false)}
            onPointerCancel={() => setSavedNoticePaused(false)}
            onFocus={() => setSavedNoticePaused(true)}
            onBlur={() => setSavedNoticePaused(false)}
          >
            <div className="rounded-xl px-3 py-2 border bg-emerald-500/5 border-emerald-500/25 flex items-center gap-2">
              <p className="flex-1 text-[11px] text-emerald-300 font-bold leading-snug">
                {isAr ? `حُفظ المصروف بتاريخ ${shown}` : `Expense saved on ${shown}`}
              </p>
              <button type="button" data-testid="saved-date-view" onClick={onViewSavedExpense} aria-label={isAr ? 'عرض المصروف في العمليات' : 'View expense in Transactions'} className="min-h-[44px] min-w-[44px] px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-lg shrink-0">
                {isAr ? 'عرض' : 'View'}
              </button>
              <button type="button" data-testid="saved-date-dismiss" onClick={onDismissSavedNotice} className="min-h-[44px] min-w-[44px] px-2 text-slate-400 text-[11px] font-bold shrink-0">
                {isAr ? 'إخفاء' : 'Dismiss'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* P1-17 — backup reminder: shown when there has never been a backup or the last one is 7+ days old */}
      {(() => {
        void backupTick;
        if (!shouldShowBackupReminder(transactions.length > 0 || userSalary > 0)) return null;
        const d = daysSinceBackup();
        return (
          <div className="px-4 pt-3" data-testid="backup-reminder">
            <div className="rounded-xl px-3 py-2 border bg-sky-500/5 border-sky-500/25 flex items-center gap-2">
              <p className="flex-1 text-[11px] text-sky-300 font-bold leading-snug">
                {d === null
                  ? (isAr ? 'لم تأخذ نسخة احتياطية بعد' : 'No backup yet')
                  : (isAr ? `آخر نسخة احتياطية قبل ${d} أيام` : `Last backup ${d} days ago`)}
              </p>
              <button type="button" onClick={() => onNavigate('settings')} className="px-3 py-1 bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold rounded-lg shrink-0">
                {isAr ? 'احفظ الآن' : 'Back up'}
              </button>
              <button type="button" data-testid="backup-snooze" onClick={() => { snoozeBackupReminder(); setBackupTick(t => t + 1); }} className="px-2 py-1 text-slate-400 text-[11px] font-bold shrink-0">
                {isAr ? 'لاحقاً' : 'Later'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Advice card — commitments advice (unpaid commitments first, or a success
          line), computed live from the commitments. Only the amber/emerald tones
          occur. The id stays `tour-persona-card` (the coach-mark tour anchors to it). */}
      <div className="px-4 pt-4" id="tour-persona-card">
        {(() => {
          const cardClass = personaInsight.tone === 'warning'
            ? 'bg-amber-500/5 border-amber-500/20'
            : 'bg-emerald-500/5 border-emerald-500/20';
          const iconClass = personaInsight.tone === 'warning'
            ? 'bg-amber-500/15 text-amber-400'
            : 'bg-emerald-500/15 text-emerald-400';
          const titleClass = personaInsight.tone === 'warning'
            ? 'text-amber-400'
            : 'text-emerald-400';
          return (
            <div className={`rounded-2xl p-3.5 border flex items-start gap-2.5 ${cardClass}`}>
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>
                <Sparkles size={14} />
              </div>
              <div className="flex-1">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${titleClass}`}>
                  {isAr ? personaInsight.titleAr : personaInsight.titleEn}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  {isAr ? personaInsight.bodyAr : personaInsight.bodyEn}
                </p>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Main Dial Card / Safe Spend Today */}
      <div className="p-4">
        <div className="relative rounded-3xl p-6 bg-gradient-to-br from-[#061d19] via-[#041512] to-[#020b09] border border-emerald-500/20 shadow-xl overflow-hidden glow-emerald">
          {/* Background Ambient Glimmer */}
          <div className="absolute -right-16 -top-16 w-36 h-36 bg-emerald-500/10 rounded-full blur-2xl"></div>

          <div className="text-center">
            {/* Tour step 2 anchors just the label+ring+caption group, not the
                whole card below (which also includes the separate "remaining
                salary" sub-card) — that group alone can be well over 400px
                tall, too big to reliably fit a tooltip beside it in a fixed
                ~700px phone frame without ever overlapping it. */}
            <div id="tour-safe-circle">
            <span className="text-[11px] font-bold text-emerald-400/80 uppercase tracking-wider bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/10 inline-block">
              {isAr ? "المتاح للإنفاق اليوم" : "Available for Spend Today"}
            </span>

            {/* Dynamic Circular Meter Simulator */}
            <div className="relative w-40 h-40 mx-auto mt-4 flex items-center justify-center">
              {/* SVG Ring */}
              <svg className="w-full h-full transform -rotate-90">
                <circle 
                  cx="80" 
                  cy="80" 
                  r="68" 
                  className="stroke-emerald-950/40" 
                  strokeWidth="8" 
                  fill="transparent" 
                />
                <circle 
                  cx="80" 
                  cy="80" 
                  r="68" 
                  className="stroke-emerald-500" 
                  strokeWidth="10" 
                  fill="transparent" 
                  strokeDasharray="427"
                  strokeDashoffset={strokeDashoffsetValue}
                  strokeLinecap="round"
                />
              </svg>
              
              {/* Inner Text */}
              <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center">
                <div className="flex flex-col items-center justify-center leading-none">
                  {showBalances ? (
                    (() => {
                      const formatted = formatMoney(availableToday, lang, currency);
                      const parts = formatted.split(' ');
                      const numberPart = parts[0];
                      const currencyPart = parts.slice(1).join(' ');

                      // M16 fix: dynamic font size based on number length — keeps text
                      // inside the fixed-size ring. The old version only had 3 tiers
                      // bottoming out at text-xl, so a pathologically long number (a
                      // huge accumulated balance, or a corrupted/overflowed value)
                      // still overflowed the ~136px ring visually. Added two smaller
                      // tiers, PLUS a hard max-width + ellipsis safety net so that even
                      // beyond the smallest font tier, the ring itself never breaks —
                      // worst case the number truncates with "…" instead of spilling
                      // outside the circle.
                      // P3-04: the whole part is the hero (bigger); the cents are smaller so
                      // the number reads as one clear figure. The digits themselves are unchanged.
                      const dotIdx = numberPart.indexOf('.');
                      const intPart = dotIdx === -1 ? numberPart : numberPart.slice(0, dotIdx);
                      const decPart = dotIdx === -1 ? '' : numberPart.slice(dotIdx);
                      const len = numberPart.length;
                      const intLen = intPart.length;
                      let sizeClass = 'text-4xl';
                      if (len > 14) {
                        sizeClass = 'text-sm';
                      } else if (len > 11) {
                        sizeClass = 'text-base';
                      } else if (len > 8) {
                        sizeClass = 'text-xl';
                      } else if (intLen > 6) {
                        sizeClass = 'text-2xl';
                      } else if (intLen > 3) {
                        sizeClass = 'text-3xl';
                      }

                      return (
                        <>
                          <span
                            dir="ltr"
                            className="font-extrabold text-white tracking-tight font-mono whitespace-nowrap transition-all max-w-[120px] overflow-hidden text-ellipsis"
                            title={formatted}
                            data-testid="home-hero-number"
                          >
                            <span className={sizeClass}>{intPart}</span>
                            {decPart && <span className={`${len > 11 ? 'text-xs' : 'text-base'} font-bold text-slate-300`}>{decPart}</span>}
                          </span>
                          <span className="text-[11px] text-emerald-400 font-bold mt-1">{currencyPart}</span>
                        </>
                      );
                    })()
                  ) : (
                    <span className="text-4xl font-extrabold text-white tracking-tight font-mono">••••</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 text-xs text-slate-300 flex items-center justify-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
              {isAr ? "أنفِق بأمان حتى نهاية اليوم" : "Spend safely until midnight"}
            </div>
            </div>

            {/* Remaining salary balance for the rest of the cycle */}
            {/* «الدخل» (lab): tapping the remaining-salary card opens the Income screen
                (main income + other income). */}
            <button
              type="button"
              data-testid="dash-income-card"
              onClick={() => onNavigate('income')}
              aria-label={isAr ? "المتبقي من الراتب — فتح شاشة الدخل" : "Remaining salary — open Income"}
              className="mt-4 w-full bg-[#04120f] border border-emerald-600/50 rounded-2xl p-3.5 flex flex-wrap justify-between items-center gap-x-2 gap-y-1.5 text-start"
            >
              <span className="text-[11px] text-slate-400 font-bold leading-tight shrink-0">
                {isDeficit ? (isAr ? "عجز" : "Deficit") : (isAr ? "المتبقي من الراتب" : "Remaining salary")}
              </span>
              {/* M34 fix: only the main "safe spend" ring number had dynamic
                  font sizing + a truncation safety net. Every other money
                  figure on this screen used a fixed font size with no
                  overflow protection, so an unusually large number (a big
                  salary, an imported figure) could visually break out of its
                  card. Added min-w-0 (lets a flex child actually shrink) plus
                  truncate + a title attribute (full value on long-press/hover)
                  to each one, matching the ring's existing safety pattern.
                  P3-05: this card's amount is now whitespace-nowrap + shrink-0 (never
                  clipped); the card wraps onto a second row on narrow screens instead. */}
              <div className="text-left shrink-0" dir={isAr ? 'rtl' : 'ltr'}>
                <div
                  data-testid="dash-remaining-amount"
                  className={`text-lg font-bold font-mono leading-tight whitespace-nowrap ${isDeficit ? 'text-red-400' : 'text-emerald-400'}`}
                  title={showBalances ? formatMoney(remainingSalary, lang, currency) : undefined}
                >
                  {showBalances ? formatMoney(remainingSalary, lang, currency) : '••••'}
                </div>
                <div className={`text-[9px] font-medium mt-0.5 ${isDeficit ? 'text-red-400/80' : 'text-emerald-400/70'}`}>
                  {/* M35 fix: daysToSalary can legitimately be 0 (today IS the
                      salary day), and "على 0 يوم" / "over 0 days" reads as
                      broken/unnatural in both languages -- it implies the
                      remaining balance is spread over a zero-length period,
                      which doesn't make sense. Special-case 0 to say the
                      balance is only meant to last for today. */}
                  {isDeficit
                    ? (isAr ? "صرفتَ أكثر من راتبك" : "You spent more than your salary")
                    : daysToSalary === 0
                    ? (isAr ? "لليوم فقط" : "for today only")
                    : (isAr ? `على ${daysToSalary} يوم` : `over ${daysToSalary} days`)}
                </div>
              </div>
              {/* Visible hint that this card is the door to the Income screen
                  (salary + other income): the bare arrow alone did not say so. */}
              <span className="flex items-center gap-0.5 shrink-0 ms-auto text-[9px] font-bold text-slate-400">
                {isAr ? "تعديل الدخل" : "Edit income"}
                {isAr ? <ChevronLeft size={14} className="text-slate-500 shrink-0" /> : <ChevronRight size={14} className="text-slate-500 shrink-0" />}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Grid: 3 Quick Metrics Panels */}
      <div className="px-4 grid grid-cols-3 gap-2 text-center">
        {/* Metric 1 */}
        <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-3 flex flex-col justify-between">
          <span className="text-[10px] text-slate-400 leading-tight block h-6">
            {isAr ? "المتبقي للراتب" : "Days to Salary"}
          </span>
          <div className="my-1 text-xl font-bold text-slate-100 font-display">
            {daysToSalary}
          </div>
          <span className="text-[9px] text-emerald-500/80 font-medium">
            {isAr ? "يوم" : "Days Left"}
          </span>
        </div>

        {/* Metric 2 */}
        <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-3 flex flex-col justify-between">
          <span className="text-[10px] text-slate-400 leading-tight block h-6">
            {isAr ? "الالتزامات القادمة" : "Upcoming Bills"}
          </span>
          {/* M34 fix: truncate + title so a large amount can't overflow this
              narrow (1-of-3 grid column) card. */}
          <div
            className="my-1 text-xs font-bold text-amber-500 font-mono truncate"
            title={showBalances ? formatMoney(upcomingSum, lang, currency) : undefined}
          >
            {showBalances ? formatMoney(upcomingSum, lang, currency) : '••••'}
          </div>
          <span className="text-[9px] text-amber-500/80 font-medium">
            {isAr ? "مستحق" : "Upcoming"}
          </span>
        </div>

        {/* Metric 3 */}
        <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-3 flex flex-col justify-between">
          <span className="text-[10px] text-slate-400 leading-tight block h-6">
            {isAr ? "الالتزامات المدفوعة" : "Bills Paid"}
          </span>
          <div
            className="my-1 text-xs font-bold text-emerald-400 font-mono truncate"
            title={showBalances ? formatMoney(paidSum, lang, currency) : undefined}
          >
            {showBalances ? formatMoney(paidSum, lang, currency) : '••••'}
          </div>
          <span className="text-[9px] text-emerald-400/80 font-medium">
            {isAr ? "تم الدفع" : "Settled"}
          </span>
        </div>
      </div>

      {/* Widget: Leakage Alert */}
      <button
        type="button"
        id="tour-leak-alert"
        onClick={() => onNavigate(noLimitMode ? 'boxes' : 'leakage')}
        aria-label={isAr ? `${leakLabelAr}، ${leakCategoryAr}، اضغط لعرض التفاصيل` : `${leakLabelEn}, ${leakCategoryEn}, tap for details`}
        className="p-4 w-full text-start block"
      >
        <div className={`bg-gradient-to-r transition-all duration-300 rounded-2xl p-4 flex items-center justify-between cursor-pointer shadow-md ${
          isOverLimit
            ? "from-[#1c0e0e] to-[#0a0505] border border-rose-900/70 hover:border-rose-800/50"
            : isNearLimit
            ? "from-[#171307] to-[#0a0805] border border-amber-950/60 hover:border-amber-900/40"
            : "from-[#051a16] to-[#020b09] border border-emerald-950/70 hover:border-emerald-900/50"
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-colors duration-300 ${
              isOverLimit
                ? "bg-rose-500/15 text-rose-500 border-rose-500/10"
                : isNearLimit
                ? "bg-amber-500/10 text-amber-400/90 border-amber-500/10"
                : "bg-emerald-500/15 text-emerald-400 border-emerald-500/10"
            }`}>
              {isOverLimit
                ? <AlertTriangle size={20} className="animate-bounce" />
                : <Sparkles size={20} />}
            </div>
            <div>
              <div className="text-xs font-bold flex items-center gap-1">
                <span className={
                  isOverLimit ? "text-rose-400" : isNearLimit ? "text-amber-400/90" : "text-emerald-400"
                }>
                  {isAr ? leakLabelAr : leakLabelEn}
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold ${
                  isOverLimit
                    ? "bg-rose-500/20 text-rose-400"
                    : isNearLimit
                    ? "bg-amber-500/15 text-amber-400/90"
                    : "bg-emerald-500/20 text-emerald-400"
                }`}>
                  {leakPercent}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-100 mt-0.5">
                {isAr ? leakCategoryAr : leakCategoryEn}
              </div>
              <div className={`text-[10px] ${
                isOverLimit ? "text-rose-500/70" : isNearLimit ? "text-amber-500/60" : "text-emerald-500/70"
              }`}>
                {isAr ? subTextAr : subTextEn}
              </div>
            </div>
          </div>
          <div>
            {isAr ? (
              <ChevronLeft size={16} className={
                isOverLimit ? "text-rose-500/60" : isNearLimit ? "text-amber-500/50" : "text-emerald-500/60"
              } />
            ) : (
              <ChevronRight size={16} className={
                isOverLimit ? "text-rose-500/60" : isNearLimit ? "text-amber-500/50" : "text-emerald-500/60"
              } />
            )}
          </div>
        </div>
      </button>

      {/* Saving Boxes Envelopes Preview */}
      <div className="px-4 mb-4" id="tour-categories">
        <div className="flex justify-between items-center mb-2.5">
          <h3 className="text-xs font-bold text-emerald-400/90 uppercase tracking-wide">
            {isAr ? "فئات الإنفاق" : "Spending Categories"}
          </h3>
          <button 
            onClick={() => onNavigate('boxes')}
            className="text-[10px] text-emerald-400 hover:underline flex items-center gap-0.5"
          >
            {isAr ? "عرض الكل" : "View All"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {liveSavingBoxes.slice(0, 2).map((box) => {
            // M7 fix: this box could be the SAME box driving the banner above
            // (highestBox/leakPercent), which shows the true uncapped
            // percentage (e.g. "250%" when badly over budget). This card used
            // to cap the percentage TEXT at 100 as well — needed for the
            // progress bar's CSS width (a bar can't visually render past its
            // container), but not for the number shown next to it — so the
            // same box could show "250%" in the banner and "100%" here,
            // looking like two different numbers for one box. Keep the true,
            // uncapped percentage for display/aria-label; cap only the width.
            const rawPct = box.limit > 0 ? Math.round((box.spent / box.limit) * 100) : 0;
            const pct = Math.min(100, rawPct); // bar width only — CSS can't exceed 100%
            return (
              <button
                key={box.id}
                type="button"
                onClick={() => onNavigate('boxes')}
                aria-label={isAr ? `${box.titleAr}، ${rawPct}% من الحد المخصص، اضغط لعرض التفاصيل` : `${box.titleEn}, ${rawPct}% of limit used, tap for details`}
                className="bg-[#051613] border border-emerald-950/60 rounded-xl p-3 cursor-pointer hover:bg-[#071d19] transition-all w-full text-start block"
              >
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-xs font-bold text-slate-200">
                    {isAr ? box.titleAr : box.titleEn}
                  </span>
                  <span className="text-[9px] text-slate-400">
                    {box.limit > 0 ? `${rawPct}%` : (isAr ? 'بلا حد' : 'No limit')}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="h-1.5 w-full bg-emerald-950/80 rounded-full overflow-hidden">
                  <div 
                    className="h-full rounded-full transition-all duration-500" 
                    style={{ 
                      backgroundColor: box.color,
                      width: `${pct}%`
                    }}
                  ></div>
                </div>

                {/* M34 fix: both figures get min-w-0 + truncate so a large
                    spent/limit amount can't push this row wider than the
                    2-column category card. */}
                <div className="flex justify-between items-center mt-2 text-[10px] gap-1">
                  <span
                    className="text-emerald-500/90 font-bold font-mono min-w-0 truncate"
                    title={showBalances ? formatMoney(box.spent, lang, currency) : undefined}
                  >
                    {showBalances ? formatMoney(box.spent, lang, currency) : '•••'}
                  </span>
                  <span
                    className="text-slate-400 font-bold font-mono min-w-0 truncate shrink-0"
                    title={showBalances ? formatMoney(box.limit, lang, currency) : undefined}
                  >
                    {box.limit > 0
                      ? <>{isAr ? "من" : "of"} {showBalances ? formatMoney(box.limit, lang, currency) : '•••'}</>
                      : (isAr ? "(بلا حد)" : "(no limit)")}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Widget: Upcoming Commitments preview */}
      <div className="px-4 mb-4" id="tour-upcoming">
        <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-4">
          <div className="flex justify-between items-center mb-3 pb-2 border-b border-emerald-950/50">
            <span className="text-xs font-bold text-emerald-400/90 uppercase tracking-wide flex items-center gap-1">
              <span>{isAr ? "الالتزامات القادمة" : "Upcoming commitments"}</span>
              <span className="text-[9px] bg-amber-500/10 text-amber-500 px-1.5 py-0.5 rounded-full font-mono font-bold">
                {allUnpaidCommitments.length}
              </span>
            </span>
            <button 
              onClick={() => onNavigate('upcoming')}
              className="text-[10px] text-slate-400 hover:underline"
            >
              {isAr ? "عرض الكل" : "View All"}
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {unpaidCommitments.map((comm) => {
              // P1-08: the month shown is the month of the real due date inside the salary cycle.
              const dueMonthIdx = getCommitmentDueDateInCycle(comm.dueDate, salaryDay).getMonth();
              return (
              <button
                key={comm.id}
                type="button"
                onClick={() => onNavigate('upcoming')}
                aria-label={isAr
                  ? `${comm.titleAr}، يستحق في ${parseInt(comm.dueDate, 10)} ${arabicMonths[dueMonthIdx]}، اضغط لعرض التفاصيل`
                  : `${comm.titleEn}, due on ${englishMonths[dueMonthIdx]} ${parseInt(comm.dueDate, 10)}, tap for details`}
                className="w-full text-start flex items-center justify-between py-1.5 px-2 rounded-xl hover:bg-emerald-950/20 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-500"></div>
                  <div>
                    <div className="text-xs font-bold text-slate-200">
                      {isAr ? comm.titleAr : comm.titleEn}
                    </div>
                    <div className="text-[9px] text-slate-400">
                      {/* M36 fix: dueDate is stored as a zero-padded string
                          (e.g. "05" -- see mockData.ts), so interpolating it
                          directly produced a raw leading zero like "Due on
                          August 05" / "يستحق في 05 أغسطس". parseInt strips
                          the padding for display without changing the
                          stored value or any comparison logic elsewhere. */}
                      {isAr ? `يستحق في ${parseInt(comm.dueDate, 10)} ${arabicMonths[dueMonthIdx]}` : `Due on ${englishMonths[dueMonthIdx]} ${parseInt(comm.dueDate, 10)}`}
                    </div>
                  </div>
                </div>
                <div className="text-right min-w-0">
                  {/* M34 fix: truncate + title guard against a large amount. */}
                  <div
                    className="text-xs font-bold text-slate-100 font-mono truncate"
                    title={showBalances ? formatMoney(comm.amount, lang, currency) : undefined}
                  >
                    {showBalances ? formatMoney(comm.amount, lang, currency) : '•••'}
                  </div>
                </div>
              </button>
              );
            })}
          </div>

          <button
            onClick={() => onNavigate('upcoming')}
            className="w-full text-center py-2 bg-emerald-950/40 text-emerald-400 text-xs font-bold rounded-xl border border-emerald-900/30 hover:bg-[#071f1a] transition-all mt-3"
          >
            {isAr ? "عرض كل الالتزامات" : "View All Commitments"}
          </button>
        </div>
        <div className="h-24 shrink-0" />
      </div>
    </div>
  );
};
