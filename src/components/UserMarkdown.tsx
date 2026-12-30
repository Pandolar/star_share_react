import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface UserMarkdownProps {
  children: string;
}

export const UserMarkdown: React.FC<UserMarkdownProps> = ({ children }) => (
  <div className="prose prose-slate max-w-none text-[15.5px] leading-[1.8] dark:prose-invert [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children: heading }) => <h1 className="mb-4 border-b border-[var(--a-border,#e4e4e7)] pb-2.5 text-[24px] font-bold text-[var(--a-fg,#111113)]">{heading}</h1>,
        h2: ({ children: heading }) => <h2 className="mb-3 mt-6 text-[20px] font-semibold text-[var(--a-fg,#111113)]">{heading}</h2>,
        h3: ({ children: heading }) => <h3 className="mb-2 mt-5 text-[17.5px] font-semibold text-[var(--a-fg,#18181b)]">{heading}</h3>,
        p: ({ children: paragraph }) => <p className="mb-4 text-[15.5px] leading-[1.8] text-[var(--a-fg-muted,#3f3f46)]">{paragraph}</p>,
        ul: ({ children: list }) => <ul className="mb-4 list-inside list-disc space-y-2 text-[15.5px] leading-[1.8] text-[var(--a-fg-muted,#3f3f46)]">{list}</ul>,
        ol: ({ children: list }) => <ol className="mb-4 list-inside list-decimal space-y-2 text-[15.5px] leading-[1.8] text-[var(--a-fg-muted,#3f3f46)]">{list}</ol>,
        li: ({ children: item }) => <li className="pl-1.5">{item}</li>,
        blockquote: ({ children: quote }) => <blockquote className="my-4 rounded-r-lg border-l-4 border-[var(--a-primary,#1073e4)] bg-[var(--a-primary-soft,#e6f0ff)] py-2.5 pl-4 pr-3 text-[15px] leading-[1.75]">{quote}</blockquote>,
        code: ({ children: code, ...props }) => (props as { inline?: boolean }).inline
          ? <code className="rounded bg-[var(--a-surface-subtle,#f4f4f5)] px-1.5 py-0.5 text-[14px] text-[var(--a-primary-text,#0a62d2)]">{code}</code>
          : <code className="block overflow-x-auto rounded-lg bg-[var(--a-surface-subtle,#f4f4f5)] p-4 text-[14px]">{code}</code>,
        strong: ({ children: text }) => <strong className="font-semibold text-[var(--a-fg,#111113)]">{text}</strong>,
        em: ({ children: text }) => <em className="italic text-[var(--a-fg,#27272a)]">{text}</em>,
        a: ({ href, children: link }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--a-primary-text,#0a62d2)] underline underline-offset-2 hover:opacity-80">{link}</a>,
        table: ({ children: table }) => <div className="my-4 overflow-x-auto"><table className="min-w-full rounded-lg border border-[var(--a-border,#e4e4e7)]">{table}</table></div>,
        thead: ({ children: head }) => <thead className="bg-[var(--a-surface-subtle,#f7f7f8)]">{head}</thead>,
        tbody: ({ children: body }) => <tbody className="divide-y divide-[var(--a-border,#e4e4e7)]">{body}</tbody>,
        tr: ({ children: row }) => <tr className="hover:bg-[var(--a-surface-hover,rgba(11,13,18,0.04))]">{row}</tr>,
        th: ({ children: cell }) => <th className="border-r border-[var(--a-border,#e4e4e7)] px-4 py-2.5 text-left text-[14.5px] font-semibold text-[var(--a-fg,#18181b)] last:border-r-0">{cell}</th>,
        td: ({ children: cell }) => <td className="border-r border-[var(--a-border,#e4e4e7)] px-4 py-2.5 text-[14.5px] text-[var(--a-fg-muted,#3f3f46)] last:border-r-0">{cell}</td>,
      }}
    >
      {children}
    </ReactMarkdown>
  </div>
);
