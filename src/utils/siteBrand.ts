import type { SiteState } from '../contexts/WhiteLabelContext';

const internalNames: Record<string, true> = { 会员服务: true, 通用白牌站点: true, 通用白牌: true, star_share: true };

export function siteIdentity(site: SiteState) {
  if (site.loading || site.error) return '';
  if (site.isAgentStorefront || site.is_agent_site || site.kind === 'agent') return 'agent';
  if (site.kind === 'generic_white') return 'generic_white';
  if (site.kind === 'self') return 'self';
  if (site.kind === undefined) {
    if (site.isWhiteLabel || site.is_white_label || site.mode === 'whitelabel') return 'generic_white';
    if (site.mode === 'normal') return 'self';
    if (site.mode === 'agent') return 'agent';
  }
  return '';
}

export function siteBrand(site: SiteState): string {
  const identity = siteIdentity(site);
  if (!identity) return '';
  for (const value of [site.display_name, site.site_name]) {
    const name = value?.trim();
    if (name && !Object.prototype.hasOwnProperty.call(internalNames, name)) return name;
  }
  return identity === 'self' ? 'NiceAIGC' : '';
}
