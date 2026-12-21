/** Optional editorial fields in HOME_INFO. Capabilities come from the site endpoint. */
export interface HomeInfo {
  announcement?: string;
  siteInfo?: {
    contactInfo?: { email?: string };
    icpNumber?: string;
  };
}
