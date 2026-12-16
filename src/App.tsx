import React, { useState, useEffect, useLayoutEffect, useRef, lazy, Suspense } from 'react';
import { 
  Smartphone, 
  Globe, 
  Sliders, 
  Plus, 
  History, 
  Sparkles, 
  ShieldCheck, 
  Award, 
  DollarSign, 
  Users, 
  CheckCircle, 
  TrendingUp, 
  RotateCcw, 
  Info, 
  Coins, 
  Lock, 
  Settings,
  Bell,
  Eye,
  Activity,
  AlertTriangle,
  Flame,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Coffee,
  Car,
  ShoppingBag,
  X,
  Mail,
  Wallet,
  Banknote,
  ListChecks,
  CreditCard,
  Droplets,
  BarChart3,
  Target
} from 'lucide-react';

// Data and Types
import { 
  AppLanguage, 
  ScreenId, 
  Transaction, 
  SavingBox, 
  Commitment, 
  Installment,
  FamilyMember,
  FinancialGoal,
  BillSplit,
  LinkedBankAccount,
  KidsCard
} from './types';
import {
  INITIAL_TRANSACTIONS,
  INITIAL_SAVING_BOXES,
  INITIAL_COMMITMENTS,
  INITIAL_INSTALLMENTS,
  INITIAL_GOALS,
  INITIAL_FAMILY_MEMBERS
} from './mockData';
import { formatMoney, computeLiveSpent, getCycleBounds, sumAmounts, todayLocalISO , rollInstallmentToCycle, rollCommitmentToCycle, getCycleKey, sumCarriedCommitments, sumReservedInstallments, sumOtherIncomeForCycle, parseLocalDateOnly, PREMIUM_UI_ENABLED, getCyclesAgoForDate } from './utils';
import { loadAppState, saveAppState, saveConflictBackup, blockSavesForReset, getUnsavedState, SAVE_FAILED_EVENT, SAVE_OK_EVENT } from './storage';
import { buildBackupFile, markBackupDone } from './backup';
import { CURRENCIES } from './currencies';
import { KEY_APP_STATE, KEY_DEMO_NOTICE_SEEN, KEY_TOUR_SEEN, ALL_LAB_KEYS } from './storageKeys';
import { getSupabase } from './supabaseLazy';
import { syncCycle, SYNC_ENABLED } from './syncRecords';

// Modular Screen Components
import { DashboardScreen } from './components/DashboardScreen';
import { CoachMarksTour } from './components/CoachMarksTour';
import { SplashLanguageOnboarding } from './components/SplashLanguageOnboarding';
import { ScreenErrorBoundary } from './components/ScreenErrorBoundary';
// P3-70: the heavy screens are separate chunks (first load is Home only); they are prefetched
// shortly after first paint so a tab tap is normally instant (see prefetchScreens below).
const loadFinancialSetup = () => import('./components/FinancialSetup').then(m => ({ default: m.FinancialSetup }));
const loadIncomeScreen = () => import('./components/IncomeScreen').then(m => ({ default: m.IncomeScreen }));
const loadExpenseScreens = () => import('./components/ExpenseAndLeakageScreens').then(m => ({ default: m.ExpenseAndLeakageScreens }));
const loadManagementScreens = () => import('./components/ManagementScreens').then(m => ({ default: m.ManagementScreens }));
const FinancialSetup = lazy(loadFinancialSetup);
const IncomeScreen = lazy(loadIncomeScreen);
const ExpenseAndLeakageScreens = lazy(loadExpenseScreens);
const ManagementScreens = lazy(loadManagementScreens);
/** Fetch the lazy chunks in the background (idle, after load). Failures are ignored: the real render retries. */
function prefetchScreens(firstRun: boolean) {
  // A brand-new user (nothing saved yet) goes splash -> setup first, so fetch the setup screens first.
  const order = firstRun
    ? [loadFinancialSetup, loadIncomeScreen, loadExpenseScreens, loadManagementScreens]
    : [loadManagementScreens, loadExpenseScreens, loadIncomeScreen, loadFinancialSetup];
  order.forEach((load, i) => {
    setTimeout(() => { load().catch(() => { /* ignored */ }); }, 1500 + i * 400);
  });
}

