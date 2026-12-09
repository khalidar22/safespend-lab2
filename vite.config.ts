import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {execSync} from 'child_process';

// Lab2: short commit id shown in the banner, so a phone test can confirm it runs
// the latest deploy (GitHub Pages caches the page for up to 10 minutes).
function buildId(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try { return execSync('git rev-parse --short=7 HEAD').toString().trim(); } catch { return 'local'; }
}

// P2-06: Content-Security-Policy, injected into the BUILT page only (the dev server needs inline
// scripts for hot reload). A <meta> tag supports just these directives; the rest of the headers a
// static GitHub Pages site cannot set. Only the app's own files, Google Fonts and the (currently
// hidden) Supabase sync endpoint are allowed.
const SUPABASE_HOST = 'lwhgxqxfsgeudouqcuvr.supabase.co';
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  `connect-src 'self' https://${SUPABASE_HOST} wss://${SUPABASE_HOST}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
const cspPlugin = () => ({
  name: 'lab2-csp',
  apply: 'build' as const,
  transformIndexHtml(html: string) {
    return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
  },
});

export default defineConfig(() => {
  return {
    // GitHub Pages serves project sites under /<repo-name>/, so the built
    // asset URLs need that prefix in production. Local dev (npm run dev)
    // and AI Studio's own runtime are untouched — this only affects
    // `vite build` when GITHUB_PAGES=true (set by the deploy workflow).
    base: process.env.GITHUB_PAGES === 'true' ? '/safespend-lab2/' : '/',
    define: { __LAB2_BUILD__: JSON.stringify(buildId()) },
    plugins: [react(), tailwindcss(), cspPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
