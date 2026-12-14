import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { AppLanguage, Transaction, OtherIncomeType, FinancialGoal } from '../types';
import {
  OTHER_INCOME_TYPES,
  isOtherIncome,
  sumOtherIncomeForCycle,
  getCycleBounds,
  typedAmountEvent,
  parseAmountInput,
  todayLocalISO,
  formatMoney,
} from '../utils';
import { EMOJI_SECTIONS } from '../emojiSections';

// «دخل آخر» (lab): money that came in besides the salary — a withdrawal from
// savings, a loan, an investment return, a bonus… One shared section used by the
// «الدخل» screen.

interface Props {
  lang: AppLanguage;
  currency: string;
  showBalances: boolean;
  salaryDay: number;
  transactions: Transaction[];
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  /** Savings goals (optional). With these, a savings-type income points to «الأهداف» for withdrawals,
      and deleting an income that was a withdrawal from a goal gives the amount back to that goal. */
  goals?: FinancialGoal[];
  setGoals?: React.Dispatch<React.SetStateAction<FinancialGoal[]>>;
  onOpenGoals?: () => void;
}

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const OtherIncomeSection: React.FC<Props> = ({
  lang, currency, showBalances, salaryDay, transactions, setTransactions, goals = [], setGoals, onOpenGoals,
}) => {
  const isAr = lang === 'ar';
  const today = todayLocalISO();
  const { cycleStart, cycleEnd } = getCycleBounds(salaryDay);
  const minDate = isoOf(cycleStart);
  const maxDate = isoOf(new Date(cycleEnd.getFullYear(), cycleEnd.getMonth(), cycleEnd.getDate() - 1));

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<OtherIncomeType>('savings');
  const [name, setName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [icon, setIcon] = useState('💰');
  const [iconTouched, setIconTouched] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const typeDef = OTHER_INCOME_TYPES.find(t => t.id === type)!;
  const totals = useMemo(() => sumOtherIncomeForCycle(transactions, salaryDay), [transactions, salaryDay]);
  const items = useMemo(() => {
    return transactions
      .filter(t => isOtherIncome(t) && t.date >= minDate && t.date <= maxDate)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, minDate, maxDate]);

  const money = (n: number) => (showBalances ? formatMoney(n, lang, currency) : '•••');

  const pickType = (id: OtherIncomeType) => {
    setType(id);
    if (!iconTouched) setIcon(OTHER_INCOME_TYPES.find(t => t.id === id)!.emoji);
  };

  const resetForm = () => {
    setType('savings'); setName(''); setAmountText(''); setIcon('💰'); setIconTouched(false);
    setShowPicker(false); setSearch(''); setDate(today); setError('');
  };

  const handleSave = () => {
    const parsed = parseAmountInput(amountText);
    if (!parsed.ok) {
      setError((parsed as { reason: string }).reason === 'too_big'
        ? (isAr ? 'المبلغ كبير جداً.' : 'Amount is too large.')
        : (isAr ? 'اكتب مبلغاً صحيحاً أكبر من صفر.' : 'Enter a valid amount greater than zero.'));
      return;
    }
    const d = date || today;
    if (d < minDate || d > maxDate) {
      setError(isAr ? 'التاريخ يجب أن يكون داخل الشهر الحالي (من يوم الراتب إلى الراتب القادم).' : 'The date must fall inside the current salary month.');
      return;
    }
    const cleanName = name.trim().slice(0, 40);
    const tx: Transaction = {
      id: `oi-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      titleAr: cleanName || typeDef.ar,
      titleEn: cleanName || typeDef.en,
      categoryAr: typeDef.ar,
      categoryEn: typeDef.en,
      amount: (parsed as { value: number }).value,
      type: 'income',
      date: d,
      icon,
      incomeSource: 'other',
      incomeType: type,
    };
    setTransactions(prev => [tx, ...prev]);
    setSavedMsg(d > today
      ? (isAr ? `أُضيف الدخل. يُحسب من يوم ${d}.` : `Income added. It counts from ${d}.`)
      : (isAr ? 'أُضيف الدخل. يظهر أثره في رقم اليوم.' : "Income added. It shows in today's number."));
    resetForm();
    setOpen(false);
  };

  const handleDelete = (id: string) => {
    const gone = transactions.find(t => t.id === id);
    if (gone?.goalId && setGoals) {
      // it was a withdrawal from a goal: give the amount back to that goal (if it still exists)
      setGoals(prev => prev.map(g => g.id === gone.goalId ? { ...g, current: g.current + gone.amount } : g));
    }
    setTransactions(prev => prev.filter(t => t.id !== id));
    setConfirmDeleteId(null);
    setSavedMsg('');
  };

  const cell = (emoji: string) => (
    <button
      key={emoji}
      type="button"
      onClick={() => { setIcon(emoji); setIconTouched(true); setShowPicker(false); }}
      className={`p-1.5 rounded-lg border flex items-center justify-center text-[17px] leading-none transition-all ${
        icon === emoji ? 'bg-emerald-500 border-emerald-400' : 'bg-[#020d0a] border-emerald-950 hover:border-emerald-800'
      }`}
    >
      {emoji}
    </button>
  );

  const pickerBody = () => {
    const q = search.trim().toLowerCase();
    if (q !== '') {
      const hits = EMOJI_SECTIONS.flatMap(s =>
        s.items.filter(([e, k]) => k.includes(q) || e === q || s.ar.includes(q) || s.en.toLowerCase().includes(q)).map(([e]) => e)
      );
      return hits.length === 0
        ? <p className="text-[10px] text-slate-500 text-center py-6">{isAr ? 'لا توجد نتائج' : 'No results'}</p>
        : <div className="grid grid-cols-6 gap-1.5">{hits.map(cell)}</div>;
    }
    return EMOJI_SECTIONS.map(s => (
      <div key={s.en} className="mb-2.5">
        <p className="text-[9px] text-emerald-500/70 font-bold mb-1.5 sticky top-0 bg-[#041210] py-0.5">{isAr ? s.ar : s.en}</p>
        <div className="grid grid-cols-6 gap-1.5">{s.items.map(([e]) => cell(e))}</div>
      </div>
    ));
  };

  return (
    <div className="bg-[#051613] rounded-2xl border border-emerald-950 p-4 flex flex-col gap-3 text-xs" data-testid="other-income-section" dir={isAr ? 'rtl' : 'ltr'}>
      <div>
        <h4 className="text-[11px] text-emerald-400 font-bold uppercase tracking-wider mb-0.5">
          {isAr ? 'دخل آخر هذا الشهر' : 'Other income this month'}
        </h4>
        <p className="text-[10px] text-slate-400 leading-relaxed">
          {isAr
            ? 'مبلغ جاءك غير الراتب: سحبت من ادخارك، استلفت، عائد استثمار، مكافأة… يُضاف إلى ما تصرفه هذا الشهر فقط.'
            : 'Money that came in besides your salary: savings withdrawal, a loan, an investment return, a bonus… It adds to this month only.'}
        </p>
      </div>

      {(totals.counted > 0 || totals.upcoming > 0) && (
        <div className="flex flex-col gap-1" data-testid="oi-total">
          {totals.counted > 0 && (
            <div className="flex justify-between items-center" data-testid="oi-received">
              <span className="text-slate-400">{isAr ? 'المستلَم هذا الشهر' : 'Received this month'}</span>
              <span className="font-bold font-mono text-emerald-400">+{money(totals.counted)}</span>
            </div>
          )}
          {totals.upcoming > 0 && (
            <div className="flex justify-between items-center" data-testid="oi-upcoming">
              <span className="text-slate-400">{isAr ? 'قادم بتاريخ لاحق' : 'Dated later'}</span>
              <span className="font-bold font-mono text-slate-300">{money(totals.upcoming)}</span>
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="flex flex-col gap-1.5" data-testid="oi-list">
          {items.map(it => (
            <div key={it.id} className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-emerald-950/10 border border-emerald-950/60" data-testid="oi-item">
              <div className="flex items-center gap-2.5">
                <span className="text-lg leading-none">{it.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-bold text-slate-100 truncate">{isAr ? it.titleAr : it.titleEn}</div>
                  <div className="text-[10px] text-slate-400 font-sans">
                    {isAr ? it.categoryAr : it.categoryEn} • {it.date}{it.date > today ? (isAr ? ' • قادم' : ' • upcoming') : ''}
                  </div>
                </div>
                <span className="font-mono font-bold text-emerald-400 text-[11px]">+{money(it.amount)}</span>
                <button
                  type="button"
                  data-testid={`oi-del-${it.id}`}
                  aria-label={isAr ? 'حذف' : 'Delete'}
                  onClick={() => setConfirmDeleteId(it.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              {confirmDeleteId === it.id && (
                <div className="flex flex-col gap-1.5 p-2 rounded-lg bg-rose-500/5 border border-rose-500/20" data-testid="oi-del-confirm">
                  <p className="text-[10px] text-slate-300 leading-relaxed">
                    {it.goalId
                      ? (isAr ? 'حذف هذا الدخل؟ يُعاد المبلغ إلى رصيد الهدف ويُعاد حساب رقم اليوم.' : "Delete this income? The amount goes back to the goal's balance and today's number is recalculated.")
                      : (isAr ? 'حذف هذا الدخل؟ يُعاد حساب رقم اليوم.' : "Delete this income? Today's number is recalculated.")}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" data-testid="oi-del-yes" onClick={() => handleDelete(it.id)}
                      className="py-1.5 rounded-lg bg-rose-500/80 text-white font-bold text-[10px]">{isAr ? 'نعم، احذفه' : 'Yes, delete'}</button>
                    <button type="button" data-testid="oi-del-no" onClick={() => setConfirmDeleteId(null)}
                      className="py-1.5 rounded-lg bg-emerald-950/60 text-slate-200 font-bold text-[10px]">{isAr ? 'إبقاؤه' : 'Keep'}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {savedMsg && !open && (
        <p className="text-[10px] text-emerald-400 leading-relaxed" data-testid="oi-saved">{savedMsg}</p>
      )}

      {!open ? (
        <button
          type="button"
          data-testid="oi-add-btn"
          onClick={() => { setOpen(true); setSavedMsg(''); }}
          className="w-full py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 min-h-[44px]"
        >
          <Plus size={14} />
          {isAr ? 'إضافة دخل' : 'Add income'}
        </button>
      ) : (
        <div className="flex flex-col gap-3 p-3 rounded-xl bg-[#041210] border border-emerald-900/60" data-testid="oi-form">
          <div>
            <label className="text-[10px] text-emerald-400 font-bold block mb-1.5">{isAr ? 'نوع الدخل' : 'Income type'}</label>
            <div className="flex flex-wrap gap-1.5">
              {OTHER_INCOME_TYPES.map(t => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`oi-type-${t.id}`}
                  onClick={() => pickType(t.id)}
                  className={`px-3 py-1.5 rounded-full border text-[11px] font-bold flex items-center gap-1 min-h-[36px] ${
                    type === t.id ? 'bg-emerald-500 text-[#030d0a] border-emerald-400' : 'bg-[#020d0a] text-slate-300 border-emerald-950'
                  }`}
                >
                  <span>{t.emoji}</span>{isAr ? t.ar : t.en}
                </button>
              ))}
            </div>
          </div>

          {type === 'savings' && goals.length > 0 && (
            <div className="text-[10px] text-slate-300 leading-relaxed p-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20 flex flex-col gap-1.5" data-testid="oi-goal-hint">
              <span>{isAr ? 'سحبت من هدف ادخار؟ اسحب من شاشة «الأهداف» ليُنقص رصيد الهدف ويُسجَّل هنا تلقائياً.' : 'Did you take it from a savings goal? Withdraw from the Goals screen so the goal balance drops and it is recorded here automatically.'}</span>
              {onOpenGoals && (
                <button type="button" data-testid="oi-open-goals" onClick={onOpenGoals}
                  className="self-start px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                  {isAr ? 'فتح الأهداف' : 'Open Goals'}
                </button>
              )}
            </div>
          )}

          {type === 'loan' && (
            <p className="text-[10px] text-amber-400 leading-relaxed p-2 rounded-lg bg-amber-500/5 border border-amber-500/20" data-testid="oi-loan-hint">
              {isAr
                ? 'هذا المبلغ مستلَف وعليك سداده. أضِف سداده في «الالتزامات» ليُحجز من راتبك.'
                : 'This money is borrowed and must be repaid. Add the repayment under Commitments so it is reserved from your salary.'}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] text-emerald-400 font-bold">{isAr ? 'الاسم (اختياري)' : 'Name (optional)'}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="oi-icon-btn"
                aria-label={isAr ? 'تغيير الأيقونة' : 'Change icon'}
                onClick={() => setShowPicker(v => !v)}
                className="w-11 h-11 shrink-0 rounded-xl bg-[#020d0a] border border-emerald-950 text-xl flex items-center justify-center"
              >
                {icon}
              </button>
              <input
                type="text"
                data-testid="oi-name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder={isAr ? `مثال: ${typeDef.ar === 'ادخار' ? 'سحب من التوفير' : typeDef.ar}` : `e.g. ${typeDef.en}`}
                className="w-full px-3 py-2.5 bg-[#020d0a] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {showPicker && (
            <div data-testid="oi-picker">
              <div className="relative mb-2">
                <Search size={12} className={`absolute top-1/2 -translate-y-1/2 text-slate-500 ${isAr ? 'right-2.5' : 'left-2.5'}`} />
                <input
                  type="text"
                  data-testid="oi-icon-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث عن أيقونة...' : 'Search icon...'}
                  className={`w-full py-1.5 bg-[#020d0a] border border-emerald-950 rounded-lg text-[10px] text-white focus:outline-none focus:border-emerald-600 ${isAr ? 'pr-7 pl-2.5' : 'pl-7 pr-2.5'}`}
                />
              </div>
              <div className="h-[165px] overflow-y-auto overflow-x-hidden pr-1">{pickerBody()}</div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] text-emerald-400 font-bold">{isAr ? 'المبلغ' : 'Amount'}</label>
            <input
              type="text"
              inputMode="decimal" dir="ltr"
              data-testid="oi-amount"
              value={amountText}
              onChange={(e) => { setAmountText(typedAmountEvent(e)); setError(''); }}
              placeholder="0"
              className="w-full rtl:text-right px-3 py-2.5 bg-[#020d0a] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] text-emerald-400 font-bold">{isAr ? 'تاريخ الاستلام' : 'Date received'}</label>
            <input
              type="date"
              data-testid="oi-date"
              value={date}
              min={minDate}
              max={maxDate}
              onChange={(e) => { setDate(e.target.value); setError(''); }}
              className="w-full px-3 py-2.5 bg-[#020d0a] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <p className="text-[10px] text-slate-400 leading-relaxed" data-testid="oi-effect-note">
            {date > today
              ? (isAr ? `هذا الدخل لن يُحسب قبل يوم ${date}.` : `This income will not count before ${date}.`)
              : (isAr ? 'يظهر أثر هذا الدخل في رقم اليوم.' : "This income shows in today's number.")}
          </p>

          {error && <p className="text-[10px] text-rose-400" data-testid="oi-error">{error}</p>}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" data-testid="oi-save" onClick={handleSave}
              className="py-2.5 rounded-xl bg-emerald-500 text-[#030d0a] font-extrabold text-xs min-h-[44px]">
              {isAr ? 'حفظ الدخل' : 'Save income'}
            </button>
            <button type="button" data-testid="oi-cancel" onClick={() => { resetForm(); setOpen(false); }}
              className="py-2.5 rounded-xl bg-emerald-950/60 text-slate-200 font-bold text-xs min-h-[44px]">
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
