import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const REFRESH_MS = 30_000;
const EXCLUDED = /^\/(?:star-admin|distributor|embed|login|register|forgot-password|handle_callback)(?:\/|$)/i;

// Only insert validated selector rules, never JS or administrator-provided CSS declarations.
function pagePatchStyle(selectors: unknown): HTMLStyleElement | null {
  if (!Array.isArray(selectors) || !selectors.length || selectors.length > 20) return null;
  const style = document.createElement('style');
  document.head.appendChild(style);
  const sheet = style.sheet;
  if (sheet) {
    for (const selector of selectors) {
      if (typeof selector !== 'string' || !selector || selector.length > 200 || /[{};@\\]/.test(selector)) continue;
      try {
        // :is() is forgiving, so validate the original selector first.
        document.createDocumentFragment().querySelector(selector);
        const index = sheet.insertRule(`#root :is(${selector}) {}`, sheet.cssRules.length);
        (sheet.cssRules[index] as CSSStyleRule).style.setProperty('display', 'none', 'important');
      } catch {
        // An invalid selector has no effect on the rest of the page.
      }
    }
    if (sheet.cssRules.length) return style;
  }
  style.remove();
  return null;
}

export default function PagePatch(): null {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '') || '/';
  useEffect(() => {
    if (EXCLUDED.test(path)) return;
    let style: HTMLStyleElement | null = null;
    let request: AbortController | undefined;
    let disposed = false;
    let current = '';
    const refresh = async () => {
      if (document.hidden || request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      let selectors: unknown = [];
      try {
        const response = await fetch(`/u/page_patch?path=${encodeURIComponent(path)}`, {
          cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal,
        });
        if (response.ok) selectors = (await response.json()).selectors;
      } catch {
        // Config fetch failure must not block rendering or leave stale rules applied.
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
      if (disposed) return;
      const next = JSON.stringify(selectors) || '';
      if (current === next) return;
      current = next;
      style?.remove();
      style = pagePatchStyle(selectors);
    };
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      disposed = true;
      request?.abort();
      style?.remove();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [path]);
  return null;
}
