import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Megaphone } from 'lucide-react';
import { UserMarkdown } from '../../components/UserMarkdown';
import { getCookie } from '../../utils/cookies';

export default function MobileNotice({ notice, version }: { notice: string; version: string }) {
  const { t } = useTranslation('user-center');
  const storageKey = `center:notice:${window.location.host}:${getCookie('xuserid')}`;
  const [read, setRead] = useState(() => {
    try { return !version || localStorage.getItem(storageKey) === version; }
    catch { return !version; }
  });
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const [summary, setSummary] = useState('');
  const card = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = body.current!;
    const measure = () => {
      setLong(element.scrollHeight > 76);
      setSummary(element.innerText.replace(/\s+/g, ' ').trim());
    };
    if (typeof ResizeObserver === 'undefined') {
      measure();
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    if (!read) {
      setRead(true);
      try { localStorage.setItem(storageKey, version); } catch { /* Private browsing can disable storage. */ }
    }
    if (expanded && card.current && card.current.getBoundingClientRect().top < 0) card.current.scrollIntoView({ block: 'start' });
    setExpanded(!expanded);
  };
  const collapsed = long && !expanded;
  return (
    <section ref={card} aria-label={t('notice.siteNotice')} className={`relative rounded-2xl border px-4 py-3 ${read ? 'border-[var(--a-border)] bg-[var(--a-surface)]' : 'border-[var(--a-warning-border)] bg-[var(--a-warning-soft)]'}`}>
      <div className="flex items-center gap-2 font-semibold text-[var(--a-warning)]">
        <Megaphone size={19} />{t('notice.siteNotice')}
        {!read && long && <span className="rounded-md bg-[var(--a-warning-soft)] px-1.5 py-0.5 text-xs border border-[var(--a-warning-border)]">{t('notice.new')}</span>}
      </div>
      {collapsed && <p className="mt-2 line-clamp-2 text-[15px] leading-6 text-[var(--a-fg-muted)]">{summary || t('notice.viewDetail')}</p>}
      <div id="site-notice-body" aria-hidden={collapsed} className={collapsed ? 'invisible h-0 overflow-hidden' : 'mt-2'}>
        <div ref={body} className="flow-root text-[15px] leading-6 [&_.prose_h1]:text-base [&_.prose_h2]:text-base [&_.prose_h3]:text-base [&_.prose_p]:mb-1 [&_.prose_img]:max-w-full">
          <UserMarkdown>{notice}</UserMarkdown>
        </div>
      </div>
      {long && <button type="button" onClick={toggle} aria-expanded={expanded} aria-controls="site-notice-body" className={`-mb-2 flex min-h-11 w-full items-center justify-end gap-1 text-sm font-medium text-[var(--a-warning)] ${collapsed ? 'after:absolute after:inset-0' : ''}`}>
        {expanded ? t('notice.collapse') : t('notice.expand')}<ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
      </button>}
    </section>
  );
}
