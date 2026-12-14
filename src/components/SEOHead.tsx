import React from 'react';
import { Helmet } from 'react-helmet-async';
import { SEOConfig } from '../types/seo';

interface SEOHeadProps {
  config: SEOConfig;
}

const SEOHead: React.FC<SEOHeadProps> = ({ config }) => {
  return (
    <Helmet>
      <meta name="description" content={config.description} />
      {config.keywords && (
        <meta name="keywords" content={config.keywords} />
      )}
      
      {/* 技术SEO */}
      {config.robots && (
        <meta name="robots" content={config.robots} />
      )}
      {config.canonical && (
        <link rel="canonical" href={config.canonical} />
      )}

      <meta property="og:description" content={config.ogDescription || config.description} />
      <meta name="twitter:description" content={config.ogDescription || config.description} />
    </Helmet>
  );
};

export default SEOHead; 