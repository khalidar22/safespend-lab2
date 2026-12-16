import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// P3-70: an old tab may ask for a screen chunk that a newer deploy removed (hashed file names).
// Reload once (never in a loop, never while offline) so the tab picks up the new version.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('safespend-chunk-reload') || 0);
    // Never reload under someone who is typing (the background prefetch can fail while a form is open).
    const el = document.activeElement;
    const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
    if (navigator.onLine && !typing && Date.now() - last > 60_000) {
      sessionStorage.setItem('safespend-chunk-reload', String(Date.now()));
      event.preventDefault();
      window.location.reload();
    }
  } catch { /* ignore: the screen error boundary shows a retry message */ }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
