import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppLanguage, Transaction, FinancialGoal } from '../types';
import { MainIncomeFields } from './MainIncomeFields';
import { OtherIncomeSection } from './OtherIncomeSection';
import { typedAmountEvent, parseAmountInput, formatMoney } from '../utils';

// «الدخل» (lab): one place for all income — the main income (source, amount,
// pay day) and, right under it, «دخل آخر». Reached from the dashboard's
// "remaining salary" card and from «المزيد». Not part of onboarding.

interface Props {
  lang: AppLanguage;
  currency: string;
  showBalances: boolean;
  userSalary: number;
  setUserSalary: (salary: number) => void;
  userIncomeSource: string;
  setUserIncomeSource: (src: string) => void;
  salaryDay: number;
  setSalaryDay: (day: number) => void;
  transactions: Transaction[];
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  goals: FinancialGoal[];
  setGoals: React.Dispatch<React.SetStateAction<FinancialGoal[]>>;
  onOpenGoals: () => void;
  /** P1-05: an optional current balance was entered for this cycle */
  hasCurrentBalance: boolean;
  /** what the app currently calculates as «المتبقي من الراتب» */
  remainingNow: number;
  onSetCurrentBalance: (value: number | null) => void;
  onBack: () => void;
}

export const IncomeScreen: React.FC<Props> = ({
  lang, currency, showBalances, userSalary, setUserSalary, userIncomeSource, setUserIncomeSource,
  salaryDay, setSalaryDay, transactions, setTransactions, goals, setGoals, onOpenGoals, hasCurrentBalance, remainingNow, onSetCurrentBalance, onBack,
}) => {
  const isAr = lang === 'ar';
  const [balanceText, setBalanceText] = useState('');
  const [balanceError, setBalanceError] = useState('');
  const saveBalance = () => {
    const p = parseAmountInput(balanceText);
    if (!p.ok || p.value < 0) { setBalanceError(isAr ? 'اكتب رصيداً صحيحاً (رقماً من صفر فأكثر).' : 'Enter a valid balance (zero or more).'); return; }
    setBalanceError(''); onSetCurrentBalance(p.value); setBalanceText('');
  };
  return (
    <div className="flex flex-col h-full bg-[#030d0a] text-slate-100 p-5 overflow-y-auto pb-24" dir={isAr ? 'rtl' : 'ltr'} data-testid="income-screen">
      <div className="flex items-center gap-3 mb-5">
        <button
          type="button"
          onClick={onBack}
          aria-label={isAr ? 'رجوع' : 'Back'}
          data-testid="income-back"
          className="p-1.5 rounded-lg bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/30 min-w-[44px] min-h-[44px] flex items-center justify-center"
        >
          {isAr ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
        <h2 className="text-base font-bold text-white">{isAr ? 'الدخل' : 'Income'}</h2>
      </div>

      <div className="flex flex-col gap-4">
        <MainIncomeFields
          lang={lang}
          userSalary={userSalary}
          setUserSalary={setUserSalary}
          userIncomeSource={userIncomeSource}
          setUserIncomeSource={setUserIncomeSource}
          salaryDay={salaryDay}
          setSalaryDay={setSalaryDay}
          emptyMeansZero={false}
          confirmPaydayChange
          amountNote={
            <p className="text-[10px] text-slate-500 leading-relaxed -mt-2" data-testid="salary-edit-note">
              {isAr ? 'التغيير في الراتب يسري على حساب هذا الشهر فوراً.' : "A salary change applies to this month's calculation immediately."}
            </p>
          }
        >
          <OtherIncomeSection
            lang={lang}
            currency={currency}
            showBalances={showBalances}
            salaryDay={salaryDay}
            transactions={transactions}
            setTransactions={setTransactions}
            goals={goals}
            setGoals={setGoals}
            onOpenGoals={onOpenGoals}
          />
        </MainIncomeFields>

        {/* P1-05: optional current balance, for starting in the middle of a cycle */}
        <div className="rounded-2xl border border-emerald-950 bg-[#051411] p-4 flex flex-col gap-2" data-testid="current-balance-card">
          <label className="text-xs text-emerald-400 font-bold">{isAr ? 'الرصيد الحالي (اختياري)' : 'Current balance (optional)'}</label>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            {isAr
              ? 'إن بدأت استخدام التطبيق في منتصف الشهر، اكتب ما تبقّى معك الآن من الراتب ليُحسب «الصرف الآمن» عليه بدل الراتب كاملاً. يسري على هذه الدورة فقط، وفي الدورة التالية يعود الحساب للراتب كاملاً.'
              : 'If you start mid-month, enter what is left of your salary now so the safe amount is based on it. Applies to this cycle only.'}
          </p>
          {hasCurrentBalance && (
            <p className="text-[11px] text-emerald-300 font-bold" data-testid="current-balance-saved">
              {isAr ? `الرصيد الحالي المحسوب الآن: ${showBalances ? formatMoney(remainingNow, lang, currency) : '•••'}` : `Balance now: ${showBalances ? formatMoney(remainingNow, lang, currency) : '•••'}`}
            </p>
          )}
          <input
            type="text" inputMode="decimal" dir="ltr" value={balanceText} data-testid="current-balance-input"
            onChange={(e) => { setBalanceText(typedAmountEvent(e)); setBalanceError(''); }}
            placeholder={isAr ? 'مثال: 6000' : 'e.g. 6000'}
            className="w-full rtl:text-right px-3 py-2.5 bg-[#030d0a] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
          />
          {balanceError && <p className="text-[10px] text-rose-400" role="alert">{balanceError}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={saveBalance} data-testid="current-balance-save"
              className="px-3.5 py-2 bg-emerald-500 text-black text-[11px] font-bold rounded-lg">{isAr ? 'حفظ الرصيد' : 'Save balance'}</button>
            {hasCurrentBalance && (
              <button type="button" onClick={() => onSetCurrentBalance(null)} data-testid="current-balance-clear"
                className="px-3.5 py-2 bg-[#030d0a] text-slate-300 text-[11px] font-bold rounded-lg border border-emerald-950">{isAr ? 'إزالة الرصيد' : 'Remove balance'}</button>
            )}
          </div>
        </div>
      </div>
      <div className="h-24 shrink-0" />
    </div>
  );
};
