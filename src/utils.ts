import { AppLanguage } from './types';
import { getCurrency } from './currencies';

/**
 * Formats a given monetary amount into a clean, localized string.
 * @param amount The numeric monetary value
 * @param lang The current language ('ar' or 'en')
 * @param currencyCode Optional currency code (defaults to 'SAR')
 * @returns Formatted money string with localized currency symbol and commas
 */
export function formatMoney(amount: number, lang: AppLanguage, currencyCode: string = 'SAR'): string {
  const isAr = lang === 'ar';
  // M15/M24 fix: a non-finite or non-numeric amount (NaN from a corrupted
  // calculation, Infinity from an unguarded overflow, or even a raw string
  // accidentally passed in by a caller — String.prototype.toLocaleString
  // exists too, so TypeScript alone doesn't catch that at runtime) used to
  // render the literal text "NaN"/"Infinity" straight into the UI, or skip
  // ar-SA locale formatting silently. Coerce first and fall back to a safe
  // "0" display instead of ever leaking a broken value to the user.
  const safeAmount = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  const formattedNumber = safeAmount.toLocaleString(isAr ? 'ar-SA-u-nu-latn' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });

  const currency = getCurrency(currencyCode);
  const symbol = isAr ? currency.symbolAr : currency.symbolEn;

  if (!symbol) {
    // "بلا عملة" — أرقام فقط، بلا لاحقة
    return formattedNumber;
  }

  return `${formattedNumber} ${symbol}`;
}

import { OtherIncomeType, Transaction, SavingBox, Commitment, CarriedCommitment, PaidCarriedCommitment, DismissedCarriedCommitment, FamilyMember, Installment, CarriedPayment, PaidCarriedRecord, DismissedCarriedRecord, FinancialGoal, BillSplit, SplitParticipant, LinkedBankAccount, KidsCard } from './types';

/**
 * Sums the `amount` field across a list of items (transactions, commitments,
 * installments, etc). Centralizes a pattern that was previously duplicated
 * inline across App.tsx and multiple screen components.
 */
export function sumAmounts<T extends { amount: number }>(items: T[]): number {
  // M15 fix: one corrupted/non-finite `amount` (e.g. leftover NaN/Infinity
  // from an old unguarded input, or a bad JSON import) used to poison the
  // ENTIRE running total via NaN/Infinity propagation — every screen that
  // calls sumAmounts would then silently show "NaN"/"∞" everywhere, with no
  // way to tell which single item caused it. Skip non-finite items instead.
  return items.reduce((sum, item) => Number.isFinite(item.amount) ? sum + item.amount : sum, 0);
}

/**
 * H10/H11 fix: returns TODAY's date as "YYYY-MM-DD" using the device's LOCAL
 * calendar day, not UTC. `new Date().toISOString().slice(0, 10)` looks
 * equivalent but is not — toISOString() always converts to UTC first, so for
 * any timezone ahead of UTC (Saudi Arabia and the rest of the Gulf are
 * UTC+3/UTC+4), it silently returns YESTERDAY's date for the first few hours
 * after local midnight. That caused new transactions/expenses to be saved
 * with the wrong date, and "is this due today" checks to compare against the
 * wrong day. Always use this helper (never toISOString) when you need
 * "today" as a date string.
 */
export function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * M31 fix: transaction/commitment dates are stored as "YYYY-MM-DD" strings
 * meant to represent a LOCAL calendar day (see todayLocalISO above), but
 * `new Date("YYYY-MM-DD")` does NOT parse that as local midnight -- the
 * date-only ISO form is defined to parse as UTC midnight. Cycle boundaries
 * (getCycleBounds) are built with `new Date(year, month, day)`, which IS
 * local midnight. Comparing a UTC-midnight moment against local-midnight
 * boundaries mixes two different "midnights" that are offset by the
 * device's UTC offset -- harmless in some timezones/date ranges, but not
 * a safe general assumption, and inconsistent with how every other date
 * in this app is deliberately kept local-only (see H10/H11). Always parse
 * a stored "YYYY-MM-DD" string with this helper (never bare `new Date(...)`)
 * when comparing it against local cycle/day boundaries.
 */
export function parseLocalDateOnly(dateStr: string): Date {
  // P1-12: tolerate a full ISO string too (only the date part is used).
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

// H16 fix: shared sort helper so every screen that lists commitments (the
// dedicated "Upcoming Commitments" screen AND the Dashboard's preview widget)
// orders them the same way — by how soon each is actually due — instead of
// raw insertion order. `dueDate` only stores a day-of-month (e.g. "05", "28"),
// so "how soon" means: how many days from today until that day-of-month next
// occurs, wrapping into next month if this month's occurrence already passed.
export function sortCommitmentsByDueProximity<T extends { dueDate: string }>(commitments: T[], salaryDay?: number): T[] {
  // P1-08: with a salary day, order by the real due date inside the current salary cycle
  // (late ones first, then today's, then the coming ones) instead of the calendar month.
  if (salaryDay) {
    return [...commitments].sort((a, b) =>
      getCommitmentDueDateInCycle(a.dueDate, salaryDay).getTime() - getCommitmentDueDateInCycle(b.dueDate, salaryDay).getTime());
  }
  const todayDay = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const daysUntilDue = (dueDateStr: string): number => {
    const raw = parseInt(dueDateStr, 10) || 1;
    const d = Math.min(Math.max(raw, 1), daysInMonth);
    return d >= todayDay ? d - todayDay : (daysInMonth - todayDay) + d;
  };
  return [...commitments].sort((a, b) => daysUntilDue(a.dueDate) - daysUntilDue(b.dueDate));
}

// P1-08: a commitment's `dueDate` is only a day-of-month. Its real due date is the date with
// that day inside the CURRENT salary cycle (e.g. payday 25: day 28 -> 28 Nov if today is
// 8 Dec, day 5 -> 5 Jan if today is 26 Dec). Status («متأخر» / «مستحق») follows from it.
export function getCommitmentDueDateInCycle(dueDate: string, salaryDay: number): Date {
  return parseLocalDateOnly(resolveCommitmentPaidDate(dueDate, salaryDay));
}

// Due-day reminder: pure helper (no stored state). `dueDate` is only a
// day-of-month, so an unpaid active commitment is "due today" when its day
// equals today's day, and "overdue" when its day already passed this calendar
// month (same rule the Upcoming Commitments screen uses). A due day beyond the
// month's length (e.g. 31 in a 30-day month) is clamped to the month's last day.
export function getDueReminders<T extends { dueDate: string; paid: boolean; active?: boolean }>(
  commitments: T[],
  today: Date = new Date(),
  salaryDay?: number
): { dueToday: T[]; overdue: T[] } {
  if (salaryDay) {
    // P1-08: compare the real due date inside the current salary cycle with today.
    const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const dueTime = (c: T) => getCommitmentDueDateInCycle(c.dueDate, salaryDay).getTime();
    const openRows = commitments.filter(c => c.active !== false && !c.paid);
    return {
      dueToday: openRows.filter(c => dueTime(c) === t0),
      overdue: openRows.filter(c => dueTime(c) < t0).sort((a, b) => dueTime(a) - dueTime(b)),
    };
  }
  const todayDay = today.getDate();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const effDay = (c: T) => Math.min(Math.max(parseInt(c.dueDate, 10) || 1, 1), daysInMonth);
  const open = commitments.filter(c => c.active !== false && !c.paid);
  return {
    dueToday: open.filter(c => effDay(c) === todayDay),
    overdue: open.filter(c => effDay(c) < todayDay).sort((a, b) => effDay(a) - effDay(b)),
  };
}

// Item 1 (lab): installments with a payment day go through the exact same
// due-today / overdue rule as commitments. An installment counts as "open"
// while it still has payments left and this cycle's payment is not marked.
// Installments without a day (saved before the field existed) never appear.
export function installmentsAsDueItems(installments: Installment[]) {
  return installments
    .filter(i => !!i.dueDate && i.remainingPayments > 0)
    .map(i => ({
      id: i.id,
      titleAr: i.titleAr,
      titleEn: i.titleEn,
      amount: i.monthlyPayment,
      dueDate: i.dueDate as string,
      paid: !!i.paidThisCycle,
      active: true,
      providerId: i.providerId,
    }));
}

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Item 1 (lab): date of the next payment to show on the card. If this
// month's payment is already marked paid, it is next month's occurrence;
// otherwise it is this month's (even if that day has passed — then it is
// overdue, not skipped). Day 29–31 is clamped to short months without
// changing the stored day. Returns null when no day or plan completed.
export function nextInstallmentDue(inst: Installment, today: Date = new Date()): Date | null {
  if (!inst.dueDate || inst.remainingPayments <= 0) return null;
  // Item 2 (lab): this month's payment was extended -> show the new date.
  if (!inst.paidThisCycle && inst.extendedTo) {
    const [ey, em, ed] = inst.extendedTo.split('-').map(n => parseInt(n, 10));
    if (ey && em && ed) return new Date(ey, em - 1, ed);
  }
  // Item 2 (lab): no regular payment left beyond the carried overdue ones.
  if (!inst.paidThisCycle && inst.remainingPayments <= (Array.isArray(inst.carried) ? inst.carried.length : 0)) return null;
  const day = Math.min(Math.max(parseInt(inst.dueDate, 10) || 1, 1), 31);
  const monthOffset = inst.paidThisCycle ? 1 : 0;
  const y = today.getFullYear();
  const m = today.getMonth() + monthOffset;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(day, daysInMonth));
}

