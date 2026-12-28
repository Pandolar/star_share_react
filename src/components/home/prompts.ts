import i18n from '../../i18n';

// Rows follow the model order in homeContent; columns follow the task order.
export function getPrompts(): string[][] {
  return [
    [
      i18n.t('home:prompts.chatgpt.qa'),
      i18n.t('home:prompts.chatgpt.writing'),
      i18n.t('home:prompts.chatgpt.coding'),
      i18n.t('home:prompts.chatgpt.study'),
    ],
    [
      i18n.t('home:prompts.claude.qa'),
      i18n.t('home:prompts.claude.writing'),
      i18n.t('home:prompts.claude.coding'),
      i18n.t('home:prompts.claude.study'),
    ],
    [
      i18n.t('home:prompts.gemini.qa'),
      i18n.t('home:prompts.gemini.writing'),
      i18n.t('home:prompts.gemini.coding'),
      i18n.t('home:prompts.gemini.study'),
    ],
    [
      i18n.t('home:prompts.grok.qa'),
      i18n.t('home:prompts.grok.writing'),
      i18n.t('home:prompts.grok.coding'),
      i18n.t('home:prompts.grok.study'),
    ],
  ];
}
