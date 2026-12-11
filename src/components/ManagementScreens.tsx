import React, { useState, useMemo, useEffect } from 'react';
import NumericInput from './NumericInput';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Check,
  Shield,
  Settings,
  Users,
  TrendingUp,
  CreditCard,
  Calendar,
  Award,
  Lock,
  HelpCircle,
  PiggyBank,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Info,
  DollarSign,
  User,
  Mail,
  Edit3,
  Save,
  CheckCircle,
  Trash2,
  AlertTriangle,
  Share2,
  Cloud,
  Loader2,
  LogOut
} from 'lucide-react';
import {
  AppLanguage,
  ScreenId,
  Commitment,
  Installment,
  FamilyMember,
  FinancialGoal,
  BillSplit,
  SplitParticipant,
  LinkedBankAccount,
  KidsCard
} from '../types';
import type { InstallmentPaymentRow, CommitmentCarriedRow } from '../utils';
import { MAX_AMOUNT, toAsciiDigits, ZAKAT_UI_ENABLED, PREMIUM_UI_ENABLED, visibleGoals, goalDisplayTitle, parseLocalDateOnly, formatMoney, getCommitmentDueDateInCycle, payCarriedPayment, undoCarriedPayment, dismissCarriedPayment, restoreDismissedCarriedPayment, cancelInstallmentExtension, parseIso, nextInstallmentDue, formatDayMonth, parseDueDayInput, getInstallmentPaymentRows, formatDaysLate, isoDate, getCycleBounds, sumAmounts, getBnplGuardianStatus, projectBnplRatio, getZakatEstimate, computeEqualSplit, getTotalOwedToUser, buildSplitShareText, createDemoLinkedAccount, getLinkedAccountsTotal, createDemoKidsCard, todayLocalISO, isValidBackupShape, sortCommitmentsByDueProximity, resolveCommitmentPaidDate, getCommitmentCarriedRows, payCarriedCommitment, undoPaidCarriedCommitment, dismissCarriedCommitment, restoreDismissedCarriedCommitment, extendCarriedCommitment, cancelCarriedCommitmentExtension } from '../utils';
import { CURRENCIES, getCurrency } from '../currencies';
import { getProvidersForCurrency, getProvider } from '../bnplProviders';
import { supabase } from '../supabaseClient';
import { KEY_APP_STATE } from '../storageKeys';
import { buildBackupFile, checkBackupFile, markBackupDone, daysSinceBackup, saveUndoCopy, loadUndoCopy, clearUndoCopy, requestPersistentStorage } from '../backup';
import { loadAppState, saveConflictBackup, loadConflictBackup, clearConflictBackup } from '../storage';
import type { ConflictBackup } from '../storage';
import {
  syncCycle, clearSyncState, countActivity, SYNC_ENABLED,
} from '../syncRecords';

interface ManagementScreensProps {
  screenId: ScreenId;
  lang: AppLanguage;
  onNavigate: (screenId: ScreenId) => void;
  commitments: Commitment[];
  setCommitments: React.Dispatch<React.SetStateAction<Commitment[]>>;
  installments: Installment[];
  setInstallments: React.Dispatch<React.SetStateAction<Installment[]>>;
  familyMembers: FamilyMember[];
  setFamilyMembers: React.Dispatch<React.SetStateAction<FamilyMember[]>>;
  goals: FinancialGoal[];
  setGoals: React.Dispatch<React.SetStateAction<FinancialGoal[]>>;
  billSplits: BillSplit[];
  setBillSplits: React.Dispatch<React.SetStateAction<BillSplit[]>>;
  linkedBankAccounts: LinkedBankAccount[];
  setLinkedBankAccounts: React.Dispatch<React.SetStateAction<LinkedBankAccount[]>>;
  kidsCards: KidsCard[];
  setKidsCards: React.Dispatch<React.SetStateAction<KidsCard[]>>;
  isPremium: boolean;
  setIsPremium: React.Dispatch<React.SetStateAction<boolean>>;
  zakatFeatureEnabled: boolean;
  setZakatFeatureEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  showBalances: boolean;
  toggleShowBalances: () => void;
  langToggle: () => void;
  currency: string;
  setCurrency: (code: string) => void;
  userName: string;
  setUserName: (name: string) => void;
  userEmail: string;
  setUserEmail: (email: string) => void;
  isNameCustomized: boolean;
  setIsNameCustomized: (val: boolean) => void;
  onImportState: (state: any, opts?: { resetFrozen?: boolean }) => void;
  // Bug fix (#7): a real, in-app "delete everything and start fresh" action
  // — previously this didn't exist for real users at all (see the FAQ text
  // this replaces below), so every re-test on the same device/browser kept
  // accumulating the previous round's data.
  onFactoryReset: () => void;
  transactions: any[];
  setTransactions: React.Dispatch<React.SetStateAction<any[]>>;
  savingBoxes: any[];
  setSavingBoxes: React.Dispatch<React.SetStateAction<any[]>>;
  userSalary: number;
  salaryDay: number;
  onReplayTour: () => void;
}

