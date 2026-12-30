import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { Button } from '../../../../admin/ui';

export default function TeamQuestions({ owner = false }: { owner?: boolean }) {
  const { t } = useTranslation('user-team');
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState('');

  const beforeBuying: [string, string][] = [
    [t('faq.beforeBuying.diffPersonal.q'), t('faq.beforeBuying.diffPersonal.a')],
    [t('faq.beforeBuying.credentials.q'), t('faq.beforeBuying.credentials.a')],
    [t('faq.beforeBuying.quotaExhausted.q'), t('faq.beforeBuying.quotaExhausted.a')],
    [t('faq.beforeBuying.chatPrivacy.q'), t('faq.beforeBuying.chatPrivacy.a')],
    [t('faq.beforeBuying.ownerCounts.q'), t('faq.beforeBuying.ownerCounts.a')],
    [t('faq.beforeBuying.invite.q'), t('faq.beforeBuying.invite.a')],
    [t('faq.beforeBuying.replaceMember.q'), t('faq.beforeBuying.replaceMember.a')],
    [t('faq.beforeBuying.addMidTerm.q'), t('faq.beforeBuying.addMidTerm.a')],
    [t('faq.beforeBuying.personalActive.q'), t('faq.beforeBuying.personalActive.a')],
    [t('faq.beforeBuying.afterExpiry.q'), t('faq.beforeBuying.afterExpiry.a')],
  ];

  const managing: [string, string][] = [
    [t('faq.managing.inviteReplace.q'), t('faq.managing.inviteReplace.a')],
    [t('faq.managing.suspendVsRemove.q'), t('faq.managing.suspendVsRemove.a')],
    [t('faq.managing.seatsUnavailable.q'), t('faq.managing.seatsUnavailable.a')],
    [t('faq.managing.changeSeats.q'), t('faq.managing.changeSeats.a')],
    [t('faq.managing.renew.q'), t('faq.managing.renew.a')],
  ];

  const questions = owner ? managing : beforeBuying;
  return (
    <details className="group/guide rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] px-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--a-fg)] [&::-webkit-details-marker]:hidden">
        {owner ? t('faq.managingTitle') : t('faq.beforeBuyingTitle')}
        <ChevronDown size={17} className="text-[var(--a-fg-muted)] transition-transform group-open/guide:rotate-180" />
      </summary>
      {questions.slice(0, more ? questions.length : 5).map(([question, answer]) => (
        <div key={question} className="border-t border-[var(--a-border)] text-sm">
          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left font-medium text-[var(--a-fg)] transition-colors hover:text-[var(--a-primary-text)]"
            aria-expanded={selected === question}
            onClick={() => setSelected(selected === question ? '' : question)}
          >
            <span>{question}</span>
            <ChevronDown
              size={15}
              className={`shrink-0 text-[var(--a-fg-muted)] transition-transform ${selected === question ? 'rotate-180' : ''}`}
            />
          </button>
          {selected === question && (
            <p className="pb-4 leading-6 text-[var(--a-fg-muted)]">{answer}</p>
          )}
        </div>
      ))}
      {!owner && (
        <Button
          variant="ghost"
          className="mb-2 min-h-11 w-full text-[var(--a-primary-text)]"
          onClick={() => {
            setSelected('');
            setMore(!more);
          }}
        >
          {more ? t('faq.less') : t('faq.more')}
        </Button>
      )}
    </details>
  );
}
