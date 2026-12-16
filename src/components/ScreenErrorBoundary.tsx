import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  isAr: boolean;
  /** Changing this clears a shown error WITHOUT remounting the children (screens that share one component keep their state). */
  resetKey: string;
}
interface State {
  error: unknown;
  resetKey: string;
}

/** True for the errors a failed dynamic import produces (Chrome, Firefox, Safari wording, Vite/webpack names). */
export function isChunkLoadError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ''} ${e?.message ?? String(error ?? '')}`;
  if (e?.name === 'TypeError' && e?.message === 'Load failed') return true; // Safari's wording, exact match only
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(text);
}

// P3-70: local boundary around the lazily loaded screens. If a screen chunk cannot be fetched
// (offline, or an old tab asking for a chunk a newer deploy removed) only the screen area shows
// a retry message; the bottom navigation and the rest of the app stay usable. Mount it with
// resetKey={activeScreen} so choosing another tab clears the error (no key: remounting would
// reset the state of screens that share one component). Only chunk-load errors are handled
// here; any other render error is re-thrown to the root ErrorBoundary. A rejected lazy import stays
// rejected for the life of the page, so "Retry" reloads (the saved data is untouched).
export class ScreenErrorBoundary extends Component<Props, State> {
  declare props: Props;
  declare state: State;
  constructor(props: Props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('unknown') };
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadError(error)) console.error('SafeSpend screen failed to load:', error);
  }

  render() {
    if (this.state.error == null) return this.props.children;
    if (!isChunkLoadError(this.state.error)) throw this.state.error;
    const isAr = this.props.isAr;
    return (
      <div role="alert" data-testid="screen-load-error" dir={isAr ? 'rtl' : 'ltr'} className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-bold text-slate-100">
          {isAr ? 'تعذّر تحميل هذه الشاشة. تأكد من اتصالك ثم أعد المحاولة. بياناتك المحفوظة لم تتأثر.' : 'This screen could not be loaded. Check your connection and retry. Your saved data was not affected.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-500 text-[#030d0a] text-sm font-extrabold"
        >
          {isAr ? 'إعادة المحاولة' : 'Retry'}
        </button>
      </div>
    );
  }
}