export const ManagementScreens: React.FC<ManagementScreensProps> = ({
  screenId,
  lang,
  onNavigate,
  commitments,
  setCommitments,
  installments,
  setInstallments,
  familyMembers,
  setFamilyMembers,
  goals,
  setGoals,
  billSplits,
  setBillSplits,
  linkedBankAccounts,
  setLinkedBankAccounts,
  kidsCards,
  setKidsCards,
  isPremium,
  setIsPremium,
  zakatFeatureEnabled,
  setZakatFeatureEnabled,
  showBalances,
  toggleShowBalances,
  langToggle,
  currency,
  setCurrency,
  userName,
  setUserName,
  userEmail,
  setUserEmail,
  isNameCustomized,
  setIsNameCustomized,
  onImportState,
  onFactoryReset,
  transactions,
  setTransactions,
  savingBoxes,
  setSavingBoxes,
  userSalary,
  salaryDay,
  onReplayTour,
}) => {
  const isAr = lang === 'ar';

  // User profile editing states
  const [tempUserName, setTempUserName] = useState<string>(userName);
  const [tempUserEmail, setTempUserEmail] = useState<string>(userEmail);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState<boolean>(false);

  // Optional cloud sync (opt-in, see supabaseClient.ts and
  // claude/safespend_sync_implementation_plan.md in the "الخبراء" project).
  // Phase 3 built the magic-link sign-in flow below. Phase 4 (this) adds
  // the actual data sync: syncUploadStatus tracks the one-time "upload
  // what's on this device" push that fires right after a successful
  // sign-in (see the onAuthStateChange listener below) — after that,
  // storage.ts pushes every subsequent local save in the background on
  // its own, silently. A user who never opens/uses this section sees zero
  // change in behavior.
  const [syncEmail, setSyncEmail] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'sending' | 'sent' | 'verifying' | 'error'>('idle');
  const [syncErrorMsg, setSyncErrorMsg] = useState<string>('');
  const [syncSession, setSyncSession] = useState<any>(null);
  const [syncUploadStatus, setSyncUploadStatus] = useState<'idle' | 'checking' | 'uploading' | 'success' | 'pulled' | 'error'>('idle');
  // Phase 7: record-level sync merges each record independently, so there is
  // no more whole-account "pick a copy" conflict to ask about. The snapshot
  // taken right before adopting any cloud changes is kept here as a silent
  // safety net instead — until the user restores it or explicitly discards
  // it — see claude/safespend_phase7_record_sync_design.md.
  const [savedBackup, setSavedBackup] = useState<ConflictBackup | null>(() => loadConflictBackup());

  // Gregorian calendar with Arabic month names and Latin digits — matching
  // the rest of the app. Plain 'ar-SA' is NOT usable here: it defaults to the
  // Hijri calendar and Arabic-Indic digits, so a sync timestamp came out as
  // "٢ ربيع الآخر ١٤٤٨" while every other date in the app read "13-09-2026".
  const formatSyncTime = (iso: string): string => {
    try {
      return new Date(iso).toLocaleString(isAr ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };
  // 6-digit code the user types in from the sign-in email. This replaced the
  // original magic-LINK flow: on mobile the link opened a brand-new browser
  // tab every time (they piled up), and Gmail collapsed each repeat email's
  // body behind a "..." because every magic-link email is near-identical, so
  // the link was effectively hidden. A code is typed straight into the app —
  // no new tab, nothing to collapse. Requires the Supabase "Magic Link"
  // email template to emit {{ .Token }} instead of {{ .ConfirmationURL }}.
  const [syncCode, setSyncCode] = useState<string>('');

  useEffect(() => {
    let isMounted = true;

    // Phase 7 — reconcile this device with the cloud, record by record.
    //
    // syncCycle() pushes whatever this device changed since its last sync,
    // pulls whatever every other device changed, and merges them — each
    // record independently, never as one whole-account decision. That
    // structurally removes the old "both sides have real data, ask the
    // user which one wins" conflict: two devices adding different records
    // both simply survive. The pre-merge state is still snapshotted first,
    // silently, as a safety net the Settings screen can restore from — not
    // a prompt blocking on a decision (see
    // claude/safespend_phase7_record_sync_design.md for the full rationale
    // and the pre-launch review that shaped this).
    const reconcileWithCloud = async () => {
      const before = loadAppState();
      setSyncUploadStatus('checking');

      // Pass the getter, not the value — see syncCycle's own comment in
      // syncRecords.ts (the 14 Sep false-delete incident) for why the read
      // must happen inside syncCycle itself, right after it takes its lock.
      const result = await syncCycle(loadAppState);
      if (!isMounted) return;

      if (!result.ok) {
        setSyncUploadStatus('error');
        return;
      }

      if (result.mergedState) {
        if (before) {
          saveConflictBackup({ state: before, source: 'device', savedAt: new Date().toISOString() });
          setSavedBackup(loadConflictBackup());
        }
        onImportState(result.mergedState);
        setSyncUploadStatus('pulled');
        return;
      }

      setSyncUploadStatus('success');
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSyncSession(data.session ?? null);
      // Also reconcile on mount when a session already exists. Without this,
      // a user who signed in while some OTHER screen was open would never
      // see a sync result here (this component — and its SIGNED_IN listener
      // below — only exists while the Settings screen is open).
      if (data.session) reconcileWithCloud();
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (isMounted) setSyncSession(session);
      if (event === 'SIGNED_IN' && session && isMounted) {
        setSyncCode('');
        setSyncStatus('idle');
        reconcileWithCloud();
      }
    });

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSendMagicLink = async () => {
    const trimmedEmail = syncEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setSyncStatus('error');
      setSyncErrorMsg(isAr ? 'الرجاء إدخال بريد إلكتروني صحيح' : 'Please enter a valid email address');
      return;
    }
    setSyncStatus('sending');
    setSyncErrorMsg('');
    setSyncCode('');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { emailRedirectTo: window.location.href },
      });
      if (error) {
        setSyncStatus('error');
        setSyncErrorMsg(error.message);
      } else {
        setSyncStatus('sent');
      }
    } catch (e: any) {
      setSyncStatus('error');
      setSyncErrorMsg(e?.message || (isAr ? 'حدث خطأ غير متوقع، حاول مرة أخرى' : 'An unexpected error occurred, please try again'));
    }
  };

  // Second half of the code flow: the user types the 6 digits from the email
  // and we exchange them for a real session. A success here fires
  // onAuthStateChange('SIGNED_IN'), which is what triggers the first upload.
  const handleVerifyCode = async () => {
    const code = toAsciiDigits(syncCode).replace(/\D/g, '');
    // Supabase's email OTP length is a dashboard setting (6-10 digits), not
    // something the client controls — it was found set to 8 here while this
    // screen assumed 6. Accept the whole supported range instead of pinning
    // one length, so changing that setting can never break sign-in again.
    if (code.length < 6) {
      setSyncStatus('error');
      setSyncErrorMsg(isAr ? 'الرمز غير مكتمل — أدخل الرمز كاملاً كما وصلك بالبريد' : 'Code incomplete — enter the full code exactly as emailed');
      return;
    }
    setSyncStatus('verifying');
    setSyncErrorMsg('');
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: syncEmail.trim(),
        token: code,
        type: 'email',
      });
      if (error) {
        setSyncStatus('sent'); // stay on the code step so they can retry
        setSyncErrorMsg(isAr
          ? 'الرمز غير صحيح أو انتهت صلاحيته. تأكد من آخر رسالة وصلتك، أو اطلب رمزاً جديداً.'
          : 'That code is wrong or expired. Check the most recent email, or request a new code.');
      }
      // On success we deliberately do nothing here — the auth listener above
      // takes over (clears the code, starts the upload, flips the card to
      // the signed-in state).
    } catch (e: any) {
      setSyncStatus('sent');
      setSyncErrorMsg(e?.message || (isAr ? 'حدث خطأ غير متوقع، حاول مرة أخرى' : 'An unexpected error occurred, please try again'));
    }
  };

  // Download the snapshot as a real file, so it survives even if this
  // browser's storage is cleared later.
  const handleDownloadBackup = () => {
    if (!savedBackup) return;
    try {
      const blob = new Blob([JSON.stringify(savedBackup.state)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `safespend-lab2-replaced-copy-${savedBackup.source}-${todayLocalISO()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading conflict backup', err);
    }
  };

  // Put the snapshot back into the app. The restored data then syncs up like
  // any other change, so it becomes the cloud copy too.
  const handleRestoreBackup = () => {
    if (!savedBackup) return;
    onImportState(savedBackup.state);
    clearConflictBackup();
    setSavedBackup(null);
  };

  const handleDiscardBackup = () => {
    clearConflictBackup();
    setSavedBackup(null);
  };

  const handleSyncCancelCode = () => {
    setSyncStatus('idle');
    setSyncCode('');
    setSyncErrorMsg('');
  };

  const handleSyncSignOut = async () => {
    await supabase.auth.signOut();
    setSyncSession(null);
    setSyncStatus('idle');
    setSyncEmail('');
    setSyncCode('');
    setSyncErrorMsg('');
    setSyncUploadStatus('idle');
    // Forget the snapshot/cursor too: a later sign-in (possibly a different
    // account) must not be diffed or resumed against this session's cloud
    // data. Also drops the gate, so the next sign-in can't push before it
    // has completed a real cycle of its own.
    clearSyncState();
  };

  // Currency selection states
  const [showCurrencyPicker, setShowCurrencyPicker] = useState<boolean>(false);
  const [currencySearch, setCurrencySearch] = useState<string>('');

  // Phase 4b — Premium screen states. No real payment processor is connected
  // yet, so "subscribing" only flips a local flag after an explicit demo
  // notice — it must never look like a real charge went through.
  const [showSubscribeConfirm, setShowSubscribeConfirm] = useState<'monthly' | 'annual' | null>(null);
  const [showCancelPremiumConfirm, setShowCancelPremiumConfirm] = useState<boolean>(false);

  // Family Screen States
  const [showAddMemberPopup, setShowAddMemberPopup] = useState<boolean>(false);
  const [newMemberName, setNewMemberName] = useState<string>('');
  const [newMemberRelation, setNewMemberRelation] = useState<'Admin' | 'Partner' | 'Dependent'>('Partner');
  const [newMemberColor, setNewMemberColor] = useState<string>('#10b981');
  const [memberToDelete, setMemberToDelete] = useState<FamilyMember | null>(null);

  // Reports Category State
  const [showAllCategories, setShowAllCategories] = useState<boolean>(false);

  // Import error state
  const [importError, setImportError] = useState<string | null>(null);
  const [importErrorIsSave, setImportErrorIsSave] = useState(false);
  // P3-13: a tap on a commitment row asks first; this holds the commitment waiting for the answer.
  const [togglePaidConfirmId, setTogglePaidConfirmId] = useState<string | null>(null);
  // P1-17: a checked backup file waits here for the user's confirmation before it replaces the data.
  const [pendingImport, setPendingImport] = useState<any | null>(null);
  const [backupTick, setBackupTick] = useState(0); // re-reads «آخر نسخة» / undo after export, import, undo

  // Sync state when props change
  React.useEffect(() => {
    setTempUserName(userName);
    setTempUserEmail(userEmail);
  }, [userName, userEmail]);

  // State for Goal creation
  const [goalTitleAr, setGoalTitleAr] = useState('');
  const [goalTitleEn, setGoalTitleEn] = useState('');
  const [goalTarget, setGoalTarget] = useState(5000);
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTargetError, setGoalTargetError] = useState<string | null>(null);
  const [depositAmounts, setDepositAmounts] = useState<{ [goalId: string]: string }>({});
  // «سحب من هدف» (lab): per-goal feedback line (error or confirmation)
  const [goalWithdrawMsg, setGoalWithdrawMsg] = useState<{ [goalId: string]: { ok: boolean; text: string } }>({});
  const [goalToDelete, setGoalToDelete] = useState<FinancialGoal | null>(null);
  const [goalToTransferFrom, setGoalToTransferFrom] = useState<FinancialGoal | null>(null);
  const [reportsCyclesAgo, setReportsCyclesAgo] = useState<number>(0);

  // Installment add/edit form state
  const [showInstallmentForm, setShowInstallmentForm] = useState<boolean>(false);
  const [editingInstallmentId, setEditingInstallmentId] = useState<string | null>(null);
  const [instTitle, setInstTitle] = useState('');
  const [instTotal, setInstTotal] = useState<number | ''>('');
  const [instPayments, setInstPayments] = useState<number | ''>(4);
  const [instProviderId, setInstProviderId] = useState<string>('other');
  // Item 1 (lab): payment day of month, required in the form.
  const [instDueDay, setInstDueDay] = useState<string>('');
  const [instDueDayError, setInstDueDayError] = useState<boolean>(false);
  const [installmentToDelete, setInstallmentToDelete] = useState<Installment | null>(null);
  // C13 fix: the old "Terms & Privacy Agreement" row was a plain, non-interactive
  // <div> with no onClick/href and no policy text anywhere in the codebase (verified
  // by grep across src for any privacy/terms copy — none existed). This modal is the
  // actual, real policy content, matching how the app genuinely handles data today
  // (100% local-only storage, confirmed by grep: no fetch/axios/network calls in src).
  const [showPrivacyModal, setShowPrivacyModal] = useState<boolean>(false);
  // M52 fix: same problem as C13 above, on the row right next to it --
  // "SafeSpend Help Center" was also a plain, non-interactive <div> with no
  // onClick and no content behind it anywhere in the app. This modal gives
  // it real, honest content: since this is a local-only simulator with no
  // backend, there is no live support team to route the user to -- so
  // instead of faking a "contact us" flow that goes nowhere, it explains
  // what the app is, links the behavior questions to where they're actually
  // answered (the Privacy modal, Data Maintenance section), and says so
  // plainly rather than pretending real support exists.
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  // M53 fix: "Export Data" used to download the raw localStorage JSON
  // (full transaction history, balances, goals) with a single click and no
  // warning at all -- the resulting file is plain, unencrypted JSON that
  // opens in any text editor. This doesn't change what gets exported (the
  // data genuinely needs to be portable for backup/transfer, and it's the
  // user's own data), but it now tells the user what they're about to get
  // and what to be careful with (don't share/upload it, don't leave it in
  // a shared/cloud-synced folder) before the download actually starts.
  const [showExportWarning, setShowExportWarning] = useState<boolean>(false);
  // Bug fix (#7): confirmation gate for the new "delete all data" action —
  // destructive and irreversible, so it needs the same explicit
  // are-you-sure step as every other industry-standard "Reset app" control.
  const [showFactoryResetConfirm, setShowFactoryResetConfirm] = useState<boolean>(false);

  const handleStartAddInstallment = () => {
    setEditingInstallmentId(null);
    setInstTitle('');
    setInstTotal('');
    setInstPayments(4);
    setInstProviderId('other');
    setInstDueDay('');
    setInstDueDayError(false);
    setShowInstallmentForm(true);
  };

  const handleStartEditInstallment = (inst: Installment) => {
    setEditingInstallmentId(inst.id);
    setInstTitle(isAr ? inst.titleAr : inst.titleEn);
    setInstTotal(inst.total);
    setInstPayments(inst.totalPayments);
    setInstProviderId(inst.providerId || 'other');
    setInstDueDay(inst.dueDate ? String(parseInt(inst.dueDate, 10)) : '');
    setInstDueDayError(false);
    setShowInstallmentForm(true);
  };

  const handleSaveInstallment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instTitle.trim() || !instTotal || !instPayments || instPayments < 1 || !Number.isInteger(Number(instPayments)) || Number(instTotal) > MAX_AMOUNT) return;
    const total = Number(instTotal);
    // M39 fix: `!instTotal` only rejects 0/empty/NaN -- a negative value like
    // -500 is truthy in JS and sailed straight through this check (the form
    // field's HTML `min` attribute is not a real guard: handleSaveInstallment
    // calls e.preventDefault() unconditionally, same root cause as the
    // earlier C3-family installment bugs). A negative installment total
    // would then produce a negative monthlyPayment and corrupt every
    // downstream sum. Also reject non-finite (Infinity) for the same reason
    // the expense-amount fields do.
    if (!Number.isFinite(total) || total <= 0) return;
    // Item 1 (lab): payment day is required for new and edited installments.
    const dueDay = parseDueDayInput(instDueDay);
    if (!dueDay) { setInstDueDayError(true); return; }
    setInstDueDayError(false);
    const monthlyPayment = Math.round((total / Number(instPayments)) * 100) / 100;

    if (editingInstallmentId) {
      setInstallments(prev => prev.map(i => {
        if (i.id !== editingInstallmentId) return i;
        // Recompute remainingPayments from how many payments were ACTUALLY made so far
        // (not from the old remainingPayments directly), so editing after a partial
        // payment doesn't silently fabricate or erase payment history.
        const paidCount = i.totalPayments - i.remainingPayments;
        const newTotalPayments = Number(instPayments);
        const newRemaining = Math.max(0, newTotalPayments - paidCount);
        // C3/C4 fix: never RECOMPUTE "paid so far" from paidCount x a (possibly
        // new) monthly rate — that fabricates a number that no longer matches
        // the real transactions already recorded (each past payment happened
        // at ITS OWN rate at the time, via handleToggleInstallment, which keeps
        // paidAmount and the transaction ledger in exact sync). The only
        // correct edit here is to keep the real, historical paidAmount as-is
        // and simply clamp it so it can never exceed the plan's new total
        // (a plan can never be more than 100% paid). This also means we must
        // NOT retroactively rewrite the amount of any already-created
        // transaction (that would itself re-introduce the same mismatch).
        const newPaidAmount = Math.min(total, i.paidAmount);
        return {
          ...i,
          titleAr: instTitle,
          titleEn: instTitle,
          total,
          totalPayments: newTotalPayments,
          remainingPayments: newRemaining,
          paidAmount: newPaidAmount,
          monthlyPayment,
          providerId: instProviderId,
          dueDate: dueDay,
          // Item 2 (lab): never more carried payments than payments left.
          carried: Array.isArray(i.carried) ? i.carried.slice(0, newRemaining) : i.carried,
        };
      }));
    } else {
      const newInstallment: Installment = {
        id: `inst-${Date.now()}`,
        titleAr: instTitle,
        titleEn: instTitle,
        total,
        paidAmount: 0,
        remainingPayments: Number(instPayments),
        totalPayments: Number(instPayments),
        monthlyPayment,
        paidThisCycle: false,
        providerId: instProviderId,
        dueDate: dueDay,
      };
      setInstallments(prev => [newInstallment, ...prev]);
    }
    setShowInstallmentForm(false);
  };

  // Phase 2 — Bill split add-form state
  const [showSplitForm, setShowSplitForm] = useState<boolean>(false);
  const [splitTitle, setSplitTitle] = useState('');
  const [splitTotal, setSplitTotal] = useState<number | ''>('');
  const [splitRows, setSplitRows] = useState<{ id: string; name: string; amount: number | '' }[]>([]);
  const [splitToDelete, setSplitToDelete] = useState<BillSplit | null>(null);
  const [copiedParticipantId, setCopiedParticipantId] = useState<string | null>(null);
  // M43 fix: see handleSaveSplit below.
  const [splitAmountError, setSplitAmountError] = useState('');

  const handleStartAddSplit = () => {
    setSplitTitle('');
    setSplitTotal('');
    setSplitRows([{ id: `row-${Date.now()}`, name: '', amount: '' }]);
    setSplitAmountError('');
    setShowSplitForm(true);
  };

  const addSplitRow = () => {
    setSplitRows(prev => [...prev, { id: `row-${Date.now()}-${prev.length}`, name: '', amount: '' }]);
  };
  const removeSplitRow = (id: string) => setSplitRows(prev => prev.filter(r => r.id !== id));
  const updateSplitRow = (id: string, patch: Partial<{ name: string; amount: number | '' }>) => {
    setSplitRows(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r));
  };

  // Divides the bill equally across everyone (participants + the user, who paid).
  const applyEqualSplit = () => {
    if (!splitTotal || splitRows.length === 0) return;
    const share = computeEqualSplit(Number(splitTotal), splitRows.length + 1);
    setSplitRows(prev => prev.map(r => ({ ...r, amount: share })));
  };

  const handleSaveSplit = (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = splitRows.filter(r => r.name.trim() && r.amount !== '' && Number(r.amount) > 0 && Number(r.amount) <= MAX_AMOUNT);
    if (!splitTitle.trim() || !splitTotal || Number(splitTotal) > MAX_AMOUNT || validRows.length === 0) return;

    // M43 fix: manually-typed participant amounts were never checked against
    // the bill total at all -- a user could enter shares that together add
    // up to far more than what they actually paid (e.g. a 100 SAR dinner
    // with 5 people manually given 100 each = 500 owed on a 100 bill). The
    // "Split Equally" button always produces a correct sum, but manual entry
    // had no such guard. A small cent-level tolerance absorbs the same
    // rounding-to-cent behavior computeEqualSplit itself uses, so a
    // legitimate equal split is never wrongly rejected.
    const sharesSum = validRows.reduce((sum, r) => sum + Number(r.amount), 0);
    if (sharesSum > Number(splitTotal) + 0.01) {
      setSplitAmountError(isAr
        ? `مجموع الحصص (${sharesSum.toFixed(2)}) أكبر من إجمالي الفاتورة (${Number(splitTotal).toFixed(2)}). صحّح المبالغ قبل الحفظ.`
        : `The shares add up to ${sharesSum.toFixed(2)}, more than the bill total (${Number(splitTotal).toFixed(2)}). Fix the amounts before saving.`);
      return;
    }
    setSplitAmountError('');

    const participants: SplitParticipant[] = validRows.map((r, idx) => ({
      id: `part-${Date.now()}-${idx}`,
      nameAr: r.name.trim(),
      nameEn: r.name.trim(),
      amountOwed: Number(r.amount),
      settled: false,
    }));

    const newSplit: BillSplit = {
      id: `split-${Date.now()}`,
      titleAr: splitTitle.trim(),
      titleEn: splitTitle.trim(),
      totalAmount: Number(splitTotal),
      date: todayLocalISO(),
      participants,
    };
    setBillSplits(prev => [newSplit, ...prev]);
    setShowSplitForm(false);
  };

  // Marking a participant "settled" logs the money they paid back as real income —
  // mirrors handleTogglePaid/handleToggleInstallment's linked-transaction pattern.
  const handleToggleSettled = (splitId: string, participantId: string) => {
    const split = billSplits.find(s => s.id === splitId);
    const participant = split?.participants.find(p => p.id === participantId);
    if (!split || !participant) return;

    if (!participant.settled) {
      const newTxId = `tx-split-${participantId}-${Date.now()}`;
      const newTx = {
        id: newTxId,
        titleAr: `تسوية قسمة: ${participant.nameAr} — ${split.titleAr}`,
        titleEn: `Split settled: ${participant.nameEn} — ${split.titleEn}`,
        categoryAr: 'تسوية فواتير',
        categoryEn: 'Bill Settlements',
        amount: participant.amountOwed,
        type: 'income' as const,
        date: todayLocalISO(),
        icon: 'users',
      };
      setTransactions(prev => [newTx, ...prev]);
      setBillSplits(prev => prev.map(s => s.id !== splitId ? s : {
        ...s,
        participants: s.participants.map(p => p.id === participantId ? { ...p, settled: true, linkedTxId: newTxId } : p),
      }));
    } else {
      if (participant.linkedTxId) {
        setTransactions(prev => prev.filter(t => t.id !== participant.linkedTxId));
      }
      setBillSplits(prev => prev.map(s => s.id !== splitId ? s : {
        ...s,
        participants: s.participants.map(p => p.id === participantId ? { ...p, settled: false, linkedTxId: undefined } : p),
      }));
    }
  };

  // Native share sheet when available (mobile), clipboard copy fallback otherwise —
  // this is the phase's growth channel: the message works for people who've
  // never opened SafeSpend at all.
  const handleShareParticipant = async (split: BillSplit, participant: SplitParticipant) => {
    const text = buildSplitShareText(split, participant, lang, currency);
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.share) {
      try { await nav.share({ text }); return; } catch { /* user cancelled or unsupported — fall through */ }
    }
    if (nav?.clipboard?.writeText) {
      try {
        await nav.clipboard.writeText(text);
        setCopiedParticipantId(participant.id);
        setTimeout(() => setCopiedParticipantId(null), 1800);
      } catch { /* clipboard blocked — nothing more we can do silently */ }
    }
  };

  // Phase 3 — Open Banking demo state + handlers
  const [accountToUnlink, setAccountToUnlink] = useState<LinkedBankAccount | null>(null);

  const handleConnectDemoAccount = () => {
    const account = createDemoLinkedAccount(linkedBankAccounts.length + 1, lang);
    setLinkedBankAccounts(prev => [...prev, account]);
  };

  // Phase 4b — Premium-gated Zakat report export. Real, working export (not a
  // mockup): builds a plain-text summary from the user's actual goals data
  // and triggers a real browser download. Gating on isPremium is the whole
  // point of preparing the premium flow ahead of a real payment processor.
  const handleExportZakatReport = () => {
    const zakat = getZakatEstimate(goals, currency);
    const zakatGoal = goals.find(g => g.id === 'zakat-box');
    const lines = isAr
      ? [
          `تقرير الزكاة السنوي — SafeSpend`,
          `التاريخ: ${new Date().toLocaleDateString('ar-SA')}`,
          ``,
          `النصاب التقديري وحالة الأهلية: ${zakat.eligible ? 'تجاوزت النصاب التقديري' : 'لم تتجاوز النصاب التقديري بعد'}`,
          `الزكاة المقترحة (2.5%): ${formatMoney(zakat.suggestedAmount, lang, currency)}`,
          zakatGoal ? `رصيد صندوق الزكاة الحالي: ${formatMoney(zakatGoal.current, lang, currency)} من أصل ${formatMoney(zakatGoal.target, lang, currency)}` : `لا يوجد صندوق زكاة منشأ بعد`,
          ``,
          `هذا تقدير آلي لأغراض التنظيم الشخصي فقط، وليس فتوى شرعية — راجع جهة شرعية موثوقة لحساب الزكاة الدقيق.`,
        ]
      : [
          `Annual Zakat Report — SafeSpend`,
          `Date: ${new Date().toLocaleDateString('en-US')}`,
          ``,
          `Nisab eligibility: ${zakat.eligible ? 'Above estimated nisab threshold' : 'Not yet above estimated nisab threshold'}`,
          `Suggested Zakat (2.5%): ${formatMoney(zakat.suggestedAmount, lang, currency)}`,
          zakatGoal ? `Current Zakat box balance: ${formatMoney(zakatGoal.current, lang, currency)} of ${formatMoney(zakatGoal.target, lang, currency)}` : `No Zakat box created yet`,
          ``,
          `This is an automated estimate for personal organization only, not a religious ruling — consult a trusted Shariah authority for precise Zakat calculation.`,
        ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SafeSpend-Zakat-Report-${todayLocalISO()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Phase 3 — Kids Card demo state + handlers
  const [cardLimitDrafts, setCardLimitDrafts] = useState<Record<string, number | ''>>({});

  const handleCreateDemoCard = (familyMemberId: string) => {
    const rawLimit = Number(cardLimitDrafts[familyMemberId]);
    const limit = rawLimit > 0 && rawLimit <= MAX_AMOUNT ? rawLimit : 200;
    const card = createDemoKidsCard(familyMemberId, limit);
    setKidsCards(prev => [...prev, card]);
  };
  const handleToggleCardActive = (cardId: string) => {
    setKidsCards(prev => prev.map(c => c.id === cardId ? { ...c, active: !c.active } : c));
  };
  const handleDeleteCard = (cardId: string) => {
    setKidsCards(prev => prev.filter(c => c.id !== cardId));
  };

  // Transfer accumulated balance from one goal to another (keeps the money inside the goals system)
  const handleTransferBalance = (toGoalId: string) => {
    if (!goalToTransferFrom) return;
    const amount = goalToTransferFrom.current;
    setGoals(prev => prev.map(item => {
      if (item.id === goalToTransferFrom.id) return { ...item, current: 0 };
      if (item.id === toGoalId) return { ...item, current: item.current + amount };
      return item;
    }));
    setGoalToTransferFrom(null);
  };

  // Toggle commitment payment state — also creates/removes the linked transaction
  const handleTogglePaid = (id: string) => {
    const target = commitments.find(c => c.id === id);
    if (!target) return;

    if (!target.paid) {
      // Marking as paid: create a linked expense transaction
      const newTxId = `tx-commit-${id}-${Date.now()}`;
      const newTx = {
        id: newTxId,
        titleAr: `سداد التزام: ${target.titleAr}`,
        titleEn: `Commitment Payment: ${target.titleEn}`,
        categoryAr: 'التزامات',
        categoryEn: 'Commitments',
        amount: target.amount,
        type: 'expense' as const,
        // Bug fix: use the commitment's actual due date within the current
        // cycle, not today's date — see resolveCommitmentPaidDate's doc
        // comment in utils.ts. Previously hardcoded to todayLocalISO(),
        // which recorded an already-paid bill as spent TODAY and wrongly
        // consumed today's safe-to-spend amount.
        date: resolveCommitmentPaidDate(target.dueDate, salaryDay),
        icon: 'file-text',
      };
      setTransactions(prev => [newTx, ...prev]);
      setCommitments(prev => prev.map(c => c.id === id ? { ...c, paid: true, linkedTxId: newTxId } : c));
    } else {
      // Un-marking as paid: remove exactly the linked transaction
      if (target.linkedTxId) {
        setTransactions(prev => prev.filter(t => t.id !== target.linkedTxId));
      }
      setCommitments(prev => prev.map(c => c.id === id ? { ...c, paid: false, linkedTxId: undefined } : c));
    }
  };

  // Toggle this cycle's installment payment. Mirrors handleTogglePaid, but also
  // advances (or reverts) the cumulative paidAmount/remainingPayments counters.
  const handleToggleInstallment = (id: string) => {
    const target = installments.find(i => i.id === id);
    if (!target || target.remainingPayments <= 0) return; // completed plans can't be paid again

    if (!target.paidThisCycle) {
      // Item 2 (lab): no payment slot left this cycle (all remaining
      // payments are carried overdue ones) -> nothing to pay here.
      if (target.remainingPayments <= (Array.isArray(target.carried) ? target.carried.length : 0)) return;
      const newTxId = `tx-inst-${id}-${Date.now()}`;
      const newTx = {
        id: newTxId,
        titleAr: `سداد قسط: ${target.titleAr}`,
        titleEn: `Installment Payment: ${target.titleEn}`,
        categoryAr: 'أقساط',
        categoryEn: 'Installments',
        amount: target.monthlyPayment,
        type: 'expense' as const,
        // Item 3 (lab): this payment was already reserved from the salary, so it
        // is dated by the payment day inside the current cycle (same rule as
        // commitments) and never consumes today's allowance a second time.
        date: target.dueDate ? resolveCommitmentPaidDate(target.dueDate, salaryDay) : todayLocalISO(),
        icon: 'credit-card',
      };
      setTransactions(prev => [newTx, ...prev]);
      setInstallments(prev => prev.map(i => i.id === id ? {
        ...i,
        paidThisCycle: true,
        linkedTxId: newTxId,
        paidAmount: i.paidAmount + i.monthlyPayment,
        remainingPayments: i.remainingPayments - 1,
        extendedTo: undefined,
        extendNote: undefined,
      } : i));
    } else {
      if (target.linkedTxId) {
        setTransactions(prev => prev.filter(t => t.id !== target.linkedTxId));
      }
      setInstallments(prev => prev.map(i => i.id === id ? {
        ...i,
        paidThisCycle: false,
        linkedTxId: undefined,
        paidAmount: i.paidAmount - i.monthlyPayment,
        remainingPayments: i.remainingPayments + 1,
      } : i));
    }
  };

  // Item 2c (lab): toast after paying / undoing a late payment.
  // Item 2d (lab): the same toast serves carried commitments (entity 'comm',
  // instId then holds the commitment id) incl. "no longer due" and its undo.
  type LateToast = { kind: 'paid' | 'undone' | 'error' | 'restoreError' | 'dismissed' | 'restored'; entity?: 'comm'; instId: string; carriedId: string; title: string; amount: number } | null;
  const [lateToast, setLateToast] = useState<LateToast>(null);
  useEffect(() => {
    if (!lateToast) return;
    const t = setTimeout(() => setLateToast(null), lateToast.kind === 'paid' ? 10000 : 5000);
    return () => clearTimeout(t);
  }, [lateToast]);
  const [undoConfirm, setUndoConfirm] = useState<{ instId: string; carriedId: string; title: string; amount: number } | null>(null);

  // Item 2 (lab): record a carried (late) payment, dated today.
  // Item 2c (lab): the payment is remembered (paidCarried) so it can be undone.
  const handlePayCarried = (instId: string, carriedId: string) => {
    const target = installments.find(i => i.id === instId);
    if (!target) return;
    const txId = `tx-inst-${instId}-${Date.now()}`;
    const updated = payCarriedPayment(target, carriedId, txId, todayLocalISO());
    if (!updated) return;
    const newTx = {
      id: txId,
      titleAr: `سداد قسط: ${target.titleAr}`,
      titleEn: `Installment Payment: ${target.titleEn}`,
      categoryAr: 'أقساط',
      categoryEn: 'Installments',
      amount: target.monthlyPayment,
      type: 'expense' as const,
      // Item 3 (lab): same dating rule as handleToggleInstallment (reserved money).
      date: target.dueDate ? resolveCommitmentPaidDate(target.dueDate, salaryDay) : todayLocalISO(),
      icon: 'credit-card',
    };
    setTransactions(prev => [newTx, ...prev]);
    setInstallments(prev => prev.map(i => i.id === instId ? updated : i));
    setLateToast({ kind: 'paid', instId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: target.monthlyPayment });
  };
  // Item 3 (lab): "No longer due" for a late installment payment. No transaction;
  // the payment counts as paid in the plan; it stops being reserved. Restorable.
  const handleDismissCarriedInst = (instId: string, carriedId: string) => {
    const target = installments.find(i => i.id === instId);
    if (!target) return;
    const updated = dismissCarriedPayment(target, carriedId, todayLocalISO());
    if (!updated) return;
    setInstallments(prev => prev.map(i => i.id === instId ? updated : i));
    setDismissConfirm(null);
    setLateToast({ kind: 'dismissed', instId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: target.monthlyPayment });
  };
  const handleRestoreDismissedInst = (instId: string, carriedId: string) => {
    const target = installments.find(i => i.id === instId);
    if (!target) return;
    const title = isAr ? target.titleAr : target.titleEn;
    const res = restoreDismissedCarriedPayment(target, carriedId);
    if ('error' in res) {
      if (res.error === 'edited') setLateToast({ kind: 'restoreError', instId, carriedId, title, amount: target.monthlyPayment });
      return;
    }
    setInstallments(prev => prev.map(i => i.id === instId ? res.inst : i));
    setLateToast({ kind: 'restored', instId, carriedId, title, amount: target.monthlyPayment });
  };
  // Item 2c (lab): undo a recorded late payment (from the toast or the card list).
  const handleUndoCarried = (instId: string, carriedId: string) => {
    const target = installments.find(i => i.id === instId);
    if (!target) return;
    const res = undoCarriedPayment(target, carriedId);
    const title = isAr ? target.titleAr : target.titleEn;
    if ('error' in res) {
      if (res.error === 'edited') setLateToast({ kind: 'error', instId, carriedId, title, amount: target.monthlyPayment });
      return;
    }
    setTransactions(prev => prev.filter(t => t.id !== res.txId));
    setInstallments(prev => prev.map(i => i.id === instId ? res.inst : i));
    setLateToast({ kind: 'undone', instId, carriedId, title, amount: target.monthlyPayment });
  };
  const handleCancelExtension = (row: InstallmentPaymentRow) => {
    setInstallments(prev => prev.map(i => i.id === row.instId ? cancelInstallmentExtension(i, row.kind === 'carried' ? row.carriedId : undefined) : i));
  };
  const lateToastEl = lateToast ? (
    <div data-testid="late-toast" role="status"
      className={`fixed left-4 right-4 bottom-24 z-40 rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xl ${lateToast.kind === 'error' ? 'bg-[#1a0808] border-rose-900/60' : 'bg-[#03110d] border-emerald-900/60'}`}
      dir={isAr ? 'rtl' : 'ltr'}>
      <span className="text-xs font-bold text-slate-100" data-testid="late-toast-text">
        {lateToast.kind === 'paid'
          ? (isAr ? `سُجّل سداد ${showBalances ? formatMoney(lateToast.amount, lang, currency) : '•••'} — ${lateToast.title}` : `Payment of ${showBalances ? formatMoney(lateToast.amount, lang, currency) : '•••'} recorded — ${lateToast.title}`)
          : lateToast.kind === 'undone'
            ? (isAr ? 'أُلغي السداد وعادت الدفعة إلى «متأخر»' : 'Payment cancelled; the payment is overdue again')
            : lateToast.kind === 'dismissed'
              ? (isAr ? `سُجّل: لم يعد مستحقاً — ${lateToast.title}` : `Marked as no longer due — ${lateToast.title}`)
              : lateToast.kind === 'restored'
                ? (isAr ? 'أُلغي الإسقاط وعادت الدفعة إلى «متأخر»' : 'Reverted; the payment is overdue again')
                : lateToast.kind === 'restoreError'
                  ? (isAr ? 'تعذّر الاسترجاع لأن القسط عُدِّل بعد الإسقاط. عدّل القسط يدوياً.' : 'Could not restore because the installment was edited afterwards. Adjust the installment manually.')
                  : (isAr ? 'تعذّر التراجع لأن القسط عُدِّل بعد السداد. احذف العملية من «العمليات» وعدّل القسط يدوياً.' : 'Could not undo because the installment was edited after the payment. Delete the transaction from Transactions and adjust the installment manually.')}
      </span>
      {(lateToast.kind === 'paid' || lateToast.kind === 'dismissed') && (
        <button type="button" data-testid="late-toast-undo"
          onClick={() => lateToast.entity === 'comm'
            ? (lateToast.kind === 'paid' ? handleUndoCarriedComm(lateToast.instId, lateToast.carriedId) : handleRestoreDismissedComm(lateToast.instId, lateToast.carriedId))
            : (lateToast.kind === 'paid' ? handleUndoCarried(lateToast.instId, lateToast.carriedId) : handleRestoreDismissedInst(lateToast.instId, lateToast.carriedId))}
          className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-amber-500 text-[#030d0a] shrink-0">
          {isAr ? 'تراجع' : 'Undo'}
        </button>
      )}
    </div>
  ) : null;
  // ---------------------------------------------------------------------
  // Item 2d (lab): carried (overdue) commitments. Reserved from the salary
  // until paid or marked "no longer due"; both can be undone.
  // ---------------------------------------------------------------------
  const [commUndoConfirm, setCommUndoConfirm] = useState<{ commId: string; carriedId: string; title: string; amount: number } | null>(null);
  const [dismissConfirm, setDismissConfirm] = useState<string | null>(null); // carried id
  // Paying a carried commitment is dated by the same rule as paying this
  // cycle's commitment (resolveCommitmentPaidDate): the due day inside the
  // CURRENT cycle, so the payment never consumes today's allowance and never
  // creates phantom money. The real payment day is kept in paidCarried.
  const handlePayCarriedComm = (commId: string, carriedId: string) => {
    const target = commitments.find(c => c.id === commId);
    const item = target && (target.carried || []).find(x => x.id === carriedId);
    if (!target || !item) return;
    const txId = `tx-commit-${commId}-${Date.now()}`;
    const updated = payCarriedCommitment(target, carriedId, txId, todayLocalISO());
    if (!updated) return;
    const newTx = {
      id: txId,
      titleAr: `سداد التزام: ${target.titleAr}`,
      titleEn: `Commitment Payment: ${target.titleEn}`,
      categoryAr: 'التزامات',
      categoryEn: 'Commitments',
      amount: item.amount,
      type: 'expense' as const,
      date: resolveCommitmentPaidDate(target.dueDate, salaryDay),
      icon: 'file-text',
    };
    setTransactions(prev => [newTx, ...prev]);
    setCommitments(prev => prev.map(c => c.id === commId ? updated : c));
    setLateToast({ kind: 'paid', entity: 'comm', instId: commId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: item.amount });
  };
  const handleUndoCarriedComm = (commId: string, carriedId: string) => {
    const target = commitments.find(c => c.id === commId);
    if (!target) return;
    const rec = (target.paidCarried || []).find(r => r.carried.id === carriedId);
    const res = undoPaidCarriedCommitment(target, carriedId);
    if ('error' in res) return;
    setTransactions(prev => prev.filter(t => t.id !== res.txId));
    setCommitments(prev => prev.map(c => c.id === commId ? res.comm : c));
    setLateToast({ kind: 'undone', entity: 'comm', instId: commId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: rec ? rec.carried.amount : 0 });
  };
  const handleDismissCarriedComm = (commId: string, carriedId: string) => {
    const target = commitments.find(c => c.id === commId);
    const item = target && (target.carried || []).find(x => x.id === carriedId);
    if (!target || !item) return;
    const updated = dismissCarriedCommitment(target, carriedId, todayLocalISO());
    if (!updated) return;
    setCommitments(prev => prev.map(c => c.id === commId ? updated : c));
    setDismissConfirm(null);
    setLateToast({ kind: 'dismissed', entity: 'comm', instId: commId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: item.amount });
  };
  const handleRestoreDismissedComm = (commId: string, carriedId: string) => {
    const target = commitments.find(c => c.id === commId);
    if (!target) return;
    const rec = (target.dismissedCarried || []).find(r => r.carried.id === carriedId);
    const updated = restoreDismissedCarriedCommitment(target, carriedId);
    if (!updated) return;
    setCommitments(prev => prev.map(c => c.id === commId ? updated : c));
    setLateToast({ kind: 'restored', entity: 'comm', instId: commId, carriedId, title: isAr ? target.titleAr : target.titleEn, amount: rec ? rec.carried.amount : 0 });
  };
  const handleSaveExtendComm = (row: CommitmentCarriedRow) => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(extendDate) || extendDate < isoDate(tomorrow)) return;
    const note = extendNoteText.trim().slice(0, 120) || undefined;
    setCommitments(prev => prev.map(c => c.id === row.commId ? extendCarriedCommitment(c, row.carriedId, extendDate, note) : c));
    setExtendRowKey(null);
  };
  const handleCancelExtensionComm = (row: CommitmentCarriedRow) => {
    setCommitments(prev => prev.map(c => c.id === row.commId ? cancelCarriedCommitmentExtension(c, row.carriedId) : c));
  };

  const handlePayRow = (row: InstallmentPaymentRow) => {
    if (row.kind === 'carried' && row.carriedId) handlePayCarried(row.instId, row.carriedId);
    else handleToggleInstallment(row.instId);
  };
  // Item 2 (lab): "I extended the due date" — inline form state.
  const [extendRowKey, setExtendRowKey] = useState<string | null>(null);
  const [extendDate, setExtendDate] = useState<string>('');
  const [extendNoteText, setExtendNoteText] = useState<string>('');
  const handleSaveExtend = (row: InstallmentPaymentRow) => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(extendDate) || extendDate < isoDate(tomorrow)) return;
    const note = extendNoteText.trim().slice(0, 120) || undefined;
    setInstallments(prev => prev.map(i => {
      if (i.id !== row.instId) return i;
      if (row.kind === 'carried') {
        return { ...i, carried: (Array.isArray(i.carried) ? i.carried : []).map(c => c.id === row.carriedId ? { ...c, extendedTo: extendDate, note } : c) };
      }
      return { ...i, extendedTo: extendDate, extendNote: note };
    }));
    setExtendRowKey(null);
  };

  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    markBackupDone();
    setBackupTick(t => t + 1);
  };

  const exportData = () => {
    // H23 fix: localStorage.getItem (and everything below it) ran with no error
    // handling at all — a throwing getItem (private browsing, storage blocked)
    // used to crash this handler uncaught. Now it fails visibly instead, reusing
    // the existing "Data Maintenance" error banner rather than silently doing
    // nothing or (pre-C12) taking the whole app down.
    try {
      const dataStr = localStorage.getItem(KEY_APP_STATE);
      if (!dataStr) return;
      const fileText = buildBackupFile(dataStr);
      const fileName = `safespend-lab2-backup-${todayLocalISO()}.json`;
      requestPersistentStorage();
      const blob = new Blob([fileText], { type: 'application/json' });
      const nav: any = navigator;
      const shareFile = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'application/json' }) : null;
      // P1-17: on phones the share sheet lets the user save straight to Files / Drive.
      if (shareFile && nav.canShare && nav.canShare({ files: [shareFile] }) && nav.share) {
        nav.share({ files: [shareFile], title: fileName })
          .then(() => { markBackupDone(); setBackupTick(t => t + 1); })
          .catch((e: any) => {
            if (e && e.name === 'AbortError') return; // user closed the sheet: not a backup
            downloadBlob(blob, fileName);
          });
        return;
      }
      downloadBlob(blob, fileName);
    } catch (err) {
      console.error("Error exporting data", err);
      setImportErrorIsSave(true);
      setImportError(isAr ? 'تعذّر حفظ النسخة الاحتياطية. حاول مرة أخرى.' : 'Could not save the backup. Please try again.');
    }
  };

  const importData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string);
        // H20 fix: JSON.parse succeeding only proves the file is syntactically
        // valid JSON — it says nothing about whether it's actually a
        // SafeSpend backup. Without this check, any unrelated (but
        // well-formed) JSON file would be applied directly to the app's
        // state, silently corrupting balances/transactions instead of being
        // rejected with a clear message.
        // P2-03: every field of the shape check is optional, so "{}" (or any JSON with none of our
        // fields) used to pass. A real backup always holds at least one of these.
        const KNOWN_FIELDS = ['transactions', 'userSalary', 'salaryDay', 'commitments', 'savingBoxes', 'installments', 'goals'];
        const hasKnownField = !!parsed && typeof parsed === 'object' && KNOWN_FIELDS.some(k => k in parsed);
        if (parsed && isValidBackupShape(parsed) && hasKnownField) {
          const check = checkBackupFile(parsed);
          if (check === 'damaged') {
            setImportErrorIsSave(false);
            setImportError(isAr
              ? 'هذا الملف تالف أو عُدِّل بعد حفظه، فلم تتم استعادة البيانات. اختر ملف نسخة احتياطية سليماً.'
              : 'This file is damaged or was changed after it was saved, so nothing was restored. Pick an intact backup file.');
          } else if (check === 'newer') {
            setImportErrorIsSave(false);
            setImportError(isAr
              ? 'هذا الملف من إصدار أحدث من التطبيق. حدّث التطبيق ثم أعد المحاولة.'
              : 'This file is from a newer version of the app. Update the app and try again.');
          } else {
            setImportError(null);
            setPendingImport(parsed); // wait for the user's confirmation
          }
        } else {
          // M47 fix: "make sure the file is valid" gave the user no actual
          // next step -- valid how? Spell out exactly what kind of file is
          // expected and where to get one, so a person who picked the wrong
          // file knows what to do differently.
          setImportErrorIsSave(false);
          setImportError(isAr
            ? 'هذا الملف ليس نسخة بيانات صحيحة من SafeSpend. تأكد من اختيار ملف JSON تم حفظه سابقاً من هذا التطبيق عبر زر "حفظ نسخة احتياطية"، ثم حاول مرة أخرى.'
            : 'This file is not a valid SafeSpend backup. Make sure you\'re selecting a JSON file that was previously saved from this app using the "Save Backup" button, then try again.');
        }
      } catch (err) {
        // M47 fix: same actionable-guidance improvement for the JSON
        // syntax-error case (e.g. a non-JSON file, or a corrupted/edited
        // export) -- tell the user what to pick, not just that it failed.
        setImportErrorIsSave(false);
        setImportError(isAr
          ? 'تعذّرت قراءة هذا الملف كملف بيانات SafeSpend. تأكد من اختيار ملف JSON صحيح تم حفظه سابقاً من هذا التطبيق (وليس معدَّلاً يدوياً)، ثم حاول مرة أخرى.'
          : 'This file could not be read as SafeSpend data. Make sure you\'re selecting a valid, unmodified JSON file that was previously saved from this app, then try again.');
      }
    };
    reader.readAsText(file);
  };

  // Add or update custom Goal
  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitleEn && !goalTitleAr) return;
    // M10 fix: goalTarget only had HTML `min` validation on the number input,
    // which — like the installment-total field this app already fixed for
    // the same reason — a submit handler calling e.preventDefault() bypasses
    // entirely. A zero/negative target would create a goal that's already
    // "achieved" (or impossible to ever fill), and downstream percentage
    // math (current/target) would divide by zero or produce a nonsensical
    // negative-target ratio. Reject it explicitly here, reusing the same
    // inline error slot already used for the target-below-current-savings
    // guard right below.
    if (!Number.isFinite(goalTarget) || goalTarget <= 0 || goalTarget > MAX_AMOUNT) {
      setGoalTargetError(isAr
        ? "يجب أن يكون المستهدف رقماً أكبر من صفر."
        : "The target must be a number greater than zero.");
      return;
    }
    if (editingGoalId) {
      // Guard: never let an edit lower the target below the amount already saved.
      // A goal's `current` balance must never be silently truncated — see the
      // deposit handler below, which was also hardened for the same reason.
      const existing = goals.find(item => item.id === editingGoalId);
      if (existing && goalTarget < existing.current) {
        setGoalTargetError(isAr
          ? `لا يمكن خفض المستهدف تحت المبلغ المُدَّخر حالياً (${existing.current}). ارفع المستهدف أو انقل جزءاً من الرصيد لهدف آخر أولاً.`
          : `Target can't be set below the amount already saved (${existing.current}). Raise the target, or transfer part of the balance to another goal first.`);
        return;
      }
      setGoalTargetError(null);
      setGoals(prev => prev.map(item => item.id === editingGoalId
        ? { ...item, titleAr: goalTitleAr || goalTitleEn, titleEn: goalTitleEn || goalTitleAr, target: goalTarget }
        : item));
    } else {
      setGoalTargetError(null);
      const newGoal: FinancialGoal = {
        id: `goal-${Date.now()}`,
        titleEn: goalTitleEn || goalTitleAr,
        titleAr: goalTitleAr || goalTitleEn,
        target: goalTarget,
        current: 0,
        color: '#3b82f6'
      };
      setGoals(prev => [...prev, newGoal]);
    }
    setGoalTitleAr('');
    setGoalTitleEn('');
    setGoalTarget(5000);
    setEditingGoalId(null);
    setGoalTargetError(null);
    setShowAddGoal(false);
  };

  // Start editing an existing goal
  const handleStartEditGoal = (g: FinancialGoal) => {
    setEditingGoalId(g.id);
    setGoalTitleAr(goalDisplayTitle(g, true));
    setGoalTitleEn(goalDisplayTitle(g, false));
    setGoalTarget(g.target);
    setGoalTargetError(null);
    setShowAddGoal(true);
  };

  // M51 fix: this whole aggregation (cycle filtering, weekly sums, category
  // totals/sort, peak-week detection) used to live inline inside the
  // `screenId === 'reports'` branch far below, which meant it ran again on
  // EVERY render of this component -- not just when the user is actually
  // looking at the Reports screen, and not just when the underlying data
  // changed, but on any unrelated re-render (e.g. typing in a field on a
  // totally different screen that happens to share this same component).
  // Moved to an unconditional useMemo -- must sit before the first
  // `if (screenId === ...) return` below, per the Rules of Hooks -- so it
  // only recomputes when one of its real inputs actually changes. The
  // reports block below now just destructures this memoized result instead
  // of recomputing it.
  const reportsData = useMemo(() => {
    const { cycleStart: rep_cycleStart, cycleEnd: rep_cycleEnd } = getCycleBounds(salaryDay, reportsCyclesAgo);
    const currentMonthExpenses = (transactions || []).filter(t => {
      if (t.type !== 'expense') return false;
      const tDate = parseLocalDateOnly(t.date);
      return tDate >= rep_cycleStart && tDate < rep_cycleEnd;
    });

    const arabicMonths = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];
    const englishMonths = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const fmtCycleDate = (d: Date) => {
      const mName = isAr ? arabicMonths[d.getMonth()] : englishMonths[d.getMonth()];
      return `${d.getDate()} ${mName}`;
    };
    const cycleEndDisplay = new Date(rep_cycleEnd.getTime() - 86400000); // inclusive last day
    const cycleLabelAr = reportsCyclesAgo === 0 ? "الدورة الحالية" : "الدورة السابقة";
    const cycleLabelEn = reportsCyclesAgo === 0 ? "Current Cycle" : "Previous Cycle";
    const curMonthYearStr = isAr
      ? `${cycleLabelAr} (${fmtCycleDate(rep_cycleStart)} – ${fmtCycleDate(cycleEndDisplay)})`
      : `${cycleLabelEn} (${fmtCycleDate(rep_cycleStart)} – ${fmtCycleDate(cycleEndDisplay)})`;

    let w1Sum = 0;
    let w2Sum = 0;
    let w3Sum = 0;
    let w4Sum = 0;

    currentMonthExpenses.forEach(t => {
      const dayInCycle = Math.floor((parseLocalDateOnly(t.date).getTime() - rep_cycleStart.getTime()) / 86400000) + 1;
      if (dayInCycle <= 7) w1Sum += t.amount;
      else if (dayInCycle <= 14) w2Sum += t.amount;
      else if (dayInCycle <= 21) w3Sum += t.amount;
      else w4Sum += t.amount;
    });

    const totalMonthSpent = sumAmounts(currentMonthExpenses);
    // M13 fix: totalMonthSpent is a running float sum. Comparing it to exactly
    // 0 with `===` means one sub-cent transaction (or float drift from many
    // small additions) could leave a value like 0.004 that's not === 0 but
    // rounds to "0.00" in every displayed money figure — the empty state
    // would then wrongly stay hidden while every number on screen reads
    // zero. Round to the cent (the app's real money precision) before
    // deciding whether the month is empty.
    const isMonthEffectivelyEmpty = Math.round(totalMonthSpent * 100) / 100 <= 0;

    const maxWeekSum = Math.max(w1Sum, w2Sum, w3Sum, w4Sum, 1);

    // Percent heights for the W1-W4 columns
    const w1Percent = (w1Sum / maxWeekSum) * 100;
    const w2Percent = (w2Sum / maxWeekSum) * 100;
    const w3Percent = (w3Sum / maxWeekSum) * 100;
    const w4Percent = (w4Sum / maxWeekSum) * 100;

    // Category Shares
    const categoryTotals: { [key: string]: { amount: number, titleAr: string, titleEn: string, color: string, limit: number } } = {};

    // Pre-populate with our standard savingBoxes
    (savingBoxes || []).forEach(box => {
      categoryTotals[box.titleEn] = {
        amount: 0,
        titleAr: box.titleAr,
        titleEn: box.titleEn,
        color: box.color,
        limit: box.limit
      };
    });

    // Add transaction amounts
    currentMonthExpenses.forEach(t => {
      const catKey = t.categoryEn || 'Other';
      if (categoryTotals[catKey]) {
        categoryTotals[catKey].amount += t.amount;
      } else {
        categoryTotals[catKey] = {
          amount: t.amount,
          titleAr: t.categoryAr || t.categoryEn || 'أخرى',
          titleEn: catKey,
          color: '#10b981',
          limit: 0
        };
      }
    });

    const sortedCategories = Object.values(categoryTotals)
      .filter(c => c.amount > 0)
      .sort((a, b) => {
        const aPct = a.limit > 0 ? a.amount / a.limit : -1;
        const bPct = b.limit > 0 ? b.amount / b.limit : -1;
        // M37 fix: categories with no limit set both got aPct/bPct = -1, so
        // any two no-limit categories (or any genuine percentage tie) were
        // left in whatever order Object.values() happened to produce --
        // not wrong exactly, but not meaningful either, and it could look
        // like the list order was arbitrary/unstable to the user. Break
        // ties by actual amount spent (descending) so the ordering always
        // reflects something real.
        if (bPct !== aPct) return bPct - aPct;
        return b.amount - a.amount;
      });

    // M12 fix: weeks 1-3 are always a fixed 7 days each (days 1-7, 8-14,
    // 15-21), but week 4 absorbs whatever is LEFT in the cycle -- and salary
    // cycles run roughly 28-31 days (see getCycleBounds), so week 4 is
    // usually 8-10 days long (sometimes as few as 6-7). Comparing raw sums
    // directly is unfair: a week with more days will tend to accumulate a
    // bigger total even at the exact same daily spending rate, so "peak
    // week" was structurally biased toward whichever week happens to be
    // longest -- almost always week 4 -- regardless of actual spending
    // behavior. Comparing average spend PER DAY within each week removes
    // that length bias; the displayed total for the winning week is still
    // its real total, just no longer used to pick the winner.
    const cycleLengthDays = Math.max(1, Math.round((rep_cycleEnd.getTime() - rep_cycleStart.getTime()) / 86400000));
    const week4Days = Math.max(1, cycleLengthDays - 21);
    const w1Avg = w1Sum / 7;
    const w2Avg = w2Sum / 7;
    const w3Avg = w3Sum / 7;
    const w4Avg = w4Sum / week4Days;

    let maxWeekNum = 1;
    let maxWeekAvg = w1Avg;
    let maxWeekVal = w1Sum;
    if (w2Avg > maxWeekAvg) { maxWeekNum = 2; maxWeekAvg = w2Avg; maxWeekVal = w2Sum; }
    if (w3Avg > maxWeekAvg) { maxWeekNum = 3; maxWeekAvg = w3Avg; maxWeekVal = w3Sum; }
    if (w4Avg > maxWeekAvg) { maxWeekNum = 4; maxWeekAvg = w4Avg; maxWeekVal = w4Sum; }

    const peakDescAr = maxWeekVal > 0
      ? `الإنفاق الأكبر تركز في الأسبوع ${maxWeekNum === 1 ? 'الأول' : maxWeekNum === 2 ? 'الثاني' : maxWeekNum === 3 ? 'الثالث' : 'الرابع'} بمجموع ${showBalances ? formatMoney(maxWeekVal, lang, currency) : '•••'}.`
      : `لا يوجد أي إنفاق مسجل هذا الشهر حتى الآن.`;

    const peakDescEn = maxWeekVal > 0
      ? `Peak spending noticed during Week ${maxWeekNum} with a total of ${showBalances ? formatMoney(maxWeekVal, lang, currency) : '•••'}.`
      : `No transactions logged this month yet.`;

    return {
      curMonthYearStr,
      isMonthEffectivelyEmpty,
      w1Sum, w2Sum, w3Sum, w4Sum,
      w1Percent, w2Percent, w3Percent, w4Percent,
      sortedCategories,
      peakDescAr,
      peakDescEn,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, savingBoxes, salaryDay, reportsCyclesAgo, isAr, lang, currency, showBalances]);

  // Screen 13: Upcoming Commitments list
  if (screenId === 'upcoming') {
    // Item 2 (lab): every installment payment row for today.
    const instRows = getInstallmentPaymentRows(installments);
    const byDate = (a: InstallmentPaymentRow, b: InstallmentPaymentRow) =>
      (a.extendedTo || a.dueDate).getTime() - (b.extendedTo || b.dueDate).getTime();
    const instRowsOverdue = instRows.filter(r => r.status === 'overdue').sort(byDate);
    const instRowsNotOverdue = instRows.filter(r => r.status !== 'overdue').sort(byDate);
    const instOverdueTotal = instRowsOverdue.reduce((a, r) => a + r.amount, 0);
    const tomorrowIso = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return isoDate(d); })();
    // Item 2d (lab): carried commitment payments (reserved from the salary).
    const commCarriedRows = getCommitmentCarriedRows(commitments);
    const commRowsOverdue = commCarriedRows.filter(r => r.status === 'overdue');
    const commRowsNotOverdue = commCarriedRows.filter(r => r.status !== 'overdue');
    const commOverdueTotal = commRowsOverdue.reduce((a, r) => a + r.amount, 0);
    const overdueTotalAll = instOverdueTotal + commOverdueTotal;
    const paidLateComm = commitments
      .flatMap(c => (c.paidCarried || []).map(r => ({ c, r })))
      .sort((a, b) => b.r.paidOn.localeCompare(a.r.paidOn));
    const dismissedComm = commitments
      .flatMap(c => (c.dismissedCarried || []).map(r => ({ c, r })))
      .sort((a, b) => b.r.dismissedOn.localeCompare(a.r.dismissedOn));
    // Item 3 (lab): late installment payments marked "no longer due".
    const dismissedInst = installments
      .flatMap(i => (i.dismissedCarried || []).map(r => ({ i, r })))
      .sort((a, b) => b.r.dismissedOn.localeCompare(a.r.dismissedOn));
    const renderCommRow = (r: CommitmentCarriedRow, inOverdue: boolean) => {
      const title = isAr ? r.titleAr : r.titleEn;
      const money = showBalances ? formatMoney(r.amount, lang, currency) : '•••';
      return (
        <div
          key={r.key}
          data-testid={inOverdue ? 'coverdue-row' : 'ccarried-row'}
          className={`w-full p-4 rounded-2xl border flex flex-col gap-2 ${inOverdue ? 'bg-[#1a0808] border-rose-900/50' : 'bg-[#051613] border-emerald-900/40'}`}
        >
          <div className="flex items-center justify-between">
            <div>
              {inOverdue ? (
                <h4 className="text-xs font-bold text-slate-100" data-testid="coverdue-line">
                  {`${title} — ${formatDaysLate(r.daysLate, lang)} · ${money}`}
                </h4>
              ) : (
                <h4 className="text-xs font-bold text-slate-100">{title}</h4>
              )}
              <span className="text-[10px] text-slate-400 block" data-testid="ccarried-sub">
                {isAr ? `التزام — دفعة ${formatDayMonth(r.dueDate, lang)}` : `Commitment — ${formatDayMonth(r.dueDate, lang)} payment`}
              </span>
              {r.extendedTo && (
                <span className="text-[10px] text-amber-400 font-bold block" data-testid="cextended-line">
                  {isAr ? `مُدِّد إلى ${formatDayMonth(r.extendedTo, lang)}` : `Extended to ${formatDayMonth(r.extendedTo, lang)}`}
                </span>
              )}
              {r.note && <span className="text-[10px] text-slate-500 block">{r.note}</span>}
              <span className="text-[10px] text-slate-500 block mt-1" data-testid="ccarried-hint">
                {isAr ? 'سدّدته في الشهر الماضي؟ اضغط «لم يعد مستحقاً».' : 'Already paid it last month? Tap "No longer due".'}
              </span>
            </div>
            {!inOverdue && (
              <div className="text-right">
                <div className="text-xs font-mono font-bold text-white">{money}</div>
                <span className="text-[8px] px-1.5 py-0.5 rounded font-bold bg-amber-500/10 text-amber-500">{isAr ? 'مستحق' : 'Due'}</span>
              </div>
            )}
          </div>
          {extendRowKey !== r.key && dismissConfirm !== r.carriedId && (
            <div className="flex gap-2 flex-wrap">
              <button type="button" data-testid="crow-pay" onClick={() => handlePayCarriedComm(r.commId, r.carriedId)}
                className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-amber-500 text-[#030d0a]">
                {isAr ? 'سجّل الدفع' : 'Record payment'}
              </button>
              <button type="button" data-testid="crow-dismiss" onClick={() => setDismissConfirm(r.carriedId)}
                className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-slate-200 text-[#030d0a]">
                {isAr ? 'لم يعد مستحقاً' : 'No longer due'}
              </button>
              <button type="button" data-testid="crow-extend"
                onClick={() => { setExtendRowKey(r.key); setExtendDate(r.extendedTo ? isoDate(r.extendedTo) : ''); setExtendNoteText(r.note || ''); }}
                className="text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-400">
                {isAr ? 'مدّدت الموعد' : 'Due date extended'}
              </button>
              {r.extendedTo && (
                <button type="button" data-testid="crow-cancel-extend" onClick={() => handleCancelExtensionComm(r)}
                  className="text-[11px] font-bold px-3 py-1.5 rounded-xl border border-slate-600/60 text-slate-300">
                  {isAr ? 'إلغاء التمديد' : 'Cancel extension'}
                </button>
              )}
            </div>
          )}
          {dismissConfirm === r.carriedId && (
            <div className="flex flex-col gap-2" data-testid="dismiss-confirm">
              <p className="text-[11px] text-slate-200 leading-relaxed" data-testid="dismiss-confirm-text">
                {isAr ? 'لن تُسجَّل عملية ولن يُحجز هذا المبلغ بعد الآن. اختر هذا إن كنت سدّدته سابقاً أو ألغيت الالتزام.' : 'No transaction will be recorded and this amount will no longer be reserved. Choose this if you already paid it earlier or cancelled the commitment.'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="dismiss-confirm-yes" onClick={() => handleDismissCarriedComm(r.commId, r.carriedId)}
                  className="py-2 bg-slate-200 text-[#030d0a] text-xs font-bold rounded-xl">
                  {isAr ? 'نعم، لم يعد مستحقاً' : 'Yes, no longer due'}
                </button>
                <button type="button" data-testid="dismiss-confirm-no" onClick={() => setDismissConfirm(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl">
                  {isAr ? 'إبقاؤه' : 'Keep it'}
                </button>
              </div>
            </div>
          )}
          {extendRowKey === r.key && (
            <div className="flex flex-col gap-1.5" data-testid="cextend-form">
              <span className="text-[9px] text-emerald-500/80 font-bold px-1">{isAr ? 'الموعد الجديد' : 'New due date'}</span>
              <input type="date" data-testid="cextend-date" value={extendDate} min={tomorrowIso}
                onChange={e => setExtendDate(e.target.value)}
                className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white" />
              <input type="text" data-testid="cextend-note" value={extendNoteText} maxLength={120}
                onChange={e => setExtendNoteText(e.target.value)}
                placeholder={isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}
                className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white" />
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="cextend-save" onClick={() => handleSaveExtendComm(r)}
                  disabled={!extendDate || extendDate < tomorrowIso}
                  className="py-2 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl disabled:opacity-40">
                  {isAr ? 'حفظ' : 'Save'}
                </button>
                <button type="button" onClick={() => setExtendRowKey(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </div>
          )}
        </div>
      );
    };
    const renderInstRow = (r: InstallmentPaymentRow, inOverdue: boolean) => {
      const prov = r.providerId && r.providerId !== 'other' ? getProvider(r.providerId) : null;
      const provName = prov ? (isAr ? prov.nameAr : prov.nameEn) : '';
      const title = isAr ? r.titleAr : r.titleEn;
      const money = showBalances ? formatMoney(r.amount, lang, currency) : '•••';
      const isPaid = r.status === 'paid';
      return (
        <div
          key={r.key}
          data-testid={inOverdue ? 'overdue-row' : 'upcoming-inst-row'}
          className={`w-full p-4 rounded-2xl border flex flex-col gap-2 ${
            isPaid ? 'bg-emerald-950/10 border-emerald-950/40 text-slate-400 opacity-60'
            : inOverdue ? 'bg-[#1a0808] border-rose-900/50' : 'bg-[#051613] border-emerald-900/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              {inOverdue ? (
                <h4 className="text-xs font-bold text-slate-100" data-testid="overdue-line">
                  {`${title} — ${formatDaysLate(r.daysLate, lang)} · ${money}`}
                </h4>
              ) : (
                <h4 className={`text-xs font-bold ${isPaid ? 'line-through text-slate-400' : 'text-slate-100'}`}>{title}</h4>
              )}
              <span className="text-[10px] text-slate-400 block">
                {isAr
                  ? `قسط${provName ? ` · ${provName}` : ''} — دفعة ${formatDayMonth(r.dueDate, lang)}`
                  : `Installment${provName ? ` · ${provName}` : ''} — ${formatDayMonth(r.dueDate, lang)} payment`}
              </span>
              {r.extendedTo && (
                <span className="text-[10px] text-amber-400 font-bold block" data-testid="extended-line">
                  {isAr ? `مُدِّد إلى ${formatDayMonth(r.extendedTo, lang)}` : `Extended to ${formatDayMonth(r.extendedTo, lang)}`}
                </span>
              )}
              {r.note && <span className="text-[10px] text-slate-500 block">{r.note}</span>}
              {r.kind === 'carried' && !isPaid && (
                <span className="text-[10px] text-slate-500 block mt-1" data-testid="icarried-hint">
                  {isAr ? 'سدّدته في الشهر الماضي؟ اضغط «لم يعد مستحقاً».' : 'Already paid it last month? Tap "No longer due".'}
                </span>
              )}
            </div>
            {!inOverdue && (
              <div className="text-right">
                <div className="text-xs font-mono font-bold text-white">{money}</div>
                <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${isPaid ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-500'}`}>
                  {isPaid ? (isAr ? "تم الدفع" : "Paid") : (isAr ? "مستحق" : "Due")}
                </span>
              </div>
            )}
          </div>
          {!isPaid && extendRowKey !== r.key && !(r.kind === 'carried' && dismissConfirm === r.carriedId) && (
            <div className="flex gap-2 flex-wrap">
              <button type="button" data-testid="row-pay" onClick={() => handlePayRow(r)}
                className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-amber-500 text-[#030d0a]">
                {isAr ? 'سجّل الدفع' : 'Record payment'}
              </button>
              {r.kind === 'carried' && r.carriedId && (
                <button type="button" data-testid="row-dismiss" onClick={() => setDismissConfirm(r.carriedId!)}
                  className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-slate-200 text-[#030d0a]">
                  {isAr ? 'لم يعد مستحقاً' : 'No longer due'}
                </button>
              )}
              <button type="button" data-testid="row-extend"
                onClick={() => { setExtendRowKey(r.key); setExtendDate(r.extendedTo ? isoDate(r.extendedTo) : ''); setExtendNoteText(r.note || ''); }}
                className="text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-400">
                {isAr ? 'مدّدت الموعد' : 'Due date extended'}
              </button>
              {r.extendedTo && (
                <button type="button" data-testid="row-cancel-extend" onClick={() => handleCancelExtension(r)}
                  className="text-[11px] font-bold px-3 py-1.5 rounded-xl border border-slate-600/60 text-slate-300">
                  {isAr ? 'إلغاء التمديد' : 'Cancel extension'}
                </button>
              )}
            </div>
          )}
          {r.kind === 'carried' && r.carriedId && dismissConfirm === r.carriedId && (
            <div className="flex flex-col gap-2" data-testid="idismiss-confirm">
              <p className="text-[11px] text-slate-200 leading-relaxed" data-testid="idismiss-confirm-text">
                {isAr ? 'لن تُسجَّل عملية ولن يُحجز هذا المبلغ بعد الآن، وتُحسب الدفعة مسدَّدة في خطة القسط. اختر هذا إن كنت سدّدتها سابقاً خارج التطبيق.' : 'No transaction will be recorded and this amount will no longer be reserved. The payment counts as paid in the installment plan. Choose this if you already paid it outside the app.'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="idismiss-confirm-yes" onClick={() => handleDismissCarriedInst(r.instId, r.carriedId!)}
                  className="py-2 bg-slate-200 text-[#030d0a] text-xs font-bold rounded-xl">
                  {isAr ? 'نعم، لم يعد مستحقاً' : 'Yes, no longer due'}
                </button>
                <button type="button" data-testid="idismiss-confirm-no" onClick={() => setDismissConfirm(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl">
                  {isAr ? 'إبقاؤه' : 'Keep it'}
                </button>
              </div>
            </div>
          )}
          {extendRowKey === r.key && (
            <div className="flex flex-col gap-1.5" data-testid="extend-form">
              <span className="text-[9px] text-emerald-500/80 font-bold px-1">{isAr ? 'الموعد الجديد' : 'New due date'}</span>
              <input type="date" data-testid="extend-date" value={extendDate} min={tomorrowIso}
                onChange={e => setExtendDate(e.target.value)}
                className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white" />
              <input type="text" data-testid="extend-note" value={extendNoteText} maxLength={120}
                onChange={e => setExtendNoteText(e.target.value)}
                placeholder={isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}
                className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white" />
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="extend-save" onClick={() => handleSaveExtend(r)}
                  disabled={!extendDate || extendDate < tomorrowIso}
                  className="py-2 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl disabled:opacity-40">
                  {isAr ? 'حفظ' : 'Save'}
                </button>
                <button type="button" onClick={() => setExtendRowKey(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </div>
          )}
        </div>
      );
    };
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "الالتزامات القادمة" : "Upcoming Commitments"}</h2>
        </div>

        <p className="text-xs text-slate-400 mb-4">
          {isAr ? "الفواتير والأقساط المستحقة خلال الـ 30 يوماً القادمة:" : "Bills and debt payments due within the next 30 days:"}
        </p>

        {lateToastEl}
        {/* Item 2 (lab): overdue installment payments — this month's that
            passed their date, and earlier months' that were never recorded.
            They stay here until recorded as paid or extended. */}
        {(instRowsOverdue.length > 0 || commRowsOverdue.length > 0) && (
          <div className="mb-6 flex flex-col gap-3" data-testid="upcoming-overdue">
            <h3 className="text-sm font-bold text-rose-400" data-testid="overdue-heading">
              {isAr ? `متأخر: ${showBalances ? formatMoney(overdueTotalAll, lang, currency) : '•••'}` : `Overdue: ${showBalances ? formatMoney(overdueTotalAll, lang, currency) : '•••'}`}
            </h3>
            {commRowsOverdue.map(r => renderCommRow(r, true))}
            {instRowsOverdue.map(r => renderInstRow(r, true))}
          </div>
        )}

        {/* M21 fix: an empty commitments list previously rendered this whole
            section as blank space with no explanation — indistinguishable
            from a loading/broken screen. Match the empty-state wording
            pattern already used elsewhere in the app (e.g. the small-
            subscriptions card) instead of leaving silence. */}
        {commitments.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-6">
            <p className="text-xs text-slate-400 leading-relaxed">
              {isAr ? "لم تسجّل أي التزامات بعد." : "No commitments recorded yet."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {commRowsNotOverdue.map(r => renderCommRow(r, false))}
            {/* H16 fix: the screen's own text promises "bills and installments due
                within the next 30 days", but the list used to render `commitments`
                in raw insertion order — never sorted by how soon each one is due.
                sortCommitmentsByDueProximity() (utils.ts) puts the most urgent/
                imminent commitment first, matching what the screen's text tells
                the user. Same helper is used by the Dashboard's preview widget
                for this exact list, so both places stay consistent. */}
            {sortCommitmentsByDueProximity<Commitment>(commitments, salaryDay).map((comm) => {
              // M22 fix: previously every unpaid commitment showed the same
              // amber "Due" badge regardless of whether its due day already
              // passed this month (overdue) or is still ahead (due soon) —
              // the two are very different urgency levels and looked
              // identical. dueDate only stores a day-of-month, so "overdue"
              // here means that day-of-month has already passed within the
              // current calendar month and the bill is still unpaid.
              // P1-08: «متأخر» means the real due date inside the current salary cycle
              // (not the calendar month) has already passed.
              const _now = new Date();
              const isOverdue = !comm.paid
                && getCommitmentDueDateInCycle(comm.dueDate, salaryDay).getTime() < new Date(_now.getFullYear(), _now.getMonth(), _now.getDate()).getTime();
              return (
                <button
                  key={comm.id}
                  type="button"
                  data-testid={`commitment-row-${comm.id}`}
                  onClick={() => setTogglePaidConfirmId(comm.id)}
                  aria-label={isAr
                    ? `${comm.titleAr}، ${comm.paid ? 'مدفوع، اضغط للتراجع' : isOverdue ? 'متأخر، اضغط لتأكيد الدفع' : 'مستحق، اضغط لتأكيد الدفع'}`
                    : `${comm.titleEn}, ${comm.paid ? 'paid, tap to undo' : isOverdue ? 'overdue, tap to mark paid' : 'due, tap to mark paid'}`}
                  className={`w-full text-start p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                    comm.paid
                      ? 'bg-emerald-950/10 border-emerald-950/40 text-slate-400 opacity-60'
                      : isOverdue
                      ? 'bg-[#1a0808] border-rose-900/50 hover:border-rose-500/40'
                      : 'bg-[#051613] border-emerald-900/40 hover:border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                      comm.paid ? 'bg-emerald-500 border-emerald-500 text-[#030d0a]' : isOverdue ? 'border-rose-500' : 'border-slate-600'
                    }`}>
                      {comm.paid && <Check size={12} className="stroke-[3]" />}
                    </div>
                    <div>
                      <h4 className={`text-xs font-bold ${comm.paid ? 'line-through text-slate-400' : 'text-slate-100'}`}>
                        {isAr ? comm.titleAr : comm.titleEn}
                      </h4>
                      <span className="text-[10px] text-slate-400 block">
                        {/* M36 fix: dueDate is a zero-padded string (e.g.
                            "05"), so this used to show a raw leading zero
                            like "Due date: Day 05". parseInt strips it for
                            display only. */}
                        {isAr ? `تاريخ الاستحقاق: ${parseInt(comm.dueDate, 10)} من الشهر` : `Due date: Day ${parseInt(comm.dueDate, 10)}`}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-mono font-bold text-white">
                      {showBalances ? formatMoney(comm.amount, lang, currency) : '•••'}
                    </div>
                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${
                      comm.paid
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : isOverdue
                        ? 'bg-rose-500/10 text-rose-400'
                        : 'bg-amber-500/10 text-amber-500'
                    }`}>
                      {comm.paid ? (isAr ? "تم الدفع" : "Paid") : isOverdue ? (isAr ? "متأخر" : "Overdue") : (isAr ? "مستحق" : "Due")}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {/* P3-13: confirm before a commitment flips between «تم الدفع» and «مستحق». */}
        {togglePaidConfirmId && (() => {
          const tc = commitments.find(c => c.id === togglePaidConfirmId);
          if (!tc) return null;
          // P3-39: on undo, name the amount of the recorded payment (what is really removed).
          const linkedTx = tc.paid && tc.linkedTxId ? (transactions || []).find((t: any) => t.id === tc.linkedTxId) : undefined;
          const amt = showBalances ? formatMoney(linkedTx ? linkedTx.amount : tc.amount, lang, currency) : '•••';
          const name = isAr ? tc.titleAr : tc.titleEn;
          return (
            <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4" data-testid="toggle-paid-confirm" onKeyDown={e => { if (e.key === 'Escape') setTogglePaidConfirmId(null); }}>
              <div role="dialog" aria-modal="true" aria-label={tc.paid ? (isAr ? 'التراجع عن السداد' : 'Undo payment') : (isAr ? 'تأكيد السداد' : 'Confirm payment')} className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl text-center" dir={isAr ? 'rtl' : 'ltr'}>
                <h3 className="text-sm font-bold text-white">
                  {tc.paid ? (isAr ? 'التراجع عن السداد؟' : 'Undo this payment?') : (isAr ? 'تأكيد السداد؟' : 'Confirm payment?')}
                </h3>
                <p className="text-xs text-slate-200 leading-relaxed" data-testid="toggle-paid-confirm-text">
                  {tc.paid
                    ? (isAr ? (tc.linkedTxId ? `سيُحذف سداد «${name}» (${amt}) من «العمليات» ويعود الالتزام إلى «مستحق».` : `سيعود الالتزام «${name}» إلى «مستحق».`) : `The payment of "${name}" (${amt}) will be removed from Transactions and the commitment becomes due again.`)
                    : (isAr ? `سيُسجَّل سداد «${name}» (${amt}) في «العمليات» ويصبح الالتزام «تم الدفع».` : `A payment of "${name}" (${amt}) will be recorded in Transactions and the commitment becomes paid.`)}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" data-testid="toggle-paid-confirm-yes"
                    onClick={() => { handleTogglePaid(tc.id); setTogglePaidConfirmId(null); }}
                    className="py-2 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl">
                    {tc.paid ? (isAr ? 'نعم، تراجع' : 'Yes, undo') : (isAr ? 'نعم، سجّل السداد' : 'Yes, record payment')}
                  </button>
                  <button type="button" autoFocus data-testid="toggle-paid-confirm-no" onClick={() => setTogglePaidConfirmId(null)}
                    className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl">
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
        {/* Item 1 + Item 2 (lab): installments that are not overdue (due,
            due today, extended, or paid this month). Display + actions; not
            part of any total. Overdue ones are in the "متأخر" section above. */}
        {installments.some(i => i.remainingPayments > 0) && (
          <div className="mt-6 flex flex-col gap-3" data-testid="upcoming-installments">
            <div>
              <h3 className="text-sm font-bold text-white">{isAr ? "الأقساط" : "Installments"}</h3>
              <p className="text-[10px] text-slate-400 mt-1">
                {isAr ? "دفعة هذا الشهر من كل قسط له يوم سداد محجوزة من راتبك." : "This month's payment of each installment that has a payment day is reserved from your salary."}
              </p>
            </div>
            {instRowsNotOverdue.length === 0 && instRowsOverdue.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed" data-testid="upcoming-installments-empty">
                {isAr ? "لا أقساط بيوم سداد بعد. حدّد اليوم من شاشة الأقساط." : "No installments with a payment day yet. Set the day from the Installments screen."}
              </p>
            ) : instRowsNotOverdue.map(r => renderInstRow(r, false))}
            <button
              type="button"
              data-testid="manage-installments"
              onClick={() => onNavigate('installments')}
              className="self-start text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400"
            >
              {isAr ? "إدارة الأقساط" : "Manage installments"}
            </button>
          </div>
        )}
        {/* Item 2d (lab): late commitment payments that were recorded as paid
            (can be undone) and ones marked "no longer due" (can be restored). */}
        {paidLateComm.length > 0 && (
          <div className="mt-6 flex flex-col gap-2" data-testid="cpaid-late-section">
            <h3 className="text-sm font-bold text-white">{isAr ? 'دفعات متأخرة سُدِّدت' : 'Late payments recorded as paid'}</h3>
            {paidLateComm.map(({ c, r }) => (
              <div key={r.carried.id} className="p-3 rounded-xl border border-emerald-950 bg-[#051613] flex flex-col gap-2">
                <span className="text-[11px] text-slate-200" data-testid="cpaid-late-text">
                  {isAr
                    ? `${c.titleAr} — دفعة ${formatDayMonth(parseIso(r.carried.dueDate), lang)} · سُدِّدت ${formatDayMonth(parseIso(r.paidOn), lang)} · ${showBalances ? formatMoney(r.carried.amount, lang, currency) : '•••'}`
                    : `${c.titleEn} — ${formatDayMonth(parseIso(r.carried.dueDate), lang)} payment · paid ${formatDayMonth(parseIso(r.paidOn), lang)} · ${showBalances ? formatMoney(r.carried.amount, lang, currency) : '•••'}`}
                </span>
                {commUndoConfirm && commUndoConfirm.carriedId === r.carried.id ? (
                  <div className="flex flex-col gap-2" data-testid="cundo-confirm">
                    <p className="text-[11px] text-slate-200" data-testid="cundo-confirm-text">
                      {isAr
                        ? `سيُحذف سداد ${showBalances ? formatMoney(commUndoConfirm.amount, lang, currency) : '•••'} من «العمليات» وتعود الدفعة إلى «متأخر». متابعة؟`
                        : `The ${showBalances ? formatMoney(commUndoConfirm.amount, lang, currency) : '•••'} payment will be removed from Transactions and the payment returns to Overdue. Continue?`}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" data-testid="cundo-confirm-yes"
                        onClick={() => { handleUndoCarriedComm(commUndoConfirm.commId, commUndoConfirm.carriedId); setCommUndoConfirm(null); }}
                        className="py-2 bg-amber-500 text-[#030d0a] text-xs font-bold rounded-xl">
                        {isAr ? 'نعم، تراجع' : 'Yes, undo'}
                      </button>
                      <button type="button" data-testid="cundo-confirm-no" onClick={() => setCommUndoConfirm(null)}
                        className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl">
                        {isAr ? 'إبقاء السداد' : 'Keep payment'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" data-testid="cpaid-late-undo"
                    onClick={() => setCommUndoConfirm({ commId: c.id, carriedId: r.carried.id, title: isAr ? c.titleAr : c.titleEn, amount: r.carried.amount })}
                    className="self-start text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-400">
                    {isAr ? 'تراجع عن السداد' : 'Undo payment'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {(dismissedComm.length > 0 || dismissedInst.length > 0) && (
          <div className="mt-6 flex flex-col gap-2" data-testid="cdismissed-section">
            <h3 className="text-sm font-bold text-white">{isAr ? 'ألغيتها' : 'Dismissed'}</h3>
            {dismissedComm.map(({ c, r }) => (
              <div key={r.carried.id} className="p-3 rounded-xl border border-emerald-950 bg-[#051613] flex flex-col gap-2">
                <span className="text-[11px] text-slate-200" data-testid="cdismissed-text">
                  {isAr
                    ? `${c.titleAr} — دفعة ${formatDayMonth(parseIso(r.carried.dueDate), lang)} · أُسقطت ${formatDayMonth(parseIso(r.dismissedOn), lang)} · ${showBalances ? formatMoney(r.carried.amount, lang, currency) : '•••'}`
                    : `${c.titleEn} — ${formatDayMonth(parseIso(r.carried.dueDate), lang)} payment · dismissed ${formatDayMonth(parseIso(r.dismissedOn), lang)} · ${showBalances ? formatMoney(r.carried.amount, lang, currency) : '•••'}`}
                </span>
                <button type="button" data-testid="cdismissed-restore"
                  onClick={() => handleRestoreDismissedComm(c.id, r.carried.id)}
                  className="self-start text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-400">
                  {isAr ? 'استرجاع' : 'Restore'}
                </button>
              </div>
            ))}
            {dismissedInst.map(({ i, r }) => (
              <div key={r.carried.id} className="p-3 rounded-xl border border-emerald-950 bg-[#051613] flex flex-col gap-2">
                <span className="text-[11px] text-slate-200" data-testid="idismissed-text">
                  {isAr
                    ? `${i.titleAr} — دفعة ${formatDayMonth(parseIso(r.carried.dueDate), lang)} · أُسقطت ${formatDayMonth(parseIso(r.dismissedOn), lang)} · ${showBalances ? formatMoney(r.amount, lang, currency) : '•••'}`
                    : `${i.titleEn} — ${formatDayMonth(parseIso(r.carried.dueDate), lang)} payment · dismissed ${formatDayMonth(parseIso(r.dismissedOn), lang)} · ${showBalances ? formatMoney(r.amount, lang, currency) : '•••'}`}
                </span>
                <button type="button" data-testid="idismissed-restore"
                  onClick={() => handleRestoreDismissedInst(i.id, r.carried.id)}
                  className="self-start text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-500/40 text-amber-400">
                  {isAr ? 'استرجاع' : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Screen 14: Pay later & installments (Tabby/Tamara manager)
  if (screenId === 'installments') {
    const totalInstallmentDebt = installments.reduce((acc, inst) => acc + (inst.total - inst.paidAmount), 0);
    const guardianStatus = getBnplGuardianStatus(installments, userSalary);
    const availableProviders = getProvidersForCurrency(currency);
    const projectedMonthlyPayment = (instTotal !== '' && instPayments !== '' && Number(instPayments) > 0)
      ? Math.round((Number(instTotal) / Number(instPayments)) * 100) / 100
      : 0;
    // When editing, don't double-count the plan's OWN current payment in the projection.
    const guardianProjection = projectBnplRatio(
      editingInstallmentId ? installments.filter(i => i.id !== editingInstallmentId) : installments,
      projectedMonthlyPayment,
      userSalary
    );
    const guardianColors: Record<string, { border: string; text: string; bg: string }> = {
      safe: { border: 'border-emerald-500/30', text: 'text-emerald-400', bg: 'bg-emerald-500/10' },
      caution: { border: 'border-amber-500/40', text: 'text-amber-400', bg: 'bg-amber-500/10' },
      danger: { border: 'border-rose-500/40', text: 'text-rose-400', bg: 'bg-rose-500/10' },
    };
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        {lateToastEl}
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "الدفع لاحقاً والأقساط" : "Installments & Pay Later"}</h2>
        </div>

        {/* Total accumulated debt card */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#120808] to-[#040202] border border-rose-950/70 mb-5 text-center">
          <span className="text-[9px] text-rose-400 font-bold tracking-widest uppercase block mb-1">
            {isAr ? "إجمالي الالتزامات والأقساط الآجلة" : "Total Remaining Split Debts"}
          </span>
          <div className="text-2xl font-extrabold text-white font-display">
            {showBalances ? formatMoney(totalInstallmentDebt, lang, currency) : '••••'}
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {isAr ? "موزعة على خدمات الدفع الآجل وبطاقات الائتمان" : "Active plans spread across pay-later services and credit cards"}
          </p>
        </div>

        {/* Phase 1 — BNPL Guardian: standing status of total monthly pay-later burden vs. salary */}
        <div className={`p-3.5 rounded-2xl border mb-5 flex items-start gap-2.5 ${guardianColors[guardianStatus.level].border} ${guardianColors[guardianStatus.level].bg}`}>
          <Shield size={16} className={`mt-0.5 shrink-0 ${guardianColors[guardianStatus.level].text}`} />
          <div>
            <h4 className={`text-[11px] font-bold mb-1 ${guardianColors[guardianStatus.level].text}`}>
              {isAr ? guardianStatus.titleAr : guardianStatus.titleEn}
            </h4>
            <p className="text-[10px] text-slate-300 leading-relaxed">
              {isAr ? guardianStatus.bodyAr : guardianStatus.bodyEn}
            </p>
          </div>
        </div>

        {/* Add / edit installment trigger */}
        {!showInstallmentForm ? (
          <button
            type="button"
            onClick={handleStartAddInstallment}
            className="mb-4 py-2.5 w-full border border-dashed border-emerald-800/50 hover:border-emerald-500 hover:bg-[#061d19]/20 transition-all text-emerald-400 text-[11px] font-bold rounded-xl flex items-center justify-center gap-1"
          >
            <Plus size={13} />
            <span>{isAr ? "إضافة قسط جديد +" : "+ Add Installment"}</span>
          </button>
        ) : (
          <form onSubmit={handleSaveInstallment} className="mb-4 p-3 bg-[#051411] border border-emerald-500/20 rounded-xl flex flex-col gap-2">
            <input
              type="text"
              value={instTitle}
              onChange={e => setInstTitle(e.target.value)}
              placeholder={isAr ? "اسم القسط (مثال: جوال جديد)" : "Installment name (e.g. New Phone)"}
              className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
              required
            />
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-emerald-500/80 font-bold px-1">
                  {isAr ? "المبلغ الإجمالي" : "Total Amount"}
                </span>
                <NumericInput
                  value={instTotal}
                  onValueChange={setInstTotal}
                  placeholder={isAr ? "مثال: 2000" : "e.g. 2000"}
                  className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
                  required
                  min={1}
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-emerald-500/80 font-bold px-1">
                  {isAr ? "عدد الدفعات" : "Number of Payments"}
                </span>
                <NumericInput
                  allowDecimal={false}
                  value={instPayments}
                  onValueChange={n => setInstPayments(n === '' ? '' : Math.max(1, Math.round(n)))}
                  placeholder={isAr ? "مثال: 4" : "e.g. 4"}
                  className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
                  required
                  min={1}
                  step={1}
                />
              </div>
            </div>
            {instTotal !== '' && instPayments !== '' && instPayments > 0 && (
              <p className="text-[10px] text-emerald-400/80 px-1">
                {isAr
                  ? `القسط الشهري المحسوب: ${formatMoney(Math.round((Number(instTotal) / Number(instPayments)) * 100) / 100, lang, currency)}`
                  : `Calculated monthly payment: ${formatMoney(Math.round((Number(instTotal) / Number(instPayments)) * 100) / 100, lang, currency)}`}
              </p>
            )}

            {/* Phase 1 — BNPL Guardian: pick the actual provider (filtered to what operates in the user's currency) */}
            <div className="flex flex-col gap-1">
              <span className="text-[9px] text-emerald-500/80 font-bold px-1">
                {isAr ? "جهة الدفع الآجل" : "Pay-later provider"}
              </span>
              <select
                value={instProviderId}
                onChange={e => setInstProviderId(e.target.value)}
                className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
              >
                {availableProviders.map(p => (
                  <option key={p.id} value={p.id}>{isAr ? p.nameAr : p.nameEn}</option>
                ))}
              </select>
            </div>

            {/* Item 1 (lab): payment day of each month — required */}
            <div className="flex flex-col gap-1">
              <span className="text-[9px] text-emerald-500/80 font-bold px-1">
                {isAr ? "يوم السداد من كل شهر" : "Payment day each month"}
              </span>
              <input
                type="text"
                inputMode="numeric"
                data-testid="inst-due-day"
                value={instDueDay}
                onChange={e => { setInstDueDay(e.target.value); if (instDueDayError) setInstDueDayError(false); }}
                placeholder={isAr ? "مثال: 15" : "e.g. 15"}
                className={`bg-[#030d0a] border px-3 py-2 text-xs rounded-xl text-white ${instDueDayError ? 'border-rose-500' : 'border-emerald-950'}`}
                maxLength={2}
              />
              <p className="text-[9px] text-slate-400 px-1">
                {isAr ? "مطلوب. ينبّهك التطبيق بموعد كل دفعة في هذا اليوم." : "Required. The app reminds you of each payment on this day."}
              </p>
              {(() => { const d = parseDueDayInput(instDueDay); return d && parseInt(d, 10) >= 29; })() && (
                <p className="text-[9px] text-slate-400 px-1">
                  {isAr ? "في الأشهر الأقصر يُعدّ آخر يوم في الشهر." : "In shorter months, the last day of the month is used."}
                </p>
              )}
              {instDueDayError && (
                <p className="text-[10px] text-rose-400 font-bold px-1" data-testid="inst-due-day-error">
                  {isAr ? "حدّد يوم السداد (من 1 إلى 31)" : "Enter the payment day (1 to 31)"}
                </p>
              )}
            </div>

            {/* Phase 1 — BNPL Guardian: proactive warning BEFORE this plan is saved, not after */}
            {projectedMonthlyPayment > 0 && guardianProjection.level !== 'safe' && (
              <div className={`p-2.5 rounded-xl border flex items-start gap-2 ${guardianColors[guardianProjection.level].border} ${guardianColors[guardianProjection.level].bg}`}>
                <AlertTriangle size={13} className={`mt-0.5 shrink-0 ${guardianColors[guardianProjection.level].text}`} />
                <p className={`text-[10px] leading-relaxed ${guardianColors[guardianProjection.level].text}`}>
                  {guardianProjection.level === 'danger'
                    ? (isAr
                        ? `تحذير: إضافة هذا القسط سترفع إجمالي أقساطك الشهرية إلى ${guardianProjection.projectedRatioPct}% من راتبك — فوق عتبة الخطر (33%). يُنصح بعدم المتابعة.`
                        : `Warning: adding this plan would push your total monthly installments to ${guardianProjection.projectedRatioPct}% of your salary — past the 33% danger line. Proceeding is not advised.`)
                    : (isAr
                        ? `تنبيه: إضافة هذا القسط سترفع إجمالي أقساطك الشهرية إلى ${guardianProjection.projectedRatioPct}% من راتبك — فوق حد الأمان (20%).`
                        : `Caution: adding this plan would push your total monthly installments to ${guardianProjection.projectedRatioPct}% of your salary — above the 20% safe line.`)}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 mt-1">
              <button type="submit" className="py-2 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl">
                {isAr ? (editingInstallmentId ? "حفظ التعديل" : "إضافة") : (editingInstallmentId ? "Save" : "Add")}
              </button>
              <button type="button" onClick={() => setShowInstallmentForm(false)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                {isAr ? "إلغاء" : "Cancel"}
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-col gap-3">
          {installments.map((inst) => {
            // M42 fix: inst.total could be 0 for an installment plan created
            // before M39's total>0 validation existed (or from an imported
            // backup file), making this a division by zero -- NaN (0/0) or
            // Infinity (positive/0), either of which produces an invalid
            // CSS width below ("NaN%"/"Infinity%"). Guard the division and
            // clamp to [0,100] in case paidAmount ever exceeds total from
            // older/imported data.
            const paidPct = inst.total > 0
              ? Math.min(100, Math.max(0, Math.round((inst.paidAmount / inst.total) * 100)))
              : 0;
            const isCompleted = inst.remainingPayments <= 0;
            return (
              <div key={inst.id} className={`bg-[#051613] border rounded-2xl p-4 flex flex-col shadow-sm ${isCompleted ? 'border-emerald-500/30 opacity-70' : 'border-emerald-950'}`}>
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-slate-100">{isAr ? inst.titleAr : inst.titleEn}</h4>
                      {inst.providerId && inst.providerId !== 'other' && getProvider(inst.providerId) && (
                        <span
                          className="text-[8px] font-bold px-1.5 py-0.5 rounded-full border"
                          style={{ color: getProvider(inst.providerId)!.color, borderColor: `${getProvider(inst.providerId)!.color}55` }}
                        >
                          {isAr ? getProvider(inst.providerId)!.nameAr : getProvider(inst.providerId)!.nameEn}
                        </span>
                      )}
                    </div>
                    <span className="text-[9px] text-slate-400">
                      {isAr ? `القسط الشهري: ${formatMoney(inst.monthlyPayment, lang, currency)}` : `Monthly bill: ${formatMoney(inst.monthlyPayment, lang, currency)}`}
                    </span>
                    {/* Item 1 (lab): payment day + next payment date */}
                    {inst.dueDate && !isCompleted && (
                      <span className="text-[9px] text-slate-300 block" data-testid="inst-due-line">
                        {isAr ? `يستحق يوم ${parseInt(inst.dueDate, 10)} من كل شهر` : `Due on day ${parseInt(inst.dueDate, 10)} of each month`}
                      </span>
                    )}
                    {(() => { const nd = nextInstallmentDue(inst); return nd ? (
                      <span className="text-[9px] text-amber-400 font-bold block" data-testid="inst-next-line">
                        {isAr ? `القسط القادم: ${formatDayMonth(nd, lang)}` : `Next payment: ${formatDayMonth(nd, lang)}`}
                      </span>
                    ) : null; })()}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-mono font-bold border ${isCompleted ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' : 'bg-[#071f1b] border-emerald-950 text-emerald-400'}`}>
                      {isCompleted ? (isAr ? "مكتمل ✓" : "Completed ✓") : `${inst.totalPayments - inst.remainingPayments}/${inst.totalPayments} ${isAr ? "أقساط" : "paid"}`}
                    </span>
                    <button type="button" onClick={() => handleStartEditInstallment(inst)} className="p-1 rounded-lg text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 transition-all">
                      <Edit3 size={12} />
                    </button>
                    <button type="button" onClick={() => setInstallmentToDelete(inst)} className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Progress track */}
                <div className="h-1.5 w-full bg-emerald-950/50 rounded-full overflow-hidden my-1">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: `${paidPct}%` }}></div>
                </div>

                {!inst.dueDate && !isCompleted && (
                  <button
                    type="button"
                    data-testid="inst-set-day"
                    onClick={() => handleStartEditInstallment(inst)}
                    className="mt-1 mb-1 py-1.5 w-full text-[10px] font-bold rounded-lg border border-dashed border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
                  >
                    {isAr ? "+ حدّد يوم السداد" : "+ Set payment day"}
                  </button>
                )}

                {!isCompleted && inst.remainingPayments > 1 && (
                  <p className="text-[9px] text-slate-500 mb-1">
                    {isAr ? "سيتكرر تلقائياً كل شهر حتى الاكتمال." : "Automatically repeats each month until completed."}
                  </p>
                )}

                {!isCompleted && (inst.paidThisCycle || inst.remainingPayments > (Array.isArray(inst.carried) ? inst.carried.length : 0)) && (
                  <button
                    type="button"
                    onClick={() => handleToggleInstallment(inst.id)}
                    className={`mt-2 py-1.5 w-full text-[10px] font-bold rounded-lg border transition-all ${
                      inst.paidThisCycle
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                    }`}
                  >
                    {inst.paidThisCycle ? (isAr ? "✓ تم سداد هذا الشهر" : "✓ Paid this month") : (isAr ? "سداد قسط هذا الشهر" : "Pay this month's installment")}
                  </button>
                )}

                {Array.isArray(inst.paidCarried) && inst.paidCarried.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1.5" data-testid="paid-late-section">
                    <span className="text-[10px] font-bold text-slate-300">{isAr ? 'دفعات متأخرة سُدِّدت' : 'Late payments paid'}</span>
                    {inst.paidCarried.map(rec => {
                      const dueLbl = formatDayMonth(parseIso(rec.carried.dueDate), lang);
                      const paidLbl = formatDayMonth(parseIso(rec.paidOn), lang);
                      const money = showBalances ? formatMoney(rec.amount, lang, currency) : '•••';
                      return (
                        <div key={rec.carried.id} data-testid="paid-late-row" className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#020d0a] border border-emerald-950">
                          <span className="text-[10px] text-slate-300" data-testid="paid-late-text">
                            {isAr ? `دفعة ${dueLbl} · سُدِّدت ${paidLbl} · ${money}` : `${dueLbl} payment · paid ${paidLbl} · ${money}`}
                          </span>
                          <button type="button" data-testid="paid-late-undo"
                            onClick={() => setUndoConfirm({ instId: inst.id, carriedId: rec.carried.id, title: isAr ? inst.titleAr : inst.titleEn, amount: rec.amount })}
                            className="text-[10px] font-bold px-2.5 py-1 rounded-lg border border-amber-500/40 text-amber-400 shrink-0">
                            {isAr ? 'تراجع عن السداد' : 'Undo payment'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex justify-between items-center text-[10px] text-slate-400 mt-2">
                  <span>{isAr ? `المدفوع: ${formatMoney(inst.paidAmount, lang, currency)}` : `Paid: ${formatMoney(inst.paidAmount, lang, currency)}`}</span>
                  <span className="font-bold text-slate-200">
                    {isAr ? "المتبقي:" : "Remaining:"} {showBalances ? formatMoney(inst.total - inst.paidAmount, lang, currency) : '•••'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Item 2c (lab): confirm undoing a late payment */}
        {undoConfirm && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4" data-testid="undo-confirm">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <p className="text-xs text-slate-200 leading-relaxed" data-testid="undo-confirm-text">
                {isAr
                  ? `سيُحذف سداد ${showBalances ? formatMoney(undoConfirm.amount, lang, currency) : '•••'} من «العمليات» وتعود الدفعة إلى «متأخر». متابعة؟`
                  : `The ${showBalances ? formatMoney(undoConfirm.amount, lang, currency) : '•••'} payment will be removed from Transactions and the payment becomes overdue again. Continue?`}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" data-testid="undo-confirm-yes"
                  onClick={() => { handleUndoCarried(undoConfirm.instId, undoConfirm.carriedId); setUndoConfirm(null); }}
                  className="py-2 bg-amber-500 text-slate-950 text-xs font-bold rounded-xl">
                  {isAr ? 'نعم، تراجع' : 'Yes, undo'}
                </button>
                <button type="button" data-testid="undo-confirm-no" onClick={() => setUndoConfirm(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl">
                  {isAr ? 'إبقاء السداد' : 'Keep payment'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete confirmation for installments */}
        {installmentToDelete && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="w-12 h-12 rounded-full bg-rose-950/50 flex items-center justify-center text-rose-500 mx-auto border border-rose-500/20">
                <Trash2 size={22} />
              </div>
              <h3 className="text-sm font-bold text-white">{isAr ? "تأكيد حذف القسط" : "Confirm Installment Deletion"}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr
                  ? `سيُحذف قسط "${installmentToDelete.titleAr}" ومعه سجل التقدم المتراكم. لن يؤثر هذا على العمليات السابقة المسجَّلة.`
                  : `Installment "${installmentToDelete.titleEn}" and its progress will be deleted. Past recorded transactions will not be affected.`}
              </p>
              <div className="grid grid-cols-2 gap-2 mt-2">
                <button type="button" onClick={() => setInstallmentToDelete(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? "تراجع" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => { setInstallments(prev => prev.filter(i => i.id !== installmentToDelete.id)); setInstallmentToDelete(null); }}
                  className="py-2 bg-rose-600 text-white text-xs font-bold rounded-xl"
                >
                  {isAr ? "تأكيد الحذف" : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Screen 15: Family Mode (Household shared budget tracker)
  if (screenId === 'family') {
    const totalFamilyBudget = familyMembers.reduce((acc, m) => acc + m.spent, 0);
    const today = new Date();
    const curMonthIndex = today.getMonth();
    const arabicMonths = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];
    const englishMonths = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const curMonthAr = arabicMonths[curMonthIndex];
    const curMonthEn = englishMonths[curMonthIndex];

    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "وضع الأسرة المشترك" : "Family Shared Budget"}</h2>
        </div>

        {familyMembers.length === 0 ? (
          /* Honest Empty State matching reports empty state */
          <div className="flex flex-col items-center justify-center text-center py-12 px-4 bg-[#051613] border border-emerald-950 rounded-3xl my-auto">
            <div className="w-16 h-16 rounded-full bg-emerald-950/50 flex items-center justify-center text-emerald-500 mb-4 border border-emerald-500/20">
              <Users size={28} />
            </div>
            <h3 className="text-sm font-bold text-white mb-2">
              {isAr ? "لم تضف أفراد العائلة بعد" : "No family members yet"}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed max-w-[260px] mb-6">
              {isAr 
                ? "أضف أفراد أسرتك لتتبع المصاريف المشتركة وتوزيعها بشكل حي."
                : "Add your family members to track and split shared household spending."}
            </p>
            <button
              onClick={() => {
                setShowAddMemberPopup(true);
                setNewMemberName('');
                setNewMemberRelation('Partner');
                setNewMemberColor('#10b981');
              }}
              className="px-5 py-2.5 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl hover:bg-emerald-400 transition-all shadow-md"
            >
              {isAr ? "+ إضافة أول فرد" : "+ Add First Member"}
            </button>
          </div>
        ) : (
          <>
            {/* Family stats header card */}
            <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-4 text-center mb-5">
              <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block mb-1">
                {isAr ? `إجمالي مصاريف العائلة لشهر ${curMonthAr}` : `Total Shared Household Spend (${curMonthEn})`}
              </span>
              <div className="text-2xl font-extrabold text-white font-display">
                {showBalances ? formatMoney(totalFamilyBudget, lang, currency) : '••••'}
              </div>
              <p className="text-[10px] text-slate-400 mt-2">
                {isAr ? "موزعة بالتساوي ومحدثة حياً بواسطة أفراد العائلة" : "Aggregated live from linked partner and kids profiles"}
              </p>

              {/* Simulated Donut Chart using colorful segments */}
              <div className="flex gap-1.5 justify-center h-2.5 w-full bg-slate-900 rounded-full overflow-hidden mt-4">
                {familyMembers.map((m) => {
                  const share = totalFamilyBudget > 0 ? Math.max(5, Math.round((m.spent / totalFamilyBudget) * 100)) : 0;
                  return (
                    <div 
                      key={m.id} 
                      className="h-full transition-all duration-300"
                      style={{ width: `${share}%`, backgroundColor: m.color }}
                      title={`${m.nameEn}: ${share}%`}
                    ></div>
                  );
                })}
              </div>
            </div>

            {/* Member list */}
            <div className="flex flex-col gap-2.5">
              {familyMembers.map((m) => {
                const pct = totalFamilyBudget > 0 ? Math.round((m.spent / totalFamilyBudget) * 100) : 0;
                return (
                  <div key={m.id} className="flex items-center justify-between p-3 bg-emerald-950/5 border border-emerald-950/40 rounded-xl">
                    <div className="flex items-center gap-2.5">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: m.color }}></div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-200">{isAr ? m.nameAr : m.nameEn}</h4>
                        <span className="text-[9px] text-slate-400">{isAr ? m.relationAr : m.relationEn}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-xs font-mono font-bold text-white block">
                          {showBalances ? formatMoney(m.spent, lang, currency) : '•••'}
                        </span>
                        <span className="text-[9px] text-slate-400">{pct}%</span>
                      </div>
                      <button 
                        onClick={() => setMemberToDelete(m)} 
                        className="p-1 rounded text-rose-500/70 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        title={isAr ? "حذف" : "Delete"}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Always visible add member button under the list */}
            <button
              onClick={() => {
                setShowAddMemberPopup(true);
                setNewMemberName('');
                setNewMemberRelation('Partner');
                setNewMemberColor('#10b981');
              }}
              className="flex items-center justify-center gap-2 w-full mt-4 p-3 bg-[#051613] hover:bg-[#071f1b] border border-dashed border-emerald-950 rounded-xl text-xs font-bold text-emerald-400 transition-all shadow-sm"
            >
              <Plus size={16} />
              <span>{isAr ? "إضافة فرد" : "Add Member"}</span>
            </button>

            {/* Phase 3 — Kids Card, DEMO PREVIEW ONLY (see types.ts KidsCard comment) */}
            <div className="mt-6">
              <h3 className="text-xs font-bold text-white mb-1.5">{isAr ? "بطاقات الأبناء" : "Kids Cards"}</h3>
              <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 mb-3 flex items-start gap-2">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-400" />
                <p className="text-[9px] text-amber-200 leading-relaxed">
                  {isAr
                    ? "وضع تجريبي — بطاقة معاينة تصميم فقط، بلا رقم أو رصيد حقيقي. الإصدار الفعلي يحتاج شراكة مع مزوّد إصدار بطاقات (Card-Issuing-as-a-Service) وبنك راعٍ، وهذا قرار عمل مستقل."
                    : "Demo only — a design-preview card with no real number or balance. Real issuance needs a Card-Issuing-as-a-Service partner and a sponsor bank — a separate business decision."}
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                {familyMembers.map((m) => {
                  const card = kidsCards.find(c => c.familyMemberId === m.id);
                  return (
                    <div key={m.id} className="p-3 bg-[#051613] border border-emerald-950 rounded-xl">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-bold text-slate-200">{isAr ? m.nameAr : m.nameEn}</span>
                        {card && (
                          <span className="text-[8px] font-bold px-2 py-0.5 rounded-full border border-amber-500/40 text-amber-400 bg-amber-500/10">
                            {isAr ? "تجريبي" : "DEMO"}
                          </span>
                        )}
                      </div>
                      {card ? (
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400 font-mono">•••• {card.last4} — {isAr ? "حد الصرف:" : "Limit:"} {formatMoney(card.spendingLimit, lang, currency)}</span>
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => handleToggleCardActive(card.id)} className={`text-[9px] font-bold px-2 py-1 rounded-lg border ${card.active ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' : 'bg-slate-800/40 border-slate-700 text-slate-400'}`}>
                              {card.active ? (isAr ? "مفعّلة" : "Active") : (isAr ? "موقوفة" : "Paused")}
                            </button>
                            <button type="button" onClick={() => handleDeleteCard(card.id)} className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex gap-1.5">
                          <NumericInput
                            value={cardLimitDrafts[m.id] ?? ''}
                            onValueChange={n => setCardLimitDrafts(prev => ({ ...prev, [m.id]: n }))}
                            placeholder={isAr ? "حد الصرف الشهري (مثال: 200)" : "Monthly limit (e.g. 200)"}
                            className="bg-[#030d0a] border border-emerald-950 px-3 py-1.5 text-[10px] rounded-lg text-white flex-1"
                            min={1}
                          />
                          <button
                            type="button"
                            onClick={() => handleCreateDemoCard(m.id)}
                            className="px-3 py-1.5 bg-amber-500/90 text-slate-950 text-[10px] font-bold rounded-lg whitespace-nowrap"
                          >
                            {isAr ? "أنشئ بطاقة تجريبية" : "Create Demo Card"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Custom Pop-up Modal to Add New Member */}
        {showAddMemberPopup && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl animate-fade-in" dir={isAr ? 'rtl' : 'ltr'}>
              <h3 className="text-sm font-bold text-white mb-1">
                {isAr ? "إضافة عضو جديد للأسرة" : "Add New Family Member"}
              </h3>
              
              <div className="flex flex-col gap-3">
                <div>
                  <label className="text-[10px] text-emerald-400 font-bold block mb-1">
                    {isAr ? "الاسم" : "Name"}
                  </label>
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder={isAr ? "مثال: سارة، أحمد" : "e.g. Sarah, Ahmed"}
                    className="w-full px-3 py-2 bg-[#020d0a] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="text-[10px] text-emerald-400 font-bold block mb-2">
                    {isAr ? "الدور / العلاقة" : "Role / Relationship"}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { value: 'Admin', labelAr: 'مشرف', labelEn: 'Admin' },
                      { value: 'Partner', labelAr: 'شريك', labelEn: 'Partner' },
                      { value: 'Dependent', labelAr: 'تابع', labelEn: 'Dependent' }
                    ].map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => setNewMemberRelation(item.value as any)}
                        className={`py-2 px-1 rounded-lg border text-[10px] font-bold text-center transition-all ${
                          newMemberRelation === item.value
                            ? 'bg-emerald-500 text-[#030d0a] border-emerald-400'
                            : 'bg-[#020d0a] border-emerald-950 text-slate-400 hover:border-emerald-800'
                        }`}
                      >
                        {isAr ? item.labelAr : item.labelEn}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-emerald-400 font-bold block mb-2">
                    {isAr ? "اختر اللون" : "Select Color"}
                  </label>
                  <div className="grid grid-cols-6 gap-2">
                    {['#10b981', '#f59e0b', '#3b82f6', '#f43f5e', '#8b5cf6', '#ec4899'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewMemberColor(c)}
                        className="w-full h-8 rounded-lg border relative flex items-center justify-center transition-all hover:scale-105"
                        style={{ backgroundColor: c, borderColor: newMemberColor === c ? '#fff' : 'transparent' }}
                      >
                        {newMemberColor === c && (
                          <div className="w-2 h-2 rounded-full bg-white shadow" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberPopup(false)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 hover:bg-emerald-950/20 text-slate-400 text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!newMemberName.trim()) return;
                    
                    let rAr = 'شريك';
                    let rEn = 'Partner';
                    if (newMemberRelation === 'Admin') { rAr = 'مشرف'; rEn = 'Admin'; }
                    else if (newMemberRelation === 'Dependent') { rAr = 'تابع'; rEn = 'Dependent'; }

                    const newMember: FamilyMember = {
                      id: `member-${Date.now()}`,
                      nameEn: newMemberName,
                      nameAr: newMemberName,
                      spent: 0,
                      relationEn: rEn,
                      relationAr: rAr,
                      color: newMemberColor
                    };

                    setFamilyMembers(prev => [...prev, newMember]);
                    setShowAddMemberPopup(false);
                    setNewMemberName('');
                  }}
                  className="py-2 bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "حفظ" : "Save"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom Confirmation Modal for Member Removal */}
        {memberToDelete && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl animate-fade-in text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="w-12 h-12 rounded-full bg-rose-950/50 flex items-center justify-center text-rose-500 mx-auto border border-rose-500/20">
                <Trash2 size={22} />
              </div>
              <h3 className="text-sm font-bold text-white">
                {isAr ? "تأكيد حذف عضو العائلة" : "Confirm Member Deletion"}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr 
                  ? `هل أنت متأكد من رغبتك في حذف ${memberToDelete.nameAr} من تتبع العائلة؟`
                  : `Are you sure you want to remove ${memberToDelete.nameEn} from family tracking?`}
              </p>
              
              <div className="grid grid-cols-2 gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setMemberToDelete(null)}
                  className="py-2 bg-[#020d0a] border border-emerald-950 hover:bg-[#03110d] text-slate-400 text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "تراجع" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFamilyMembers(prev => prev.filter(m => m.id !== memberToDelete.id));
                    setMemberToDelete(null);
                  }}
                  className="py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "تأكيد الحذف" : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Screen 16: Reports & Analytics
  if (screenId === 'reports') {
    // M51 fix: all of this data was previously computed inline here on
    // every render; it now comes from the `reportsData` useMemo above,
    // which only recomputes when its real inputs change.
    const {
      curMonthYearStr,
      isMonthEffectivelyEmpty,
      w1Sum, w2Sum, w3Sum, w4Sum,
      w1Percent, w2Percent, w3Percent, w4Percent,
      sortedCategories,
      peakDescAr,
      peakDescEn,
    } = reportsData;

    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "التقارير والتحليلات" : "Reports & Spending Analytics"}</h2>
        </div>

        {/* Cycle navigator: browse past reporting cycles */}
        <div className="flex items-center justify-between gap-2 mb-4 bg-[#051613] border border-emerald-950 rounded-2xl px-3 py-2">
          <button
            type="button"
            onClick={() => setReportsCyclesAgo(prev => prev + 1)}
            aria-label={isAr ? "الدورة السابقة" : "Previous cycle"}
            className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-emerald-400 hover:bg-emerald-900/30 transition-all"
            title={isAr ? "الدورة السابقة" : "Previous cycle"}
          >
            {isAr ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
          <span className="text-[11px] font-bold text-slate-200 text-center flex-1">{curMonthYearStr}</span>
          <button
            type="button"
            onClick={() => setReportsCyclesAgo(prev => Math.max(0, prev - 1))}
            disabled={reportsCyclesAgo === 0}
            aria-label={isAr ? "الدورة التالية" : "Next cycle"}
            className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-emerald-400 hover:bg-emerald-900/30 transition-all disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            title={isAr ? "الدورة التالية" : "Next cycle"}
          >
            {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {isMonthEffectivelyEmpty ? (
          /* Honest Empty State */
          <div className="flex flex-col items-center justify-center text-center py-12 px-4 bg-[#051613] border border-emerald-950 rounded-3xl my-auto">
            <div className="w-16 h-16 rounded-full bg-emerald-950/50 flex items-center justify-center text-emerald-500 mb-4 border border-emerald-500/20">
              <Info size={28} />
            </div>
            <h3 className="text-sm font-bold text-white mb-2">
              {isAr ? "لا توجد مصاريف مسجلة هذا الشهر" : "No expenses recorded this month"}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed max-w-[260px] mb-6">
              {isAr 
                ? "ابدأ بتسجيل مصاريفك اليومية الآن وسيقوم المحرك المالي لـ SafeSpend بإنشاء تحليلات وتقارير أسبوعية حية وتفاعلية لك."
                : "Once you start logging transactions, our SafeSpend analytical engine will dynamically partition and map your weekly trends here."}
            </p>
            <button
              onClick={() => onNavigate('add_expense')}
              className="px-5 py-2.5 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl hover:bg-emerald-400 transition-all shadow-md"
            >
              {isAr ? "إضافة أول مصروف" : "Log First Expense"}
            </button>
          </div>
        ) : (
          <>
            {/* Chart panel */}
            <div className="bg-[#051613] border border-emerald-950 rounded-2xl p-4 mb-5">
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-bold text-slate-200">{isAr ? "مقارنة الصرف الأسبوعي" : "Weekly Spend Pattern"}</span>
              </div>

              {/* Dynamic CSS Visual Columns representing weekly trends */}
              <div className="flex justify-around items-end h-32 pt-2 border-b border-emerald-950/60 pb-1">
                <div className="flex flex-col items-center gap-1.5 w-1/5 h-full justify-end">
                  <div 
                    className="w-6 bg-emerald-800 rounded-t transition-all duration-500 min-h-[4px]" 
                    style={{ height: `${w1Percent}%` }}
                    title={isAr ? `الأسبوع 1: ${formatMoney(w1Sum, lang, currency)}` : `Week 1: ${formatMoney(w1Sum, lang, currency)}`}
                  ></div>
                  <span className="text-[9px] text-slate-400 font-bold">W1</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 w-1/5 h-full justify-end">
                  <div 
                    className="w-6 bg-emerald-500 rounded-t transition-all duration-500 min-h-[4px] shadow-md" 
                    style={{ height: `${w2Percent}%` }}
                    title={isAr ? `الأسبوع 2: ${formatMoney(w2Sum, lang, currency)}` : `Week 2: ${formatMoney(w2Sum, lang, currency)}`}
                  ></div>
                  <span className="text-[9px] text-slate-400 font-bold">W2</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 w-1/5 h-full justify-end">
                  <div 
                    className="w-6 bg-emerald-700 rounded-t transition-all duration-500 min-h-[4px]" 
                    style={{ height: `${w3Percent}%` }}
                    title={isAr ? `الأسبوع 3: ${formatMoney(w3Sum, lang, currency)}` : `Week 3: ${formatMoney(w3Sum, lang, currency)}`}
                  ></div>
                  <span className="text-[9px] text-slate-400 font-bold">W3</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 w-1/5 h-full justify-end">
                  <div 
                    className="w-6 bg-emerald-600 rounded-t transition-all duration-500 min-h-[4px] shadow-md" 
                    style={{ height: `${w4Percent}%` }}
                    title={isAr ? `الأسبوع 4: ${formatMoney(w4Sum, lang, currency)}` : `Week 4: ${formatMoney(w4Sum, lang, currency)}`}
                  ></div>
                  <span className="text-[9px] text-slate-400 font-bold">W4</span>
                </div>
              </div>
              
              <p className="text-[10px] text-slate-400 text-center mt-3 font-medium leading-normal">
                {isAr ? peakDescAr : peakDescEn}
              </p>
            </div>

            {/* Category Share List */}
            <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wide mb-3">{isAr ? "نسب الصرف حسب الفئات" : "Expenditures by Category"}</h3>
            
            <div className="flex flex-col gap-3">
              {sortedCategories.slice(0, showAllCategories ? sortedCategories.length : 4).map((cat, i) => {
                const hasLimit = cat.limit > 0;
                const isUnlimitable = cat.titleEn === 'Installments' || cat.titleEn === 'Commitments';
                // M14 fix: cat.amount should never legitimately go negative (it's a
                // running sum of expense transaction amounts), but corrupted/imported
                // data (see the JSON-import validation gap) could still produce one.
                // Without a floor, a negative pct here fails BOTH `pct > 100` and
                // `pct >= 80` below and falls through to the emerald "safe" color/text
                // — actively mislabeling bad data as a healthy, under-budget category.
                // Clamp to 0 so corrupted data reads as "no usage" (neutral) rather
                // than a false "safe" signal.
                const pct = hasLimit ? Math.max(0, Math.round((cat.amount / cat.limit) * 100)) : 0;
                const barColor = !hasLimit ? '#64748b' : pct > 100 ? '#f43f5e' : pct >= 80 ? '#f59e0b' : '#10b981';
                const textColor = !hasLimit ? 'text-slate-400' : pct > 100 ? 'text-rose-400' : pct >= 80 ? 'text-amber-400' : 'text-emerald-400';
                const overAmount = cat.amount - cat.limit;
                return (
                  <div key={i} className="bg-emerald-950/5 border border-emerald-950/50 rounded-xl p-3">
                    <div className="flex justify-between items-center text-xs mb-1 font-bold">
                      <span className="text-slate-200">
                        {isAr ? cat.titleAr : cat.titleEn}
                      </span>
                      <span className={`font-mono ${textColor}`}>
                        {hasLimit ? `${pct}%` : (isAr ? 'بلا حدّ' : 'No limit')}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mb-1.5 leading-relaxed">
                      {!hasLimit ? (
                        isUnlimitable ? (
                          isAr
                            ? `أنفقتَ ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} على السداد هذا الشهر.`
                            : `You spent ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} on payments this month.`
                        ) : (
                          isAr
                            ? `أنفقتَ ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} — اضبط حدّاً لمراجعة هذه الفئة.`
                            : `You spent ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} — set a limit to track this category.`
                        )
                      ) : pct > 100 ? (
                        isAr
                          ? `أنفقتَ ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} من حدّها الشهري ${showBalances ? formatMoney(cat.limit, lang, currency) : '•••'} — تجاوزتَ بـ${showBalances ? formatMoney(overAmount, lang, currency) : '•••'}.`
                          : `You spent ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} of its ${showBalances ? formatMoney(cat.limit, lang, currency) : '•••'} monthly limit — over by ${showBalances ? formatMoney(overAmount, lang, currency) : '•••'}.`
                      ) : (
                        isAr
                          ? `أنفقتَ ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} من حدّها الشهري ${showBalances ? formatMoney(cat.limit, lang, currency) : '•••'}.`
                          : `You spent ${showBalances ? formatMoney(cat.amount, lang, currency) : '•••'} of its ${showBalances ? formatMoney(cat.limit, lang, currency) : '•••'} monthly limit.`
                      )}
                    </p>
                    <div className="h-1.5 w-full bg-[#030d0a] rounded-full overflow-hidden">
                      <div 
                        className="h-full rounded-full transition-all duration-500" 
                        style={{ 
                          backgroundColor: barColor,
                          width: `${hasLimit ? Math.min(100, pct) : 0}%` 
                        }}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>

            {sortedCategories.length > 4 && (
              <button
                onClick={() => setShowAllCategories(!showAllCategories)}
                className="mt-3 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition-colors mx-auto block"
              >
                {showAllCategories 
                  ? (isAr ? "عرض أقل ▴" : "Show Less ▴")
                  : (isAr ? `عرض الكل (${sortedCategories.length}) ▾` : `Show All (${sortedCategories.length}) ▾` || `Show All ▾`)
                }
              </button>
            )}
          </>
        )}
        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Screen 17: Financial Goals Progress List
  if (screenId === 'goals') {
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "الأهداف المالية الذكية" : "Financial Goals Tracker"}</h2>
        </div>

        {/* Phase 1 — Zakat Box: estimate + one-tap creation of a savings goal to cover it.
            Opt-in only (zakatFeatureEnabled, off by default, see Settings) — never
            surfaced unprompted, so non-Muslim or uninterested users never see it. */}
        {(() => {
          if (!ZAKAT_UI_ENABLED || !zakatFeatureEnabled) return null;
          const zakat = getZakatEstimate(goals, currency);
          const hasZakatGoal = goals.some(g => g.id === 'zakat-box');
          if (!zakat.eligible && !hasZakatGoal) return null;
          return (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-[#1a1206] to-[#0a0603] border border-amber-800/50 mb-4">
              <div className="flex items-center gap-2 mb-1.5">
                <PiggyBank size={14} className="text-amber-400" />
                <span className="text-[11px] font-bold text-amber-300">{isAr ? zakat.titleAr : zakat.titleEn}</span>
              </div>
              <p className="text-[10px] text-slate-300 leading-relaxed mb-2">
                {isAr ? zakat.bodyAr : zakat.bodyEn}
              </p>
              {zakat.eligible && !hasZakatGoal && (
                <button
                  type="button"
                  onClick={() => {
                    const zakatGoal: FinancialGoal = {
                      id: 'zakat-box',
                      titleAr: 'صندوق الزكاة',
                      titleEn: 'Zakat Box',
                      target: zakat.suggestedAmount,
                      current: 0,
                      color: '#d4af37',
                    };
                    setGoals(prev => [...prev, zakatGoal]);
                  }}
                  className="w-full py-2 bg-amber-500 text-slate-950 text-[10px] font-bold rounded-xl"
                >
                  {isAr
                    ? `أنشئ صندوق ادخار للزكاة (${formatMoney(zakat.suggestedAmount, lang, currency)})`
                    : `Create Zakat savings box (${formatMoney(zakat.suggestedAmount, lang, currency)})`}
                </button>
              )}
              {/* Phase 4b — premium-gated annual Zakat report export */}
              {!PREMIUM_UI_ENABLED ? null : isPremium ? (
                <button
                  type="button"
                  onClick={handleExportZakatReport}
                  className="w-full mt-2 py-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Award size={12} />
                  {isAr ? "تصدير تقرير الزكاة السنوي (مميز)" : "Export annual Zakat report (Premium)"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('premium')}
                  className="w-full mt-2 py-2 bg-[#0a0603] border border-amber-900/50 text-amber-500/70 text-[10px] font-bold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Lock size={11} />
                  {isAr ? "تصدير تقرير الزكاة السنوي — ميزة مميزة" : "Export annual Zakat report — Premium feature"}
                </button>
              )}
            </div>
          );
        })()}

        <div className="flex flex-col gap-3.5 mb-4">
          {visibleGoals(goals).map((g) => {
            const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
            return (
              <div key={g.id} className="bg-[#051613] border border-emerald-950 rounded-2xl p-4 shadow-sm">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-100">{goalDisplayTitle(g, isAr)}</h4>
                    <span className="text-[9px] text-slate-400">
                      {isAr ? `المستهدف: ${formatMoney(g.target, lang, currency)}` : `Target cap: ${formatMoney(g.target, lang, currency)}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-emerald-400 font-mono font-bold bg-[#071f1b] border border-emerald-950 px-2 py-0.5 rounded">
                      {pct}%
                    </span>
                    <button type="button" onClick={() => handleStartEditGoal(g)} className="p-1 rounded-lg text-slate-500 hover:text-emerald-400 hover:bg-emerald-500/10 transition-all">
                      <Edit3 size={13} />
                    </button>
                    {g.current > 0 && visibleGoals(goals).length > 1 && (
                      <button type="button" onClick={() => setGoalToTransferFrom(g)} className="p-1 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-amber-500/10 transition-all" title={isAr ? "نقل الرصيد لهدف آخر" : "Transfer balance to another goal"}>
                        <ArrowRight size={13} />
                      </button>
                    )}
                    <button type="button" onClick={() => setGoalToDelete(g)} className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Progress bar track */}
                <div className="h-2 w-full bg-[#030d0a] rounded-full overflow-hidden my-1">
                  <div className="h-full rounded-full transition-all duration-500" style={{ backgroundColor: g.color, width: `${pct}%` }}></div>
                </div>

                <div className="flex flex-col items-stretch gap-1 text-[10px] mt-2.5">
                  <span className="text-slate-400">{isAr ? "المتوفر حالياً:" : "Current Balance:"} <span className="font-bold text-white font-mono">{showBalances ? formatMoney(g.current, lang, currency) : '•••'}</span></span>
                  <div className="flex gap-2 w-full mt-2">
                    <NumericInput
                      placeholder={isAr ? "المبلغ (مثال: 150)" : "Amount (e.g. 150)"}
                      value={depositAmounts[g.id] || ''}
                      onValueChange={(n) => { setDepositAmounts(prev => ({ ...prev, [g.id]: n === '' ? '' : String(n) })); setGoalWithdrawMsg(prev => ({ ...prev, [g.id]: { ok: true, text: '' } })); }}
                      className="bg-[#030d0a] border border-emerald-950/80 px-2.5 py-1.5 text-[10px] rounded-lg text-white flex-1 min-w-0 focus:outline-none focus:border-emerald-500/50 font-mono font-bold"
                    />
                    <button 
                      onClick={() => {
                        const val = parseFloat(depositAmounts[g.id] || '');
                        if (!Number.isFinite(val) || val <= 0 || val > MAX_AMOUNT) return;
                        
                        // 1. Add amount to goal's current. Never cap/truncate here — a deposit
                        // must never DECREASE the stored balance. (Previously this used
                        // Math.min(item.target, item.current + val), which silently erased
                        // already-saved money whenever target had been edited down below
                        // current — see C1 in the reviewed open-items list.) The progress
                        // bar's percentage display is separately clamped to 100% below.
                        setGoals(prev => prev.map(item => item.id === g.id ? { ...item, current: item.current + val } : item));
                        
                        // 2. Register saving transaction of type 'expense' with category 'Saving'
                        const todayStr = todayLocalISO();
                        const newTx = {
                          id: `tx-saving-${Date.now()}`,
                          titleAr: `ادخار لـ ${goalDisplayTitle(g, true)}`,
                          titleEn: `Savings for ${goalDisplayTitle(g, false)}`,
                          categoryAr: 'ادخار أهداف',
                          categoryEn: 'Saving Goals',
                          amount: val,
                          type: 'expense' as const,
                          date: todayStr,
                          icon: 'piggy-bank'
                        };
                        setTransactions(prev => [newTx, ...prev]);

                        // Clear input
                        setDepositAmounts(prev => ({ ...prev, [g.id]: '' }));
                      }}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-[10px] font-bold rounded-lg transition-all cursor-pointer"
                    >
                      {isAr ? "ادخار" : "Save"}
                    </button>

                    <button
                      type="button"
                      data-testid={`goal-withdraw-${g.id}`}
                      onClick={() => {
                        const val = parseFloat(depositAmounts[g.id] || '');
                        if (!Number.isFinite(val) || val <= 0 || val > MAX_AMOUNT) return;
                        if (val > g.current) {
                          setGoalWithdrawMsg(prev => ({ ...prev, [g.id]: { ok: false, text: isAr ? 'لا يمكن سحب أكثر من رصيد الهدف.' : "You can't withdraw more than the goal's balance." } }));
                          return;
                        }
                        // 1. Lower the goal's balance.
                        setGoals(prev => prev.map(item => item.id === g.id ? { ...item, current: item.current - val } : item));
                        // 2. The money is back in your hands: record it as other income (savings type),
                        //    linked to the goal so deleting that income gives the amount back to the goal.
                        const wTx = {
                          id: `oi-goal-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
                          titleAr: `سحب من هدف: ${goalDisplayTitle(g, true)}`,
                          titleEn: `Withdrawal from goal: ${goalDisplayTitle(g, false)}`,
                          categoryAr: 'ادخار',
                          categoryEn: 'Savings',
                          amount: val,
                          type: 'income' as const,
                          date: todayLocalISO(),
                          icon: '💰',
                          incomeSource: 'other' as const,
                          incomeType: 'savings' as const,
                          goalId: g.id,
                        };
                        setTransactions(prev => [wTx, ...prev]);
                        setDepositAmounts(prev => ({ ...prev, [g.id]: '' }));
                        setGoalWithdrawMsg(prev => ({ ...prev, [g.id]: { ok: true, text: isAr ? `سُحب ${formatMoney(val, lang, currency)} من الهدف ويظهر في رقم اليوم.` : `${formatMoney(val, lang, currency)} withdrawn from the goal; it shows in today's number.` } }));
                      }}
                      className="px-3 py-1.5 bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold rounded-lg transition-all cursor-pointer"
                    >
                      {isAr ? "سحب" : "Withdraw"}
                    </button>
                  </div>
                  {goalWithdrawMsg[g.id]?.text && (
                    <p className={`text-[10px] mt-1.5 ${goalWithdrawMsg[g.id].ok ? 'text-emerald-400' : 'text-rose-400'}`} data-testid={`goal-withdraw-msg-${g.id}`}>{goalWithdrawMsg[g.id].text}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Goal creation Form popup trigger */}
        {!showAddGoal ? (
          <button 
            onClick={() => setShowAddGoal(true)}
            className="py-3.5 w-full bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-2xl shadow-md transition-all flex items-center justify-center gap-1.5"
          >
            <Plus size={14} className="stroke-[3]" />
            <span>{isAr ? "إضافة هدف مالي جديد +" : "+ Establish New Goal"}</span>
          </button>
        ) : (
          <form onSubmit={handleAddGoal} className="p-4 bg-[#051613] border border-emerald-500/30 rounded-2xl flex flex-col gap-3">
            <div className="flex justify-between items-center pb-2 border-b border-emerald-950/50">
              <h4 className="text-xs font-bold text-white">{editingGoalId ? (isAr ? "تعديل الهدف المالي" : "Edit Financial Goal") : (isAr ? "تحديد هدف مالي جديد" : "Establish New Goal")}</h4>
              <button type="button" onClick={() => { setShowAddGoal(false); setEditingGoalId(null); setGoalTitleAr(''); setGoalTitleEn(''); setGoalTarget(5000); setGoalTargetError(null); }} className="text-[10px] text-rose-500 hover:underline">{isAr ? "إلغاء" : "Cancel"}</button>
            </div>

            <div className="flex flex-col gap-2">
              {/* M32 fix: each field has a STABLE identity (always Arabic name,
                  always English name) — the value shown and the setter called never
                  change with the UI language, so switching languages mid-entry can
                  no longer make typed text jump to the other field. Only the
                  on-screen ORDER follows the current language (current-language
                  field on top); that's a display position only, not a data binding.
                  `required` was removed since it isn't tied to a fixed field
                  anymore; the existing handleAddGoal check
                  (!goalTitleEn && !goalTitleAr) already blocks submitting with both
                  fields empty. */}
              {(() => {
                const arabicField = (
                  <input
                    key="ar"
                    type="text"
                    value={goalTitleAr}
                    onChange={e => setGoalTitleAr(e.target.value)}
                    placeholder={isAr ? "اسم الهدف بالعربية" : "Goal name (Arabic)"}
                    dir="rtl"
                    className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
                  />
                );
                const englishField = (
                  <input
                    key="en"
                    type="text"
                    value={goalTitleEn}
                    onChange={e => setGoalTitleEn(e.target.value)}
                    placeholder={isAr ? "اسم الهدف بالإنجليزية (اختياري)" : "Goal name (English, optional)"}
                    dir="ltr"
                    className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
                  />
                );
                return isAr ? <>{arabicField}{englishField}</> : <>{englishField}{arabicField}</>;
              })()}
              <div className="relative">
                <NumericInput
                  value={goalTarget || ''}
                  onValueChange={n => { setGoalTarget(n === '' ? 0 : n); if (goalTargetError) setGoalTargetError(null); }}
                  placeholder={isAr ? "المستهدف" : "Target"}
                  className="bg-[#030d0a] border border-emerald-950 px-3 py-2.5 text-xs rounded-xl text-white w-full font-mono font-bold"
                  required
                />
              </div>
              {goalTargetError && (
                <p className="text-[10px] text-rose-400 bg-rose-950/30 border border-rose-500/30 rounded-lg px-2.5 py-2 leading-relaxed">
                  {goalTargetError}
                </p>
              )}
            </div>

            <button type="submit" className="w-full py-2 bg-emerald-500 text-[#030d0a] text-xs font-bold rounded-xl">
              {editingGoalId ? (isAr ? "حفظ التعديلات" : "Save Changes") : (isAr ? "تأكيد وإنشاء الهدف" : "Create Goal")}
            </button>
          </form>
        )}

        {goalToDelete && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="w-12 h-12 rounded-full bg-rose-950/50 flex items-center justify-center text-rose-500 mx-auto border border-rose-500/20">
                <Trash2 size={22} />
              </div>
              <h3 className="text-sm font-bold text-white">{isAr ? "تأكيد حذف الهدف" : "Confirm Goal Deletion"}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {goalToDelete.current > 0
                  ? (isAr ? `سيُحذف هدف "${goalToDelete.titleAr}" ومعه المبلغ المتراكم ${formatMoney(goalToDelete.current, lang, currency)}.` : `Deleting "${goalToDelete.titleEn}" removes its saved balance of ${formatMoney(goalToDelete.current, lang, currency)}.`)
                  : (isAr ? `هل أنت متأكد من حذف هدف "${goalToDelete.titleAr}"؟` : `Delete "${goalToDelete.titleEn}"?`)}
              </p>
              <div className="grid grid-cols-2 gap-2 mt-2">
                <button type="button" onClick={() => setGoalToDelete(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">{isAr ? "تراجع" : "Cancel"}</button>
                <button type="button" onClick={() => { setGoals(prev => prev.filter(i => i.id !== goalToDelete.id)); setGoalToDelete(null); }} className="py-2 bg-rose-600 text-white text-xs font-bold rounded-xl">{isAr ? "تأكيد الحذف" : "Confirm Delete"}</button>
              </div>
            </div>
          </div>
        )}

        {/* Transfer accumulated balance to another goal */}
        {goalToTransferFrom && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="w-12 h-12 rounded-full bg-amber-950/50 flex items-center justify-center text-amber-400 mx-auto border border-amber-500/20">
                <ArrowRight size={22} />
              </div>
              <h3 className="text-sm font-bold text-white">{isAr ? "نقل الرصيد إلى هدف آخر" : "Transfer Balance to Another Goal"}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAr 
                  ? `سيُنقل ${formatMoney(goalToTransferFrom.current, lang, currency)} من "${goalToTransferFrom.titleAr}" إلى الهدف الذي تختاره:` 
                  : `${formatMoney(goalToTransferFrom.current, lang, currency)} will move from "${goalToTransferFrom.titleEn}" to the goal you select:`}
              </p>
              <div className="flex flex-col gap-2">
                {visibleGoals(goals).filter(g => g.id !== goalToTransferFrom.id).map(g => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleTransferBalance(g.id)}
                    className="py-2 px-3 bg-[#020d0a] border border-emerald-950 hover:border-amber-500/40 text-slate-200 text-xs font-bold rounded-xl text-right transition-all"
                  >
                    {goalDisplayTitle(g, isAr)}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setGoalToTransferFrom(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">{isAr ? "تراجع" : "Cancel"}</button>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Phase 2 — Screen 19: Social Bill Splitting
  if (screenId === 'splits') {
    const totalOwed = getTotalOwedToUser(billSplits);
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "قسمة الفواتير" : "Split Bills"}</h2>
        </div>

        {/* Total owed to the user across all active splits */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#051a0f] to-[#020a04] border border-emerald-800/50 mb-5 text-center">
          <span className="text-[9px] text-emerald-400 font-bold tracking-widest uppercase block mb-1">
            {isAr ? "إجمالي المستحق لك من الآخرين" : "Total Others Owe You"}
          </span>
          <div className="text-2xl font-extrabold text-white font-display">
            {showBalances ? formatMoney(totalOwed, lang, currency) : '••••'}
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {isAr ? "ادفع الفاتورة كاملة، ثم قسّمها هنا وذكّر كل شخص بحصته" : "Pay the full bill, split it here, then remind each person of their share"}
          </p>
        </div>

        {/* Add / build a new split */}
        {!showSplitForm ? (
          <button
            type="button"
            onClick={handleStartAddSplit}
            className="mb-4 py-2.5 w-full border border-dashed border-emerald-800/50 hover:border-emerald-500 hover:bg-[#061d19]/20 transition-all text-emerald-400 text-[11px] font-bold rounded-xl flex items-center justify-center gap-1"
          >
            <Plus size={13} />
            <span>{isAr ? "قسمة فاتورة جديدة +" : "+ Split a New Bill"}</span>
          </button>
        ) : (
          <form onSubmit={handleSaveSplit} className="mb-4 p-3 bg-[#051411] border border-emerald-500/20 rounded-xl flex flex-col gap-2">
            <input
              type="text"
              value={splitTitle}
              onChange={e => setSplitTitle(e.target.value)}
              placeholder={isAr ? "اسم الفاتورة (مثال: عشاء الجمعة)" : "Bill name (e.g. Friday Dinner)"}
              className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
              required
            />
            <NumericInput
              value={splitTotal}
              onValueChange={setSplitTotal}
              placeholder={isAr ? "المبلغ الإجمالي الذي دفعته" : "Total amount you paid"}
              className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white"
              required
              min={1}
            />

            <div className="flex items-center justify-between mt-1 mb-0.5">
              <span className="text-[9px] text-emerald-500/80 font-bold px-1">
                {isAr ? "شارِك الفاتورة مع:" : "Split the bill with:"}
              </span>
              {splitTotal !== '' && splitRows.length > 0 && (
                <button type="button" onClick={applyEqualSplit} className="text-[9px] font-bold text-amber-400 px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30">
                  {isAr ? "قسّم بالتساوي" : "Split Equally"}
                </button>
              )}
            </div>

            {splitRows.map((row) => (
              <div key={row.id} className="flex gap-1.5">
                <input
                  type="text"
                  value={row.name}
                  onChange={e => updateSplitRow(row.id, { name: e.target.value })}
                  placeholder={isAr ? "اسم الشخص" : "Person's name"}
                  className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white flex-1"
                />
                <NumericInput
                  value={row.amount}
                  onValueChange={n => updateSplitRow(row.id, { amount: n })}
                  placeholder={isAr ? "المبلغ" : "Amount"}
                  className="bg-[#030d0a] border border-emerald-950 px-3 py-2 text-xs rounded-xl text-white w-28"
                  min={0}
                />
                {splitRows.length > 1 && (
                  <button type="button" onClick={() => removeSplitRow(row.id)} className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={addSplitRow} className="text-[10px] font-bold text-emerald-400 py-1.5 flex items-center justify-center gap-1 border border-dashed border-emerald-900 rounded-lg">
              <Plus size={11} />
              <span>{isAr ? "أضف شخصاً آخر" : "Add another person"}</span>
            </button>

            {/* M43 fix: surfaces the shares-exceed-total error from handleSaveSplit. */}
            {splitAmountError && (
              <p className="text-[10px] text-rose-400 px-1 leading-relaxed">{splitAmountError}</p>
            )}

            <div className="grid grid-cols-2 gap-1.5 mt-1">
              <button type="submit" className="py-2 bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl">
                {isAr ? "حفظ القسمة" : "Save Split"}
              </button>
              <button type="button" onClick={() => { setShowSplitForm(false); setSplitAmountError(''); }} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                {isAr ? "إلغاء" : "Cancel"}
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-col gap-3">
          {billSplits.map((split) => {
            const settledCount = split.participants.filter(p => p.settled).length;
            const allSettled = settledCount === split.participants.length;
            return (
              <div key={split.id} className={`bg-[#051613] border rounded-2xl p-4 flex flex-col shadow-sm ${allSettled ? 'border-emerald-500/30 opacity-70' : 'border-emerald-950'}`}>
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-100">{isAr ? split.titleAr : split.titleEn}</h4>
                    <span className="text-[9px] text-slate-400">
                      {isAr ? `الإجمالي: ${formatMoney(split.totalAmount, lang, currency)}` : `Total: ${formatMoney(split.totalAmount, lang, currency)}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-mono font-bold border ${allSettled ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' : 'bg-[#071f1b] border-emerald-950 text-emerald-400'}`}>
                      {allSettled ? (isAr ? "مكتملة ✓" : "Settled ✓") : `${settledCount}/${split.participants.length} ${isAr ? "استُلمت" : "settled"}`}
                    </span>
                    <button type="button" onClick={() => setSplitToDelete(split)} className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 mt-1.5">
                  {split.participants.map((participant) => (
                    <div key={participant.id} className="flex items-center justify-between gap-2 bg-[#030d0a] border border-emerald-950/60 rounded-xl px-2.5 py-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Users size={11} className="text-slate-500 shrink-0" />
                        <span className="text-[10px] text-slate-200 truncate">{isAr ? participant.nameAr : participant.nameEn}</span>
                        <span className="text-[10px] font-mono font-bold text-amber-400 shrink-0">
                          {formatMoney(participant.amountOwed, lang, currency)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!participant.settled && (
                          <button
                            type="button"
                            onClick={() => handleShareParticipant(split, participant)}
                            className="p-1 rounded-lg text-emerald-400 hover:bg-emerald-500/10"
                            title={isAr ? "شارك تذكيراً" : "Share a reminder"}
                          >
                            {copiedParticipantId === participant.id ? <Check size={12} /> : <Share2 size={12} />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleSettled(split.id, participant.id)}
                          className={`text-[9px] font-bold px-2 py-1 rounded-lg border ${
                            participant.settled
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                          }`}
                        >
                          {participant.settled ? (isAr ? "✓ استُلم" : "✓ Received") : (isAr ? "استُلم" : "Mark Received")}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {billSplits.length === 0 && !showSplitForm && (
          <p className="text-center text-[10px] text-slate-500 mt-6">
            {isAr ? "لا توجد فواتير مقسومة بعد." : "No split bills yet."}
          </p>
        )}

        {/* Delete confirmation */}
        {splitToDelete && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setSplitToDelete(null)}>
            <div className="bg-[#051411] border border-rose-500/30 rounded-2xl p-5 max-w-xs w-full flex flex-col gap-3" onClick={e => e.stopPropagation()}>
              <h4 className="text-xs font-bold text-rose-400">{isAr ? "حذف القسمة؟" : "Delete this split?"}</h4>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                {isAr
                  ? `سيُحذف "${splitToDelete.titleAr}" ولن يعود بالإمكان تتبع من دفع ومن لم يدفع.`
                  : `"${splitToDelete.titleEn}" will be deleted — you'll lose track of who paid and who hasn't.`}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBillSplits(prev => prev.filter(s => s.id !== splitToDelete.id));
                    setSplitToDelete(null);
                  }}
                  className="py-2 bg-rose-500 text-white text-xs font-bold rounded-xl"
                >
                  {isAr ? "احذف" : "Delete"}
                </button>
                <button type="button" onClick={() => setSplitToDelete(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? "تراجع" : "Cancel"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Phase 3 — Screen 20: Open Banking (DEMO PREVIEW ONLY — see types.ts LinkedBankAccount comment)
  if (screenId === 'open_banking') {
    const total = getLinkedAccountsTotal(linkedBankAccounts);
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "ربط الحسابات البنكية" : "Bank Linking"}</h2>
        </div>

        {/* Unmissable demo-mode banner — this is the whole point: never let this read as a real bank connection */}
        <div className="p-3.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 mb-5 flex items-start gap-2.5">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <p className="text-[10px] text-amber-200 leading-relaxed">
            {isAr
              ? "وضع تجريبي بالكامل — هذي معاينة للتصميم فقط، وما تتصل بأي بنك حقيقي. الربط البنكي الفعلي يحتاج شراكة مع مزوّد بنكية مفتوحة مرخّص من ساما (مثل Lean Technologies أو Tarabut Gateway)، وهذا قرار عمل مستقل خارج نطاق البرمجة."
              : "Fully simulated — this is a design preview only and connects to no real bank. Real linking requires partnering with a SAMA-licensed Open Banking enabler (e.g. Lean Technologies or Tarabut Gateway) — a separate business decision, not a coding task."}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#051a0f] to-[#020a04] border border-emerald-800/50 mb-5 text-center">
          <span className="text-[9px] text-emerald-400 font-bold tracking-widest uppercase block mb-1">
            {isAr ? "إجمالي الحسابات التجريبية المربوطة" : "Total Demo Accounts Linked"}
          </span>
          <div className="text-2xl font-extrabold text-white font-display">
            {showBalances ? formatMoney(total, lang, currency) : '••••'}
          </div>
        </div>

        <button
          type="button"
          onClick={handleConnectDemoAccount}
          className="mb-4 py-2.5 w-full border border-dashed border-emerald-800/50 hover:border-emerald-500 hover:bg-[#061d19]/20 transition-all text-emerald-400 text-[11px] font-bold rounded-xl flex items-center justify-center gap-1"
        >
          <Plus size={13} />
          <span>{isAr ? "اربط حساباً تجريبياً +" : "+ Connect a Demo Account"}</span>
        </button>

        <div className="flex flex-col gap-3">
          {linkedBankAccounts.map((account) => (
            <div key={account.id} className="bg-[#051613] border border-emerald-950 rounded-2xl p-4 flex flex-col shadow-sm">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-100">{isAr ? account.labelAr : account.labelEn}</h4>
                  <span className="text-[9px] text-slate-400">•••• {account.last4}</span>
                </div>
                <span className="text-[8px] font-bold px-2 py-0.5 rounded-full border border-amber-500/40 text-amber-400 bg-amber-500/10">
                  {isAr ? "تجريبي" : "DEMO"}
                </span>
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-400 mt-2">
                <span className="font-bold text-slate-200">
                  {showBalances ? formatMoney(account.balance, lang, currency) : '••••'}
                </span>
                <button
                  type="button"
                  onClick={() => setAccountToUnlink(account)}
                  className="text-[9px] font-bold text-rose-400 hover:text-rose-300"
                >
                  {isAr ? "فك الربط" : "Unlink"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {linkedBankAccounts.length === 0 && (
          <p className="text-center text-[10px] text-slate-500 mt-6">
            {isAr ? "لا توجد حسابات مربوطة بعد." : "No accounts linked yet."}
          </p>
        )}

        {accountToUnlink && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setAccountToUnlink(null)}>
            <div className="bg-[#051411] border border-rose-500/30 rounded-2xl p-5 max-w-xs w-full flex flex-col gap-3" onClick={e => e.stopPropagation()}>
              <h4 className="text-xs font-bold text-rose-400">{isAr ? "فك ربط الحساب؟" : "Unlink this account?"}</h4>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLinkedBankAccounts(prev => prev.filter(a => a.id !== accountToUnlink.id));
                    setAccountToUnlink(null);
                  }}
                  className="py-2 bg-rose-500 text-white text-xs font-bold rounded-xl"
                >
                  {isAr ? "فك الربط" : "Unlink"}
                </button>
                <button type="button" onClick={() => setAccountToUnlink(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? "تراجع" : "Cancel"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  // Screen 18: Settings & Security Settings
  if (screenId === 'settings') {
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-white">{isAr ? "الإعدادات والخصوصية" : "Settings & Privacy"}</h2>
        </div>

        <div className="flex flex-col gap-3">
          {/* «الدخل» (lab) — main income + other income live on one screen */}
          <button
            type="button"
            data-testid="settings-income-row"
            onClick={() => onNavigate('income')}
            className="w-full bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex items-center justify-between gap-3 text-start shadow-md"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">{isAr ? "الدخل" : "Income"}</div>
              <div className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
                {isAr ? "الراتب ودخل آخر (ادخار، استلاف، استثمار…)" : "Salary and other income (savings, loan, investment…)"}
              </div>
            </div>
            {isAr ? <ChevronLeft size={16} className="text-slate-500 shrink-0" /> : <ChevronRight size={16} className="text-slate-500 shrink-0" />}
          </button>

          {/* Section 0: User Profile Information (Editable) */}
          <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4.5 flex flex-col items-center gap-4 text-xs shadow-md">
            <div className="relative">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center font-bold text-lg text-white border-2 border-emerald-400/30 shadow-lg shadow-emerald-500/10">
                {tempUserName ? Array.from(tempUserName).slice(0, 2).join('').toUpperCase() : <User size={28} aria-hidden="true" />}
              </div>
              {tempUserName && (
                <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-[#030d0a] p-1.5 rounded-full shadow-md border border-[#030d0a]">
                  <User size={11} className="stroke-[2.5]" />
                </div>
              )}
            </div>

            <div className="w-full flex flex-col gap-3.5">
              <div>
                <h4 className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider mb-0.5">
                  {isAr ? "معلومات الحساب" : "Account Information"}
                </h4>
                <p className="text-[10px] text-slate-400">
                  {isAr ? "تعديل الاسم لتغيير ترحيب الصفحة الرئيسية" : "Update your name to customize dashboard greeting"}
                </p>
              </div>

              {/* Name Input Field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-slate-300 font-bold flex items-center gap-1.5 text-[11px]">
                  <User size={12} className="text-emerald-500" />
                  {isAr ? "الاسم الأول / الاسم المستعار" : "Full Name / Display Name"}
                </label>
                <div className="relative flex items-center">
                  <input 
                    type="text" 
                    value={tempUserName}
                    onChange={(e) => setTempUserName(e.target.value)}
                    placeholder={isAr ? "أدخل اسمك" : "Enter your name"}
                    className="bg-[#030d0a] border border-emerald-950/80 px-3.5 py-2.5 text-xs rounded-xl text-white w-full focus:outline-none focus:border-emerald-500/50 transition-all font-medium placeholder-slate-600"
                  />
                </div>
              </div>

              {/* Email Input Field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-slate-300 font-bold flex items-center gap-1.5 text-[11px]">
                  <Mail size={12} className="text-emerald-500" />
                  {isAr ? "البريد الإلكتروني" : "Email Address"}
                </label>
                <div className="relative flex items-center">
                  <input 
                    type="email" 
                    value={tempUserEmail}
                    onChange={(e) => setTempUserEmail(e.target.value)}
                    placeholder="email@example.com"
                    className="bg-[#030d0a] border border-emerald-950/80 px-3.5 py-2.5 text-xs rounded-xl text-white w-full focus:outline-none focus:border-emerald-500/50 transition-all font-medium font-mono placeholder-slate-600"
                  />
                </div>
              </div>

              {/* Save profile changes button */}
              <button
                type="button"
                onClick={() => {
                  if (tempUserName.trim()) {
                    setUserName(tempUserName);
                    setIsNameCustomized(true);
                  }
                  setUserEmail(tempUserEmail);
                  setProfileSaveSuccess(true);
                  setTimeout(() => {
                    setProfileSaveSuccess(false);
                  }, 3000);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] font-extrabold text-xs transition-all duration-200 shadow-lg shadow-emerald-500/10 hover:scale-[1.01] active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {profileSaveSuccess ? (
                  <>
                    <CheckCircle size={14} className="stroke-[3]" />
                    <span>{isAr ? "تم حفظ معلوماتك بنجاح!" : "Saved Successfully!"}</span>
                  </>
                ) : (
                  <>
                    <Save size={14} className="stroke-[2.5]" />
                    <span>{isAr ? "حفظ وتحديث الملف الشخصي" : "Save & Update Profile"}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Section 1: Preference settings */}
          <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex flex-col gap-3.5 text-xs">
            <h4 className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">{isAr ? "تخصيص التطبيق" : "Personalization"}</h4>
            
            {/* Language toggle row */}
            <div className="flex justify-between items-center">
              <span className="text-slate-200">{isAr ? "لغة التطبيق (العربية/English)" : "App Language"}</span>
              <button 
                onClick={langToggle}
                className="py-1 px-3 bg-emerald-500 text-[#030d0a] font-bold text-[10px] rounded hover:bg-emerald-400"
              >
                {isAr ? "English" : "العربية"}
              </button>
            </div>

            {/* Balances show toggle */}
            <div className="flex justify-between items-center">
              <span className="text-slate-200">{isAr ? "إظهار المبالغ والخصوصية" : "Display Balances"}</span>
              <button 
                onClick={toggleShowBalances}
                className={`py-1 px-3 font-bold text-[10px] rounded ${showBalances ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}
              >
                {showBalances ? (isAr ? "مرئي" : "Visible") : (isAr ? "مخفي" : "Hidden")}
              </button>
            </div>

            {/* Currency selection row */}
            <div className="flex justify-between items-center">
              <span className="text-slate-200">{isAr ? "العملة" : "Currency"}</span>
              <button
                onClick={() => setShowCurrencyPicker(true)}
                className="py-1 px-3 bg-emerald-500/20 text-emerald-400 font-bold text-[10px] rounded hover:bg-emerald-500/30 cursor-pointer"
              >
                {getCurrency(currency).nameAr && isAr ? getCurrency(currency).nameAr : getCurrency(currency).nameEn}
              </button>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed -mt-1">
              {isAr
                ? "تغيير العملة يُبدّل الرمز المعروض فقط، ولا يُحوّل قيمة أرصدتك الحالية."
                : "Changing currency only swaps the displayed symbol — it does not convert your existing balances."}
            </p>
          </div>

          {/* Section 2b — Optional Tools. Off by default, discoverable here for
              whoever wants them, with a plain-language explanation so users
              unfamiliar with the term aren't left confused — never surfaced
              unprompted elsewhere in the app. */}
          {ZAKAT_UI_ENABLED && (
          <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex flex-col gap-3 text-xs">
            <h4 className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">{isAr ? "أدوات اختيارية" : "Optional Tools"}</h4>
            <div className="flex justify-between items-center">
              <div className="flex-1 pr-2">
                <span className="text-slate-200 block">{isAr ? "حاسبة الزكاة" : "Zakat Calculator"}</span>
                <p className="text-[10px] text-slate-500 leading-relaxed mt-0.5">
                  {isAr
                    ? "أداة اختيارية لتقدير زكاة المدخرات (التزام مالي ديني إسلامي، 2.5% فوق حد أدنى معيّن). فعّلها فقط إذا كانت تنطبق عليك."
                    : "An optional tool to estimate Zakat on savings (an Islamic religious giving obligation, 2.5% above a minimum threshold). Only enable it if this applies to you."}
                </p>
              </div>
              <button
                onClick={() => setZakatFeatureEnabled(!zakatFeatureEnabled)}
                className={`shrink-0 py-1 px-3 font-bold text-[10px] rounded ${zakatFeatureEnabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}
              >
                {zakatFeatureEnabled ? (isAr ? "مفعّلة" : "On") : (isAr ? "متوقفة" : "Off")}
              </button>
            </div>
          </div>
          )}

          {/* LAB2: sync card hidden while SYNC_ENABLED is false. */}
          {SYNC_ENABLED && (<>
          {/* Section 2: Optional Cloud Sync (Phase 3 — opt-in, see
              claude/safespend_sync_implementation_plan.md in the "الخبراء"
              project). Nothing here touches app data; it only manages a
              Supabase Auth session via magic-link email. A user who never
              opens this card keeps using localStorage exactly as before. */}
          <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex flex-col gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Cloud size={13} className="text-emerald-500" />
              <h4 className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                {isAr ? "المزامنة السحابية (اختياري)" : "Cloud Sync (Optional)"}
              </h4>
            </div>

            {syncSession ? (
              <>
                <p className="text-slate-300">
                  {isAr
                    ? `مسجّل دخول بالبريد: ${syncSession.user?.email ?? ''}`
                    : `Signed in as: ${syncSession.user?.email ?? ''}`}
                </p>
                {syncUploadStatus === 'checking' && (
                  <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    <Loader2 size={11} className="animate-spin" />
                    {isAr ? "جارٍ مقارنة بيانات هذا الجهاز مع السحابة..." : "Comparing this device with the cloud..."}
                  </p>
                )}
                {syncUploadStatus === 'uploading' && (
                  <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
                    <Loader2 size={11} className="animate-spin" />
                    {isAr ? "جارٍ رفع بياناتك إلى السحابة..." : "Uploading your data to the cloud..."}
                  </p>
                )}
                {syncUploadStatus === 'pulled' && (
                  <p className="flex items-center gap-1.5 text-[10px] text-emerald-400">
                    <CheckCircle size={11} />
                    {isAr ? "تم جلب بياناتك من السحابة إلى هذا الجهاز." : "Your data was pulled from the cloud onto this device."}
                  </p>
                )}

                {/* Phase 7 — a silent safety net, not a blocking question.
                    Record-level sync merges independently per record, so
                    there is no more whole-account conflict to ask about;
                    this is just the pre-merge snapshot, kept reversible. */}
                {savedBackup && (
                  <div className="flex flex-col gap-2 bg-[#030d0a] border border-emerald-950/70 rounded-xl p-3">
                    <p className="text-[10px] text-slate-300 leading-relaxed">
                      {isAr
                        ? `محفوظة لك: النسخة التي استُبدلت (${savedBackup.source === 'cloud' ? 'نسخة السحابة' : 'نسخة هذا الجهاز'}) بتاريخ ${formatSyncTime(savedBackup.savedAt)}. تحتوي ${countActivity(savedBackup.state)} سجل.`
                        : `Saved for you: the copy that was replaced (${savedBackup.source === 'cloud' ? 'the cloud copy' : "this device's copy"}) on ${formatSyncTime(savedBackup.savedAt)}. It holds ${countActivity(savedBackup.state)} records.`}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[10px] transition-all flex items-center justify-center gap-1"
                      >
                        <Save size={11} />
                        {isAr ? "تنزيلها" : "Download"}
                      </button>
                      <button
                        type="button"
                        onClick={handleRestoreBackup}
                        className="flex-1 py-2 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/50 text-emerald-300 font-bold text-[10px] transition-all"
                      >
                        {isAr ? "استعادتها" : "Restore"}
                      </button>
                      <button
                        type="button"
                        onClick={handleDiscardBackup}
                        className="py-2 px-3 rounded-lg bg-transparent hover:bg-slate-800 text-slate-500 font-bold text-[10px] transition-all"
                      >
                        {isAr ? "حذف" : "Discard"}
                      </button>
                    </div>
                  </div>
                )}
                {syncUploadStatus === 'success' && (
                  <p className="flex items-center gap-1.5 text-[10px] text-emerald-400">
                    <CheckCircle size={11} />
                    {isAr ? "تمت مزامنة بياناتك مع السحابة." : "Your data is synced to the cloud."}
                  </p>
                )}
                {syncUploadStatus === 'error' && (
                  <p className="flex items-center gap-1.5 text-[10px] text-red-400">
                    <AlertTriangle size={11} />
                    {isAr ? "تعذّرت مزامنة بياناتك — سيُعاد المحاولة تلقائياً." : "Couldn't sync your data — it will retry automatically."}
                  </p>
                )}
                <p className="text-[10px] text-slate-500">
                  {isAr
                    ? "بياناتك تُرفع تلقائياً للسحابة كلما حدّثت شيئاً. وعند تسجيل الدخول من جهاز جديد تُجلب بياناتك إليه — ولو كان فيه بيانات مسجّلة مسبقاً نسألك أي نسخة تبقى قبل أي تغيير."
                    : "Your data uploads to the cloud automatically as you make changes. Signing in on a new device brings your data to it — and if that device already has recorded data, we ask which copy to keep before changing anything."}
                </p>
                <button
                  type="button"
                  onClick={handleSyncSignOut}
                  className="flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs transition-all"
                >
                  <LogOut size={13} />
                  <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
                </button>
              </>
            ) : (
              <>
                <p className="text-slate-400">
                  {isAr
                    ? "فعّل المزامنة عشان توصل بياناتك من أكثر من جهاز لاحقاً. بياناتك تبقى محفوظة على جهازك كما هي دائماً — هذا خيار إضافي فقط، وتقدر توقفه بأي وقت."
                    : "Enable sync so your data can reach more than one device later. Your data always stays saved on this device too — this is an extra opt-in option you can turn off anytime."}
                </p>

                <div className="flex flex-col gap-1.5">
                  <label className="text-slate-300 font-bold flex items-center gap-1.5 text-[11px]">
                    <Mail size={12} className="text-emerald-500" />
                    {isAr ? "البريد الإلكتروني" : "Email Address"}
                  </label>
                  <input
                    type="email"
                    value={syncEmail}
                    onChange={(e) => {
                      setSyncEmail(e.target.value);
                      if (syncStatus === 'error') setSyncStatus('idle');
                    }}
                    placeholder="email@example.com"
                    disabled={syncStatus === 'sending' || syncStatus === 'sent' || syncStatus === 'verifying'}
                    className="bg-[#030d0a] border border-emerald-950/80 px-3.5 py-2.5 text-xs rounded-xl text-white w-full focus:outline-none focus:border-emerald-500/50 transition-all font-medium font-mono placeholder-slate-600 disabled:opacity-50"
                  />
                </div>

                {syncErrorMsg && (
                  <div className="flex items-start gap-1.5 text-red-400 text-[10px]">
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                    <span>{syncErrorMsg}</span>
                  </div>
                )}

                {(syncStatus === 'sent' || syncStatus === 'verifying') ? (
                  <>
                    <div className="flex items-start gap-1.5 text-emerald-400 text-[10px] bg-emerald-950/40 rounded-xl p-2.5">
                      <CheckCircle size={13} className="shrink-0 mt-0.5" />
                      <span>
                        {isAr
                          ? "أرسلنا لك رمزاً من 6 أرقام على بريدك. افتح الرسالة واكتب الرمز هنا."
                          : "We sent a 6-digit code to your email. Open the message and type the code here."}
                      </span>
                    </div>

                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={syncCode}
                      onChange={(e) => {
                        setSyncCode(toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 10));
                        if (syncErrorMsg) setSyncErrorMsg('');
                      }}
                      placeholder="000000"
                      maxLength={10}
                      disabled={syncStatus === 'verifying'}
                      className="bg-[#030d0a] border border-emerald-950/80 px-3.5 py-2.5 text-lg rounded-xl text-white w-full text-center focus:outline-none focus:border-emerald-500/50 transition-all font-bold font-mono tracking-[0.5em] placeholder-slate-700 disabled:opacity-50"
                    />

                    <button
                      type="button"
                      onClick={handleVerifyCode}
                      disabled={syncStatus === 'verifying' || syncCode.length < 6}
                      className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#030d0a] font-extrabold text-xs transition-all duration-200 shadow-lg shadow-emerald-500/10 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {syncStatus === 'verifying' ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>{isAr ? "جاري التحقق..." : "Verifying..."}</span>
                        </>
                      ) : (
                        <>
                          <Check size={14} className="stroke-[2.5]" />
                          <span>{isAr ? "تأكيد الرمز" : "Confirm Code"}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleSyncCancelCode}
                      disabled={syncStatus === 'verifying'}
                      className="w-full py-2 rounded-xl bg-transparent text-slate-400 hover:text-slate-200 font-bold text-[10px] transition-all disabled:opacity-40"
                    >
                      {isAr ? "تغيير البريد أو إرسال رمز جديد" : "Change email or send a new code"}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleSendMagicLink}
                    disabled={syncStatus === 'sending'}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#030d0a] font-extrabold text-xs transition-all duration-200 shadow-lg shadow-emerald-500/10 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {syncStatus === 'sending' ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>{isAr ? "جاري الإرسال..." : "Sending..."}</span>
                      </>
                    ) : (
                      <>
                        <Cloud size={14} className="stroke-[2.5]" />
                        <span>{isAr ? "تفعيل المزامنة السحابية" : "Enable Cloud Sync"}</span>
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
          </>)}

          {/* Section 3: SafeSpend Support */}
          <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex flex-col gap-2.5 text-xs">
            <h4 className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">{isAr ? "الدعم والمساعدة" : "Help & Documentation"}</h4>
            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              className="flex items-center gap-2 text-slate-300 py-1 w-full text-right hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <HelpCircle size={14} className="text-emerald-500" />
              <span>{isAr ? "مركز الدعم والمساعدة" : "SafeSpend Help Center"}</span>
            </button>
            {/* Replay entry point for the Coach Marks Dashboard tour — the
                tour only auto-shows once (localStorage flag in App.tsx), so
                this is the only way to see it again afterwards. Navigates
                back to the Dashboard since every tour step anchors to a
                Dashboard-only element. */}
            <button
              type="button"
              onClick={onReplayTour}
              className="flex items-center gap-2 text-slate-300 py-1 w-full text-right hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <Sparkles size={14} className="text-emerald-500" />
              <span>{isAr ? "إعادة تشغيل الجولة التعريفية" : "Replay the interactive tour"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="flex items-center gap-2 text-slate-300 py-1 w-full text-right hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <Shield size={14} className="text-emerald-500" />
              <span>{isAr ? "سياسة الخصوصية والشروط" : "Terms & Privacy Agreement"}</span>
            </button>
          </div>

          {/* M52 fix: real Help Center modal (previously this row did nothing at all) */}
          {showHelpModal && (
            <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
              <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm max-h-[80vh] overflow-y-auto flex flex-col gap-4 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <HelpCircle size={16} className="text-emerald-500" />
                  {isAr ? "مركز الدعم والمساعدة" : "SafeSpend Help Center"}
                </h3>
                <div className="text-[11px] text-slate-300 leading-relaxed flex flex-col gap-3">
                  {/* PRELAUNCH-REVIEW: this whole Help modal describes the
                      app's overall demo/no-support-team state and will NOT
                      auto-update. Before any real/public launch, search the
                      codebase for "PRELAUNCH-REVIEW" and update every match —
                      see the safespend_prelaunch_text_checklist doc. */}
                  {isAr ? (
                    <>
                      <p><strong className="text-emerald-400">عن هذا التطبيق:</strong> SafeSpend نسخة محاكاة تجريبية (Simulator) لإدارة المصروفات الشخصية، تعمل بالكامل على جهازك بلا خادم أو حساب أو اتصال إنترنت مطلوب لعملها.</p>
                      <p><strong className="text-emerald-400">لا يوجد فريق دعم رسمي حالياً:</strong> بما أن هذا وضع تجريبي محلي بالكامل، لا يوجد فريق دعم بشري يستقبل تذاكر دعم في هذه النسخة — لكن أي ملاحظة أو خطأ تلقاه، تواصل معي عبر زر "ملاحظات" الأخضر الموجود بأعلى كل شاشة في التطبيق.</p>
                      <p><strong className="text-emerald-400">أين بياناتي؟ هل هي آمنة؟</strong> راجع "سياسة الخصوصية والشروط" أعلاه — كل بياناتك محفوظة محلياً فقط على جهازك.</p>
                      <p><strong className="text-emerald-400">كيف أحتفظ بنسخة من بياناتي أو أنقلها لجهاز آخر؟</strong> استخدم "حفظ نسخة احتياطية" في قسم "صيانة البيانات والنسخ الاحتياطي" أدناه، ثم "استعادة نسخة احتياطية" على الجهاز الآخر.{SYNC_ENABLED && " أو فعّل \"المزامنة السحابية\" ليتم ذلك تلقائياً (اشرح أدناه)."}</p>
                      {SYNC_ENABLED && (<>
                      <p><strong className="text-emerald-400">كيف تعمل المزامنة السحابية بالضبط؟</strong> هي ميزة اختيارية ومتوقفة افتراضياً. جهازك يبقى دائماً المرجع الأساسي: كل شيء يُحفظ محلياً أولاً وفوراً، ثم تُرفع نسخة للسحابة بالخلفية. ولو انقطع الإنترنت يستمر التطبيق طبيعياً ويُكمل الرفع تلقائياً عند عودة الاتصال.</p>
                      <p><strong className="text-emerald-400">ماذا يحدث عند تسجيل الدخول من جهاز ثانٍ؟</strong> يقارن التطبيق أولاً قبل أن يكتب أي شيء. إن كان الجهاز الجديد بلا بيانات مسجّلة، تُجلب بياناتك من السحابة إليه مباشرة. وإن كان الجهازان يحتويان بيانات فعلية، <strong>يتوقف التطبيق ويسألك أي نسخة تبقى</strong> ويعرض عدد السجلات بكل نسخة ووقت آخر تحديث — لا دمج تلقائي ولا اختيار نيابة عنك.</p>
                      <p><strong className="text-emerald-400">هل أخسر النسخة الأخرى إذا اخترت؟</strong> لا. قبل أي استبدال يحفظ التطبيق <strong>نسخة كاملة من النسخة المستبدَلة</strong> تلقائياً على جهازك، وتظهر لك ببطاقة المزامنة مع خيارات: تنزيلها كملف، أو استعادتها بالكامل، أو حذفها. أي قرار تتخذه يبقى قابلاً للتراجع.</p>
                      <p><strong className="text-emerald-400">تنبيه مهم عند استخدام جهازين:</strong> المزامنة حالياً تنقل حالة التطبيق كاملة، لا كل عملية على حدة. فلو أضفت عملية على جهاز وأضفت أخرى على جهاز ثانٍ دون أن يتزامنا بينهما، ستُطلب منك المفاضلة بين النسختين بدل أن تُدمجا. الأسلم أن تفتح التطبيق على جهاز واحد في كل مرة حتى تكتمل المزامنة.</p>
                      </>)}
                      <p><strong className="text-emerald-400">كيف أبدأ من جديد؟</strong> استخدم زر "حذف كل البيانات والبدء من جديد" (باللون الأحمر) في قسم "صيانة البيانات والنسخ الاحتياطي" أدناه — يحذف كل بياناتك المحلية نهائياً ويعيدك لشاشة البداية.</p>
                      <p className="text-slate-500 text-[10px]">آخر تحديث: سبتمبر 2026.</p>
                    </>
                  ) : (
                    <>
                      <p><strong className="text-emerald-400">About this app:</strong> SafeSpend is a demo simulator for personal expense management, running entirely on your device with no server, account, or internet connection required.</p>
                      <p><strong className="text-emerald-400">No official support team yet:</strong> Since this is a fully local demo, there's no human support team receiving tickets in this build — but for any feedback or bug, use the green "Feedback" button at the top of every screen in the app.</p>
                      <p><strong className="text-emerald-400">Where is my data? Is it safe?</strong> See "Terms & Privacy Agreement" above — all your data is stored locally on your device only.</p>
                      <p><strong className="text-emerald-400">How do I back up my data or move it to another device?</strong> Use "Save Backup" in the "Data Maintenance & Backup" section below, then "Restore Backup" on the other device.{SYNC_ENABLED && " Or turn on \"Cloud Sync\" to have it happen automatically (explained below)."}</p>
                      {SYNC_ENABLED && (<>
                      <p><strong className="text-emerald-400">How does Cloud Sync actually work?</strong> It's optional and off by default. Your device always stays the primary copy: everything saves locally first and instantly, then a copy is uploaded in the background. If you lose connectivity the app keeps working normally and finishes the upload automatically once you're back online.</p>
                      <p><strong className="text-emerald-400">What happens when I sign in on a second device?</strong> The app compares before writing anything. If the new device has no recorded data, your cloud data is pulled onto it. If both the device and the cloud hold real data, <strong>the app stops and asks you which copy to keep</strong>, showing the record count on each side and when the cloud copy was last updated — no automatic merging, and no choosing on your behalf.</p>
                      <p><strong className="text-emerald-400">Do I lose the other copy once I choose?</strong> No. Before anything is replaced, the app automatically saves <strong>a full snapshot of the replaced copy</strong> on your device. It appears in the sync card with options to download it as a file, restore it completely, or discard it. Any choice you make stays reversible.</p>
                      <p><strong className="text-emerald-400">Important note when using two devices:</strong> Sync currently moves the app's whole state, not each individual entry. So if you add an entry on one device and another entry on a second device without letting them sync in between, you'll be asked to choose between the two copies rather than having them merged. It's safest to use one device at a time until syncing completes.</p>
                      </>)}
                      <p><strong className="text-emerald-400">How do I start fresh?</strong> Use the "Delete All Data & Start Fresh" button (in red) in the "Data Maintenance & Backup" section below — it permanently deletes all your local data and returns you to the start screen.</p>
                      <p className="text-slate-500 text-[10px]">Last updated: September 2026.</p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowHelpModal(false)}
                  className="mt-1 py-2.5 w-full bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "إغلاق" : "Close"}
                </button>
              </div>
            </div>
          )}

          {/* C13: real Privacy & Terms modal (previously this row did nothing at all) */}
          {showPrivacyModal && (
            <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
              <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm max-h-[80vh] overflow-y-auto flex flex-col gap-4 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Shield size={16} className="text-emerald-500" />
                  {isAr ? "سياسة الخصوصية والشروط" : "Privacy Policy & Terms"}
                </h3>
                <div className="text-[11px] text-slate-300 leading-relaxed flex flex-col gap-3">
                  {/* PRELAUNCH-REVIEW: "simulator / no server" phrasing below
                      describes the app's overall state and will NOT
                      auto-update. Before any real/public launch, search the
                      codebase for "PRELAUNCH-REVIEW" and update every match —
                      see the safespend_prelaunch_text_checklist doc. */}
                  {isAr ? (
                    <>
                      <p><strong className="text-emerald-400">أين تُحفظ بياناتك:</strong> جميع بياناتك (المعاملات، الميزانيات، الأهداف، الأقساط) تُخزَّن محلياً على جهازك (localStorage) بشكل افتراضي، ولا تُرسَل لأي خادم خارجي. التطبيق لا يتطلب حساباً ولا اتصالاً بالإنترنت ليعمل.</p>
                      {SYNC_ENABLED && (<>
                      <p><strong className="text-emerald-400">إذا فعّلت "المزامنة السحابية" (اختيارية ومتوقفة افتراضياً):</strong> عندها فقط تُرفع نسخة من بيانات التطبيق إلى قاعدة بيانات مستضافة لدى Supabase، مرتبطة بحسابك عبر بريدك الإلكتروني. الوصول محمي بسياسات أمان على مستوى الصف (RLS) تجعل صفك قابلاً للقراءة والكتابة من حسابك أنت فقط. تبقى نسختك المحلية كما هي دائماً، وتستطيع إيقاف المزامنة بتسجيل الخروج في أي وقت.</p>
                      </>)}
                      <p><strong className="text-emerald-400">المشاركة مع أطراف ثالثة:</strong> لا تُشارك بياناتك مع أي طرف ثالث ولا تُستخدم لأي غرض تسويقي إطلاقاً.{SYNC_ENABLED && " وإن فعّلت المزامنة، فالطرف الوحيد الذي تمر عبره بياناتك هو مزوّد الاستضافة (Supabase) بصفته معالِجاً تقنياً للتخزين فقط."}</p>
                      <p><strong className="text-emerald-400">حذف بياناتك:</strong> يمكنك حذف كل بياناتك بالكامل في أي وقت عبر زر "حذف كل البيانات والبدء من جديد" في قسم "صيانة البيانات والنسخ الاحتياطي" أدناه.</p>
                      <p><strong className="text-emerald-400">حقوقك بموجب نظام حماية البيانات الشخصية السعودي (PDPL):</strong> لديك الحق الكامل بالوصول لبياناتك (عبر "حفظ نسخة احتياطية")، وتصحيحها، وحذفها — وبما أن التخزين محلي بالكامل، هذه الحقوق متاحة لك مباشرة وفورياً بلا حاجة لطلب من أي جهة.</p>
                      <p className="text-slate-500 text-[10px]">آخر تحديث: سبتمبر 2026.</p>
                    </>
                  ) : (
                    <>
                      <p><strong className="text-emerald-400">Where your data lives:</strong> By default, all your data (transactions, budgets, goals, installments) is stored locally on your device (localStorage) and is not sent to any external server. The app needs no account and no internet connection to function.</p>
                      {SYNC_ENABLED && (<>
                      <p><strong className="text-emerald-400">If you enable "Cloud Sync" (optional, off by default):</strong> only then is a copy of your app data uploaded to a database hosted by Supabase, tied to your account via your email address. Access is protected by Row Level Security policies that make your row readable and writable by your account alone. Your local copy always remains, and you can stop syncing by signing out at any time.</p>
                      </>)}
                      <p><strong className="text-emerald-400">Third-party sharing:</strong> Your data is never shared with any third party and is never used for marketing.{SYNC_ENABLED && " If you enable sync, the only party your data passes through is the hosting provider (Supabase), acting purely as a technical storage processor."}</p>
                      <p><strong className="text-emerald-400">Deleting your data:</strong> You can delete all your data at any time via the "Delete All Data & Start Fresh" button in the "Data Maintenance & Backup" section below.</p>
                      <p><strong className="text-emerald-400">Your rights under Saudi PDPL:</strong> You have full rights to access your data (via "Save Backup"), correct it, and delete it — and since storage is fully local, these rights are immediately available to you without needing to request anything from anyone.</p>
                      <p className="text-slate-500 text-[10px]">Last updated: September 2026.</p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  className="mt-1 py-2.5 w-full bg-emerald-500 hover:bg-emerald-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                >
                  {isAr ? "إغلاق" : "Close"}
                </button>
              </div>
            </div>
          )}

          {/* Section 4: Data Maintenance (Export / Import / Reset) */}
          <div className="bg-[#051613] rounded-2xl border border-rose-950/40 p-4 flex flex-col gap-3 text-xs">
            <h4 className="text-[10px] text-rose-500 font-bold uppercase tracking-wider">{isAr ? "صيانة البيانات والنسخ الاحتياطي" : "Data Maintenance & Backup"}</h4>
            {(() => {
              void backupTick;
              const d = daysSinceBackup();
              const undo = loadUndoCopy();
              return (
                <>
                  <p data-testid="backup-last" className={`text-[11px] font-bold ${d === null || d >= 7 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {d === null
                      ? (isAr ? 'لم تأخذ نسخة احتياطية بعد' : 'No backup yet')
                      : d === 0
                        ? (isAr ? 'آخر نسخة احتياطية: اليوم' : 'Last backup: today')
                        : (isAr ? `آخر نسخة احتياطية: قبل ${d} ${d === 1 ? 'يوم' : 'أيام'}` : `Last backup: ${d} day${d === 1 ? '' : 's'} ago`)}
                  </p>
                  {undo && (
                    <button
                      type="button"
                      data-testid="undo-import"
                      onClick={() => { onImportState(undo.state, { resetFrozen: true }); clearUndoCopy(); setBackupTick(t => t + 1); }}
                      className="py-2 px-3 bg-[#030d0a] border border-amber-500/40 text-amber-300 font-bold rounded-xl text-center hover:bg-amber-950/20"
                    >
                      <span>{isAr ? 'التراجع عن آخر استعادة' : 'Undo last restore'}</span>
                      <span data-testid="undo-import-when" className="block text-[10px] font-normal opacity-70 mt-0.5">
                        {(() => {
                          const at = new Date(undo.at);
                          const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
                          const sameDay = at.toDateString() === new Date().toDateString();
                          return sameDay ? (isAr ? `اليوم ${hm}` : `today ${hm}`) : (isAr ? `أمس ${hm}` : `yesterday ${hm}`);
                        })()}
                      </span>
                    </button>
                  )}
                </>
              );
            })()}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowExportWarning(true)}
                className="py-2.5 px-3 bg-[#030d0a] border border-emerald-950 text-emerald-400 font-bold rounded-xl flex items-center justify-center gap-1.5 hover:bg-emerald-950/30 cursor-pointer"
              >
                <Save size={13} />
                <span>{isAr ? "حفظ نسخة احتياطية" : "Save Backup"}</span>
              </button>

              {/* M53 fix: privacy/security warning shown before the unencrypted
                  JSON backup actually downloads (previously exportData() ran
                  immediately on click, with no warning at all). */}
              {showExportWarning && (
                <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
                  <div className="bg-[#03110d] rounded-3xl border border-rose-950/60 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <AlertTriangle size={16} className="text-rose-400" />
                      {isAr ? "قبل حفظ نسخة من بياناتك" : "Before you save a backup"}
                    </h3>
                    <div className="text-[11px] text-slate-300 leading-relaxed flex flex-col gap-2.5">
                      {isAr ? (
                        <>
                          <p>سيتم تنزيل ملف JSON يحتوي على <strong className="text-rose-300">كل بياناتك المالية</strong> (المعاملات، الأرصدة، الأهداف، الأقساط) على شكل نص عادي <strong className="text-rose-300">غير مشفّر</strong> — أي برنامج أو شخص يفتح هذا الملف يمكنه قراءته مباشرة.</p>
                          <p>احتفظ به في مكان آمن فقط، ولا تشاركه أو ترفعه لأي مكان لا تثق به (بريد إلكتروني عام، مجلد سحابي مشترك، إلخ).</p>
                        </>
                      ) : (
                        <>
                          <p>This downloads a JSON file containing <strong className="text-rose-300">all your financial data</strong> (transactions, balances, goals, installments) as <strong className="text-rose-300">plain, unencrypted</strong> text — anyone who opens this file can read it directly.</p>
                          <p>Keep it somewhere safe, and don't share it or upload it anywhere you don't trust (a public email, a shared cloud folder, etc).</p>
                        </>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => setShowExportWarning(false)}
                        className="py-2.5 bg-[#030d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl hover:bg-emerald-950/30 transition-all"
                      >
                        {isAr ? "إلغاء" : "Cancel"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowExportWarning(false); exportData(); }}
                        className="py-2.5 bg-rose-500 hover:bg-rose-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                      >
                        {isAr ? "نسخة احتياطية الآن" : "Save backup now"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {pendingImport && (
                <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
                  <div className="bg-[#03110d] rounded-3xl border border-amber-500/30 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <AlertTriangle size={16} className="text-amber-400" />
                      {isAr ? 'استعادة النسخة الاحتياطية؟' : 'Restore this backup?'}
                    </h3>
                    <div className="text-[11px] text-slate-300 leading-relaxed flex flex-col gap-2" data-testid="import-summary">
                      <p>{isAr ? 'سيحلّ محتوى هذا الملف مكان بياناتك الحالية على هذا الجهاز:' : 'This file will replace your current data on this device:'}</p>
                      <ul className="list-disc ps-5">
                        {pendingImport._backup?.exportedAt && <li>{isAr ? 'تاريخ النسخة: ' : 'Backup date: '}{String(pendingImport._backup.exportedAt).slice(0, 10)}</li>}
                        <li>{isAr ? 'الراتب: ' : 'Salary: '}{Number(pendingImport.userSalary ?? 0).toLocaleString('en-US')}</li>
                        <li>{isAr ? 'عدد العمليات: ' : 'Transactions: '}{Array.isArray(pendingImport.transactions) ? pendingImport.transactions.length : 0}</li>
                        <li>{isAr ? 'عدد الالتزامات: ' : 'Commitments: '}{Array.isArray(pendingImport.commitments) ? pendingImport.commitments.length : 0}</li>
                      </ul>
                      {Array.isArray(pendingImport.transactions) && pendingImport.transactions.length === 0 && transactions.length > 0 && (
                        <p data-testid="import-empty-warning" className="text-rose-300 font-bold">
                          {isAr ? `تحذير: هذا الملف بلا أي عملية، وسيمسح عملياتك الحالية (${transactions.length}).` : `Warning: this file has no transactions and will erase your current ones (${transactions.length}).`}
                        </p>
                      )}
                      <p>{isAr ? 'نحتفظ بنسخة من بياناتك الحالية، ويمكنك التراجع بعد الاستعادة.' : 'We keep a copy of your current data, so you can undo after restoring.'}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      <button type="button" data-testid="import-cancel" onClick={() => setPendingImport(null)}
                        className="py-2.5 bg-[#030d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl hover:bg-emerald-950/30 transition-all">
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                      <button type="button" data-testid="import-confirm"
                        onClick={() => {
                          try { const cur = localStorage.getItem(KEY_APP_STATE); if (cur) saveUndoCopy(cur); } catch { /* ignore */ }
                          const toImport = pendingImport;
                          setPendingImport(null);
                          setBackupTick(t => t + 1);
                          onImportState(toImport, { resetFrozen: true });
                        }}
                        className="py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-all">
                        {isAr ? 'نعم، استعد البيانات' : 'Yes, restore'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <label 
                className="py-2.5 px-3 bg-[#030d0a] border border-emerald-950 text-emerald-400 font-bold rounded-xl flex items-center justify-center gap-1.5 hover:bg-emerald-950/30 cursor-pointer text-center"
              >
                <Save size={13} className="rotate-180" />
                <span>{isAr ? "استعادة نسخة احتياطية" : "Restore Backup"}</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => { importData(e); e.target.value = ''; }}
                  className="hidden"
                />
              </label>
            </div>

            {/* Bug fix (#7): real "delete all data / start fresh" button.
                Previously the only way to reach a clean state was manually
                clearing browser site-data outside the app (see the FAQ text
                below, now updated). Gated behind a confirmation dialog since
                it's destructive and cannot be undone. */}
            <button
              type="button"
              onClick={() => setShowFactoryResetConfirm(true)}
              className="w-full py-2.5 px-3 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-950/50 text-rose-400 font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Trash2 size={13} />
              <span>{isAr ? "حذف كل البيانات والبدء من جديد" : "Delete All Data & Start Fresh"}</span>
            </button>

            {showFactoryResetConfirm && (
              <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
                <div className="bg-[#03110d] rounded-3xl border border-rose-950/60 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl" dir={isAr ? 'rtl' : 'ltr'}>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <AlertTriangle size={16} className="text-rose-400" />
                    {isAr ? "حذف كل البيانات؟" : "Delete all data?"}
                  </h3>
                  <div className="text-[11px] text-slate-300 leading-relaxed flex flex-col gap-2.5">
                    {isAr ? (
                      <>
                        <p>سيتم حذف <strong className="text-rose-300">كل بياناتك</strong> نهائياً من هذا الجهاز — المعاملات، الفئات، الالتزامات، الأقساط، الأهداف، الراتب، وكل الإعدادات — والعودة لشاشة البداية كأنك تفتح التطبيق لأول مرة.</p>
                        <p>هذا الإجراء <strong className="text-rose-300">لا يمكن التراجع عنه</strong>. إن أردت الاحتفاظ بنسخة، اضغط "حفظ نسخة احتياطية" أولاً قبل المتابعة.</p>
                        <p>وتُحذف أيضاً أي نسخ احتياطية مؤقتة محفوظة داخل التطبيق على هذا الجهاز (مثل نسخة «التراجع عن الاستعادة»). أما النسخ التي حفظتها بنفسك فلا تُمس.</p>
                      </>
                    ) : (
                      <>
                        <p>This permanently deletes <strong className="text-rose-300">all your data</strong> on this device — transactions, categories, commitments, installments, goals, salary, and every setting — and returns you to the start screen as if opening the app for the first time.</p>
                        <p>This action <strong className="text-rose-300">cannot be undone</strong>. If you want to keep a copy, tap "Save Backup" first before continuing.</p>
                        <p>Any temporary backup copies kept inside the app on this device (such as the "undo restore" copy) are deleted too. Backups you saved yourself are not touched.</p>
                      </>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => setShowFactoryResetConfirm(false)}
                      className="py-2.5 bg-[#030d0a] border border-emerald-950 text-slate-300 text-xs font-bold rounded-xl hover:bg-emerald-950/30 transition-all"
                    >
                      {isAr ? "إلغاء" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowFactoryResetConfirm(false); onFactoryReset(); }}
                      className="py-2.5 bg-rose-500 hover:bg-rose-400 text-[#030d0a] text-xs font-bold rounded-xl transition-all"
                    >
                      {isAr ? "نعم، احذف كل شيء" : "Yes, delete everything"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="h-24 shrink-0" />

        {showCurrencyPicker && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-5 w-full max-w-sm flex flex-col gap-3 shadow-2xl animate-fade-in" dir={isAr ? 'rtl' : 'ltr'} style={{ maxHeight: '480px' }}>
              <div className="flex justify-between items-center flex-shrink-0">
                <h3 className="text-sm font-bold text-white">{isAr ? "اختر عملتك" : "Select currency"}</h3>
                <button onClick={() => { setShowCurrencyPicker(false); setCurrencySearch(''); }} className="text-slate-400 hover:text-white text-lg leading-none">✕</button>
              </div>
              <input
                type="text"
                value={currencySearch}
                onChange={(e) => setCurrencySearch(e.target.value)}
                placeholder={isAr ? "ابحث عن عملة..." : "Search currency..."}
                className="w-full bg-[#020d0a] border border-emerald-950 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50 flex-shrink-0"
              />
              <div className="flex flex-col gap-1 pr-1" style={{ overflowY: 'scroll', maxHeight: '320px' }}>
                {CURRENCIES
                  .filter(c => {
                    const q = currencySearch.trim().toLowerCase();
                    if (!q) return true;
                    return c.nameAr.includes(q) || c.nameEn.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
                  })
                  .map(c => (
                    <button
                      key={c.code}
                      onClick={() => { setCurrency(c.code); setShowCurrencyPicker(false); setCurrencySearch(''); }}
                      className={`text-right flex justify-between items-center px-3 py-2.5 rounded-xl text-xs transition-all flex-shrink-0 ${currency === c.code ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-200 hover:bg-emerald-950/40 border border-transparent'}`}
                    >
                      <span>{isAr ? c.nameAr : c.nameEn}</span>
                      <span className="text-slate-500 font-mono text-[10px]">{c.code}</span>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}

        {importError && (
          <div className="fixed inset-0 bg-[#020b09]/90 z-50 flex items-center justify-center p-4">
            <div className="bg-[#03110d] rounded-3xl border border-emerald-950/85 p-6 w-full max-w-sm flex flex-col gap-4 shadow-2xl animate-fade-in text-center" dir={isAr ? 'rtl' : 'ltr'}>
              <div className="w-12 h-12 rounded-full bg-rose-950/50 flex items-center justify-center text-rose-500 mx-auto border border-rose-500/20">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-sm font-bold text-white">
                {isAr ? (importErrorIsSave ? "تعذّر حفظ النسخة الاحتياطية" : "تعذّرت استعادة البيانات") : (importErrorIsSave ? "Could not save the backup" : "Restore failed")}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {importError}
              </p>
              <button
                type="button"
                onClick={() => { setImportError(null); setImportErrorIsSave(false); }}
                className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-all mt-2"
              >
                {isAr ? "حسناً" : "OK"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Screen 19: SafeSpend Premium Crown/VIP screen
  if (screenId === 'premium' && PREMIUM_UI_ENABLED) {
    return (
      <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-6 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => onNavigate('dashboard')} type="button" aria-label={isAr ? "رجوع" : "Back"} className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center">
            {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <h2 className="text-base font-bold text-amber-500">{isAr ? "الاشتراك المميز" : "SafeSpend Premium"}</h2>
          {isPremium && (
            <span className="mr-auto text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              {isAr ? "نشط (تجريبي)" : "Active (Demo)"}
            </span>
          )}
        </div>

        {/* Big crown logo */}
        <div className="text-center mb-6">
          <div className="relative w-20 h-20 mx-auto bg-amber-500/10 rounded-full flex items-center justify-center border-2 border-amber-500/40 glow-amber animate-pulse-subtle">
            <Award size={40} className="text-amber-500" />
            <span className="absolute -top-1 -right-1 bg-amber-500 text-[8px] font-bold text-[#030d0a] px-1.5 py-0.5 rounded-full uppercase">VIP</span>
          </div>

          <h3 className="text-lg font-extrabold text-white mt-4 tracking-tight">SafeSpend Premium</h3>
          <p className="text-xs text-amber-400 mt-1">{isAr ? "حماية أعمق من فخ الأقساط، بأدوات ذكية" : "Deeper protection from the installment trap"}</p>
        </div>

        {/* Demo-mode notice — no real payment processor is connected yet */}
        <div className="mb-5 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-[10px] text-amber-300/90 leading-relaxed flex items-start gap-2">
          <AlertTriangle size={13} className="text-amber-500 shrink-0 mt-0.5" />
          <span>
            {isAr
              ? "وضع تجريبي بالكامل — هذا التصميم فقط، ولا يتصل بأي معالج دفع حقيقي بعد. الاشتراك هنا لا يخصم أي مبلغ فعلي، وهذا قرار عمل مستقبلي منفصل."
              : "Fully demo mode — this is the design only, with no real payment processor connected yet. Subscribing here never charges real money; connecting one is a separate future business step."}
          </span>
        </div>

        {/* Feature grid list */}
        <div className="bg-[#051613] border border-amber-950/40 rounded-2xl p-4 flex flex-col gap-3 text-xs mb-5">
          <div className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <Shield size={12} className="stroke-[3]" />
            </div>
            <div>
              <span className="font-bold text-slate-200">{isAr ? "حارس دفع آجل متقدم" : "Advanced BNPL Guardian"}</span>
              <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? "تنبيهات فورية عبر كل مزوّدي الدفع الآجل، قبل أي قسط يتجاوز حدك الآمن." : "Real-time alerts across every BNPL provider, before any installment crosses your safe limit."}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <Check size={12} className="stroke-[3]" />
            </div>
            <div>
              <span className="font-bold text-slate-200">{isAr ? "تحليلات وتقارير ذكاء اصطناعي متقدمة" : "Advanced AI Analytics"}</span>
              <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? "رصد تسريبات الصرف وتقديم نصائح مخصصة لتخفيض النفقات." : "Predictive leakage detection and personalized reduction suggestions."}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <Check size={12} className="stroke-[3]" />
            </div>
            <div>
              <span className="font-bold text-slate-200">{isAr ? "فئات إنفاق غير محدودة" : "Unlimited Spending Categories"}</span>
              <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? "إضافة عدد لا نهائي من الأظاريف والمحافظ المخصصة لأهدافك." : "Add unlimited custom envelopes with separate targets and categories."}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <Check size={12} className="stroke-[3]" />
            </div>
            <div>
              <span className="font-bold text-slate-200">{isAr ? "تتبع ومشاركة وضع العائلة والأولاد" : "Full Family Synchronization"}</span>
              <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? "مشاركة الميزانية والمصروفات حياً بين الزوج والزوجة والأبناء." : "Live real-time sync with partners and child pocket money limits."}</p>
            </div>
          </div>

          {ZAKAT_UI_ENABLED && (
          <div className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <Check size={12} className="stroke-[3]" />
            </div>
            <div>
              <span className="font-bold text-slate-200">{isAr ? "تقرير زكاة سنوي (اختياري)" : "Annual Zakat Report (Optional)"}</span>
              <p className="text-[10px] text-slate-400 mt-0.5">{isAr ? "لمن يفعّل حاسبة الزكاة الاختيارية من الإعدادات — تقرير سنوي قابل للتصدير." : "For users who enable the optional Zakat calculator in Settings — an exportable annual report."}</p>
            </div>
          </div>
          )}
        </div>

        {/* Plan tiers, or active-subscription panel */}
        {!isPremium ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-center flex flex-col justify-between">
              <span className="text-[10px] text-slate-400 font-bold uppercase">{isAr ? "شهري" : "Monthly"}</span>
              <div className="my-2">
                <span className="text-xl font-extrabold text-white font-display">29</span>
                <span className="text-[10px] text-amber-500 font-bold block">{isAr ? "شهرياً" : "/month"}</span>
              </div>
              <button type="button" onClick={() => setShowSubscribeConfirm('monthly')} className="w-full py-1.5 bg-amber-500 text-[#030d0a] text-[10px] font-bold rounded-lg uppercase tracking-wider">{isAr ? "اشترك" : "Subscribe"}</button>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-b from-amber-500/15 to-[#051613] border-2 border-amber-500 text-center flex flex-col justify-between relative shadow-lg">
              <span className="absolute -top-2.5 left-1/2 transform -translate-x-1/2 bg-amber-500 text-[8px] font-extrabold text-[#030d0a] px-2 py-0.5 rounded-full uppercase tracking-widest">{isAr ? "الأكثر توفيراً" : "Best Value"}</span>
              <span className="text-[10px] text-slate-300 font-bold uppercase mt-1">{isAr ? "سنوي" : "Annual"}</span>
              <div className="my-2">
                <span className="text-2xl font-extrabold text-white font-display">249</span>
                <span className="text-[10px] text-amber-500 font-bold block">{isAr ? "سنويًا" : "/year"}</span>
              </div>
              <button type="button" onClick={() => setShowSubscribeConfirm('annual')} className="w-full py-2 bg-amber-500 text-[#030d0a] text-[10px] font-bold rounded-lg uppercase tracking-wider glow-amber">{isAr ? "اشترك ووفر" : "Save & Subscribe"}</button>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/30 text-center flex flex-col items-center gap-2">
            <CheckCircle size={22} className="text-emerald-400" />
            <span className="text-xs font-bold text-emerald-300">{isAr ? "اشتراكك المميز مفعّل" : "Your Premium is active"}</span>
            <p className="text-[10px] text-slate-400">{isAr ? "تفعيل تجريبي محلي — لا يوجد خصم فعلي حالياً." : "Local demo activation — nothing has actually been charged."}</p>
            <button type="button" onClick={() => setShowCancelPremiumConfirm(true)} className="mt-1 text-[10px] font-bold text-rose-400 hover:text-rose-300 underline">
              {isAr ? "إلغاء الاشتراك" : "Cancel subscription"}
            </button>
          </div>
        )}

        <div className="text-[10px] text-center text-slate-400 mt-4 leading-normal">
          {isAr ? "وضع معاينة محلي بالكامل حتى الآن — لا يوجد معالج دفع حقيقي متصل، فلا فوترة فعلية ولا حاجة لإلغاء عبر متجر تطبيقات." : "Fully local preview mode for now — no real payment processor is connected, so there's no real billing and nothing to cancel via an app store."}
        </div>

        {showSubscribeConfirm && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setShowSubscribeConfirm(null)}>
            <div className="bg-[#051411] border border-amber-500/30 rounded-2xl p-5 max-w-xs w-full flex flex-col gap-3" onClick={e => e.stopPropagation()}>
              <h4 className="text-xs font-bold text-amber-400">{isAr ? "تفعيل تجريبي فقط" : "Demo activation only"}</h4>
              <p className="text-[10px] text-slate-300 leading-relaxed">
                {isAr
                  ? "لا يوجد معالج دفع حقيقي متصل بعد، فلن يُخصم منك أي مبلغ. سيُفعَّل الاشتراك محلياً للمعاينة فقط."
                  : "No real payment processor is connected yet, so nothing will be charged. This activates the subscription locally, for preview only."}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => { setIsPremium(true); setShowSubscribeConfirm(null); }}
                  className="py-2 bg-amber-500 text-[#030d0a] text-xs font-bold rounded-xl"
                >
                  {isAr ? "تفعيل تجريبي" : "Activate demo"}
                </button>
                <button type="button" onClick={() => setShowSubscribeConfirm(null)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? "تراجع" : "Cancel"}
                </button>
              </div>
            </div>
          </div>
        )}

        {showCancelPremiumConfirm && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setShowCancelPremiumConfirm(false)}>
            <div className="bg-[#051411] border border-rose-500/30 rounded-2xl p-5 max-w-xs w-full flex flex-col gap-3" onClick={e => e.stopPropagation()}>
              <h4 className="text-xs font-bold text-rose-400">{isAr ? "إلغاء الاشتراك؟" : "Cancel subscription?"}</h4>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => { setIsPremium(false); setShowCancelPremiumConfirm(false); }}
                  className="py-2 bg-rose-500 text-white text-xs font-bold rounded-xl"
                >
                  {isAr ? "إلغاء" : "Cancel it"}
                </button>
                <button type="button" onClick={() => setShowCancelPremiumConfirm(false)} className="py-2 bg-[#020d0a] border border-emerald-950 text-slate-400 text-xs font-bold rounded-xl">
                  {isAr ? "تراجع" : "Back"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="h-24 shrink-0" />
      </div>
    );
  }

  return null;
};