export function formatDayMonth(d: Date, lang: AppLanguage): string {
  return lang === 'ar'
    ? `${d.getDate()} ${AR_MONTHS[d.getMonth()]}`
    : `${EN_MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** Converts digits of ANY writing system (Arabic-Indic, Persian/Urdu, Devanagari, Bengali, Thai, Tamil, ...) to ASCII 0-9. */
export function toAsciiDigits(raw: string): string {
  return String(raw).replace(/\p{Nd}/gu, ch => {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x30 && cp <= 0x39) return ch;
    let start = cp;
    while (start > 0 && /\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
    return String((cp - start) % 10);
  });
}

/**
 * P3-62: which payment (if any) owns this transaction. A transaction written by a commitment,
 * installment, split-bill or goal-withdrawal flow is referenced by that record (linkedTxId /
 * paidCarried[].txId / goalId). Deleting it from the Ledger would leave the record «paid» with
 * no transaction (the amount then vanishes from both «spent» and «reserved»), so the Ledger
 * must send the user to the owning screen to undo properly. Detected by id references only
 * (never by id prefix). Returns null for ordinary / orphan transactions.
 */
export type LinkedPaymentKind = 'commitment' | 'installment' | 'split' | 'goal';
export interface LinkedPayment { kind: LinkedPaymentKind; screen: 'upcoming' | 'installments' | 'splits' | 'income'; nameAr: string; nameEn: string }
export function findLinkedPayment(
  tx: { id: string; goalId?: string; date?: string },
  owners: {
    commitments?: Array<{ titleAr: string; titleEn: string; linkedTxId?: string; paidCarried?: Array<{ txId: string }> }>;
    installments?: Array<{ titleAr: string; titleEn: string; linkedTxId?: string; paidCarried?: Array<{ txId: string }> }>;
    billSplits?: Array<{ titleAr: string; titleEn: string; participants?: Array<{ linkedTxId?: string }> }>;
    goals?: Array<{ id: string; titleAr?: string; titleEn?: string }>;
  },
  /** Needed for goal withdrawals: they can only be undone from the Income screen, which lists the CURRENT cycle only. */
  salaryDay?: number,
): LinkedPayment | null {
  for (const c of owners.commitments ?? []) {
    if (c.linkedTxId === tx.id || (c.paidCarried ?? []).some(r => r.txId === tx.id)) return { kind: 'commitment', screen: 'upcoming', nameAr: c.titleAr, nameEn: c.titleEn };
  }
  for (const i of owners.installments ?? []) {
    if (i.linkedTxId === tx.id || (i.paidCarried ?? []).some(r => r.txId === tx.id)) return { kind: 'installment', screen: 'installments', nameAr: i.titleAr, nameEn: i.titleEn };
  }
  for (const s of owners.billSplits ?? []) {
    if ((s.participants ?? []).some(p => p.linkedTxId === tx.id)) return { kind: 'split', screen: 'splits', nameAr: s.titleAr, nameEn: s.titleEn };
  }
  if (tx.goalId) {
    const g = (owners.goals ?? []).find(x => x.id === tx.goalId);
    // An older-cycle withdrawal has no delete control on the Income screen: do not block it (dead end).
    let inCurrentCycle = true;
    if (salaryDay !== undefined && tx.date) {
      const { cycleStart, cycleEnd } = getCycleBounds(salaryDay);
      const d = parseLocalDateOnly(tx.date);
      inCurrentCycle = d >= cycleStart && d < cycleEnd;
    }
    if (g && inCurrentCycle) return { kind: 'goal', screen: 'income', nameAr: g.titleAr ?? '', nameEn: g.titleEn ?? '' };
  }
  return null;
}

/**
 * P3-69: normalises a typed amount AS IT IS TYPED: digits of any writing system -> 0-9,
 * Arabic decimal separator ٫ -> '.', Arabic thousands ٬ and comma ، -> ','. Same length
 * (one char -> one char) so the caret stays where it was. parseAmountInput still accepts
 * the original forms (pasted text, old saved state).
 */
export function typedAmount(raw: string): string {
  return toAsciiDigits(raw).replace(/[٫．。]/g, '.').replace(/[٬،，]/g, ',');
}

/**
 * P3-69: `typedAmount` for an <input> onChange. React rewrites the value when it differs
 * from what was typed, which throws the caret to the end; put it back (same length, so the
 * old position is valid). No-op when nothing was converted.
 */
export function typedAmountEvent(e: { target: HTMLInputElement; nativeEvent?: Event }): string {
  const el = e.target;
  const raw = el.value;
  // Leave an in-progress IME composition alone (parseAmountInput converts at save anyway).
  if ((e.nativeEvent as InputEvent | undefined)?.isComposing) return raw;
  const typed = typedAmount(raw);
  if (typed !== raw) {
    const pos = el.selectionStart;
    if (pos !== null) {
      // Astral digits (e.g. mathematical bold) are 2 UTF-16 units and become 1.
      const newPos = typedAmount(raw.slice(0, pos)).length;
      requestAnimationFrame(() => { try { el.setSelectionRange(newPos, newPos); } catch { /* ignore */ } });
    }
  }
  return typed;
}

// Item 1 (lab): accepts Arabic-Indic digits like the amount fields do.
// Returns the day as a string "1".."31", or null if invalid.
export function parseDueDayInput(raw: string): string | null {
  const ascii = toAsciiDigits(raw).trim();
  if (!/^\d{1,2}$/.test(ascii)) return null;
  const n = parseInt(ascii, 10);
  return n >= 1 && n <= 31 ? String(n) : null;
}

// ---------------------------------------------------------------------------
// Item 2 (lab): overdue installment payments never vanish.
// ---------------------------------------------------------------------------
const pad2 = (n: number) => String(n).padStart(2, '0');
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(n => parseInt(n, 10));
  return new Date(y, (m || 1) - 1, d || 1);
}
function startOfDay(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function dayDiff(a: Date, b: Date): number { // whole days from a to b
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
}
function dim(y: number, m: number): number { return new Date(y, m + 1, 0).getDate(); }
function parseCycleKey(k: string): [number, number] | null {
  const m = /^(\d{4})-(\d{1,2})$/.exec(k || '');
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
}
function nextCycleKey(k: string): string {
  const p = parseCycleKey(k)!; const m = p[1] + 1;
  return m > 11 ? `${p[0] + 1}-0` : `${p[0]}-${m}`;
}
// The due date of `dueDay` inside the salary cycle that starts at cycle key
// `k` (same "year-zeroBasedMonth" keys the app already stores).
export function dueDateInCycle(k: string, dueDay: number, salaryDay: number): Date {
  const [y, m] = parseCycleKey(k)!;
  const start = new Date(y, m, Math.min(salaryDay, dim(y, m)));
  let cand = new Date(y, m, Math.min(dueDay, dim(y, m)));
  if (cand < start) cand = new Date(y, m + 1, Math.min(dueDay, dim(y, m + 1)));
  return cand;
}

// Start-of-cycle roll for ONE installment. Replaces the old blanket
// "paidThisCycle = false" reset. Idempotent through inst.cycleKey.
// For each cycle from the installment's own cycle up to (not including)
// the current one, an unpaid payment slot becomes a carried overdue
// payment. A slot exists only while remainingPayments > carried.length,
// so the plan can never grow past its real number of payments.
export function rollInstallmentToCycle(
  inst: Installment, fallbackKey: string, currentKey: string, salaryDay: number, carry: boolean = true
): Installment {
  const from = inst.cycleKey || fallbackKey;
  if (!from || from === currentKey || !parseCycleKey(from) || !parseCycleKey(currentKey)) {
    return inst.cycleKey === currentKey ? inst : { ...inst, cycleKey: currentKey };
  }
  // Completed plan: stays completed; it simply stops showing as 'paid this
  // cycle' once a new cycle starts (it is never due again).
  if (inst.remainingPayments <= 0) return { ...inst, paidThisCycle: false, linkedTxId: undefined, cycleKey: currentKey };
  // Installments without a payment day keep the old behaviour (no carry).
  // `carry = false` (the roll was caused by editing the salary day) also keeps the plain reset.
  if (!inst.dueDate || !carry) {
    return { ...inst, paidThisCycle: false, linkedTxId: undefined, cycleKey: currentKey };
  }
  const dueDay = Math.min(Math.max(parseInt(inst.dueDate, 10) || 1, 1), 31);
  const carried: CarriedPayment[] = Array.isArray(inst.carried) ? [...inst.carried] : [];
  let k = from; let first = true; let guard = 0;
  while (k !== currentKey && guard++ < 120) {
    const unpaid = first ? !inst.paidThisCycle : true;
    const slot = inst.remainingPayments > carried.length;
    if (unpaid && slot && !carried.some(c => c.cycleKey === k)) {
      const item: CarriedPayment = { id: `cp-${inst.id}-${k}`, cycleKey: k, dueDate: isoDate(dueDateInCycle(k, dueDay, salaryDay)) };
      if (first && inst.extendedTo) { item.extendedTo = inst.extendedTo; if (inst.extendNote) item.note = inst.extendNote; }
      carried.push(item);
    }
    first = false; k = nextCycleKey(k);
  }
  return { ...inst, carried, paidThisCycle: false, linkedTxId: undefined, extendedTo: undefined, extendNote: undefined, cycleKey: currentKey };
}

export type InstRowStatus = 'paid' | 'due' | 'dueToday' | 'overdue';
export interface InstallmentPaymentRow {
  key: string; instId: string; carriedId?: string; kind: 'current' | 'carried';
  titleAr: string; titleEn: string; amount: number; providerId?: string;
  dueDay: number; dueDate: Date; extendedTo?: Date; note?: string;
  status: InstRowStatus; daysLate: number;
}
// Every installment payment that matters today: the current cycle's
// payment (if a slot exists) and all carried ones. The current payment's
// date uses the calendar-month rule of Item 1 (same as commitments).
export function getInstallmentPaymentRows(installments: Installment[], today: Date = new Date()): InstallmentPaymentRow[] {
  const t = startOfDay(today);
  const rows: InstallmentPaymentRow[] = [];
  const statusOf = (eff: Date, paid: boolean): InstRowStatus =>
    paid ? 'paid' : eff < t ? 'overdue' : eff.getTime() === t.getTime() ? 'dueToday' : 'due';
  for (const i of installments) {
    if (!i.dueDate) continue;
    const dueDay = Math.min(Math.max(parseInt(i.dueDate, 10) || 1, 1), 31);
    const carried = Array.isArray(i.carried) ? i.carried : [];
    for (const c of carried) {
      const due = parseIso(c.dueDate); const ext = c.extendedTo ? parseIso(c.extendedTo) : undefined;
      const eff = ext || due; const st = statusOf(eff, false);
      rows.push({ key: c.id, instId: i.id, carriedId: c.id, kind: 'carried', titleAr: i.titleAr, titleEn: i.titleEn,
        amount: i.monthlyPayment, providerId: i.providerId, dueDay, dueDate: due, extendedTo: ext, note: c.note,
        status: st, daysLate: st === 'overdue' ? dayDiff(eff, t) : 0 });
    }
    const hasSlot = i.remainingPayments > carried.length || (i.paidThisCycle && i.remainingPayments >= carried.length);
    if (i.remainingPayments <= 0 && !i.paidThisCycle) continue;
    if (!hasSlot) continue;
    const due = new Date(t.getFullYear(), t.getMonth(), Math.min(dueDay, dim(t.getFullYear(), t.getMonth())));
    const ext = !i.paidThisCycle && i.extendedTo ? parseIso(i.extendedTo) : undefined;
    const eff = ext || due; const st = statusOf(eff, !!i.paidThisCycle);
    if (i.remainingPayments <= 0 && st !== 'paid') continue;
    rows.push({ key: `cur-${i.id}`, instId: i.id, kind: 'current', titleAr: i.titleAr, titleEn: i.titleEn,
      amount: i.monthlyPayment, providerId: i.providerId, dueDay, dueDate: due, extendedTo: ext, note: ext ? i.extendNote : undefined,
      status: st, daysLate: st === 'overdue' ? dayDiff(eff, t) : 0 });
  }
  return rows;
}

// ───────────────────────── دخل آخر (Other income) ─────────────────────────
// Money that came in besides the salary. Stored as a normal income Transaction
// carrying incomeSource === 'other' (so it shows in history/export), and counted
// in the month's pool only for THIS salary cycle and only from its own date.
export const OTHER_INCOME_TYPES: { id: OtherIncomeType; ar: string; en: string; emoji: string }[] = [
  { id: 'savings',    ar: 'ادخار',  en: 'Savings',    emoji: '💰' },
  { id: 'loan',       ar: 'استلاف', en: 'Loan',       emoji: '🤝' },
  { id: 'investment', ar: 'استثمار', en: 'Investment', emoji: '📈' },
  { id: 'bonus',      ar: 'مكافأة', en: 'Bonus',      emoji: '🎁' },
  { id: 'other',      ar: 'أخرى',   en: 'Other',      emoji: '💵' },
];

export function isOtherIncome(t: Transaction): boolean {
  return t.type === 'income' && t.incomeSource === 'other' && Number.isFinite(t.amount) && t.amount > 0;
}

export interface OtherIncomeTotals {
  /** received up to and including today, inside this cycle (live remaining balance) */
  counted: number;
  /** received before today — the part that enters today's frozen daily base */
  beforeToday: number;
  /** received today — enters tomorrow's number */
  today: number;
  /** dated later in this cycle — not counted until its day */
  upcoming: number;
}

export function sumOtherIncomeForCycle(
  transactions: Transaction[],
  salaryDay: number,
  now: Date = new Date()
): OtherIncomeTotals {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const todayMid = new Date(y, m, d);
  const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const { cycleStart, cycleEnd } = getCycleBounds(salaryDay, 0, iso);
  const r: OtherIncomeTotals = { counted: 0, beforeToday: 0, today: 0, upcoming: 0 };
  for (const t of transactions) {
    if (!isOtherIncome(t)) continue;
    const td = parseLocalDateOnly(t.date);
    if (!(td >= cycleStart && td < cycleEnd)) continue;
    if (td > todayMid) { r.upcoming += t.amount; continue; }
    r.counted += t.amount;
    if (td < todayMid) r.beforeToday += t.amount; else r.today += t.amount;
  }
  return r;
}

// Item 3 (lab): installment payments reserved from the salary = this
// cycle's payment (if a slot exists) plus every carried overdue payment, for
// installments that have a payment day. Rows already paid are not reserved.
// Reuses getInstallmentPaymentRows so there is no second rule to keep in sync.
export function sumReservedInstallments(installments: Installment[], today: Date = new Date()): number {
  const total = getInstallmentPaymentRows(installments, today)
    .filter(r => r.status !== 'paid')
    .reduce((a, r) => a + r.amount, 0);
  return Math.round(total * 100) / 100;
}

// Arabic counting agreement for "N days late".
export function formatDaysLate(n: number, lang: AppLanguage): string {
  if (lang !== 'ar') return n === 1 ? '1 day overdue' : `${n} days overdue`;
  if (n === 1) return 'متأخر يوماً واحداً';
  if (n === 2) return 'متأخر يومين';
  if (n >= 3 && n <= 10) return `متأخر ${n} أيام`;
  return `متأخر ${n} يوماً`;
}

/**
 * H20 fix: validates that a parsed JSON backup file actually looks like a
 * SafeSpend export before handleImportState is allowed to apply it to the
 * live app state.
 *
 * Before this fix, `JSON.parse` succeeding was treated as proof the file was
 * a valid backup — but any syntactically-valid JSON (an unrelated file, a
 * hand-edited backup with a typo, `42`, `[]`, `{}`, ...) would pass straight
 * through and get assigned directly into React state with no type checking.
 * That could silently corrupt every screen (NaN propagating through every
 * money calculation, `.map`/`.reduce` crashing on a field that used to be an
 * array but now isn't, etc.) instead of being rejected with a clear message.
 *
 * This only checks the TYPE SHAPE of fields that are present (every field is
 * optional, matching handleImportState's own "if present, apply it" logic) —
 * it deliberately does not require every field, so a partial/older backup
 * still imports.
 */
export function isValidBackupShape(parsed: unknown): boolean {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
  const p = parsed as Record<string, unknown>;

  const isArr = (v: unknown) => Array.isArray(v);
  const isFiniteNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const isStr = (v: unknown) => typeof v === 'string';
  const isBool = (v: unknown) => typeof v === 'boolean';

  const checks: [unknown, (v: unknown) => boolean][] = [
    [p.lang, (v) => v === 'ar' || v === 'en'],
    [p.showBalances, isBool],
    [p.userName, isStr],
    [p.userSalary, isFiniteNum],
    [p.salaryDay, isFiniteNum],
    [p.isPremium, isBool],
    [p.zakatFeatureEnabled, isBool],
    [p.savingBoxes, isArr],
    [p.transactions, isArr],
    [p.commitments, isArr],
    [p.installments, isArr],
    [p.familyMembers, isArr],
    [p.goals, isArr],
    [p.billSplits, isArr],
    [p.linkedBankAccounts, isArr],
    [p.kidsCards, isArr],
  ];

  for (const [value, check] of checks) {
    if (value !== undefined && !check(value)) return false;
  }

  // Spot-check array ITEM shape too — an array of the wrong thing (e.g.
  // strings instead of transaction objects) would otherwise still pass.
  if (isArr(p.transactions)) {
    for (const t of p.transactions as unknown[]) {
      if (typeof t !== 'object' || t === null) return false;
      const tx = t as Record<string, unknown>;
      if (!isStr(tx.id) || !isFiniteNum(tx.amount) || !isStr(tx.date)) return false;
      if (tx.type !== 'income' && tx.type !== 'expense') return false;
    }
  }
  if (isArr(p.savingBoxes)) {
    for (const b of p.savingBoxes as unknown[]) {
      if (typeof b !== 'object' || b === null) return false;
      const box = b as Record<string, unknown>;
      if (!isStr(box.id) || !isFiniteNum(box.limit) || !isFiniteNum(box.spent)) return false;
    }
  }

  return true;
}

/**
 * CORE ARCHITECTURE FIX — CRITICAL BUG #1:
 *
 * Computes the boundaries [start, end) of the salary cycle for ANY given reference date.
 *
 * The PREVIOUS implementation always used TODAY's date internally, which broke historical
 * transactions: a payment from Sept 1 (when you opened the app on Sept 10) would be
 * "assigned" to a salary cycle based on TODAY (Sept 10), not when it actually happened (Sept 1).
 * This caused amounts to pool into wrong months, breaking all calculations for reports and balance.
 *
 * FIX: Accept optional `refDate` parameter (defaults to today). Every transaction/expense
 * MUST be calculated using its OWN date, not the current date.
 */
export function getCycleBounds(
  salaryDay: number,
  cyclesAgo: number = 0,
  refDate: string = todayLocalISO()
): { cycleStart: Date; cycleEnd: Date } {
  // Parse the reference date (whether it's today or a historical transaction's date)
  const [refYear, refMonth, refDay] = refDate.split('-').map(Number);
  const ref = new Date(refYear, refMonth - 1, refDay);

  // H8 fix: clamp salaryDay to valid range
  const clampDay = (y: number, m: number, d: number) =>
    Math.max(1, Math.min(d, new Date(y, m + 1, 0).getDate()));

  const refYear_ = ref.getFullYear();
  const refMonth_ = ref.getMonth();
  const refDay_ = ref.getDate();

  let startY: number, startM: number, endY: number, endM: number;
  if (refDay_ >= clampDay(refYear_, refMonth_, salaryDay)) {
    // Current date is ON or AFTER salary day → cycle started this month
    startY = refYear_; startM = refMonth_;
    endM = refMonth_ === 11 ? 0 : refMonth_ + 1;
    endY = refMonth_ === 11 ? refYear_ + 1 : refYear_;
  } else {
    // Current date is BEFORE salary day → cycle started last month
    startM = refMonth_ === 0 ? 11 : refMonth_ - 1;
    startY = refMonth_ === 0 ? refYear_ - 1 : refYear_;
    endY = refYear_; endM = refMonth_;
  }

  // Shift back by `cyclesAgo` full cycles (used for browsing past reports)
  startM -= cyclesAgo;
  while (startM < 0) { startM += 12; startY -= 1; }
  endM -= cyclesAgo;
  while (endM < 0) { endM += 12; endY -= 1; }
  // P3-66: a negative cyclesAgo (browsing forward) can overflow past December.
  while (startM > 11) { startM -= 12; startY += 1; }
  while (endM > 11) { endM -= 12; endY += 1; }

  const cycleStart = new Date(startY, startM, clampDay(startY, startM, salaryDay));
  const cycleEnd = new Date(endY, endM, clampDay(endY, endM, salaryDay));
  return { cycleStart, cycleEnd };
}

/**
 * P3-57: how many cycles back (positive) or ahead (negative) the cycle that
 * CONTAINS `dateStr` is, relative to the current one. Cycle starts fall in
 * consecutive months, so this is the month difference of the two cycle starts.
 * Returns null for an unreadable date.
 */
export function getCyclesAgoForDate(salaryDay: number, dateStr: string, curStart?: Date): number | null {
  if (typeof dateStr !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  // Reject impossible dates (month 13, 31 Feb, ...) and absurd years: an
  // imported 1900 or 2999 must not stretch the navigator to thousands of taps.
  const probe = new Date(y, mo - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== mo - 1 || probe.getDate() !== d) return null;
  const nowYear = new Date().getFullYear();
  if (y < 2000 || y > nowYear + 5) return null;
  const cur = curStart ?? getCycleBounds(salaryDay, 0).cycleStart;
  const { cycleStart: at } = getCycleBounds(salaryDay, 0, dateStr.slice(0, 10));
  return (cur.getFullYear() * 12 + cur.getMonth()) - (at.getFullYear() * 12 + at.getMonth());
}

/**
 * P3-57: the cycles a period navigator may reach, from the user's own data.
 * `maxAgo` = how far back (0 when nothing is older than the current cycle).
 * `minAgo` = how far ahead (<= 0; 0 means «next» is disabled at the current
 * cycle). Future-dated items (paid commitments/installments dated on their
 * due day, other income, imports) keep their later cycle reachable.
 */
export function getCycleNavRange(
  salaryDay: number,
  items: ReadonlyArray<{ date: string }>
): { maxAgo: number; minAgo: number } {
  let maxAgo = 0;
  let minAgo = 0;
  const curStart = getCycleBounds(salaryDay, 0).cycleStart;
  for (const it of items) {
    const n = getCyclesAgoForDate(salaryDay, it.date, curStart);
    if (n === null) continue;
    if (n > maxAgo) maxAgo = n;
    if (n < minAgo) minAgo = n;
  }
  return { maxAgo, minAgo };
}

const CYCLE_MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const CYCLE_MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** P3-67: «5 نوفمبر 2026» / "5 November 2026" for a YYYY-MM-DD date (empty string if unreadable). */
export function formatLongDate(dateStr: string, isAr: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
  if (!m) return '';
  const names = isAr ? CYCLE_MONTHS_AR : CYCLE_MONTHS_EN;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return '';
  return `${Number(m[3])} ${names[mo - 1]} ${m[1]}`;
}

/**
 * P3-66: one shared way to write a salary-cycle range, e.g.
 * «27 نوفمبر – 26 ديسمبر 2026» (year once when both ends share it, on both
 * ends when the cycle crosses a year). `cycleEnd` is the EXCLUSIVE end from
 * getCycleBounds, so the last shown day is the day before it.
 */
export function formatCycleRange(cycleStart: Date, cycleEnd: Date, isAr: boolean): string {
  const last = new Date(cycleEnd.getFullYear(), cycleEnd.getMonth(), cycleEnd.getDate() - 1);
  const names = isAr ? CYCLE_MONTHS_AR : CYCLE_MONTHS_EN;
  const sameYear = cycleStart.getFullYear() === last.getFullYear();
  const a = `${cycleStart.getDate()} ${names[cycleStart.getMonth()]}${sameYear ? '' : ' ' + cycleStart.getFullYear()}`;
  const b = `${last.getDate()} ${names[last.getMonth()]} ${last.getFullYear()}`;
  return `${a} – ${b}`;
}

/**
 * CRITICAL ARCHITECTURE FIX — BUG #2:
 *
 * Previously: Resolves a commitment's `dueDate` (day-of-month) into a calendar date,
 * BUT capped it at TODAY — meaning a historical bill due on day 1, entered on day 10,
 * would be recorded as "paid today" instead of "paid on day 1".
 *
 * NOW: Returns the ACTUAL due date calculated from the salary cycle, WITHOUT capping
 * at today. This allows retroactive entry of bills (user opens app on day 10, enters
 * a bill due day 1 that they already paid). The expense transaction gets recorded with
 * its TRUE date, not the entry date.
 *
 * User scenario:
 * - Salary day 1, user opens app on day 10
 * - They mark "Rent due 1st" as paid
 * - This creates an expense dated Sept 1, NOT Sept 10
 * - So September's balance is correct, October isn't polluted
 */
export function resolveCommitmentPaidDate(dueDate: string, salaryDay: number): string {
  const { cycleStart } = getCycleBounds(salaryDay);
  const clampDayInMonth = (y: number, m: number, d: number) =>
    Math.max(1, Math.min(d, new Date(y, m + 1, 0).getDate()));

  const rawDueDay = parseInt(dueDate, 10) || 1;
  const salaryDayClamped = Math.max(1, Math.min(salaryDay || 1, 31));

  let y = cycleStart.getFullYear();
  let m = cycleStart.getMonth();
  if (rawDueDay < salaryDayClamped) {
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }

  const resolved = new Date(y, m, clampDayInMonth(y, m, rawDueDay));
  resolved.setHours(0, 0, 0, 0);

  // NO LONGER CAP AT TODAY — return the actual due date, even if historical
  const yyyy = resolved.getFullYear();
  const mm = String(resolved.getMonth() + 1).padStart(2, '0');
  const dd = String(resolved.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * CORE ARCHITECTURE FIX — CRITICAL BUG #1 (continuation):
 *
 * Computes live "spent this cycle" for each saving box, from actual transactions,
 * instead of relying on the accumulated (and never-reset) box.spent field.
 *
 * KEY CHANGE: Now filters expenses by their OWN salary cycle (computed from their date),
 * not by "today's" salary cycle. This ensures historical expenses stay in their correct
 * month even if entered days/weeks later.
 */
export function computeLiveSpent(boxes: SavingBox[], transactions: Transaction[], salaryDay: number, cyclesAgo: number = 0): SavingBox[] {
  // P1-04: count only expenses inside the CURRENT salary cycle (or `cyclesAgo`
  // cycles back). The old check compared each expense with its OWN cycle, which
  // is always true, so every expense ever recorded kept adding up in its
  // category month after month and never started again from 0.
  const { cycleStart, cycleEnd } = getCycleBounds(salaryDay, cyclesAgo);
  const cycleExpenses = transactions.filter(t => {
    if (t.type !== 'expense') return false;
    const d = parseLocalDateOnly(t.date);
    return d >= cycleStart && d < cycleEnd;
  });

  return boxes.map(box => {
    const spent = cycleExpenses
      .filter(t => t.boxId ? t.boxId === box.id : (t.categoryAr === box.titleAr || t.categoryEn === box.titleEn))
      .reduce((sum, t) => sum + t.amount, 0);
    return { ...box, spent };
  });
}

export interface CommitmentsAdvice {
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  tone: 'warning' | 'success';
}

/**
 * The advice card on the dashboard. There used to be five "financial personas"
 * (only the debt/commitments one tied to the app's promise; the rest were
 * placeholders), chosen on a setup screen. The picker is gone (5 Dec 2026,
 * Khalid's decision): the card now always gives the commitments advice —
 * unpaid commitments (including overdue carried ones) first, or a success line.
 * Pure text from existing data; changes no number in the app.
 */
export function getCommitmentsAdvice(commitments: Commitment[]): CommitmentsAdvice {
  const unpaid = commitments.filter(c => !c.paid && c.active !== false);
  // Item 2d (lab): overdue (carried) payments are unpaid commitments too.
  const carriedCount = commitments.reduce((n, c) => n + (Array.isArray(c.carried) ? c.carried.length : 0), 0);
  const unpaidTotal = sumAmounts(unpaid) + sumCarriedCommitments(commitments);
  if (unpaid.length + carriedCount === 0) {
    return {
      titleAr: 'لا التزامات معلّقة',
      titleEn: 'No Pending Commitments',
      bodyAr: 'كل التزاماتك مسددة هذه الدورة — استمر بأولوية السداد المبكر قبل أي إنفاق إضافي.',
      bodyEn: 'All commitments are settled this cycle — keep prioritizing early repayment over extra spending.',
      tone: 'success'
    };
  }
  const n = unpaid.length + carriedCount;
  // Arabic number agreement (1 / 2 / 3–10 / 11+) and English singular/plural — the card
  // is now shown to everyone, so "1 التزامات" / "2 التزامات" would be seen by all.
  const countAr = n === 1 ? 'التزام واحد غير مسدّد'
    : n === 2 ? 'التزامان غير مسددين'
    : n <= 10 ? `${n} التزامات غير مسددة`
    : `${n} التزاماً غير مسدد`;
  return {
    titleAr: 'سدّد التزاماتك أولاً',
    titleEn: 'Pay Commitments First',
    bodyAr: `لديك ${countAr} بقيمة ${formatMoney(unpaidTotal, 'ar')}. هذه أولوية قبل أي صرف إضافي.`,
    bodyEn: `You have ${n} unpaid ${n === 1 ? 'commitment' : 'commitments'} totaling ${formatMoney(unpaidTotal, 'en')}. Settle ${n === 1 ? 'it' : 'these'} before discretionary spending.`,
    tone: 'warning'
  };
}

// ─────────────────────────────────────────────────────────────────────────
// Phase 1 — BNPL Guardian
//
// Rates the household's total monthly Buy-Now-Pay-Later burden against
// income using the debt-to-income guardrails commonly cited by consumer
// finance regulators for short-term unsecured obligations: under 20% is
// considered safe, 20–33% is a caution zone, 33%+ is a common distress
// threshold. This turns installment tracking from passive record-keeping
// into an active, proactive warning system — both a standing dashboard
// status and a live pre-purchase check before a new plan is even saved.
// ─────────────────────────────────────────────────────────────────────────

export type BnplLevel = 'safe' | 'caution' | 'danger';

export interface BnplGuardianStatus {
  level: BnplLevel;
  monthlyTotal: number;
  ratioPct: number;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
}

// P1-10: the level is decided on the EXACT ratio (19.5% is still "safe"); it used to be
// decided on the rounded whole number, so 19.5% became 20 and showed "caution".
// The shown percentage keeps one decimal for the same reason (19.5%, not 20%).
function bnplRawRatio(total: number, income: number): number {
  return income > 0 ? (total / income) * 100 : (total > 0 ? 100 : 0);
}
function bnplDisplayPct(raw: number): number {
  return Math.round(raw * 10) / 10;
}
function bnplLevelFromRatio(rawPct: number): BnplLevel {
  const EPS = 1e-9; // float noise only (e.g. 19.999999999999996 for an exact 20%)
  if (rawPct >= 33 - EPS) return 'danger';
  if (rawPct >= 20 - EPS) return 'caution';
  return 'safe';
}

/** Standing dashboard/installments-screen status: where does the user sit RIGHT NOW. */
export function getBnplGuardianStatus(installments: Installment[], monthlyIncome: number): BnplGuardianStatus {
  const active = installments.filter(i => i.remainingPayments > 0);
  const monthlyTotal = active.reduce((s, i) => s + i.monthlyPayment, 0);
  const rawRatio = bnplRawRatio(monthlyTotal, monthlyIncome);
  const ratioPct = bnplDisplayPct(rawRatio);
  const level = bnplLevelFromRatio(rawRatio);

  const copy: Record<BnplLevel, { titleAr: string; titleEn: string; bodyAr: string; bodyEn: string }> = {
    safe: {
      titleAr: 'حارس الدفع الآجل: وضع آمن',
      titleEn: 'BNPL Guardian: Safe',
      bodyAr: active.length === 0
        ? 'لا توجد خطط دفع آجل نشطة حالياً.'
        : `أقساطك الشهرية النشطة تمثل ${ratioPct}% من راتبك — ضمن الحد الآمن (أقل من 20%).`,
      bodyEn: active.length === 0
        ? 'No active pay-later plans right now.'
        : `Your active monthly installments are ${ratioPct}% of your salary — within the safe zone (under 20%).`,
    },
    caution: {
      titleAr: 'حارس الدفع الآجل: تنبيه',
      titleEn: 'BNPL Guardian: Caution',
      bodyAr: `أقساطك الشهرية النشطة تمثل ${ratioPct}% من راتبك — تجاوزت 20%. فكّر مرتين قبل أي خطة جديدة.`,
      bodyEn: `Your active monthly installments are ${ratioPct}% of your salary — above the 20% caution line. Think twice before a new plan.`,
    },
    danger: {
      titleAr: 'حارس الدفع الآجل: خطر',
      titleEn: 'BNPL Guardian: Danger',
      bodyAr: `أقساطك الشهرية النشطة تمثل ${ratioPct}% من راتبك — تجاوزت 33%، وهي عتبة تعثّر مالي شائعة. تجنّب أي التزام جديد الآن.`,
      bodyEn: `Your active monthly installments are ${ratioPct}% of your salary — over the common 33% distress threshold. Avoid any new plan right now.`,
    },
  };

  return { level, monthlyTotal, ratioPct, ...copy[level] };
}

/**
 * Pre-purchase check: projects the Guardian ratio if ONE MORE monthly
 * payment were added on top of existing active plans — so the warning
 * fires while the user is still filling the "add installment" form, before
 * the commitment is ever saved.
 */
export function projectBnplRatio(
  installments: Installment[],
  extraMonthlyPayment: number,
  monthlyIncome: number
): { level: BnplLevel; projectedRatioPct: number } {
  const active = installments.filter(i => i.remainingPayments > 0);
  const currentTotal = active.reduce((s, i) => s + i.monthlyPayment, 0);
  const projectedTotal = currentTotal + Math.max(0, extraMonthlyPayment);
  const rawRatio = bnplRawRatio(projectedTotal, monthlyIncome);
  return { level: bnplLevelFromRatio(rawRatio), projectedRatioPct: bnplDisplayPct(rawRatio) };
}

// ─────────────────────────────────────────────────────────────────────────
// Phase 1 — Zakat Box
//
// Estimates Zakat al-Mal due on the user's tracked SAVINGS (FinancialGoal
// balances — the closest thing this app models to "held wealth"; SavingBox
// entries are spending envelopes/budgets, not savings, so they're
// intentionally excluded). Nisab (the minimum-wealth threshold, traditionally
// 85g of gold) is approximated per currency since the app has no live gold
// price feed. This is explicitly labeled an ESTIMATE, not a religious
// ruling — it assumes the balance has been held a full lunar year and
// ignores debts owed, which a Sharia-accurate calculation requires.
// ─────────────────────────────────────────────────────────────────────────

// Zakat is hidden from the app for now (P1-11 decision): flip to true to bring the
// settings toggle, goals card, annual-report export and the Zakat Box name back.
export const ZAKAT_UI_ENABLED = false;

// P2-05: the Premium screen has no real payment processor behind it (the «subscribe» button
// only flips a local flag), so it stays unreachable. Flip to true only once billing exists.
export const PREMIUM_UI_ENABLED = false;

// While Zakat is hidden, a goal created earlier as the Zakat Box is not listed
// (the saved data is untouched, and it comes back if the flag is turned on).
export function visibleGoals<T extends { id: string }>(goals: T[]): T[] {
  return ZAKAT_UI_ENABLED ? goals : goals.filter(g => g.id !== 'zakat-box');
}

export function goalDisplayTitle(g: { id: string; titleAr: string; titleEn: string }, isAr: boolean): string {
  return isAr ? g.titleAr : g.titleEn;
}

const ZAKAT_NISAB_BY_CURRENCY: Record<string, number> = {
  SAR: 17400, USD: 4650, EUR: 4300, GBP: 3700, AED: 17100, EGP: 145000,
};
const ZAKAT_RATE = 0.025; // 2.5% — the standard rate for Zakat al-Mal

export interface ZakatEstimate {
  eligible: boolean;
  totalSavings: number;
  nisab: number;
  suggestedAmount: number;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
}

// ─────────────────────────────────────────────────────────────────────────
// Phase 2 — Social Bill Splitting
//
// Turns a bill the user paid in full into shares owed by other people
// (tracked family members OR ad-hoc friends who don't use the app at all).
// This is the phase's designed "network effect" growth channel: the share
// message below is built so it makes sense to a total stranger who has
// never opened SafeSpend — the app's name rides along into a WhatsApp/SMS
// thread it was never installed in.
// ─────────────────────────────────────────────────────────────────────────

/** Equal split of a bill's total across N people, including the payer. Rounds to cents. */
export function computeEqualSplit(total: number, peopleCountIncludingPayer: number): number {
  if (peopleCountIncludingPayer <= 0) return 0;
  // M41 fix: the "Split Equally" button in the UI calls this directly, and
  // was able to bypass the bill-total form field's HTML `min` validation
  // entirely (a negative total was never re-checked here), producing a
  // negative per-person "amount owed" -- a share of a bill can never
  // legitimately be negative. Clamp the total to zero as a floor so a bad
  // input produces a harmless 0 split instead of propagating a negative
  // amount into BillSplit records and reminder messages.
  const safeTotal = Math.max(0, total);
  return Math.round((safeTotal / peopleCountIncludingPayer) * 100) / 100;
}

/** Sum still owed to the user across ALL splits (every unsettled participant, every split). */
export function getTotalOwedToUser(splits: BillSplit[]): number {
  return splits.reduce(
    (sum, s) => sum + s.participants.filter(p => !p.settled).reduce((a, p) => a + p.amountOwed, 0),
    0
  );
}

/**
 * Builds a standalone, friendly reminder message for ONE participant —
 * readable and actionable even by someone who has never heard of SafeSpend.
 * Meant to be dropped into navigator.share() or copied straight into a chat.
 */
export function buildSplitShareText(
  split: BillSplit,
  participant: SplitParticipant,
  lang: AppLanguage,
  currencyCode: string
): string {
  const amountStr = formatMoney(participant.amountOwed, lang, currencyCode);
  const name = lang === 'ar' ? participant.nameAr : participant.nameEn;
  const title = lang === 'ar' ? split.titleAr : split.titleEn;
  return lang === 'ar'
    ? `مرحباً ${name}، تذكير بسيط: عليك ${amountStr} من فاتورة "${title}". تابعت المبلغ عبر تطبيق SafeSpend 🙂`
    : `Hey ${name}, quick reminder: you owe ${amountStr} for "${title}". Tracked with the SafeSpend app 🙂`;
}

// ─────────────────────────────────────────────────────────────────────────
// Phase 3 — Open Banking + Kids Card (DEMO PREVIEW)
//
// No real bank or card-issuing integration exists yet (see the `demo: true`
// comment in types.ts for why, and which licensed partners the real
// integration would go through). These helpers only ever produce clearly
// fake, locally-generated data — never call, mimic, or hint at a real bank
// API request.
// ─────────────────────────────────────────────────────────────────────────

/** A random 4-digit string for a simulated account/card number tail. Not tied to any real instrument. */
function randomLast4(): string {
  return String(Math.floor(1000 + Math.abs(Math.sin(Date.now() % 10000)) * 8999)).slice(0, 4);
}

export function createDemoLinkedAccount(index: number, lang: AppLanguage): LinkedBankAccount {
  const now = todayLocalISO();
  return {
    id: `demo-acct-${Date.now()}-${index}`,
    labelAr: `حساب تجريبي ${index}`,
    labelEn: `Demo Account ${index}`,
    last4: randomLast4(),
    balance: Math.round((500 + Math.abs(Math.sin(index + Date.now())) * 9500) * 100) / 100,
    connectedAt: now,
    demo: true,
  };
}

export function getLinkedAccountsTotal(accounts: LinkedBankAccount[]): number {
  return accounts.reduce((sum, a) => sum + a.balance, 0);
}

export function createDemoKidsCard(familyMemberId: string, spendingLimit: number): KidsCard {
  return {
    id: `demo-card-${Date.now()}`,
    familyMemberId,
    last4: randomLast4(),
    spendingLimit,
    active: true,
    demo: true,
  };
}

export function getZakatEstimate(goals: FinancialGoal[], currencyCode: string): ZakatEstimate {
  const rawTotalSavings = goals.filter(g => g.id !== 'zakat-box').reduce((s, g) => s + g.current, 0);
  // M28 fix: repeated float addition above can leave totalSavings a hair
  // below the true value (e.g. 17399.999999999998 instead of 17400) purely
  // from IEEE754 rounding drift, not because the user actually has less
  // saved. A strict `>=` against the nisab threshold would then wrongly
  // report "not eligible" right at the boundary. Round to the nearest cent
  // (the same precision money is ever displayed/stored at in this app)
  // before comparing, so genuine cent-for-cent equality at the threshold is
  // never lost to float noise.
  const totalSavings = Math.round(rawTotalSavings * 100) / 100;
  const nisab = ZAKAT_NISAB_BY_CURRENCY[currencyCode] ?? ZAKAT_NISAB_BY_CURRENCY.SAR;
  const eligible = totalSavings >= nisab;
  const suggestedAmount = eligible ? Math.round(totalSavings * ZAKAT_RATE * 100) / 100 : 0;

  return {
    eligible,
    totalSavings,
    nisab,
    suggestedAmount,
    titleAr: 'تقدير الزكاة',
    titleEn: 'Zakat Estimate',
    bodyAr: eligible
      ? `مدخراتك المتتبعة (${formatMoney(totalSavings, 'ar', currencyCode)}) تجاوزت النصاب التقديري (${formatMoney(nisab, 'ar', currencyCode)}). زكاة تقديرية بنسبة 2.5%: ${formatMoney(suggestedAmount, 'ar', currencyCode)}. هذا تقدير مبسّط وليس فتوى — راجع حاسبة زكاة معتمدة قبل الدفع.`
      : `مدخراتك المتتبعة (${formatMoney(totalSavings, 'ar', currencyCode)}) لم تبلغ النصاب التقديري بعد (${formatMoney(nisab, 'ar', currencyCode)}) — لا زكاة مستحقة حالياً حسب هذا التقدير.`,
    bodyEn: eligible
      ? `Your tracked savings (${formatMoney(totalSavings, 'en', currencyCode)}) exceed the estimated nisab (${formatMoney(nisab, 'en', currencyCode)}). Estimated Zakat at 2.5%: ${formatMoney(suggestedAmount, 'en', currencyCode)}. This is a simplified estimate, not a religious ruling — verify with a certified Zakat calculator before paying.`
      : `Your tracked savings (${formatMoney(totalSavings, 'en', currencyCode)}) haven't reached the estimated nisab yet (${formatMoney(nisab, 'en', currencyCode)}) — no Zakat is due on this estimate right now.`,
  };
}

