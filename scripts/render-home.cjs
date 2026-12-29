// Generate a separate canonical-host document. The SPA fallback must stay neutral.
process.env.NODE_ENV = 'production';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createElement: h } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');
const { HelmetProvider } = require('react-helmet-async');

const build = path.resolve('build');
const temp = fs.mkdtempSync(path.join(build, '.home-'));
try {
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'),
    '--ignoreConfig', '--types', 'node', '--outDir', temp, '--rootDir', 'src', '--target', 'es2020', '--module', 'commonjs',
    '--jsx', 'react-jsx', '--esModuleInterop', '--skipLibCheck', '--strict', '--resolveJsonModule',
    'src/custom.d.ts', 'src/components/home/Landing.tsx', 'src/components/SEOHead.tsx'], { stdio: 'inherit' });
  // Node renders the same URLs as the browser bundle, including the configured CDN.
  const manifest = JSON.parse(fs.readFileSync(path.join(build, 'asset-manifest.json'), 'utf8'));
  for (const folder of ['', 'home']) {
    const source = path.join('src/assets', folder);
    const modules = path.join(temp, 'assets', folder);
    fs.mkdirSync(modules, { recursive: true });
    for (const name of fs.readdirSync(source)) {
      if (!/\.(svg|png|jpe?g)$/i.test(name)) continue;
      const url = manifest.files[`starstatic/media/${name}`];
      if (!url) throw new Error(`Missing bundled image: ${name}`);
      fs.writeFileSync(path.join(modules, `${name}.js`), `module.exports = ${JSON.stringify(url)};`);
    }
  }
  const Landing = require(path.join(temp, 'components/home/Landing')).default;
  const SEOHead = require(path.join(temp, 'components/SEOHead')).default;
  const { canonical } = require(path.join(temp, 'config/seo'));
  // No account, payment, or feature assumptions before the live site response.
  const site = { features: {}, status: 'active', payment_methods: [], logo_url: '' };
  const brand = 'NiceAIGC';
  const context = {};
  const seoTags = renderToStaticMarkup(h(HelmetProvider, { context },
    h(SEOHead, { site, brand })));
  const body = renderToStaticMarkup(h(HelmetProvider, null,
    h(MemoryRouter, null, h(Landing, { site, brand, signedIn: false, info: { announcement: '' } }))));
  const helmetHead = context.helmet
    ? [context.helmet.title, context.helmet.meta, context.helmet.link, context.helmet.script].join('')
    : seoTags;
  const styles = Object.values(manifest.files).filter(url => url.endsWith('.chunk.css') &&
    fs.readFileSync(path.join(build, new URL(url, canonical).pathname), 'utf8').includes('.nice-home'));
  if (!styles.length) throw new Error('Homepage stylesheet missing');
  const head = [helmetHead, ...styles.map(url => `<link rel="stylesheet" href="${url}">`)].join('');
  const html = fs.readFileSync(path.join(build, 'index.html'), 'utf8')
    .replace(/<meta (?:property="og:|name="twitter:)[^>]*>/g, '')
    .replace('<title>首页</title>', () => head)
    .replace(/<noscript>.*?<\/noscript>/s, '')
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
  if (!html.includes('<h1') || !html.includes('application/ld+json') || !html.includes('rel="canonical"')) {
    throw new Error('Incomplete canonical homepage');
  }
  const target = path.join(build, 'self-home');
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'index.html'), html);
  fs.writeFileSync(path.join(target, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${canonical}sitemap.xml\n`);
  fs.writeFileSync(path.join(target, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${canonical}</loc></url></urlset>\n`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
