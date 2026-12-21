import { Helmet } from 'react-helmet-async';
import { canonical, homeSEOConfig, shareAlt, shareImage } from '../config/seo';
import type { HomeSite } from '../config/homeContent';

export default function SEOHead({ site, brand }: { site: HomeSite; brand: string }) {
  const { title, description, keywords, structuredData } = homeSEOConfig(site, brand);
  return <Helmet>
    <title>{title}</title>
    <meta name="description" content={description} />
    <meta name="keywords" content={keywords} />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href={canonical} />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:site_name" content={brand} />
    <meta property="og:url" content={canonical} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta property="og:image" content={shareImage} />
    <meta property="og:image:alt" content={shareAlt} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={description} />
    <meta name="twitter:image" content={shareImage} />
    <meta name="twitter:image:alt" content={shareAlt} />
    <script type="application/ld+json">{structuredData}</script>
  </Helmet>;
}