// ---------------------------------------------------------------------------
// Amount input parsing (Arabic-Indic / Persian digits, Arabic decimal mark,
// decimal comma, thousands separators). Pure function — no side effects.
// ---------------------------------------------------------------------------
export const MAX_AMOUNT = 1_000_000_000;

export type ParsedAmount =
  | { ok: true; value: number }
  | { ok: false; reason: 'invalid' | 'too_big' };

export function parseAmountInput(raw: string): ParsedAmount {
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid' };
  let s = toAsciiDigits(raw)
    // every writing system's digits -> Western (see toAsciiDigits)
    // Arabic decimal separator ٫ -> '.'; Arabic thousands ٬ and comma ، -> ','
    .replace(/[٫．。]/g, '.')
    .replace(/[٬،，]/g, ',')
    // spaces, NBSP, narrow NBSP, bidi/RTL marks
    .replace(/[\s  ‎‏‪-‮⁦-⁩]/g, '');
  if (s === '') return { ok: false, reason: 'invalid' };

  if (s.includes(',')) {
    if (s.includes('.')) {
      s = s.replace(/,/g, '');                       // "1,500.50" -> thousands
    } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
      s = s.replace(/,/g, '');                       // "1,500" -> 1500
    } else if (/^\d+,\d{1,2}$/.test(s)) {
      s = s.replace(',', '.');                       // "35,5" -> 35.5
    } else {
      return { ok: false, reason: 'invalid' };
    }
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, reason: 'invalid' };
  const value = Number(s);
  if (!Number.isFinite(value) || value <= 0) return { ok: false, reason: 'invalid' };
  if (value > MAX_AMOUNT) return { ok: false, reason: 'too_big' };
  return { ok: true, value };
}

