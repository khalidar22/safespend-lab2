import React, { useEffect, useState } from 'react';

/** Arabic-Indic / Persian digits and separators -> plain ASCII, keeping only digits and (optionally) one dot. */
export function normalizeNumericText(raw: string, allowDecimal: boolean): string {
  let s = String(raw)
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/٫/g, '.')
    .replace(/[٬،]/g, ',')
    .replace(/[\s\u00A0\u202F]/g, '');
  // Same reading of commas as parseAmountInput: «1,500» is a thousands separator; a lone comma
  // elsewhere («1,5») is a decimal mark. With a dot present, every comma is a thousands separator.
  if (s.includes(',')) {
    if (s.includes('.') || /^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(/,/g, '.');
  }
  if (!allowDecimal) return s.split('.')[0].replace(/\D/g, '');
  s = s.replace(/[^\d.]/g, '');
  const i = s.indexOf('.');
  return i === -1 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
}

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  value: number | string | '' | null | undefined;
  onValueChange: (n: number | '') => void;
  allowDecimal?: boolean;
};

/**
 * Text field with a numeric keypad that also accepts Arabic digits (٠-٩): they are converted to
 * Western digits as the user types. Keeps its own draft so «12.» and «0.5» can be typed.
 */
export default function NumericInput({ value, onValueChange, allowDecimal = true, ...rest }: Props) {
  const toText = (v: Props['value']) => (v === '' || v == null ? '' : String(v));
  const [draft, setDraft] = useState(toText(value));
  useEffect(() => {
    if (Number(draft || 0) !== Number(toText(value) || 0)) setDraft(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={draft}
      onChange={e => {
        const s = normalizeNumericText(e.target.value, allowDecimal);
        setDraft(s);
        onValueChange(s === '' || s === '.' ? '' : Number(s));
      }}
    />
  );
}
