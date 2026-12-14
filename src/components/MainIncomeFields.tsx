import React, { useState, useRef, useEffect } from 'react';
import { Briefcase, Calendar } from 'lucide-react';
import { AppLanguage } from '../types';
import { typedAmountEvent, parseAmountInput, getCycleBounds } from '../utils';

// The "main income" fields (source name, monthly amount, pay day). Shared by the
// onboarding «إعداد الدخل» step and the post-setup «الدخل» screen. `children`
// is rendered between the amount and the pay-day picker (the «دخل آخر» section
// sits there on the «الدخل» screen).
interface Props {
  lang: AppLanguage;
  userSalary: number;
  setUserSalary: (salary: number) => void;
  userIncomeSource: string;
  setUserIncomeSource: (src: string) => void;
  salaryDay: number;
  setSalaryDay: (day: number) => void;
  /** onboarding: emptying the field stores 0 (Continue is then blocked). The «الدخل» screen keeps the last valid salary instead. */
  emptyMeansZero?: boolean;
  /** «الدخل» screen: the pay day is shown, not editable (changing it mid-month re-rolls the salary cycle and un-pays bills). */
  paydayReadOnly?: boolean;
  /** P1-13 «الدخل» screen: the pay day can be changed, after a confirmation that shows the new cycle. */
  confirmPaydayChange?: boolean;
  /** small note shown under the amount */
  amountNote?: React.ReactNode;
  children?: React.ReactNode;
}