/** Lenient numeric value of a typed amount: parsed value, or 0 while the text is empty/partial/invalid. */
export function lenientAmount(raw: string): number {
  const r = parseAmountInput(raw);
  return r.ok ? r.value : 0;
}


// ---------------------------------------------------------------------------
// Item 2c (lab): paying a late payment can be undone (market: TimelyBills
// "mark unpaid", undo toast). Pure functions so they can be simulated.
// ---------------------------------------------------------------------------
const round2 = (n: number) => Math.round(n * 100) / 100;

// Record a carried (late) payment as paid. Returns null when it cannot apply.
export function payCarriedPayment(inst: Installment, carriedId: string, txId: string, todayIso: string): Installment | null {
  if (inst.remainingPayments <= 0) return null;
  const list = Array.isArray(inst.carried) ? inst.carried : [];
  const c = list.find(x => x.id === carriedId);
  if (!c) return null;
  const newPaid = Math.min(inst.total, inst.paidAmount + inst.monthlyPayment);
  const rec: PaidCarriedRecord = {
    carried: c, txId, paidOn: todayIso, amount: inst.monthlyPayment, total: inst.total,
    applied: round2(newPaid - inst.paidAmount),
  };
  return {
    ...inst,
    paidAmount: newPaid,
    remainingPayments: inst.remainingPayments - 1,
    carried: list.filter(x => x.id !== carriedId),
    paidCarried: [rec, ...(Array.isArray(inst.paidCarried) ? inst.paidCarried : [])].slice(0, 6),
  };
}