export default function App() {
  // Load/save logic now lives in src/storage.ts (Phase 1 of the optional
  // cloud-sync groundwork — see claude/safespend_sync_implementation_plan.md
  // in the "الخبراء" project). Behavior here is unchanged: this still reads
  // only from localStorage. storage.ts is the single seam a future opt-in
  // Supabase sync will hook into later, without touching this file again.
  const savedState = loadAppState();

  // دالة ترحيل مشتركة: تملأ boxId للعمليات التي لا تحمله.
  // إضافية بحتة ومُتكرِّرة بأمان — تتخطى ما يحمل boxId أصلاً وما ليس مصروفاً.
  // تُستدعى في موضعين: تهيئة الحالة المحفوظة، واستيراد نسخة احتياطية.
  const migrateTransactions = (txList: any, boxList: any): Transaction[] => {
    if (!Array.isArray(txList) || !Array.isArray(boxList)) return txList;
    return txList.map((tx: Transaction) => {
      if (tx.boxId || tx.type !== 'expense') return tx;
      const match = boxList.find(
        (b: SavingBox) => b.titleEn === tx.categoryEn || b.titleAr === tx.categoryAr
      );
      return match ? { ...tx, boxId: match.id } : tx;
    });
  };

  if (savedState) {
    savedState.transactions = migrateTransactions(savedState.transactions, savedState.savingBoxes);
  }

  // Global State
  const [lang, setLang] = useState<AppLanguage>(savedState?.lang || 'ar');
  const [currency, setCurrency] = useState<string>(savedState?.currency || 'SAR');
  const [microThresholdPct, setMicroThresholdPct] = useState<number>(savedState?.microThresholdPct ?? 3);
  const [lastResetCycleKey, setLastResetCycleKey] = useState<string>(savedState?.lastResetCycleKey || '');
  const [activeScreen, setActiveScreenRaw] = useState<ScreenId>(savedState ? 'dashboard' : 'splash');
  // P3-67: a back-dated expense was just saved (ISO date) → Home offers «View»; the Ledger then opens on its cycle.
  const [savedDateNotice, setSavedDateNotice] = useState<string | null>(null);
  const [ledgerStartAgo, setLedgerStartAgo] = useState<number>(0);
  // P3-68: id of the transaction added last, and the one to highlight in the Ledger after «View».
  const lastAddedTxIdRef = useRef<string | null>(null);
  const [ledgerHighlightId, setLedgerHighlightId] = useState<string | null>(null);
  // P2-05: the Premium screen is unreachable while PREMIUM_UI_ENABLED is false, whatever asks for it.
  const setActiveScreen = (id: ScreenId) => setActiveScreenRaw(id === 'premium' && !PREMIUM_UI_ENABLED ? 'dashboard' : id);
  // «الدخل» (lab): the screen to return to when leaving the Income screen.
  const [incomeBack, setIncomeBack] = useState<ScreenId>('dashboard');
  const [showBalances, setShowBalances] = useState<boolean>(savedState?.showBalances !== undefined ? savedState.showBalances : true);
  const [showNotifications, setShowNotifications] = useState<boolean>(false);
  // Bell dot: stores the last "seen" negative-state fingerprint (leak/unpaid) so the
  // dot disappears once the user opens the panel, and reappears only when a NEW
  // negative condition arises that differs from what was last seen — independent
  // of whether the underlying issue itself has been resolved.
  const [lastSeenAlertState, setLastSeenAlertState] = useState<string>(() => savedState?.lastSeenAlertState || '');
  
  // Internal Simulator Control Drawers State (Native side menu & bottom sheet inside the phone)
  const [showSidebar, setShowSidebar] = useState<boolean>(false);
  // P3-15: «إعداد الالتزامات» is also the last onboarding step. Opened from the Sections menu it is
  // a normal screen (bottom bar, no «خطوة 2 من 2», «تم»). Defaults to the onboarding behaviour.
  // Invariant: this screen is entered only from the menu row (sets true) or from the income step via onNavigate (sets false).
  const [commitmentsMenuMode, setCommitmentsMenuMode] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(false);
  const [showOuterHeader, setShowOuterHeader] = useState<boolean>(true);
  
  // Financial Model State (Linked across screens)
  const [userName, setUserName] = useState<string>(savedState?.userName || '');
  const [userEmail, setUserEmail] = useState<string>(savedState?.userEmail || 'email@example.com');
  const [isNameCustomized, setIsNameCustomized] = useState<boolean>(savedState?.isNameCustomized || false);
  const [userSalary, setUserSalary] = useState<number>(savedState?.userSalary || 0);
  const [salaryDay, setSalaryDay] = useState<number>(savedState?.salaryDay || 25);
  const [userIncomeSource, setUserIncomeSource] = useState<string>(savedState?.userIncomeSource || '');
  
  const [transactions, setTransactions] = useState<Transaction[]>(savedState?.transactions || []);
  const [savingBoxes, setSavingBoxes] = useState<SavingBox[]>(savedState?.savingBoxes || [
    { id: 'box-1', titleEn: 'Food & Cafes', titleAr: 'المطاعم والمقاهي', limit: 0, spent: 0, color: '#10b981', icon: 'coffee' },
    { id: 'box-2', titleEn: 'Gas & Transit', titleAr: 'المواصلات والبنزين', limit: 0, spent: 0, color: '#f59e0b', icon: 'car' },
    { id: 'box-3', titleEn: 'Housing & Rent', titleAr: 'السكن والمرافق', limit: 0, spent: 0, color: '#3b82f6', icon: 'home' },
    { id: 'box-4', titleEn: 'Health & Sports', titleAr: 'الصحة والرياضة', limit: 0, spent: 0, color: '#f43f5e', icon: 'sliders' }
  ]);
  const [commitments, setCommitments] = useState<Commitment[]>(savedState?.commitments || []);
  const [installments, setInstallments] = useState<Installment[]>(savedState?.installments || []);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>(savedState?.familyMembers || []);
  const [goals, setGoals] = useState<FinancialGoal[]>(savedState?.goals || []);
  const [billSplits, setBillSplits] = useState<BillSplit[]>(savedState?.billSplits || []);
  const [linkedBankAccounts, setLinkedBankAccounts] = useState<LinkedBankAccount[]>(savedState?.linkedBankAccounts || []);
  const [kidsCards, setKidsCards] = useState<KidsCard[]>(savedState?.kidsCards || []);
  // Phase 4b — Premium subscription state. This is a LOCAL activation flag only:
  // no real payment processor is connected yet, so subscribing never charges
  // real money. The UI must always say so explicitly when activating.
  const [isPremium, setIsPremium] = useState<boolean>(savedState?.isPremium || false);
  // Zakat is an optional, opt-in tool (off by default) — never surfaced
  // unprompted, since assuming it applies to every user excludes non-Muslim
  // users and confuses anyone unfamiliar with the term. See Settings.
  const [zakatFeatureEnabled, setZakatFeatureEnabled] = useState<boolean>(savedState?.zakatFeatureEnabled || false);

  // One-time "this is a demo/prototype" welcome notice, shown the very first
  // time the app is opened on a device (e.g. when sent to a friend to test),
  // regardless of which onboarding screen they land on first. Dismissing it
  // sets a separate localStorage flag so it never reappears on that device,
  // even after the user resets their in-app data. Includes a WhatsApp link
  // so testers can send feedback/bugs with the lowest possible friction.
  const [showWelcomeDemoNotice, setShowWelcomeDemoNotice] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(KEY_DEMO_NOTICE_SEEN);
    } catch {
      return false;
    }
  });
  const dismissWelcomeDemoNotice = () => {
    try {
      localStorage.setItem(KEY_DEMO_NOTICE_SEEN, '1');
    } catch {
      // ignore — worst case the notice reappears next launch, which is safe
    }
    setShowWelcomeDemoNotice(false);
  };

  // Coach Marks interactive product tour — auto-shown once the first time a
  // (first-time or returning) user reaches the Dashboard, same one-time
  // localStorage-flag pattern as the welcome notice above, but with its own
  // dedicated key so dismissing one never affects the other. Deliberately
  // waits for the welcome notice to be dismissed first so the two overlays
  // never stack. Also replayable anytime via the Help Center (see
  // ManagementScreens.tsx / replayTour below).
  const [showTour, setShowTour] = useState<boolean>(false);
  const dismissTour = () => {
    try {
      localStorage.setItem(KEY_TOUR_SEEN, '1');
    } catch {
      // ignore — worst case the tour reappears next launch, which is safe
    }
    setShowTour(false);
  };
  // P3-70: warm the lazy screen chunks once the page has loaded (idle, one by one).
  useEffect(() => {
    // Decided from the state loaded before the first render (auto-save writes KEY_APP_STATE right after it).
    const firstRun = !savedState;
    const run = () => prefetchScreens(firstRun);
    if (document.readyState === 'complete') { run(); return; }
    window.addEventListener('load', run, { once: true });
    return () => window.removeEventListener('load', run);
  }, []);

  useEffect(() => {
    if (activeScreen !== 'dashboard' || showWelcomeDemoNotice) return;
    try {
      if (!localStorage.getItem(KEY_TOUR_SEEN)) {
        setShowTour(true);
      }
    } catch {
      // ignore — if localStorage is unavailable, just skip the auto-tour
    }
  }, [activeScreen, showWelcomeDemoNotice]);
  useEffect(() => {
    // The notice lives only on Home (and the form it came from); the Ledger start cycle only for the Ledger group.
    if (activeScreen !== 'dashboard' && activeScreen !== 'add_expense') setSavedDateNotice(null);
    const inLedgerGroup = activeScreen === 'boxes' || activeScreen === 'add_expense' || activeScreen === 'history' || activeScreen === 'daily_limit' || activeScreen === 'leakage';
    if (!inLedgerGroup) { setLedgerStartAgo(0); setLedgerHighlightId(null); }
  }, [activeScreen]);
  const replayTour = () => {
    setActiveScreen('dashboard');
    setShowTour(true);
  };

  // Phase 5c — app-level cloud check.
  //
  // Sync used to be checked only from the Settings screen, so a second device
  // never noticed anything the first one saved: you could add an expense on
  // the iPad and the iPhone would sit on stale data indefinitely. This runs on
  // app open and again whenever the tab becomes visible (returning to it,
  // unlocking the phone), which is when a person actually expects to see
  // other devices' changes.
  //
  // Phase 7 (claude/safespend_phase7_record_sync_design.md) replaced the old
  // whole-blob reconcile (which could only say "pull" / "push" / "conflict,
  // ask the user") with record-level sync: syncCycle() pushes this device's
  // own changes, pulls everyone else's, and merges each record
  // independently — there is no more whole-account conflict to ask about,
  // so this now always applies the result directly. As a safety net (not a
  // blocking prompt) the pre-merge state is snapshotted first, recoverable
  // from the Settings screen's "saved for you" card.
  useEffect(() => {
    let cancelled = false;

    const checkCloud = async () => {
      // P3-10: sync is off in Lab2, so do not even load/create the Supabase client at startup.
      if (!SYNC_ENABLED) return;
      try {
        const supabase = await getSupabase();
        const { data } = await supabase.auth.getSession();
        if (!data.session || cancelled) return;
        const before = loadAppState();
        // Pass the getter, not the value — syncCycle reads fresh state
        // itself, synchronously, right after it takes its lock. Passing a
        // captured value here caused the 14 Sep false-delete incident (see
        // syncCycle's own comment in syncRecords.ts for the full mechanism).
        const result = await syncCycle(loadAppState);
        if (cancelled) return;
        if (result.ok && result.mergedState) {
          if (before) {
            saveConflictBackup({ state: before, source: 'device', savedAt: new Date().toISOString() });
          }
          handleImportState(result.mergedState);
        }
      } catch {
        // Offline or unreachable — local data is untouched and the next
        // check (or the background push retry) will catch up.
      }
    };

    checkCloud();
    const onVisible = () => { if (document.visibilityState === 'visible') checkCloud(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Calculations
  const [availableToday, setAvailableToday] = useState<number>(0);
  // H15 fix: the "Daily Limit" screen's calculation-breakdown card used to
  // recompute its own approximate version of this math from scratch (whole
  // month's spending divided by days remaining) instead of the actual
  // frozen-ceiling-minus-spent-today model used for `availableToday` above.
  // Those two formulas are NOT algebraically equivalent whenever something
  // has been spent today and more than one day remains in the cycle, so the
  // breakdown card's numbers never summed to the big number shown on the
  // very same screen. Exposing the exact frozen daily base and today's spend
  // that were actually used to produce `availableToday` lets the breakdown
  // card show the real arithmetic instead of a different, mismatching one.
  const [todaysDailyBaseForBreakdown, setTodaysDailyBaseForBreakdown] = useState<number>(0);
  const [spentTodayForBreakdown, setSpentTodayForBreakdown] = useState<number>(0);
  // P3-44: the two remaining terms of the daily-limit formula, so the explanation screen shows every line.
  const [spentBeforeTodayForBreakdown, setSpentBeforeTodayForBreakdown] = useState<number>(0);
  const [balanceAdjForBreakdown, setBalanceAdjForBreakdown] = useState<number>(0);
  const [daysToSalary, setDaysToSalary] = useState<number>(12);
  // Today's safe-to-spend ceiling is frozen once per day (rollover budgeting model,
  // matching real-world apps like BUDGT/Monefy/Spendersson): it's calculated ONCE at
  // the start of each day from the real remaining balance, then only decremented by
  // today's actual spending — never silently recalculated mid-day from the full
  // remaining-balance division, which would retroactively shrink today's own number.
  // The frozen ceiling and the date it was frozen on are a PAIR: the date alone is
  // meaningless without the number it belongs to. If the stored data has a date but
  // no stored number (data written by an older version), the date must be discarded
  // so today's ceiling is frozen afresh instead of defaulting to zero.
  const hasStoredDailyAmount = typeof savedState?.todaysSafeAmount === 'number';
  const [todaysSafeAmount, setTodaysSafeAmount] = useState<number>(
    () => (hasStoredDailyAmount ? savedState.todaysSafeAmount : 0)
  );
  const [lastDailyCalcDate, setLastDailyCalcDate] = useState<string>(
    () => (hasStoredDailyAmount ? (savedState?.lastDailyCalcDate || '') : '')
  );
  // Records the salary that was actually in effect when today's ceiling was frozen
  // (kept for diagnostics/debugging — the trust decision itself now uses
  // freezeMethodVersion below, which is more general).
  const [frozenWithSalary, setFrozenWithSalary] = useState<number>(
    () => (hasStoredDailyAmount && typeof savedState?.frozenWithSalary === 'number' ? savedState.frozenWithSalary : 0)
  );
  // Marks which freezing logic produced today's stored ceiling. Any freeze recorded
  // before this value existed (missing/undefined in older saved data, regardless of
  // what number it froze at — 0, a stray mid-typing digit, anything) is untrustworthy
  // and gets recomputed once, automatically, the first time this code runs — using
  // the settled salary value, not whatever was mid-typing at the old freeze's moment.
  // Once a freeze is recorded under the current version, it's respected as designed
  // (no retroactive changes from same-day edits) exactly like before.
  // P1-03: the plan today's ceiling was frozen from (reserved commitments/installments
  // and the number of days to payday). If any of these change the same day, the
  // ceiling is recomputed at once; only spending never moves it (rollover model).
  const [frozenPlanKey, setFrozenPlanKey] = useState<string>(
    () => (hasStoredDailyAmount && typeof savedState?.frozenPlanKey === 'string' ? savedState.frozenPlanKey : '')
  );
  // P1-05: optional «الرصيد الحالي» for starting mid-cycle. Stored as a fixed adjustment
  // (entered balance minus what the app calculated at that moment) for ONE cycle, so
  // later spending still reduces it and the next cycle starts from the full salary.
  const [balanceAdjust, setBalanceAdjust] = useState<{ amount: number; cycleKey: string } | null>(
    () => {
      const b = savedState?.balanceAdjust;
      return b && typeof b.amount === 'number' && typeof b.cycleKey === 'string' ? b : null;
    }
  );
  const FREEZE_METHOD_VERSION = 2;
  const [freezeMethodVersion, setFreezeMethodVersion] = useState<number>(
    () => (typeof savedState?.freezeMethodVersion === 'number' ? savedState.freezeMethodVersion : 0)
  );
  // A debounced snapshot of userSalary used ONLY for the freeze decision. The salary
  // input commits to state on every keystroke (so the live "remaining salary" card
  // keeps updating instantly, unchanged) — but that means userSalary passes through
  // every partially-typed prefix (typing "2435" briefly makes it 2, then 24, then
  // 243). Freezing directly off that raw value can capture one of those prefixes.
  // This debounced copy only updates 700ms after typing pauses, so the freeze effect
  // never sees a value the user hasn't actually finished entering.
  const [debouncedSalaryForFreeze, setDebouncedSalaryForFreeze] = useState<number>(
    () => savedState?.userSalary || 0
  );
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSalaryForFreeze(userSalary), 700);
    return () => clearTimeout(t);
  }, [userSalary]);
  // The real total remaining balance for the cycle — always live and accurate,
  // used for the "remaining salary" card instead of an approximated multiplication.
  const [leftPoolTotal, setLeftPoolTotal] = useState<number>(0);
  const [otherIncomeForBreakdown, setOtherIncomeForBreakdown] = useState<{ counted: number; upcoming: number }>({ counted: 0, upcoming: 0 });

  // P2-02: storage-full banner (see storage.ts)
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  useEffect(() => {
    const onFail = () => setSaveFailed(true);
    const onOk = () => setSaveFailed(false);
    window.addEventListener(SAVE_FAILED_EVENT, onFail);
    window.addEventListener(SAVE_OK_EVENT, onOk);
    return () => { window.removeEventListener(SAVE_FAILED_EVENT, onFail); window.removeEventListener(SAVE_OK_EVENT, onOk); };
  }, []);
  // Exports the LIVE state (what is on screen), because the stored copy is the older one.
  const exportUnsavedState = () => {
    const st = getUnsavedState();
    if (!st) return;
    try {
      const blob = new Blob([buildBackupFile(JSON.stringify(st))], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `safespend-lab2-backup-${todayLocalISO()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      markBackupDone();
    } catch (err) {
      console.error('Error exporting unsaved state', err);
    }
  };

  // Auto-save State to localStorage on change
  useEffect(() => {
    const stateToSave = {
      lang,
      currency,
      lastResetCycleKey,
      showBalances,
      userName,
      userEmail,
      isNameCustomized,
      userSalary,
      salaryDay,
      userIncomeSource,
      transactions,
      savingBoxes,
      commitments,
      installments,
      familyMembers,
      goals,
      billSplits,
      linkedBankAccounts,
      kidsCards,
      isPremium,
      zakatFeatureEnabled,
      microThresholdPct,
      lastSeenAlertState,
      lastDailyCalcDate,
      todaysSafeAmount,
      frozenWithSalary,
      frozenPlanKey,
      freezeMethodVersion,
      balanceAdjust,
    };
    // C11 fix: this is the most-frequently-run save path (fires after every
    // expense/commitment/installment change), yet unlike the saveOnExit effect
    // below it had no try/catch. A full localStorage — QuotaExceededError after
    // years of transaction history, or a private-browsing quota of 0 — used to
    // throw here uncaught and crash the whole app to a blank white screen (no
    // Error Boundary — see C12) on literally the next user action.
    saveAppState(stateToSave);
  }, [
    lang,
    currency,
    lastResetCycleKey,
    showBalances,
    userName,
    userEmail,
    isNameCustomized,
    userSalary,
    salaryDay,
    userIncomeSource,
    transactions,
    savingBoxes,
    commitments,
    installments,
    familyMembers,
    goals,
    billSplits,
    linkedBankAccounts,
    kidsCards,
    isPremium,
    zakatFeatureEnabled,
    microThresholdPct,
    lastSeenAlertState,
    lastDailyCalcDate,
    todaysSafeAmount,
    frozenWithSalary,
    frozenPlanKey,
    freezeMethodVersion,
    balanceAdjust,
  ]);

  // REMOVED 14 Sep 2026 — this "safety net" was the actual cause of a second
  // false-delete incident during field testing, AFTER the syncCycle race was
  // already fixed (claude/safespend_phase7d_false_delete_incident.md).
  //
  // This effect closed over `transactions`/`savingBoxes`/etc. and re-attached
  // its `visibilitychange`/`pagehide` listeners every time any of them
  // changed. checkCloud's OWN `visibilitychange` listener (registered once,
  // at mount, in the effect above) is never removed, so it always keeps its
  // original position in the DOM's listener order and fires first; this
  // effect's listener gets removed and re-added on every dependency change
  // and so normally fires after it with a fresh closure — EXCEPT that
  // React's effect cleanup/re-attach runs asynchronously after the commit
  // that added a new record, and iOS can suspend a backgrounding tab's JS
  // queue at essentially the same instant it dispatches `visibilitychange`.
  // When that happened, the OLD listener — still holding the PRE-add closure
  // — fired and called saveAppState() with a state that did not include the
  // record just added, overwriting localStorage's already-correct copy with
  // a stale one. The very next sync cycle then read that stale localStorage,
  // saw the record "missing" relative to what had already been pushed to the
  // cloud (from before this clobber), and pushed a delete — reproducing the
  // exact symptom the syncCycle fix above was meant to close, from an
  // entirely different, App.tsx-level cause.
  //
  // This effect was never actually needed: the primary auto-save effect two
  // effects up already runs on every one of these same state changes, so
  // anything this one could "catch" on exit was already persisted before it
  // could fire. It supplied risk (a second, laggier writer of the same
  // localStorage key) with no corresponding benefit — do not re-add it.

  const isAr = lang === 'ar';
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Dynamically calculate daysToSalary based on current day and salaryDay
  useEffect(() => {
    const calculateDaysToSalary = () => {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();
      const currentDay = today.getDate();

      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      // في الشهور القصيرة: من اختار 31 يُحتسب له آخر يوم فعلي في الشهر
      const effectiveDay = Math.min(salaryDay, daysInMonth);

      // P1-01: payday is day 1 of the NEW cycle (getCycleBounds starts the cycle on it),
      // so it counts the full cycle until next payday, never 0.
      if (currentDay < effectiveDay) {
        setDaysToSalary(effectiveDay - currentDay);
      } else {
        // اليوم التالي في الشهر القادم، مقيَّداً بعدد أيامه
        const daysInNextMonth = new Date(currentYear, currentMonth + 2, 0).getDate();
        const nextEffectiveDay = Math.min(salaryDay, daysInNextMonth);
        setDaysToSalary((daysInMonth - currentDay) + nextEffectiveDay);
      }
    };

    calculateDaysToSalary();
    const interval = setInterval(calculateDaysToSalary, 60000); // refresh every minute
    return () => clearInterval(interval);
  }, [salaryDay]);

  // Item 2d (lab): remembers the salary day the roll effect last saw, so a
  // roll caused by EDITING the salary day (not by time passing) never turns
  // unpaid items into carried debts.
  const prevSalaryDayRef = useRef<number | null>(null);

  // Start-of-cycle roll for commitments and installments.
  useEffect(() => {
    const currentCycleKey = getCycleKey(salaryDay);
    const salaryDayEdited = prevSalaryDayRef.current !== null && prevSalaryDayRef.current !== salaryDay;
    prevSalaryDayRef.current = salaryDay;

    if (lastResetCycleKey && lastResetCycleKey !== currentCycleKey) {
      // A new salary cycle has begun since the last check — reset all commitments to unpaid.
      // Also clear linkedTxId: the past transaction stays in history (it was a real payment),
      // but the link must be cleared so the commitment can create a fresh transaction this cycle.
      // Item 2d (lab): an unpaid commitment is carried over (and stays reserved)
      // instead of silently resetting. After a salary-day edit: plain reset only.
      if (salaryDayEdited) {
        // P1-13: the payday was EDITED (not a new cycle by time passing). Nothing is
        // carried and nothing is blindly reset: a commitment/installment stays paid
        // when its payment falls inside the new cycle (or has no linked payment),
        // and becomes unpaid only when that payment now belongs to another cycle.
        const { cycleStart: newStart, cycleEnd: newEnd } = getCycleBounds(salaryDay);
        const paidStillInCycle = (paid: boolean, txId?: string) => {
          if (!paid) return false;
          if (!txId) return true;
          const tx = transactions.find(t => t.id === txId);
          if (!tx) return true;
          const d = parseLocalDateOnly(tx.date);
          return d >= newStart && d < newEnd;
        };
        setCommitments(prev => prev.map(c => {
          const paid = paidStillInCycle(c.paid, c.linkedTxId);
          return { ...c, paid, linkedTxId: paid ? c.linkedTxId : undefined, cycleKey: currentCycleKey };
        }));
        setInstallments(prev => prev.map(inst => {
          const paid = paidStillInCycle(!!inst.paidThisCycle, inst.linkedTxId);
          return { ...inst, paidThisCycle: paid, linkedTxId: paid ? inst.linkedTxId : undefined, cycleKey: currentCycleKey };
        }));
      } else {
      setCommitments(prev => prev.map(c => rollCommitmentToCycle(c, lastResetCycleKey, currentCycleKey, salaryDay, !salaryDayEdited)));
      // Same reset for installments — but ONLY for plans that still have remaining payments.
      // A fully paid-off installment (remainingPayments === 0) must stay completed forever,
      // never re-appear as due again.
      // Item 2 (lab): instead of silently resetting, an unpaid payment of an
      // installment that has a payment day is kept as a carried overdue
      // payment (one per missed cycle, never more than remainingPayments).
      // Idempotent via each installment's cycleKey. Installments without a
      // payment day keep the old reset.
      const prevKey = lastResetCycleKey;
      setInstallments(prev => prev.map(inst => rollInstallmentToCycle(inst, prevKey, currentCycleKey, salaryDay, !salaryDayEdited)));
      }
    }

    if (lastResetCycleKey !== currentCycleKey) {
      setLastResetCycleKey(currentCycleKey);
    }
    // daysToSalary changes at midnight, so a tab left open across the start of a
    // new cycle rolls too (no-op whenever the stored cycle key already matches).
  }, [salaryDay, daysToSalary, lastResetCycleKey]);

  // Recalculate Available Today based on Salary, Commitments, Goals, and Spent This Month
  useEffect(() => {
    // 1. Calculate unpaid active commitments sum
    // Item 2d (lab): overdue (carried) commitments are still owed, so they stay
    // reserved from the salary exactly like this cycle's unpaid ones.
    // Item 3 (lab): this cycle's installment payment (and any overdue ones) are
    // reserved the same way, for installments that have a payment day.
    const unpaidCommitmentsSum = sumAmounts(
      commitments.filter(c => c.active !== false && !c.paid)
    ) + sumCarriedCommitments(commitments) + sumReservedInstallments(installments);

    // 2. Goals now have no monthly reserves (removed monthlyContribution)
    // Savings happen only via manual "deposit" button clicks

    // 3. Calculate spent this cycle (based on actual salary cycle, not calendar month).
    // Cycle boundaries now come from the shared getCycleBounds() utility (utils.ts) —
    // this block previously reimplemented the exact same date math inline.
    const today = new Date();
    const cYear = today.getFullYear();
    const cMonth = today.getMonth();
    const cDay = today.getDate();
    const { cycleStart, cycleEnd } = getCycleBounds(salaryDay);

    const spentThisMonth = sumAmounts(
      transactions.filter(t => {
        if (t.type !== 'expense') return false;
        const tDate = parseLocalDateOnly(t.date);
        return tDate >= cycleStart && tDate < cycleEnd;
      })
    );

    // 4. Calculate leftPool — the REAL total remaining balance, always live and
    // accurate regardless of what day it is or how today's ceiling is displayed.
    // «دخل آخر» (lab): money received besides the salary counts for this cycle,
    // from its own date (future-dated income waits for its day).
    const otherIncome = sumOtherIncomeForCycle(transactions, salaryDay);
    // P1-05: the optional current-balance adjustment applies only to the cycle it was entered in.
    const balanceAdj = balanceAdjust && balanceAdjust.cycleKey === getCycleKey(salaryDay) ? balanceAdjust.amount : 0;
    const leftPool = userSalary + otherIncome.counted - unpaidCommitmentsSum - spentThisMonth + balanceAdj;
    setLeftPoolTotal(leftPool);

    // 5. Split spending into "before today" and "today" — freezing must be based on
    // the balance BEFORE today's spending, or today's expenses would be subtracted
    // twice (once inside the frozen ceiling, once again in the live subtraction below).
    const spentBeforeToday = sumAmounts(
      transactions.filter(t => {
        if (t.type !== 'expense') return false;
        const tDate = parseLocalDateOnly(t.date);
        const isToday = tDate.getFullYear() === cYear && tDate.getMonth() === cMonth && tDate.getDate() === cDay;
        return tDate >= cycleStart && tDate < cycleEnd && !isToday;
      })
    );

    // P1-02: paying a commitment (or an installment that has a payment day) records
    // an expense dated on its due date. When that date is today, it must not be
    // taken out of today's spending: its amount was already reserved from the
    // salary, and paying only moves it from "reserved" to "spent". It is counted
    // with the cycle's earlier spending instead, so today's number does not move.
    const isReservedPayment = (t: { id: string }) =>
      t.id.startsWith('tx-commit-')
      || installments.some(i => !!i.dueDate && t.id.startsWith(`tx-inst-${i.id}-`));
    const reservedPaidToday = sumAmounts(
      transactions.filter(t => {
        if (t.type !== 'expense' || !isReservedPayment(t)) return false;
        const tDate = parseLocalDateOnly(t.date);
        const isToday = tDate.getFullYear() === cYear && tDate.getMonth() === cMonth && tDate.getDate() === cDay;
        return isToday && tDate >= cycleStart && tDate < cycleEnd;
      })
    );

    const spentToday = spentThisMonth - spentBeforeToday - reservedPaidToday;

    // 6. Freeze today's safe-to-spend ceiling ONCE per calendar day (rollover model,
    // matching real-world apps like BUDGT/Monefy/Spendersson). Only recompute it when
    // the date actually changes — never mid-day just because a new transaction was
    // logged, so today's own number never shrinks retroactively.
    const todayKey = `${cYear}-${cMonth}-${cDay}`;
    // Compute the divisor DIRECTLY from the date here, instead of relying on the
    // separately-maintained `daysToSalary` state — that state is calculated in its
    // own effect and can lag one render behind on initial mount (both effects fire
    // with the stale initial value first), which would freeze today's ceiling using
    // the wrong divisor. Computing it inline here guarantees correctness immediately.
    const daysInMonthNow = new Date(cYear, cMonth + 1, 0).getDate();
    const effectiveSalaryDay = Math.min(salaryDay, daysInMonthNow);
    let freshDaysToSalary: number;
    // P1-01: on payday the new cycle has just started, so divide by the full cycle
    // (days until next payday) instead of 0 → divisor 1 → the whole salary in one day.
    if (cDay < effectiveSalaryDay) {
      freshDaysToSalary = effectiveSalaryDay - cDay;
    } else {
      const nextMonth = cMonth === 11 ? 0 : cMonth + 1;
      const nextYear = cMonth === 11 ? cYear + 1 : cYear;
      const daysInNextMonth = new Date(nextYear, nextMonth + 1, 0).getDate();
      const nextEffectiveDay = Math.min(salaryDay, daysInNextMonth);
      freshDaysToSalary = (daysInMonthNow - cDay) + nextEffectiveDay;
    }
    const divisor = freshDaysToSalary <= 0 ? 1 : freshDaysToSalary;
    // «دخل آخر»: money received counts in today's number at once (same as correcting the
    // salary): the freeze below is refreshed whenever salary + counted other income changes.
    const leftPoolBeforeToday = userSalary + otherIncome.counted - unpaidCommitmentsSum - spentBeforeToday - reservedPaidToday + balanceAdj;

    // The freeze COMMIT (writing todaysSafeAmount/lastDailyCalcDate) is decided using
    // the DEBOUNCED salary, not the live one — the live value passes through every
    // partially-typed digit while the salary field is being edited (typing "2435"
    // briefly makes userSalary 2, then 24, then 243), and freezing directly off that
    // would permanently lock today's ceiling to whatever digit happened to be typed
    // when this effect last ran. The debounced value only updates once typing has
    // paused, so it's never a mid-entry fragment.
    const debouncedLeftPoolBeforeToday = debouncedSalaryForFreeze + otherIncome.counted - unpaidCommitmentsSum - spentBeforeToday - reservedPaidToday + balanceAdj;

    // A freeze is trusted only while the salary it was computed from still matches the
    // user's current settled salary. Spending never changes userSalary, so logging an
    // expense still cannot move today's ceiling — the whole point of the rollover model
    // is preserved. But an actual salary correction is a deliberate statement that the
    // old basis was wrong, so today's ceiling must follow it immediately rather than
    // staying stuck on a superseded number until tomorrow. This single rule also covers
    // every earlier failure mode automatically: a freeze left at 0 (setup incomplete) or
    // at a stray mid-typing digit no longer matches the settled salary, so it heals
    // itself on the next run without needing a version marker or a zero special-case.
    // `frozenWithSalary` holds the basis = salary + other income counted so far (equal to the
    // plain salary when there is no other income, so older saved data behaves as before).
    const freezeBasis = debouncedSalaryForFreeze + otherIncome.counted;
    // P1-03: also stale when what is reserved or the days to payday changed today
    // (adding/removing a commitment or installment, choosing a different payday,
    // including the first-time setup where salary is typed before the payday).
    // P1-06: also holds the spending dated before today, so adding/removing an expense
    // dated on an earlier day of this cycle refreshes today's ceiling at once.
    // Also includes the reserved payments made today, so a ceiling frozen by an older
    // build (or tab) that did not account for them is recomputed once and healed.
    const planKey = `${unpaidCommitmentsSum.toFixed(2)}|${divisor}|${reservedPaidToday.toFixed(2)}|${balanceAdj.toFixed(2)}|${spentBeforeToday.toFixed(2)}`;
    const freezeBasisIsStale =
      lastDailyCalcDate === todayKey && (frozenWithSalary !== freezeBasis || frozenPlanKey !== planKey);

    // Item 2d (lab): on the first open of a new salary cycle this effect runs once
    // BEFORE the cycle-roll effect's changes have landed, i.e. with last cycle's
    // paid flags. Freezing today's ceiling from that stale data would keep a wrong
    // number for the whole day, so the freeze waits until the roll has applied
    // (the roll updates commitments/lastResetCycleKey, which re-runs this effect).
    const rollPending = !!lastResetCycleKey && lastResetCycleKey !== getCycleKey(salaryDay);

    if ((lastDailyCalcDate !== todayKey || freezeBasisIsStale) && debouncedSalaryForFreeze > 0 && !rollPending) {
      const freshDailyAmount = Math.max(0, debouncedLeftPoolBeforeToday / divisor);
      setTodaysSafeAmount(parseFloat(freshDailyAmount.toFixed(2)));
      setLastDailyCalcDate(todayKey);
      setFrozenWithSalary(freezeBasis);
      setFrozenPlanKey(planKey);
      setFreezeMethodVersion(FREEZE_METHOD_VERSION);
    }

    // 7. Today's displayed available amount = frozen daily ceiling minus what was
    // ACTUALLY spent today specifically — a simple subtraction, not a fresh division,
    // matching how real budgeting apps roll spending forward instead of backward.
    // This preview (the fallback branch, before today is actually frozen) still uses
    // the LIVE salary so it responds instantly while typing — only the frozen COMMIT
    // above needed the debounce, not this read-only display estimate.
    const currentDailyBase = (lastDailyCalcDate === todayKey && !freezeBasisIsStale)
      ? todaysSafeAmount
      : Math.max(0, leftPoolBeforeToday / divisor);

    setAvailableToday(parseFloat(Math.max(0, currentDailyBase - spentToday).toFixed(2)));
    // H15 fix: publish the exact two numbers that were just used above, so the
    // "Daily Limit" breakdown screen can show real arithmetic that actually
    // sums to `availableToday` instead of recomputing a different formula.
    setTodaysDailyBaseForBreakdown(parseFloat(currentDailyBase.toFixed(2)));
    setSpentTodayForBreakdown(parseFloat(spentToday.toFixed(2)));
    setSpentBeforeTodayForBreakdown(parseFloat((spentBeforeToday + reservedPaidToday).toFixed(2)));
    setBalanceAdjForBreakdown(parseFloat(balanceAdj.toFixed(2)));
    setOtherIncomeForBreakdown({ counted: otherIncome.counted, upcoming: otherIncome.upcoming });
  }, [userSalary, debouncedSalaryForFreeze, commitments, installments, goals, transactions, daysToSalary, salaryDay, lastResetCycleKey, balanceAdjust]);

  // Helper sums for dashboard
  const upcomingSum = commitments.filter(c => !c.paid).reduce((sum, c) => sum + c.amount, 0) + sumCarriedCommitments(commitments) + sumReservedInstallments(installments);
  // P3-39: a paid commitment counts as what was actually recorded (its linked transaction), so the card always matches «العمليات».
  const paidSum = commitments.filter(c => c.paid).reduce((sum, c) => {
    const tx = c.linkedTxId ? transactions.find(t => t.id === c.linkedTxId) : undefined;
    return sum + (tx ? tx.amount : c.amount);
  }, 0);

  // P1-05: set (or clear with null) the optional current balance. The adjustment is the
  // gap between the entered balance and what the app currently calculates.
  const handleSetCurrentBalance = (value: number | null) => {
    if (value === null) { setBalanceAdjust(null); return; }
    const currentAdj = balanceAdjust && balanceAdjust.cycleKey === getCycleKey(salaryDay) ? balanceAdjust.amount : 0;
    setBalanceAdjust({ amount: parseFloat((currentAdj + (value - leftPoolTotal)).toFixed(2)), cycleKey: getCycleKey(salaryDay) });
  };

  // Quick Simulation Action - Add Expense
  const handleAddExpense = (
    amount: number,
    catEn: string,
    catAr: string,
    titleEn: string,
    titleAr: string,
    date?: string,
    categoryId?: string
  ) => {
    // H5/H6/H7 fix: the real "Add Expense" form now knows the exact box id
    // the user selected and passes it through as `categoryId` — use that
    // directly, which is unambiguous even if two boxes happen to share a
    // title. Only fall back to matching by name for callers that don't have
    // an id to give us (the three hardcoded "Quick Simulation" demo buttons
    // below, which only ever pass fixed category name strings).
    const matchedBox = categoryId
      ? savingBoxes.find(b => b.id === categoryId)
      : savingBoxes.find(b => b.titleEn === catEn || b.titleAr === catAr);

    // Add transaction to history
    const newTx: Transaction = {
      id: `tx-sim-${Date.now()}`,
      titleEn,
      titleAr,
      categoryEn: catEn,
      categoryAr: catAr,
      boxId: matchedBox?.id,
      amount,
      type: 'expense',
      date: date || todayLocalISO(),
      icon: matchedBox?.icon || 'coffee'
    };
    
    lastAddedTxIdRef.current = newTx.id;
    setTransactions(prev => [newTx, ...prev]);
    // P3-67: any new expense replaces an older «saved on <date>» notice (the Ledger form sets a fresh one right after a back-dated plain Save).
    setSavedDateNotice(null);

    // Update corresponding savings box spent amount — بالمُعرّف
    if (matchedBox) {
      setSavingBoxes(prev => 
        prev.map(box => 
          box.id === matchedBox.id
            ? { ...box, spent: box.spent + amount }
            : box
        )
      );
    }
  };

  // Import State from JSON file
  const handleImportState = (imported: any, opts?: { resetFrozen?: boolean }) => {
    if (!imported) return;
    if (imported.lang) setLang(imported.lang);
    if (imported.showBalances !== undefined) setShowBalances(imported.showBalances);
    if (imported.userName !== undefined) setUserName(imported.userName);
    if (imported.userEmail !== undefined) setUserEmail(imported.userEmail);
    if (imported.isNameCustomized !== undefined) setIsNameCustomized(imported.isNameCustomized);
    if (imported.userSalary !== undefined) setUserSalary(imported.userSalary);
    // A manual import replaces the payday wholesale: it is not a payday EDIT for the cycle roll.
    if (opts?.resetFrozen && typeof imported.salaryDay === 'number') prevSalaryDayRef.current = imported.salaryDay;
    if (imported.salaryDay !== undefined) setSalaryDay(imported.salaryDay);
    if (imported.userIncomeSource !== undefined) setUserIncomeSource(imported.userIncomeSource);
    // الصناديق أولاً — الترحيل يحتاجها للمطابقة
    const importedBoxes = imported.savingBoxes !== undefined ? imported.savingBoxes : savingBoxes;
    if (imported.savingBoxes !== undefined) setSavingBoxes(imported.savingBoxes);
    if (imported.transactions !== undefined) {
      setTransactions(migrateTransactions(imported.transactions, importedBoxes));
    }
    if (imported.commitments !== undefined) setCommitments(imported.commitments);
    if (imported.installments !== undefined) setInstallments(imported.installments);
    if (imported.familyMembers !== undefined) setFamilyMembers(imported.familyMembers);
    if (imported.goals !== undefined) setGoals(imported.goals);
    if (imported.billSplits !== undefined) setBillSplits(imported.billSplits);
    if (imported.linkedBankAccounts !== undefined) setLinkedBankAccounts(imported.linkedBankAccounts);
    if (imported.kidsCards !== undefined) setKidsCards(imported.kidsCards);
    if (imported.isPremium !== undefined) setIsPremium(imported.isPremium);
    if (imported.zakatFeatureEnabled !== undefined) setZakatFeatureEnabled(imported.zakatFeatureEnabled);
    // P2-03: these were silently ignored before (a backup in USD came back in SAR).
    // Applied only for a manual import / undo (opts.resetFrozen); cloud sync and the conflict
    // dialog keep their previous behavior.
    if (opts?.resetFrozen) {
      if (typeof imported.currency === 'string' && CURRENCIES.some(c => c.code === imported.currency)) setCurrency(imported.currency);
      if (typeof imported.microThresholdPct === 'number' && Number.isFinite(imported.microThresholdPct) && imported.microThresholdPct >= 0 && imported.microThresholdPct <= 100) setMicroThresholdPct(imported.microThresholdPct);
      // The roll effect depends on lastResetCycleKey, so an older-cycle backup rolls right away.
      if (typeof imported.lastResetCycleKey === 'string' && /^\d{4}-(?:\d|1[01])$/.test(imported.lastResetCycleKey)) {
        // Never accept a cycle in the future (it would invent up to 120 overdue payments).
        const sd = typeof imported.salaryDay === 'number' ? imported.salaryDay : salaryDay;
        const [iy, im] = imported.lastResetCycleKey.split('-').map(Number);
        const [cy, cm] = getCycleKey(sd).split('-').map(Number);
        if (iy * 12 + im <= cy * 12 + cm) setLastResetCycleKey(imported.lastResetCycleKey);
      }
      const ba = imported.balanceAdjust;
      setBalanceAdjust(ba && typeof ba.amount === 'number' && Number.isFinite(ba.amount) && typeof ba.cycleKey === 'string' ? ba : null);
    }
    // A manual import / undo replaces the data under the frozen daily number, so drop the frozen
    // values and let them be recomputed from the imported data (never done for cloud sync, which
    // calls this on every sync).
    if (opts?.resetFrozen) {
      setLastDailyCalcDate('');
      setTodaysSafeAmount(0);
      setFrozenWithSalary(0);
      setFrozenPlanKey('');
      setLastSeenAlertState('');
    }

    setActiveScreen('dashboard');
  };

  // Reset Simulator to Initial defaults
  const handleResetData = () => {
    setTransactions(INITIAL_TRANSACTIONS);
    setSavingBoxes(INITIAL_SAVING_BOXES);
    setCommitments(INITIAL_COMMITMENTS);
    setInstallments(INITIAL_INSTALLMENTS);
    setFamilyMembers(INITIAL_FAMILY_MEMBERS);
    setGoals(INITIAL_GOALS);
    setUserSalary(15000);
    setDaysToSalary(12);
    setActiveScreen('splash');
  };

  // Bug fix (#7 — default state for new/returning testers): before this,
  // the ONLY documented way to wipe a device's data was manually clearing
  // browser site-data (the in-app FAQ literally said "there is currently no
  // Reset button inside the app itself" — see Settings > Help). That meant
  // every re-test on the same phone/browser accumulated whatever the last
  // round left behind (test categories, stray transactions, old salary
  // figures, an already-dismissed onboarding tour), so a device could never
  // be handed to a new tester in a genuinely clean state. This restores
  // EVERY piece of persisted state to exactly what a brand-new install gets
  // (see the `savedState?.X || <default>` fallbacks above) — never to
  // pre-filled example/demo data (that's what the separate, developer-only
  // `handleResetData` above does) — and clears the on-disk copy too, so nothing
  // reappears on the next load. Standard, expected behavior for a "Reset /
  // Delete all data" action in any consumer app (Settings > Privacy).
  const handleFactoryReset = () => {
    // P2-04: wipe EVERY key the app writes (not just the main state: also the undo copy, the
    // conflict copy, sync snapshots, last-backup, tour/welcome flags), stop the auto-save from
    // writing anything back, then reload so the app starts exactly like a new device.
    blockSavesForReset();
    for (const k of ALL_LAB_KEYS) {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    }
    window.location.reload();
  };

  // Directory of the 19 poster screens for side-navigation click
  const POSTER_SCREENS = [
    { id: 'splash', num: 1, labelAr: 'شاشة البداية', labelEn: 'Splash Welcome' },
    { id: 'language', num: 2, labelAr: 'اختيار اللغة', labelEn: 'Language Select' },
    { id: 'onboarding', num: 3, labelAr: 'شاشات التعريف', labelEn: 'Onboarding Intro' },
    { id: 'income_setup', num: 5, labelAr: 'إعداد الدخل', labelEn: 'Income Setup' },
    { id: 'commitments_setup', num: 6, labelAr: 'إعداد الالتزامات', labelEn: 'Bills & Commitments' },
    { id: 'dashboard', num: 7, labelAr: 'الصفحة الرئيسية', labelEn: 'Main Dashboard (7)' },
    { id: 'boxes', num: 8, labelAr: 'فئات الإنفاق', labelEn: 'Spending Categories' },
    { id: 'add_expense', num: 9, labelAr: 'إضافة مصروف', labelEn: 'Add Expense Form' },
    { id: 'history', num: 10, labelAr: 'سجل العمليات', labelEn: 'Transaction ledger' },
    { id: 'daily_limit', num: 11, labelAr: 'كم أستطيع أن أصرف؟', labelEn: 'Spend Limit Detail' },
    { id: 'leakage', num: 12, labelAr: 'كشف التسرب المالي', labelEn: 'Leakage Detector' },
    { id: 'upcoming', num: 13, labelAr: 'الالتزامات القادمة', labelEn: 'Upcoming Bills List' },
    { id: 'installments', num: 14, labelAr: 'الدفع لاحقاً والأقساط', labelEn: 'Pay Later / Installments' },
    // 'family' was fully built (Family Shared Budget screen, live data wiring) but had NO
    // navigation entry anywhere in the app before this fix — an unreachable dead screen.
    // Found while wiring Phase 3's kids-card feature into it; fixed by listing it here.
    { id: 'family', num: 15, labelAr: 'الأسرة والعائلة', labelEn: 'Family & Household' },
    { id: 'reports', num: 16, labelAr: 'التقارير والتحليلات', labelEn: 'Reports & Trends' },
    { id: 'goals', num: 17, labelAr: 'الأهداف المالية', labelEn: 'Financial Goals' },
    { id: 'settings', num: 18, labelAr: 'الإعدادات والخصوصية', labelEn: 'Settings & Privacy' },
    { id: 'premium', num: 19, labelAr: 'الاشتراك المميز', labelEn: 'Premium Subscription' },
    { id: 'splits', num: 20, labelAr: 'قسمة الفواتير', labelEn: 'Split Bills' },
    { id: 'open_banking', num: 21, labelAr: 'ربط الحسابات (تجريبي)', labelEn: 'Bank Linking (Demo)' },
    { id: 'income', num: 22, labelAr: 'الدخل', labelEn: 'Income' },
  ];

  // Sections menu (the old "21 screens" navigator, trimmed). Order = most used first.
  // Not listed on purpose: language (Settings), onboarding intro (first use / reset),
  // persona (removed from the app), income_setup (first-run only; the Income screen edits salary
  // safely), dashboard / boxes / add_expense / history (bottom bar), upcoming
  // (dashboard card), settings (bottom bar), family / splits / open_banking /
  // premium (built, hidden until they are ready).
  const SECTIONS_MENU_ORDER: string[] = ['daily_limit', 'income', 'commitments_setup', 'installments', 'leakage', 'reports', 'goals', 'splash'];
  const SECTIONS_MENU_LABEL_AR: Record<string, string> = { income: 'الدخل (الراتب ودخل آخر)' };
  const SECTIONS_MENU_LABEL_EN: Record<string, string> = { income: 'Income' };
  // One short line under each row, so the person knows what is behind it (draft texts, approved by Khalid choosing option 3 on 6 Dec).
  const SECTIONS_MENU_DESC_AR: Record<string, string> = {
    daily_limit: 'المبلغ الآمن لليوم بعد الالتزامات',
    income: 'راتبك، ودخل آخر جاءك هذا الشهر',
    commitments_setup: 'حدّد ما تسدده كل شهر',
    installments: 'أقساطك وحارس الدفع لاحقاً',
    leakage: 'حدود الفئات وأين يتسرب مالك',
    reports: 'مقارنة الأسابيع وأكبر الإنفاق',
    goals: 'ادّخر لهدف وتابع تقدمك',
    splash: 'تعريف سريع بالتطبيق',
  };
  const SECTIONS_MENU_DESC_EN: Record<string, string> = {
    daily_limit: "Today's safe amount",
    income: 'Salary and other income',
    commitments_setup: 'Set your monthly payments',
    installments: 'Installments and pay-later guard',
    leakage: 'Category limits and leaks',
    reports: 'Weekly view and top spending',
    goals: 'Save toward a goal',
    splash: 'A quick intro to the app',
  };
  const SECTIONS_MENU_ICON: Record<string, React.ComponentType<{ size?: number }>> = {
    daily_limit: Wallet, income: Banknote, commitments_setup: ListChecks, installments: CreditCard,
    leakage: Droplets, reports: BarChart3, goals: Target, splash: ShieldCheck,
  };
  // Sections menu is a dropdown under the button that opened it: measure that button
  // (and the overlay it sits in) so the dropdown hangs from it on the same edge.
  const [menuPos, setMenuPos] = useState<{ top: number; side: number }>({ top: 72, side: 12 });
  useLayoutEffect(() => {
    if (!showSidebar) return;
    const o = document.querySelector('[data-sections-overlay]') as HTMLElement | null;
    const t = document.querySelector('[data-sections-trigger]') as HTMLElement | null;
    if (!o || !t) return;
    const orr = o.getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    setMenuPos({
      top: Math.round(tr.bottom - orr.top + 8),
      side: Math.max(8, Math.round(isAr ? orr.right - tr.right : tr.left - orr.left)),
    });
  }, [showSidebar, isAr]);
  // Close the Sections menu with a tap anywhere outside it (also on the empty sides of a wide
  // screen, where the app is a centred column) or with the Escape key.
  useEffect(() => {
    if (!showSidebar) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && !t.closest('.sections-drop')) setShowSidebar(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowSidebar(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showSidebar]);
  const showBottomNav = !['splash', 'language', 'currency_setup', 'onboarding', 'income_setup'].includes(activeScreen)
    && !(activeScreen === 'commitments_setup' && !commitmentsMenuMode);
  // P3-17: move focus into the Sections menu when it opens, and back to its button when it closes.
  const sectionsWasOpen = useRef(false);
  useEffect(() => {
    if (showSidebar) {
      sectionsWasOpen.current = true;
      const first = (document.querySelector('.sections-drop [aria-current="page"]') || document.querySelector('.sections-drop button')) as HTMLElement | null;
      first?.focus({ preventScroll: true });
    } else if (sectionsWasOpen.current) {
      sectionsWasOpen.current = false;
      // Don't steal focus from something the user just tapped (e.g. a field); only restore when focus was lost with the menu.
      const ae = document.activeElement;
      if (!ae || ae === document.body) (document.querySelector('[data-sections-trigger]') as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }, [showSidebar]);

  return (
    <div className="h-[100dvh] overflow-hidden bg-[#020706] text-slate-100 flex flex-col selection:bg-emerald-500 selection:text-black">

      {/* LAB BUILD ONLY — never merge into main. Permanent, non-dismissible
          marker so this experimental copy is never mistaken for the real app. */}
      <div
        role="status"
        dir="rtl"
        className="shrink-0 w-full bg-fuchsia-500 text-black text-center text-[11px] font-extrabold leading-tight px-2 py-1.5 select-none z-50"
      >
        Lab2 — نسخة الإصلاحات، ليست التطبيق الرئيسي
        <span className="mx-1.5 opacity-60">·</span>
        <span dir="ltr">Lab2 — fixes copy, not the main app</span>
        <span className="mx-1.5 opacity-60">·</span>
        <span data-testid="lab2-build">إصدار <span dir="ltr" className="font-mono">{__LAB2_BUILD__}</span></span>
      </div>

      {saveFailed && (
        <div role="alert" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-testid="save-failed-banner" className="shrink-0 w-full bg-rose-600 text-white text-[12px] font-bold leading-snug px-3 py-2 flex items-center gap-2 z-50">
          <span className="flex-1">
            {lang === 'ar'
              ? 'تعذّر حفظ بياناتك على هذا الجهاز لأن التخزين ممتلئ. احفظ نسخة احتياطية الآن قبل إغلاق التطبيق، وإلا ضاعت آخر تغييراتك.'
              : 'Your data could not be saved because device storage is full. Save a backup now before closing the app, or your latest changes will be lost.'}
          </span>
          <button type="button" data-testid="save-failed-export" onClick={exportUnsavedState} className="shrink-0 px-3 py-1.5 bg-white text-rose-700 rounded-lg text-[12px] font-extrabold">
            {lang === 'ar' ? 'نسخة احتياطية الآن' : 'Save backup now'}
          </button>
        </div>
      )}

      {/* Primary Simulator Presentation Stage */}
      <main className="flex-1 min-h-0 w-full max-w-[480px] mx-auto flex flex-col relative overflow-hidden">
        
        {/* Subtle decorative glowing background gradients */}

        {/* Smartphone Frame Outer shell (Obsidian Sleek Design) */}
        <div className="relative w-full flex-1 min-h-0 bg-[#030d0a] flex flex-col overflow-hidden z-10">
          
          {/* Inner Phone Screen Content */}
          <div id="phone-screen-container" className="flex-1 w-full h-full bg-[#030d0a] overflow-hidden flex flex-col relative z-10">

            {/* PRELAUNCH-REVIEW: this whole welcome notice describes the
                app's current prototype/friend-testing state and will NOT
                auto-update. Before any real/public launch, search the
                codebase for "PRELAUNCH-REVIEW" and update every match — see
                the safespend_prelaunch_text_checklist doc. (The personal
                WhatsApp number this notice used to link to was replaced
                with a support email on 11 Sept 2026 — no longer a live
                concern here, but the "prototype" framing itself still is.) */}
            {/* One-time "this is a prototype" welcome notice — shown the
                first time the app is opened on a device, before the user
                does anything else. Persisted separately from the app's own
                data (safespend-demo-notice-seen), so resetting in-app data
                does not bring it back, and dismissing it is permanent for
                that browser/device. Requested explicitly for friend testing:
                unmissable up front, not buried in a settings modal. */}
            {showWelcomeDemoNotice && (
              <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
                <div
                  onClick={dismissWelcomeDemoNotice}
                  className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
                />
                <div
                  className="relative bg-[#03110d] rounded-3xl border border-amber-500/40 p-6 w-full max-w-[300px] flex flex-col gap-4 shadow-2xl z-50"
                  dir={isAr ? 'rtl' : 'ltr'}
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={18} className="text-amber-400 shrink-0" />
                    <h3 className="text-sm font-bold text-white">
                      {isAr ? "قبل ما تبدأ" : "Before you start"}
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isAr
                      ? "SafeSpend نسخة تجريبية (Prototype) لسا قيد التطوير، مو نسخة نهائية جاهزة. كل بياناتك تُخزَّن محلياً على جهازك بس، وما فيه فريق دعم حي حالياً."
                      : "SafeSpend is a prototype still under development, not a finished, launch-ready product. All your data is stored locally on your device only, and there's no live support team yet."}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isAr
                      ? "لو لقيت أي خطأ أو عندك ملاحظة، تواصل معي مباشرة — رأيك يساعدني أطوّر التطبيق."
                      : "If you spot a bug or have feedback, reach out directly — your input helps shape the app."}
                  </p>
                  {/* Standard-practice fix: this used to link straight to a
                      personal WhatsApp number (wa.me/<number>), which is
                      publicly visible/clickable to anyone who opens the
                      page. Recognized practice for a beta/friend-testing
                      feedback channel is a dedicated support email instead
                      — doesn't expose a personal phone number, needs no
                      business account, and works the same everywhere via a
                      plain mailto: link. */}
                  <a
                    href={`mailto:safespend.feedback@gmail.com?subject=${encodeURIComponent(
                      isAr ? 'ملاحظة على تطبيق SafeSpend' : 'SafeSpend feedback'
                    )}&body=${encodeURIComponent(
                      isAr
                        ? 'مرحباً، عندي ملاحظة على تطبيق SafeSpend التجريبي: '
                        : 'Hi, I have some feedback on the SafeSpend prototype: '
                    )}`}
                    className="flex items-center justify-center gap-1.5 py-2.5 w-full bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                  >
                    <Mail size={14} />
                    {isAr ? "أرسل ملاحظة عبر البريد" : "Send feedback by email"}
                  </a>
                  <button
                    type="button"
                    onClick={dismissWelcomeDemoNotice}
                    className="py-2.5 w-full bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                  >
                    {isAr ? "فهمت، ابدأ" : "Got it, continue"}
                  </button>
                </div>
              </div>
            )}

            {/* Coach Marks interactive tour — only ever shown on the
                Dashboard (its 5 steps anchor to Dashboard-only elements),
                and never at the same time as the welcome notice above. */}
            {showTour && activeScreen === 'dashboard' && !showWelcomeDemoNotice && (
              <CoachMarksTour
                isAr={isAr}
                containerId="phone-screen-container"
                onFinish={dismissTour}
              />
            )}

            {/* Phone Status Bar (Emulated Top - Cleaned as requested) */}
            <div className="flex justify-between items-center px-6 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2 text-[10px] font-bold text-slate-400 select-none bg-gradient-to-b from-black/20 to-transparent">
              {/* M: the badge sits next to the clock (left side) rather than
                  next to the "SafeSpend" label (right side) — the right side
                  is the narrow strip between the center notch and the frame
                  edge, and the enlarged badge no longer fit there without
                  overlapping/getting clipped under the notch (z-30). The
                  left side has the same amount of clear room the right side
                  used to have before the badge grew, so this keeps both the
                  clock and the label fully legible. */}
              <div className="flex items-center gap-1.5">
                
                {/* PRELAUNCH-REVIEW: remove or repurpose this persistent
                    badge before any real/public launch — see the
                    safespend_prelaunch_text_checklist doc. */}
                {/* Persistent, always-visible reminder that this build is a
                    trial/prototype — requested explicitly so friends testing
                    it never lose sight of that, without relying on them
                    having read the one-time welcome notice. Sized and
                    colored (solid amber fill, bold dark text) to be clearly
                    legible at a glance rather than blend into the status
                    bar — per explicit feedback that the first version was
                    too small to actually notice. */}
                <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-[#1a1200] uppercase tracking-wide leading-none shadow-sm">
                  {isAr ? "تجريبي" : "DEMO"}
                </span>
              </div>
              <span className="text-[9px] uppercase tracking-wider font-extrabold text-emerald-500/80">
                {isAr ? "الصرف الآمن" : "SafeSpend"}
              </span>
            </div>

            {/* Persistent SafeSpend Top Navigation Header */}
            <div className={`px-4 py-2 bg-[#051411]/95 backdrop-blur-md border-b border-emerald-950/40 flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center select-none shrink-0 z-30`}>
              {/* Menu Trigger Button (21 Screens) */}
              <button 
                onClick={() => {
                  setShowSidebar(true);
                  setShowControls(false);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-950/40 border border-emerald-900/30 hover:border-emerald-500/50 rounded-xl text-emerald-400 hover:text-white transition-all cursor-pointer font-bold ${isAr ? 'flex-row-reverse' : 'flex-row'}`}
                title={isAr ? "الأقسام" : "Sections"}
                data-sections-trigger
                aria-expanded={showSidebar}
                aria-controls="sections-menu"
              >
                <Sliders size={12} className="stroke-[2.5]" aria-hidden="true" />
                <span className="text-[10px] font-extrabold">
                  {isAr ? "الأقسام" : "Sections"}
                </span>
              </button>
              
              {/* Active Screen Title */}
              <div className="text-[10px] font-extrabold text-white max-w-[130px] truncate">
                {isAr ? POSTER_SCREENS.find(s => s.id === activeScreen)?.labelAr : POSTER_SCREENS.find(s => s.id === activeScreen)?.labelEn}
              </div>

              {/* This "Feedback" link is deliberately placed here — the one
                  persistent header rendered on every single screen, unlike
                  the Help Center which needs navigation — so it stays
                  obvious and one-tap the whole time a friend is testing the
                  app. It also replaces the previous empty spacer, so it
                  keeps the screen title visually centered.
                  PRELAUNCH-REVIEW resolved (11 Sept 2026): was a direct link
                  to a personal WhatsApp number, publicly clickable to
                  anyone who opened the page — swapped for a dedicated
                  support email (mailto:), the recognized standard for a
                  beta feedback channel that doesn't expose a personal phone
                  number. Still worth a look before any real/public launch
                  (e.g. moving to a proper ticketing inbox), but no longer a
                  privacy exposure — see safespend_prelaunch_text_checklist. */}
              <a
                href={`mailto:safespend.feedback@gmail.com?subject=${encodeURIComponent(
                  isAr ? 'ملاحظة على تطبيق SafeSpend' : 'SafeSpend feedback'
                )}&body=${encodeURIComponent(
                  isAr
                    ? 'مرحباً، عندي ملاحظة على تطبيق SafeSpend التجريبي: '
                    : 'Hi, I have some feedback on the SafeSpend prototype: '
                )}`}
                className={`flex items-center gap-1 px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 rounded-xl text-[#030d0a] transition-all cursor-pointer font-bold shadow-sm ${isAr ? 'flex-row-reverse' : 'flex-row'}`}
                title={isAr ? "أرسل ملاحظاتك" : "Send feedback"}
              >
                <Mail size={12} className="stroke-[2.5]" />
                <span className="text-[9px] font-extrabold whitespace-nowrap">
                  {isAr ? "ملاحظات" : "Feedback"}
                </span>
              </a>
            </div>

            {/* ROUTER: Render currently active screen layout inside smartphone */}
            <div className="flex-1 min-h-0 overflow-hidden relative flex flex-col w-full pb-[env(safe-area-inset-bottom,0px)]">
              <ScreenErrorBoundary resetKey={activeScreen} isAr={lang === 'ar'}>
              <Suspense fallback={<div role="status" aria-busy="true" data-testid="screen-loading" className="flex-1 flex items-center justify-center"><span className="sr-only">{lang === 'ar' ? 'جارٍ التحميل' : 'Loading'}</span><div className="w-8 h-8 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin motion-reduce:animate-none" /></div>}>
              
              {/* 1, 2, 3: Splash / Language / Onboarding */}
              {(activeScreen === 'splash' || activeScreen === 'language' || activeScreen === 'currency_setup' || activeScreen === 'onboarding') && (
                <SplashLanguageOnboarding
                  screenId={activeScreen}
                  lang={lang}
                  setLang={setLang}
                  currency={currency}
                  setCurrency={setCurrency}
                  onNavigate={(id) => setActiveScreen(id)}
                />
              )}

              {/* 4, 5, 6: Onboarding Financial Setup */}
              {(activeScreen === 'income_setup' || activeScreen === 'commitments_setup') && (
                <FinancialSetup
                  screenId={activeScreen}
                  lang={lang}
                  onNavigate={(id) => { if (id === 'commitments_setup') setCommitmentsMenuMode(false); setActiveScreen(id); }}
                  menuMode={activeScreen === 'commitments_setup' && commitmentsMenuMode}
                  userSalary={userSalary}
                  setUserSalary={setUserSalary}
                  userIncomeSource={userIncomeSource}
                  setUserIncomeSource={setUserIncomeSource}
                  commitments={commitments}
                  setCommitments={setCommitments}
                  salaryDay={salaryDay}
                  setSalaryDay={setSalaryDay}
                  setTransactions={setTransactions}
                  transactions={transactions}
                  showBalances={showBalances}
                  currency={currency}
                />
              )}

              {/* 22: «الدخل» — main income + other income (lab) */}
              {activeScreen === 'income' && (
                <IncomeScreen
                  lang={lang}
                  currency={currency}
                  showBalances={showBalances}
                  userSalary={userSalary}
                  setUserSalary={setUserSalary}
                  userIncomeSource={userIncomeSource}
                  setUserIncomeSource={setUserIncomeSource}
                  salaryDay={salaryDay}
                  setSalaryDay={setSalaryDay}
                  transactions={transactions}
                  setTransactions={setTransactions}
                  goals={goals}
                  setGoals={setGoals}
                  onOpenGoals={() => setActiveScreen('goals')}
                  hasCurrentBalance={!!balanceAdjust && balanceAdjust.cycleKey === getCycleKey(salaryDay)}
                  remainingNow={leftPoolTotal}
                  onSetCurrentBalance={handleSetCurrentBalance}
                  onBack={() => setActiveScreen(incomeBack)}
                />
              )}

              {/* 7: Dashboard Screen (Primary focal screen of the app) */}
              {activeScreen === 'dashboard' && (
                <DashboardScreen
                  lang={lang}
                  userName={userName}
                  userSalary={userSalary}
                  currency={currency}
                  availableToday={availableToday}
                  daysToSalary={daysToSalary}
                  upcomingSum={upcomingSum}
                  paidSum={paidSum}
                  transactions={transactions}
                  savingBoxes={savingBoxes}
                  commitments={commitments}
                  salaryDay={salaryDay}
                  lastSeenAlertState={lastSeenAlertState}
                  leftPoolTotal={leftPoolTotal}
                  familyMembers={familyMembers}
                  installments={installments}
                  savedDateNotice={savedDateNotice}
                  onDismissSavedNotice={() => setSavedDateNotice(null)}
                  onViewSavedExpense={() => {
                    const n = savedDateNotice ? getCyclesAgoForDate(salaryDay, savedDateNotice) : null;
                    setLedgerStartAgo(n ?? 0);
                    setLedgerHighlightId(lastAddedTxIdRef.current);
                    setSavedDateNotice(null);
                    setActiveScreen('history');
                  }}
                  onNavigate={(id) => {
                    if (id === 'income') { setIncomeBack('dashboard'); setActiveScreen('income'); return; }
                    if (id === 'notifications') {
                      // Snapshot the current negative-state fingerprint as "seen" —
                      // this makes the bell dot disappear now, and it will only
                      // reappear later if a NEW negative condition differs from this.
                      const overBudgetIdsNow = savingBoxes
                        .filter(b => b.limit > 0 && (b.spent / b.limit) > 0.70)
                        .map(b => b.id)
                        .sort()
                        .join(',');
                      const hasUnpaidNow = commitments.some(c => !c.paid || (c.carried && c.carried.length > 0));
                      setLastSeenAlertState(`${overBudgetIdsNow}|${hasUnpaidNow}`);
                      setShowNotifications(true);
                    } else {
                      setActiveScreen(id);
                    }
                  }}
                  showBalances={showBalances}
                  toggleShowBalances={() => setShowBalances(!showBalances)}
                />
              )}

              {/* 8, 9, 10, 11, 12: Expense & Leakage tracking */}
              {(activeScreen === 'boxes' || activeScreen === 'add_expense' || activeScreen === 'history' || activeScreen === 'daily_limit' || activeScreen === 'leakage') && (
                <ExpenseAndLeakageScreens
                  screenId={activeScreen}
                  lang={lang}
                  onNavigate={(id) => { if (id === 'income') setIncomeBack(activeScreen); setActiveScreen(id); }}
                  transactions={transactions}
                  setTransactions={setTransactions}
                  savingBoxes={savingBoxes}
                  setSavingBoxes={setSavingBoxes}
                  billSplits={billSplits}
                  availableToday={availableToday}
                  todaysDailyBaseForBreakdown={todaysDailyBaseForBreakdown}
                  spentTodayForBreakdown={spentTodayForBreakdown}
                  spentBeforeTodayForBreakdown={spentBeforeTodayForBreakdown}
                  balanceAdjForBreakdown={balanceAdjForBreakdown}
                  otherIncomeForBreakdown={otherIncomeForBreakdown}
                  currency={currency}
                  showBalances={showBalances}
                  onAddExpenseFromForm={handleAddExpense}
                  initialCyclesAgo={ledgerStartAgo}
                  highlightTxId={ledgerHighlightId}
                  onBackdatedExpenseSaved={(d) => setSavedDateNotice(d)}
                  commitments={commitments}
                  installments={installments}
                  userSalary={userSalary}
                  goals={goals}
                  daysToSalary={daysToSalary}
                  salaryDay={salaryDay}
                  microThresholdPct={microThresholdPct}
                  setMicroThresholdPct={setMicroThresholdPct}
                />
              )}

              {/* 13-20: Management, VIP plans, bill splitting, and open-banking demo preview */}
              {(activeScreen === 'upcoming' || activeScreen === 'installments' || activeScreen === 'family' || activeScreen === 'reports' || activeScreen === 'goals' || activeScreen === 'settings' || activeScreen === 'premium' || activeScreen === 'splits' || activeScreen === 'open_banking') && (
                <ManagementScreens
                  screenId={activeScreen}
                  lang={lang}
                  onNavigate={(id) => { if (id === 'income') setIncomeBack(activeScreen); setActiveScreen(id); }}
                  commitments={commitments}
                  setCommitments={setCommitments}
                  installments={installments}
                  setInstallments={setInstallments}
                  familyMembers={familyMembers}
                  setFamilyMembers={setFamilyMembers}
                  goals={goals}
                  setGoals={setGoals}
                  billSplits={billSplits}
                  setBillSplits={setBillSplits}
                  linkedBankAccounts={linkedBankAccounts}
                  setLinkedBankAccounts={setLinkedBankAccounts}
                  kidsCards={kidsCards}
                  setKidsCards={setKidsCards}
                  isPremium={isPremium}
                  setIsPremium={setIsPremium}
                  zakatFeatureEnabled={zakatFeatureEnabled}
                  setZakatFeatureEnabled={setZakatFeatureEnabled}
                  showBalances={showBalances}
                  toggleShowBalances={() => setShowBalances(!showBalances)}
                  langToggle={() => setLang(prev => prev === 'ar' ? 'en' : 'ar')}
                  currency={currency}
                  setCurrency={setCurrency}
                  userName={userName}
                  setUserName={setUserName}
                  userEmail={userEmail}
                  setUserEmail={setUserEmail}
                  isNameCustomized={isNameCustomized}
                  setIsNameCustomized={setIsNameCustomized}
                  onImportState={handleImportState}
                  onFactoryReset={handleFactoryReset}
                  transactions={transactions}
                  setTransactions={setTransactions}
                  savingBoxes={savingBoxes}
                  setSavingBoxes={setSavingBoxes}
                  userSalary={userSalary}
                  salaryDay={salaryDay}
                  onReplayTour={replayTour}
                />
              )}

              </Suspense>
              </ScreenErrorBoundary>
            </div>

            {/* 1.5. IN-APP ALERTS & NOTIFICATIONS CENTER */}
            {showNotifications && (() => {
              const spentBoxes = savingBoxes.filter(b => b.limit > 0 && b.spent > 0);
              // Show EVERY over-budget category as its own card, not just the single
              // highest one — so a newly over-budget category never silently hides
              // one that was already over budget before it.
              const overBudgetBoxes = spentBoxes
                .filter(b => (b.spent / b.limit) > 0.70)
                .sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));
              const hasLeak = overBudgetBoxes.length > 0;
              const firstUnpaid = commitments.find(c => !c.paid) || commitments.find(c => c.carried && c.carried.length > 0); // Item 2d (lab): overdue payments are not 'settled'
              const firstGoal = goals[0];
              const mainBox = computeLiveSpent(savingBoxes, transactions, salaryDay)[0];

              return (
                <div className="absolute inset-0 z-50 flex flex-col justify-end">
                  {/* Backdrop overlay */}
                  <div 
                    onClick={() => setShowNotifications(false)}
                    className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
                  />
                  
                  {/* Drawer Container */}
                  <div className="relative bg-[#030d0a] border-t border-emerald-950/95 rounded-t-[28px] p-5 flex flex-col z-50 gap-4 max-h-[500px] overflow-y-auto shrink-0 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                    {/* Pull bar & Header */}
                    <div className="w-12 h-1 bg-emerald-900/60 rounded-full mx-auto mb-1 shrink-0"></div>
                    
                    <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center border-b border-emerald-950/40 pb-3 shrink-0`}>
                      <div className={`flex items-center gap-2 text-rose-400 ${isAr ? 'flex-row-reverse' : 'flex-row'}`}>
                        <Bell size={16} className="animate-bounce" />
                        <h3 className="text-sm font-bold tracking-tight text-slate-100">
                          {isAr ? "الإنذارات والتنبيهات النشطة" : "Active Alerts & Warnings"}
                        </h3>
                      </div>
                      <button 
                        onClick={() => setShowNotifications(false)}
                        className="w-7 h-7 rounded-full bg-emerald-950/80 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {/* List of Warnings and Alarms */}
                    <div className="flex flex-col gap-3 overflow-y-auto pb-4">
                      
                      {/* Alarm 1: Leakage Warning — one card per over-budget category */}
                      {hasLeak ? (
                        overBudgetBoxes.map(box => (
                          <div key={box.id} className="p-3.5 rounded-2xl border flex gap-3 bg-rose-500/10 border-rose-500/20">
                            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-rose-500/20 text-rose-400">
                              <AlertTriangle size={18} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex justify-between items-center mb-1">
                                <span className="text-xs font-bold text-rose-400">
                                  {isAr ? "إنذار تسرب مالي نشط" : "Active Leakage Alert"}
                                </span>
                                <span className="text-[9px] text-slate-500 font-sans">
                                  {isAr ? "الآن" : "Now"}
                                </span>
                              </div>
                              <p className="text-xs text-slate-200 leading-relaxed font-sans">
                                {isAr 
                                  ? `بلغ استهلاك فئة "${box.titleAr}" نسبة ${Math.round((box.spent / box.limit) * 100)}% من ميزانيتك المحددة. يرجى توجيه الانتباه للحد من الصرف في هذا البند.` 
                                  : `Spending in "${box.titleEn}" has reached ${Math.round((box.spent / box.limit) * 100)}% of your designated budget. Watch out for potential leaks.`}
                              </p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-3.5 rounded-2xl border flex gap-3 bg-emerald-500/10 border-emerald-500/20">
                          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-emerald-500/20 text-emerald-400">
                            <AlertTriangle size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-xs font-bold text-emerald-400">
                                {isAr ? "مؤشر التسرب المالي: سليم" : "Financial Leakage: Clear"}
                              </span>
                              <span className="text-[9px] text-slate-500 font-sans">
                                {isAr ? "الآن" : "Now"}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-relaxed font-sans">
                              {isAr 
                                ? "لا توجد أي مؤشرات تسرب مالي نشطة حالياً بناءً على مصروفاتك المسجلة. صرفك اليومي آمن تماماً!" 
                                : "No active financial leaks identified so far based on your logged spend. Your outlays are completely safe!"}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Alert 2: Bill Due (Orange/Green alert) */}
                      <div className={`p-3.5 rounded-2xl border flex gap-3 ${
                        firstUnpaid 
                          ? "bg-amber-500/10 border-amber-500/20" 
                          : "bg-emerald-500/10 border-emerald-500/20"
                      }`}>
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          firstUnpaid ? "bg-amber-500/20 text-amber-400" : "bg-emerald-500/20 text-emerald-400"
                        }`}>
                          <Flame size={18} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1">
                            <span className={`text-xs font-bold ${firstUnpaid ? "text-amber-400" : "text-emerald-400"}`}>
                              {isAr 
                                ? (firstUnpaid ? "تنبيه استحقاق فاتورة" : "جميع الفواتير والالتزامات مسواة") 
                                : (firstUnpaid ? "Upcoming Bill Due" : "All Bills Settled")}
                            </span>
                            <span className="text-[9px] text-slate-500 font-sans">
                              {isAr ? "الآن" : "Now"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed font-sans">
                            {firstUnpaid ? (
                              isAr 
                                ? `فاتورة "${firstUnpaid.titleAr}" (${formatMoney(firstUnpaid.amount, lang, currency)}) مستحقة في يوم ${firstUnpaid.dueDate} من الشهر. تم تأمينها مسبقاً وتتبعها.` 
                                : `"${firstUnpaid.titleEn}" bill (${formatMoney(firstUnpaid.amount, lang, currency)}) is due on day ${firstUnpaid.dueDate} of the month. Fully tracked in Safe Spend.`
                            ) : (
                              isAr 
                                ? "رائع! لقد قمت بتهيئة أو تسوية جميع التزاماتك وفواتيرك لهذا الشهر ولا توجد أي التزامات معلقة حالياً." 
                                : "Excellent! All your monthly commitments and bills have been fully settled or cleared. No payments pending."
                            )}
                          </p>
                        </div>
                      </div>

                      {/* Notification 3: Goal progress (Green notification) */}
                      <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex gap-3">
                        <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                          <CheckCircle size={18} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-xs font-bold text-emerald-400">
                              {firstGoal 
                                ? (isAr ? `تقدم هدف: ${firstGoal.titleAr}` : `Goal Progress: ${firstGoal.titleEn}`)
                                : (mainBox 
                                  ? (isAr ? `فئة الإنفاق: ${mainBox.titleAr}` : `Category status: ${mainBox.titleEn}`)
                                  : (isAr ? "فئات الإنفاق والأهداف" : "Spending Categories & Goals"))}
                            </span>
                            <span className="text-[9px] text-slate-500 font-sans">
                              {isAr ? "الآن" : "Now"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed font-sans">
                            {firstGoal ? (() => {
                              const goalPct = firstGoal.target > 0 ? Math.min(100, Math.round((firstGoal.current / firstGoal.target) * 100)) : 0;
                              return isAr 
                                ? `رائع! صندوق هدف "${firstGoal.titleAr}" اكتمل بنسبة ${goalPct}% من المبلغ المستهدف (${showBalances ? formatMoney(firstGoal.current, lang, currency) : '•••'} من أصل ${showBalances ? formatMoney(firstGoal.target, lang, currency) : '•••'}).` 
                                : `Great job! Your "${firstGoal.titleEn}" target is ${goalPct}% complete (${showBalances ? formatMoney(firstGoal.current, lang, currency) : '•••'} of ${showBalances ? formatMoney(firstGoal.target, lang, currency) : '•••'} reached).`;
                            })() : (mainBox ? (() => {
                              const envelopePct = mainBox.limit > 0 ? Math.min(100, Math.round((mainBox.spent / mainBox.limit) * 100)) : 0;
                              return isAr 
                                ? `ميزانية صندوق "${mainBox.titleAr}" مستهلكة بنسبة ${envelopePct}% (${showBalances ? formatMoney(mainBox.spent, lang, currency) : '•••'} من أصل ${showBalances ? formatMoney(mainBox.limit, lang, currency) : '•••'}).` 
                                : `Your "${mainBox.titleEn}" envelope is ${envelopePct}% consumed (${showBalances ? formatMoney(mainBox.spent, lang, currency) : '•••'} of ${showBalances ? formatMoney(mainBox.limit, lang, currency) : '•••'} spent).`;
                            })() : (
                              isAr 
                                ? "فئات إنفاقك بانتظار تفعيل أهدافك المالية للبدء في تتبع نسب الإنجاز الفعلي." 
                                : "Your savings envelopes are waiting for targets to be set so you can track progress."
                            ))}
                          </p>
                        </div>
                      </div>

                      {/* Notification 4: Salary Countdown (Info notification) */}
                      <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                          <Activity size={18} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-xs font-bold text-blue-400">
                              {isAr ? "دورة الراتب" : "Salary Cycle Status"}
                            </span>
                            <span className="text-[9px] text-slate-500 font-sans">
                              {isAr ? "اليوم" : "Today"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed font-sans">
                            {isAr 
                              ? `يتبقى ${daysToSalary} يوماً على إيداع الراتب القادم. معدل صرفك اليومي آمن ومستقر ومراقب بدقة.` 
                              : `${daysToSalary} days remaining until the next salary deposit. Your daily spending rate is safe & monitored.`}
                          </p>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 1. SECTIONS MENU: a glossy dropdown that hangs under the «الأقسام» button, sized to its
                 content, with the screen still visible behind a light scrim; tap outside (or a row)
                 to close. It has no header of its own: the button that opened it is its title.
                 Design reviewed by the design group on 6 Dec; see
                 claude/safespend-sections-menu-card-design-6-dec.md. */}
            {showSidebar && (
              <div className="absolute inset-0 z-50 flex" data-sections-overlay>
                {/* Light scrim: the screen stays recognisable behind the menu */}
                <div
                  onClick={() => setShowSidebar(false)}
                  className="absolute inset-0 bg-black/35"
                  aria-hidden="true"
                />

                {/* Dropdown */}
                <div
                  id="sections-menu"
                  role="region"
                  aria-label={isAr ? 'الأقسام' : 'Sections'}
                  className="sections-drop absolute w-[310px] rounded-[28px] flex flex-col z-50 overflow-hidden"
                  style={{
                    top: menuPos.top,
                    [isAr ? 'right' : 'left']: menuPos.side,
                    maxWidth: `calc(100% - ${menuPos.side}px - 8px)`,
                    maxHeight: `calc(100% - ${menuPos.top}px - 12px)`,
                    transformOrigin: isAr ? 'top right' : 'top left',
                    background: 'radial-gradient(120% 55% at 100% 0%, rgba(16,185,129,0.30), transparent 62%), radial-gradient(90% 45% at 0% 100%, rgba(20,184,166,0.16), transparent 60%), linear-gradient(180deg,#05211a,#020c09)',
                    border: '1px solid rgba(52,211,153,0.28)',
                    boxShadow: '0 24px 60px rgba(0,0,0,.65), 0 0 44px rgba(16,185,129,.14), inset 0 1px 0 rgba(255,255,255,.06)',
                  }}
                >
                  {/* List (scrolls if the screen is very short). Rows get tighter on short screens. */}
                  <div className="flex-1 overflow-y-auto px-3 pb-3 pt-3 flex flex-col gap-2 [@media(max-height:700px)]:gap-1.5">
                    {/* One flat list of the screens that have no other door (or that the person
                        set up once and returns to). Screens reachable elsewhere (categories, add
                        expense, history, upcoming commitments, settings, dashboard) are NOT listed —
                        see claude/safespend-screens-menu-trim-5-dec.md. Family, bill splits, bank
                        linking and premium stay built but are hidden here (SECTIONS_MENU_ORDER). */}
                    {SECTIONS_MENU_ORDER.map((id) => {
                      const s = POSTER_SCREENS.find(x => x.id === id);
                      if (!s) return null;
                      const isActive = activeScreen === s.id;
                      const RowIcon = SECTIONS_MENU_ICON[id] || Info;
                      const Chevron = isAr ? ChevronLeft : ChevronRight;
                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            if (s.id === 'commitments_setup') setCommitmentsMenuMode(true);
                            setActiveScreen(s.id as ScreenId);
                            setShowSidebar(false);
                          }}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full px-3 py-2.5 [@media(max-height:700px)]:py-1.5 rounded-2xl flex ${isAr ? 'flex-row-reverse text-right' : 'flex-row text-left'} items-center gap-3 transition-all cursor-pointer`}
                          style={isActive ? {
                            background: 'linear-gradient(90deg,#34d399,#2dd4bf)',
                            boxShadow: '0 0 26px rgba(52,211,153,.55), inset 0 1px 0 rgba(255,255,255,.35)',
                            color: '#03140f',
                          } : {
                            background: 'linear-gradient(180deg, rgba(10,52,40,.78), rgba(4,24,18,.9))',
                            border: '1px solid rgba(52,211,153,.18)',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.05), 0 3px 10px rgba(0,0,0,.35)',
                            color: '#e8fff7',
                          }}
                        >
                          <RowIcon size={22} aria-hidden="true" />
                          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span className="truncate text-[13px] font-bold">
                              {isAr ? (SECTIONS_MENU_LABEL_AR[s.id] || s.labelAr) : (SECTIONS_MENU_LABEL_EN[s.id] || s.labelEn)}
                            </span>
                            <span className="truncate text-[11px] font-normal" style={{ color: isActive ? 'rgba(3,20,15,.75)' : '#93aca4' }}>
                              {isAr ? SECTIONS_MENU_DESC_AR[s.id] : SECTIONS_MENU_DESC_EN[s.id]}
                            </span>
                          </span>
                          <Chevron size={18} aria-hidden="true" style={{ color: isActive ? '#03140f' : '#34d399' }} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 2. BOTTOM SIMULATION DRAWER */}
            {showControls && (
              <div className="absolute inset-0 z-50 flex flex-col justify-end">
                {/* Backdrop overlay */}
                <div 
                  onClick={() => setShowControls(false)}
                  className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
                />
                
                {/* Drawer Container */}
                <div className="relative bg-[#030d0a] border-t border-emerald-950/90 rounded-t-[28px] p-4 flex flex-col z-50 gap-4 max-h-[480px] overflow-y-auto shrink-0">
                  {/* Pull bar & Header */}
                  <div className="w-12 h-1 bg-emerald-900/60 rounded-full mx-auto mb-1"></div>
                  <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center border-b border-emerald-950/40 pb-2`}>
                    <div className={`flex items-center gap-1.5 text-emerald-400 ${isAr ? 'flex-row-reverse' : 'flex-row'}`}>
                      <Sliders size={13} className="rotate-90 text-emerald-400" />
                      <h3 className="text-xs font-bold uppercase tracking-tight">
                        {isAr ? "لوحة التحكم بالمحاكاة" : "Sim Control Panel"}
                      </h3>
                    </div>
                    <button 
                      onClick={() => setShowControls(false)}
                      className="w-6 h-6 rounded-full bg-emerald-950/80 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* Language Selector inside Sim Drawer */}
                  <div className="bg-[#051411]/50 p-3.5 rounded-2xl border border-emerald-950/40 flex justify-between items-center">
                    <div className="flex items-center gap-2 text-slate-300">
                      <Globe size={13} className="text-emerald-400" />
                      <span className="text-[10px] font-bold tracking-wide uppercase">{isAr ? "لغة المحاكاة" : "Sim Language"}</span>
                    </div>
                    <button 
                      onClick={() => setLang(prev => prev === 'ar' ? 'en' : 'ar')}
                      className="px-3 py-1.5 bg-emerald-500 text-[#030d0a] hover:bg-emerald-400 text-[10px] font-extrabold rounded-xl transition-all cursor-pointer shadow-md shadow-emerald-500/10 font-sans flex items-center gap-1"
                    >
                      <Globe size={11} />
                      <span>{isAr ? "English" : "العربية"}</span>
                    </button>
                  </div>

                  {/* Monthly Salary adjustment range slider */}
                  <div className="bg-[#051411]/50 p-3.5 rounded-2xl border border-emerald-950/40">
                    <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center text-[10px] mb-2 font-bold tracking-wide uppercase text-slate-400`}>
                      <span>{isAr ? "الراتب الشهري" : "Monthly Salary"}</span>
                      <span className="font-extrabold text-emerald-400 font-mono text-[11px]">{formatMoney(userSalary, lang, currency)}</span>
                    </div>
                    <input 
                      type="range" 
                      min="3000" 
                      max="35000" 
                      step="500"
                      value={userSalary}
                      onChange={(e) => setUserSalary(Number(e.target.value))}
                      className="w-full h-1 bg-emerald-950 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                    <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between text-[8px] text-slate-500 mt-1.5 font-mono`}>
                      <span>{isAr ? "3,000" : "3k"}</span>
                      <span>{isAr ? "35,000" : "35k"}</span>
                    </div>
                  </div>

                  {/* Quick spending actions */}
                  <div className="flex flex-col gap-2.5">
                    <span className={`text-[10px] text-emerald-400/80 uppercase font-bold tracking-wider block ${isAr ? 'text-right' : 'text-left'}`}>
                      {isAr ? "تسجيل عمليات تجريبية فورية" : "Log Instant Spend Action"}
                    </span>
                    
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => {
                          handleAddExpense(18.00, 'Restaurants & Cafes', 'المطاعم والمقاهي', 'Morning Starbucks', 'قهوة صباحية ستاربكس');
                          setShowControls(false);
                        }}
                        className={`p-2.5 bg-[#051411]/60 border border-emerald-950/80 hover:border-emerald-500/30 rounded-xl flex flex-col gap-1.5 ${isAr ? 'items-end text-right font-bold' : 'items-start text-left font-bold'} cursor-pointer transition-all active:scale-95`}
                      >
                        <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center w-full`}>
                          <Coffee size={12} className="text-amber-500" />
                          <span className="text-emerald-500 font-bold font-mono text-[10px]">-18</span>
                        </div>
                        <span className="text-slate-300 text-[10px] truncate w-full">{isAr ? "قهوة صباحية" : "Morning Coffee"}</span>
                      </button>

                      <button
                        onClick={() => {
                          handleAddExpense(90.00, 'Transportation', 'المواصلات', 'Fuel Petrol Station', 'وقود سيارات - المحطة');
                          setShowControls(false);
                        }}
                        className={`p-2.5 bg-[#051411]/60 border border-emerald-950/80 hover:border-emerald-500/30 rounded-xl flex flex-col gap-1.5 ${isAr ? 'items-end text-right font-bold' : 'items-start text-left font-bold'} cursor-pointer transition-all active:scale-95`}
                      >
                        <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center w-full`}>
                          <Car size={12} className="text-blue-400" />
                          <span className="text-emerald-500 font-bold font-mono text-[10px]">-90</span>
                        </div>
                        <span className="text-slate-300 text-[10px] truncate w-full">{isAr ? "تعبئة بنزين" : "Fuel Refill"}</span>
                      </button>

                      <button
                        onClick={() => {
                          handleAddExpense(156.75, 'Food & Groceries', 'الطعام والتموين', 'Supermarket Supplies', 'مقاضي سوبرماركت بنده');
                          setShowControls(false);
                        }}
                        className={`p-2.5 bg-[#051411]/60 border border-emerald-950/80 hover:border-emerald-500/30 rounded-xl flex flex-col gap-1.5 ${isAr ? 'items-end text-right font-bold' : 'items-start text-left font-bold'} cursor-pointer transition-all active:scale-95`}
                      >
                        <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center w-full`}>
                          <ShoppingBag size={12} className="text-emerald-400" />
                          <span className="text-emerald-500 font-bold font-mono text-[10px]">-156</span>
                        </div>
                        <span className="text-slate-300 text-[10px] truncate w-full">{isAr ? "سوبرماركت" : "Supermarket"}</span>
                      </button>

                      <button
                        onClick={() => {
                          const depositTx: Transaction = {
                            id: `tx-dep-${Date.now()}`,
                            titleEn: 'Freelance Payout',
                            titleAr: 'عائد عمل حر إضافي',
                            categoryEn: 'Income',
                            categoryAr: 'الراتب',
                            amount: 2500,
                            type: 'income',
                            date: '2024-05-12',
                            icon: 'wallet'
                          };
                          setTransactions(prev => [depositTx, ...prev]);
                          setShowControls(false);
                        }}
                        className={`p-2.5 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 rounded-xl flex flex-col gap-1.5 ${isAr ? 'items-end text-right font-bold' : 'items-start text-left font-bold'} cursor-pointer transition-all active:scale-95`}
                      >
                        <div className={`flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-between items-center w-full`}>
                          <DollarSign size={12} className="text-emerald-400" />
                          <span className="text-emerald-400 font-bold font-mono text-[10px]">+2500</span>
                        </div>
                        <span className="text-slate-200 text-[10px] truncate w-full">{isAr ? "إيداع دخل" : "Deposit Extra"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Reset button inside drawer */}
                  <button 
                    onClick={() => {
                      handleResetData();
                      setShowControls(false);
                    }}
                    className="w-full mt-3 py-2.5 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-950/40 text-[10px] font-bold rounded-xl text-rose-400 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>{isAr ? "إعادة تعيين كافة البيانات" : "Reset Simulator Data"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Smartphone Navigation Bar (Emulated Inside Screen with Safe Area bottom padding and corner clearance) */}
            {showBottomNav && (
              <nav className={`absolute bottom-0 left-0 right-0 h-[calc(72px+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] bg-[#030d0a]/95 backdrop-blur-lg border-t border-emerald-950/80 flex ${isAr ? 'flex-row-reverse' : 'flex-row'} justify-around items-center px-6 select-none z-30`}>
                {/* Home */}
                <button 
                  onClick={() => setActiveScreen('dashboard')}
                  aria-current={activeScreen === 'dashboard' ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[48px] min-h-[48px] transition-colors cursor-pointer ${activeScreen === 'dashboard' ? 'text-emerald-400' : 'text-slate-400'}`}
                >
                  <Smartphone size={18} />
                  <span className="text-[10px] font-bold tracking-tight">{isAr ? "الرئيسية" : "Home"}</span>
                </button>

                {/* Envelopes */}
                <button 
                  onClick={() => setActiveScreen('boxes')}
                  aria-current={activeScreen === 'boxes' ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[48px] min-h-[48px] transition-colors cursor-pointer ${activeScreen === 'boxes' ? 'text-emerald-400' : 'text-slate-400'}`}
                >
                  <Coins size={18} />
                  <span className="text-[10px] font-bold tracking-tight">{isAr ? "الفئات" : "Categories"}</span>
                </button>

                {/* Floating Add (Glowing centerpiece) */}
                <button 
                  onClick={() => setActiveScreen('add_expense')}
                  className="w-12 h-12 rounded-full bg-emerald-500 flex items-center justify-center text-[#030d0a] shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 hover:scale-105 active:scale-95 transition-all glow-emerald-strong cursor-pointer shrink-0"
                  title={isAr ? "إضافة مصروف" : "Add Expense"}
                  aria-label={isAr ? "إضافة مصروف" : "Add Expense"}
                >
                  <Plus size={24} className="stroke-[3]" />
                </button>

                {/* Operations Ledger */}
                <button 
                  onClick={() => setActiveScreen('history')}
                  aria-current={activeScreen === 'history' ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[48px] min-h-[48px] transition-colors cursor-pointer ${activeScreen === 'history' ? 'text-emerald-400' : 'text-slate-400'}`}
                >
                  <History size={18} />
                  <span className="text-[10px] font-bold tracking-tight">{isAr ? "العمليات" : "Ledger"}</span>
                </button>

                {/* More / Settings */}
                <button 
                  onClick={() => setActiveScreen('settings')}
                  aria-current={activeScreen === 'settings' ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[48px] min-h-[48px] transition-colors cursor-pointer ${activeScreen === 'settings' ? 'text-emerald-400' : 'text-slate-400'}`}
                >
                  <Settings size={18} />
                  <span className="text-[10px] font-bold tracking-tight">{isAr ? "المزيد" : "Settings"}</span>
                </button>
              </nav>
            )}

          </div>
        </div>
      </main>



    </div>
  );
}