export const MainIncomeFields: React.FC<Props> = ({
  lang, userSalary, setUserSalary, userIncomeSource, setUserIncomeSource, salaryDay, setSalaryDay, emptyMeansZero = true, paydayReadOnly = false, confirmPaydayChange = false, amountNote, children,
}) => {
  const isAr = lang === 'ar';
  // P1-13: a day tapped on the «الدخل» screen waits here until the user confirms it.
  const [pendingDay, setPendingDay] = useState<number | null>(null);
  const fmtDay = (d: Date) => d.toLocaleDateString(isAr ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' });
  const pendingBounds = pendingDay !== null ? getCycleBounds(pendingDay) : null;
  // Arabic-input fix: salary is edited through a text buffer so Arabic digits,
  // ٫ / decimal comma and half-typed values ("35,") survive between keystrokes.
  const [salaryText, setSalaryText] = useState<string>(userSalary ? String(userSalary) : '');
  const lastSalaryRef = useRef<number>(userSalary);
  useEffect(() => {
    if (userSalary !== lastSalaryRef.current) {
      lastSalaryRef.current = userSalary;
      setSalaryText(userSalary ? String(userSalary) : '');
    }
  }, [userSalary]);

  return (
    <>
            {/* Income Source */}
            <div>
              <label className="text-xs text-emerald-400 font-bold block mb-1.5">
                {isAr ? "مصدر الدخل" : "Income Source"}
              </label>
              <div className="relative">
                <Briefcase size={16} className="absolute top-3 left-3 text-slate-400" />
                <input
                  type="text"
                  value={userIncomeSource}
                  onChange={(e) => setUserIncomeSource(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 bg-[#051411] border border-emerald-950 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  placeholder={isAr ? "مثال: الراتب الأساسي" : "e.g. Primary Salary"}
                />
              </div>
            </div>

            {/* Income Amount */}
            <div>
              <label className="text-xs text-emerald-400 font-bold block mb-1.5">
                {isAr ? "مبلغ الدخل الشهري" : "Monthly Income Amount"}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal" dir="ltr"
                  value={salaryText}
                  onChange={(e) => {
                    // Keeps the M17 guards: never store a non-finite value, cap at
                    // 10 million. Invalid/half-typed text keeps the previous valid value.
                    const txt = typedAmountEvent(e);
                    setSalaryText(txt);
                    if (txt.trim() === '') { if (emptyMeansZero) { lastSalaryRef.current = 0; setUserSalary(0); } return; }
                    const r = parseAmountInput(txt);
                    if (!r.ok) return;
                    const v = Math.min(10_000_000, r.value);
                    lastSalaryRef.current = v;
                    setUserSalary(v);
                  }}
                  className="w-full rtl:text-right px-4 py-2.5 bg-[#051411] border border-emerald-950 rounded-xl text-xs text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                  placeholder="15000"
                />
              </div>
            </div>


      {amountNote}

      {children}

            {paydayReadOnly ? (
        <div data-testid="payday-readonly">
          <label className="text-xs text-emerald-400 font-bold block mb-1.5">
            {isAr ? "تاريخ نزول الراتب" : "Salary Payday"}
          </label>
          <div className="bg-[#051411] border border-emerald-950 rounded-xl p-3 flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Calendar size={14} className="text-emerald-400 shrink-0" />
              <span className="text-[11px] text-slate-200 font-bold">
                {salaryDay} {isAr ? "من كل شهر" : "of each month"}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">
              {isAr
                ? "يوم النزول يُضبط عند الإعداد. تغييره في منتصف الشهر قد يُخلّ بحسابات هذا الشهر، لذلك لا يُتاح هنا."
                : "The pay day is set during setup. Changing it mid-month can disturb this month's calculations, so it is not editable here."}
            </p>
          </div>
        </div>
      ) : (
      <>
      {/* Pay day */}
            <div>
              <label className="text-xs text-emerald-400 font-bold block mb-1.5">
                {isAr ? "تاريخ نزول الراتب" : "Salary Payday"}
              </label>
              <div className="bg-[#051411] border border-emerald-950 rounded-xl p-2.5">
                {/* اليوم المختار */}
                <div className="flex items-center gap-2 mb-2 px-0.5">
                  <Calendar size={14} className="text-emerald-400 shrink-0" />
                  <span className="text-[11px] text-slate-300 font-bold">
                    {salaryDay} {isAr ? "من كل شهر" : "of each month"}
                  </span>
                </div>

                {/* شبكة الأيام 1–31 */}
                {/* M19 fix: each cell was only ~26px tall (py-1.5 + text), well
                    under the ~44px minimum touch target (WCAG 2.5.5 / iOS HIG).
                    min-h-[44px] keeps every day tappable without misfires,
                    matching the min-w-[44px]/min-h-[44px] convention already
                    used for icon buttons elsewhere in this project. aria-label/
                    aria-pressed make the grid usable by screen readers, which
                    previously only had the bare day number. */}
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        if (confirmPaydayChange && day !== salaryDay) setPendingDay(day);
                        else { setPendingDay(null); setSalaryDay(day); }
                      }}
                      aria-label={isAr ? `يوم ${day} من كل شهر` : `Day ${day} of each month`}
                      aria-pressed={salaryDay === day}
                      className={`min-h-[44px] rounded-lg text-[11px] font-mono font-bold transition-all flex items-center justify-center ${
                        salaryDay === day
                          ? 'bg-emerald-500 text-[#030d0a]'
                          : pendingDay === day
                          ? 'bg-amber-400 text-[#030d0a]'
                          : 'bg-[#020d0a] text-slate-400 hover:text-white hover:bg-emerald-950/40'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>

                {pendingDay !== null && pendingBounds && (
                  <div data-testid="payday-confirm" role="alertdialog" aria-live="polite" className="mt-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-col gap-2">
                    <p className="text-[11px] text-amber-200 font-bold">
                      {isAr ? `تغيير يوم الراتب من ${salaryDay} إلى ${pendingDay}؟` : `Change payday from ${salaryDay} to ${pendingDay}?`}
                    </p>
                    <p className="text-[10px] text-slate-300 leading-relaxed">
                      {isAr
                        ? `الدورة الحالية ستصبح من ${fmtDay(pendingBounds.cycleStart)} حتى ${fmtDay(pendingBounds.cycleEnd)}. مصروفاتك تُحسب ضمن هذه الفترة، وعملياتك والتزاماتك تبقى كما هي، ويُعاد حساب «الصرف الآمن» فوراً.`
                        : `The current cycle becomes ${fmtDay(pendingBounds.cycleStart)} to ${fmtDay(pendingBounds.cycleEnd)}. Spending is counted within it, your entries and commitments are kept, and the safe amount is recalculated right away.`}
                    </p>
                    <div className="flex gap-2">
                      <button type="button" data-testid="payday-confirm-yes" onClick={() => { setSalaryDay(pendingDay); setPendingDay(null); }}
                        className="flex-1 min-h-[44px] rounded-lg bg-amber-400 text-[#030d0a] text-xs font-bold">
                        {isAr ? 'تأكيد التغيير' : 'Confirm change'}
                      </button>
                      <button type="button" data-testid="payday-confirm-no" onClick={() => setPendingDay(null)}
                        className="flex-1 min-h-[44px] rounded-lg bg-[#020d0a] border border-emerald-950 text-slate-300 text-xs font-bold">
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-[9px] text-slate-500 mt-2 px-0.5 leading-relaxed">
                  {isAr
                    ? "في الشهور القصيرة يُحتسب آخر يوم في الشهر."
                    : "In shorter months, the last day of the month is used."}
                </p>
              </div>
            </div>
      </>
      )}
    </>
  );
};