export type UndoCarriedResult = { inst: Installment; txId: string } | { error: 'missing' | 'edited' };

// Undo a recorded late payment: the payment returns to "overdue" with its
// original date/extension/note; paid and remaining counters step back; the
// caller deletes the transaction `txId`. Refuses if the plan was edited since.
export function undoCarriedPayment(inst: Installment, carriedId: string): UndoCarriedResult {
  const recs = Array.isArray(inst.paidCarried) ? inst.paidCarried : [];
  const rec = recs.find(r => r.carried.id === carriedId);
  if (!rec) return { error: 'missing' };
  if (inst.monthlyPayment !== rec.amount || inst.total !== rec.total
      || inst.remainingPayments + 1 > inst.totalPayments || inst.paidAmount + 0.005 < rec.applied) {
    return { error: 'edited' };
  }
  const carried = Array.isArray(inst.carried) ? [...inst.carried] : [];
  if (!carried.some(c => c.id === rec.carried.id)) carried.push(rec.carried);
  carried.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    inst: {
      ...inst,
      paidAmount: round2(inst.paidAmount - rec.applied),
      remainingPayments: inst.remainingPayments + 1,
      carried,
      paidCarried: recs.filter(r => r.carried.id !== carriedId),
    },
    txId: rec.txId,
  };
}

// Item 3 (lab): "No longer due" for a late installment payment (it was paid
// outside the app). No transaction is created and the amount stops being
// reserved. In the plan it counts as paid (counters step forward) so the
// plan never grows past its real number of payments. Restorable.
export function dismissCarriedPayment(inst: Installment, carriedId: string, todayIso: string): Installment | null {
  if (inst.remainingPayments <= 0) return null;
  const list = Array.isArray(inst.carried) ? inst.carried : [];
  const c = list.find(x => x.id === carriedId);
  if (!c) return null;
  const newPaid = Math.min(inst.total, inst.paidAmount + inst.monthlyPayment);
  const rec: DismissedCarriedRecord = {
    carried: c, dismissedOn: todayIso, amount: inst.monthlyPayment, total: inst.total,
    applied: round2(newPaid - inst.paidAmount),
  };
  return {
    ...inst,
    paidAmount: newPaid,
    remainingPayments: inst.remainingPayments - 1,
    carried: list.filter(x => x.id !== carriedId),
    dismissedCarried: [rec, ...(Array.isArray(inst.dismissedCarried) ? inst.dismissedCarried : [])].slice(0, 6),
  };
}

export type RestoreDismissedResult = { inst: Installment } | { error: 'missing' | 'edited' };

// Reverse "no longer due": the payment is overdue again with its original
// date/extension/note. Refuses if the plan was edited since.
export function restoreDismissedCarriedPayment(inst: Installment, carriedId: string): RestoreDismissedResult {
  const recs = Array.isArray(inst.dismissedCarried) ? inst.dismissedCarried : [];
  const rec = recs.find(r => r.carried.id === carriedId);
  if (!rec) return { error: 'missing' };
  if (inst.monthlyPayment !== rec.amount || inst.total !== rec.total
      || inst.remainingPayments + 1 > inst.totalPayments || inst.paidAmount + 0.005 < rec.applied) {
    return { error: 'edited' };
  }
  const carried = Array.isArray(inst.carried) ? [...inst.carried] : [];
  if (!carried.some(c => c.id === rec.carried.id)) carried.push(rec.carried);
  carried.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    inst: {
      ...inst,
      paidAmount: round2(inst.paidAmount - rec.applied),
      remainingPayments: inst.remainingPayments + 1,
      carried,
      dismissedCarried: recs.filter(r => r.carried.id !== carriedId),
    },
  };
}

// Cancel an extension: the payment goes back to its original date (and shows
// as overdue again if that date has passed). `carriedId` omitted = this
// cycle's own payment.
export function cancelInstallmentExtension(inst: Installment, carriedId?: string): Installment {
  if (carriedId) {
    return { ...inst, carried: (Array.isArray(inst.carried) ? inst.carried : []).map(c => c.id === carriedId ? { ...c, extendedTo: undefined, note: undefined } : c) };
  }
  return { ...inst, extendedTo: undefined, extendNote: undefined };
}


// ---------------------------------------------------------------------------
// Item 2d (lab): overdue commitments never vanish, and stay reserved.
// Same engine as installments (Item 2): an unpaid commitment at the start of
// a new salary cycle becomes a carried payment instead of being silently
// reset. Unlike installments, carried commitments are RESERVED from the
// salary (they lower the daily number) until paid or dismissed.
// Pure functions so they can be simulated against the real code.
// ---------------------------------------------------------------------------

// The salary-cycle key ("year-zeroBasedMonth") that contains `today`.
// Identical to the inline function the cycle-roll effect in App.tsx used.
export function getCycleKey(salaryDay: number, today: Date = new Date()): string {
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const effectiveSalaryDay = Math.min(salaryDay, dim(year, month));
  if (day >= effectiveSalaryDay) return `${year}-${month}`;
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear = month === 0 ? year - 1 : year;
  return `${prevYear}-${prevMonth}`;
}

// Start-of-cycle roll for ONE commitment. Replaces the old blanket
// "paid = false" reset. Idempotent through c.cycleKey. For each cycle from the
// commitment's own cycle up to (not including) the current one, an unpaid
// payment becomes a carried overdue payment (once per cycle; never again for a
// cycle already carried, paid or dismissed). `carry = false` keeps the old
// plain reset (used when the roll was caused by editing the salary day, not
// by time passing, so a settings change can never invent debts).
export function rollCommitmentToCycle(
  c: Commitment, fallbackKey: string, currentKey: string, salaryDay: number, carry: boolean = true
): Commitment {
  const from = c.cycleKey || fallbackKey;
  if (!from || from === currentKey || !parseCycleKey(from) || !parseCycleKey(currentKey)) {
    return c.cycleKey === currentKey ? c : { ...c, cycleKey: currentKey };
  }
  const carried: CarriedCommitment[] = Array.isArray(c.carried) ? [...c.carried] : [];
  if (carry && c.active !== false) {
    const dueDay = Math.min(Math.max(parseInt(c.dueDate, 10) || 1, 1), 31);
    const paidRecs = Array.isArray(c.paidCarried) ? c.paidCarried : [];
    const dismissed = Array.isArray(c.dismissedCarried) ? c.dismissedCarried : [];
    let k = from; let first = true; let guard = 0;
    while (k !== currentKey && guard++ < 120) {
      const unpaid = first ? !c.paid : true;
      const known = carried.some(x => x.cycleKey === k)
        || paidRecs.some(x => x.carried.cycleKey === k)
        || dismissed.some(x => x.carried.cycleKey === k);
      if (unpaid && !known) {
        carried.push({ id: `cc-${c.id}-${k}`, cycleKey: k, dueDate: isoDate(dueDateInCycle(k, dueDay, salaryDay)), amount: c.amount });
      }
      first = false; k = nextCycleKey(k);
    }
  }
  return { ...c, carried, paid: false, linkedTxId: undefined, cycleKey: currentKey };
}

// Total carried (overdue) commitment amounts. Reserved from the salary no
// matter whether the commitment itself is active (deactivating it does not
// erase what is already owed).
export function sumCarriedCommitments(commitments: Commitment[]): number {
  let total = 0;
  for (const c of commitments) {
    if (Array.isArray(c.carried)) for (const x of c.carried) total += x.amount;
  }
  return Math.round(total * 100) / 100;
}

export interface CommitmentCarriedRow {
  key: string; commId: string; carriedId: string;
  titleAr: string; titleEn: string; amount: number;
  dueDate: Date; extendedTo?: Date; note?: string;
  status: InstRowStatus; daysLate: number;
}
// Every carried commitment payment, with its status today.
export function getCommitmentCarriedRows(commitments: Commitment[], today: Date = new Date()): CommitmentCarriedRow[] {
  const t = startOfDay(today);
  const rows: CommitmentCarriedRow[] = [];
  for (const c of commitments) {
    if (!Array.isArray(c.carried)) continue;
    for (const x of c.carried) {
      const due = parseIso(x.dueDate);
      const ext = x.extendedTo ? parseIso(x.extendedTo) : undefined;
      const eff = ext || due;
      const status: InstRowStatus = eff < t ? 'overdue' : eff.getTime() === t.getTime() ? 'dueToday' : 'due';
      rows.push({
        key: x.id, commId: c.id, carriedId: x.id, titleAr: c.titleAr, titleEn: c.titleEn, amount: x.amount,
        dueDate: due, extendedTo: ext, note: x.note, status, daysLate: status === 'overdue' ? dayDiff(eff, t) : 0,
      });
    }
  }
  return rows.sort((a, b) => (a.extendedTo || a.dueDate).getTime() - (b.extendedTo || b.dueDate).getTime());
}

// Record a carried commitment payment as paid (the caller creates the
// transaction `txId`). Remembered in paidCarried so it can be undone.
export function payCarriedCommitment(c: Commitment, carriedId: string, txId: string, paidOn: string): Commitment | null {
  const list = Array.isArray(c.carried) ? c.carried : [];
  const x = list.find(i => i.id === carriedId);
  if (!x) return null;
  const rec: PaidCarriedCommitment = { carried: x, txId, paidOn };
  return {
    ...c,
    carried: list.filter(i => i.id !== carriedId),
    paidCarried: [rec, ...(Array.isArray(c.paidCarried) ? c.paidCarried : [])].slice(0, 6),
  };
}

export type UndoCarriedCommitmentResult = { comm: Commitment; txId: string } | { error: 'missing' };

// Undo a recorded late payment: it returns to "overdue" with its original
// date, amount, extension and note; the caller deletes the transaction.
export function undoPaidCarriedCommitment(c: Commitment, carriedId: string): UndoCarriedCommitmentResult {
  const recs = Array.isArray(c.paidCarried) ? c.paidCarried : [];
  const rec = recs.find(r => r.carried.id === carriedId);
  if (!rec) return { error: 'missing' };
  const carried = Array.isArray(c.carried) ? [...c.carried] : [];
  if (!carried.some(x => x.id === rec.carried.id)) carried.push(rec.carried);
  carried.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { comm: { ...c, carried, paidCarried: recs.filter(r => r.carried.id !== carriedId) }, txId: rec.txId };
}

// "No longer due" (already paid earlier, or the commitment was cancelled):
// no transaction, and the amount stops being reserved. Recoverable.
export function dismissCarriedCommitment(c: Commitment, carriedId: string, dismissedOn: string): Commitment | null {
  const list = Array.isArray(c.carried) ? c.carried : [];
  const x = list.find(i => i.id === carriedId);
  if (!x) return null;
  const rec: DismissedCarriedCommitment = { carried: x, dismissedOn };
  return {
    ...c,
    carried: list.filter(i => i.id !== carriedId),
    dismissedCarried: [rec, ...(Array.isArray(c.dismissedCarried) ? c.dismissedCarried : [])].slice(0, 6),
  };
}

export function restoreDismissedCarriedCommitment(c: Commitment, carriedId: string): Commitment | null {
  const recs = Array.isArray(c.dismissedCarried) ? c.dismissedCarried : [];
  const rec = recs.find(r => r.carried.id === carriedId);
  if (!rec) return null;
  const carried = Array.isArray(c.carried) ? [...c.carried] : [];
  if (!carried.some(x => x.id === rec.carried.id)) carried.push(rec.carried);
  carried.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { ...c, carried, dismissedCarried: recs.filter(r => r.carried.id !== carriedId) };
}

export function extendCarriedCommitment(c: Commitment, carriedId: string, extendedTo: string, note?: string): Commitment {
  return { ...c, carried: (Array.isArray(c.carried) ? c.carried : []).map(x => x.id === carriedId ? { ...x, extendedTo, note } : x) };
}
export function cancelCarriedCommitmentExtension(c: Commitment, carriedId: string): Commitment {
  return { ...c, carried: (Array.isArray(c.carried) ? c.carried : []).map(x => x.id === carriedId ? { ...x, extendedTo: undefined, note: undefined } : x) };
}
