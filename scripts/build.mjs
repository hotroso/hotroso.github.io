#!/usr/bin/env node
/**
 * Static Multi-Page Generator for hotroso.github.io (zero dependencies).
 * Reads features.json + features/* fragments and generates:
 *   - /index.html (Home + legacy #hash redirect)
 *   - /<group>/index.html (5 category landing pages)
 *   - /<group>/<tool>/index.html (16 standalone SEO-ready tool pages)
 *   - /sitemap.xml
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'https://hotroso.github.io';
const TODAY = new Date().toISOString().slice(0, 10);

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'features.json'), 'utf8'));
const { groups, features } = catalog;

const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const normalize = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

const assetUrl = (src) => (/^https?:\/\//i.test(src) ? src : '/' + src.replace(/^\/+/, ''));

const THEME_INIT_SCRIPT = `<script>
        try {
            var t = localStorage.getItem('theme');
            if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            document.documentElement.dataset.theme = t;
        } catch (e) { document.documentElement.dataset.theme = 'light'; }
    </script>`;

function buildLegacyHashRedirectScript() {
    const map = {};
    for (const f of features) {
        map[f.id] = f.path;
        for (const a of f.aliases || []) map[a] = f.path;
    }
    return `<script>
        (function () {
            var h = (location.hash || '').slice(1);
            if (!h) return;
            var map = ${JSON.stringify(map)};
            var target = map[decodeURIComponent(h)];
            if (target) location.replace(target);
        })();
    </script>`;
}

function renderSidebar(activeId) {
    const isHome = activeId === 'home';
    let html = `                <a class="menu-item${isHome ? ' active' : ''}" href="/" data-feature="home" data-search="home"${isHome ? ' aria-current="page"' : ''}>
                    <span class="menu-icon" aria-hidden="true">🏠</span>
                    <span class="menu-label">Home</span>
                </a>
                <div class="menu-group" data-group="recent" hidden>
                    <div class="menu-group-title">Recent</div>
                    <div class="menu-group-items"></div>
                </div>`;

    for (const g of groups) {
        const items = features.filter(f => f.group === g.id);
        if (!items.length) continue;
        const itemsHtml = items.map(f => {
            const active = activeId === f.id;
            const search = normalize(`${f.name} ${f.id} ${f.keywords || ''}`);
            return `                        <a class="menu-item${active ? ' active' : ''}" href="${esc(f.path)}" data-feature="${esc(f.id)}" data-search="${esc(search)}"${active ? ' aria-current="page"' : ''}>
                            <span class="menu-icon" aria-hidden="true">${f.icon}</span>
                            <span class="menu-label">${esc(f.name)}</span>
                        </a>`;
        }).join('\n');

        html += `
                <div class="menu-group" data-group="${esc(g.id)}">
                    <div class="menu-group-title"><a href="${esc(g.path)}">${esc(g.name)}</a></div>
                    <div class="menu-group-items">
${itemsHtml}
                    </div>
                </div>`;
    }

    html += `
                <p class="menu-empty" hidden>No matching tools found</p>`;
    return html;
}

function renderShell({
    title,
    description,
    keywords,
    canonicalPath,
    activeId,
    headerTag = 'h1',
    headerTitle,
    bodyAttrs = '',
    extraHead = '',
    jsonLd = [],
    mainHtml,
    extraScripts = []
}) {
    const canonicalUrl = ORIGIN + canonicalPath;
    const ldScripts = jsonLd.map(obj => `    <script type="application/ld+json">\n    ${JSON.stringify(obj, null, 2).replace(/\n/g, '\n    ')}\n    </script>`).join('\n\n');

    const scripts = [
        '/js/analytics.js',
        '/js/auth.js',
        '/js/ui.js',
        ...extraScripts.map(assetUrl),
        '/js/app.js'
    ].map(src => `    <script defer src="${esc(src)}"></script>`).join('\n');

    const usesJsDelivr = extraScripts.some(s => s.includes('cdn.jsdelivr.net'));
    const preconnect = usesJsDelivr
        ? '\n    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>'
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <!-- SEO Meta Tags -->
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
${keywords ? `    <meta name="keywords" content="${esc(keywords)}">\n` : ''}    <meta name="author" content="Digital Solutions Support">
    <meta name="copyright" content="© 2026 Digital Solutions Support (hotroso.github.io). All rights reserved.">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
    <link rel="canonical" href="${esc(canonicalUrl)}">

    <!-- Open Graph -->
    <meta property="og:type" content="website">
    <meta property="og:url" content="${esc(canonicalUrl)}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:locale" content="en_US">

    <!-- Twitter -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:url" content="${esc(canonicalUrl)}">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(description)}">

    <!-- Structured Data -->
${ldScripts}

    <link rel="manifest" href="/manifest.json">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">${preconnect}

    <meta name="color-scheme" content="light dark">
    ${THEME_INIT_SCRIPT}

    <meta name="theme-color" content="#0f172a">
    <meta name="msapplication-TileColor" content="#3b82f6">

    <link rel="stylesheet" href="/css/style.css">${extraHead}
</head>
<body${bodyAttrs}>
    <div class="container">
        <div class="sidebar-overlay" id="sidebar-overlay" onclick="toggleSidebar()"></div>
        <aside class="sidebar" id="sidebar">
            <div class="sidebar-header">
                <a class="brand" href="/">DevTools</a>
                <p class="tagline">Free developer utilities</p>
            </div>
            <div class="sidebar-search">
                <input type="search" id="sidebar-search" placeholder="Search tools…" aria-label="Search tools" autocomplete="off">
            </div>
            <nav class="sidebar-menu" id="sidebar-menu" aria-label="Tools">
${renderSidebar(activeId)}
            </nav>
            <div class="auth-widget" id="auth-widget"></div>
            <p class="sidebar-credit">© 2026 Digital Solutions Support<br>All rights reserved.</p>
        </aside>

        <main class="main-content">
            <header class="header">
                <button class="menu-toggle" id="menu-toggle" type="button" onclick="toggleSidebar()" aria-label="Open tools menu" aria-controls="sidebar" aria-expanded="false">☰</button>
                <${headerTag} id="page-title">${esc(headerTitle)}</${headerTag}>
                <div class="header-actions">
                    <button class="icon-btn" id="theme-toggle" type="button" aria-label="Switch to dark mode" title="Switch to dark mode">🌙</button>
                </div>
            </header>

            <div class="content" id="content">
${mainHtml}
            </div>
        </main>
    </div>
    <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-PFMDPDWD" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
${scripts}
</body>
</html>
`;
}

function renderSiteFooter() {
    return `                    <footer class="site-footer">
                        <h2 class="home-group-title">More from Digital Solutions Support</h2>
                        <ul class="product-links">
                            <li><a href="https://mdhelper.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">📝</span> MD Helper <small>Write and preview Markdown</small></a></li>
                            <li><a href="https://hotrobando.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">🗺️</span> Map Helper <small>Plot land parcels from VN2000 coordinates</small></a></li>
                            <li><a href="https://amlichvietnam.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">🌙</span> Vietnamese Lunar Calendar <small>Lunar dates, stems &amp; branches</small></a></li>
                            <li><a href="https://yeulichsu.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">📜</span> Vietnamese History <small>Timeline of historical events</small></a></li>
                            <li><a href="https://coplay-game.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">🎈</span> Match Pairs <small>Two-player game on one screen</small></a></li>
                            <li><a href="https://truyendoc.github.io/" target="_blank" rel="noopener"><span aria-hidden="true">📚</span> Story Reader <small>Read stories online</small></a></li>
                        </ul>
                        <p class="site-credit">
                            © 2026 · A product of <a href="https://hotroso.github.io/">Digital Solutions Support</a> (hotroso.github.io). All rights reserved.
                            · <a href="/terms.html">Terms of Use</a>
                        </p>
                    </footer>`;
}

function writeOut(relPath, content) {
    const outPath = path.join(ROOT, relPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, content, 'utf8');
    return relPath;
}

const generatedFiles = [];

// ── 1. Home page (/index.html) ───────────────────────────────────────────────
{
    const homeGroupsHtml = groups.map(g => {
        const items = features.filter(f => f.group === g.id);
        if (!items.length) return '';
        const cards = items.map(f => `                            <a class="feature-card" href="${esc(f.path)}">
                                <span class="icon" aria-hidden="true">${f.icon}</span>
                                <h3>${esc(f.name)}</h3>
                                <p>${esc(f.desc)}</p>
                            </a>`).join('\n');
        return `                        <section class="home-group">
                            <h2 class="home-group-title"><a href="${esc(g.path)}">${esc(g.name)}</a></h2>
                            <div class="features-grid">
${cards}
                            </div>
                        </section>`;
    }).join('\n');

    const homeMain = `                <section class="welcome-section">
                    <div class="hero">
                        <h1>Free Online Developer Tools</h1>
                        <p class="lead">${features.length} fast, private, browser-based utilities for everyday coding — QR codes, encoding, formatting, escape tools, and more. Zero install, zero server uploads.</p>
                    </div>

                    <div class="home-groups">
${homeGroupsHtml}
                    </div>

                    <div class="seo-content">
                        <h2>Why DevTools?</h2>
                        <ul class="benefits">
                            <li><strong>100% Free</strong> — No limits, no required account, no hidden fees</li>
                            <li><strong>Private by design</strong> — Everything runs in your browser; data never leaves your device</li>
                            <li><strong>Instant</strong> — Dedicated lightweight pages with parallel asset loading</li>
                            <li><strong>All-in-one</strong> — Encoding, formatting, QR, escape, and utility tools in one hub</li>
                            <li><strong>No install</strong> — Works in any modern browser</li>
                            <li><strong>Responsive</strong> — Smooth on desktop, tablet, and mobile</li>
                        </ul>
                    </div>

${renderSiteFooter()}
                </section>`;

    const homeHtml = renderShell({
        title: 'DevTools – Free Online Developer Tools',
        description: 'Free online developer tools: QR code generator, Base64, URL encode/decode, JSON formatter, JS/CSS minify & beautify, escape tools, text formatter, and random generators. Fast, private, no install.',
        keywords: 'qr code generator, base64 encode decode, url encode, json formatter, js minify, css minify, escape html, escape java, random password, uuid generator, developer tools, online tools free',
        canonicalPath: '/',
        activeId: 'home',
        headerTag: 'h2',
        headerTitle: 'Home',
        extraHead: `\n    ${buildLegacyHashRedirectScript()}`,
        jsonLd: [
            {
                '@context': 'https://schema.org',
                '@type': 'WebApplication',
                name: 'DevTools – Free Online Developer Tools',
                description: 'Free online developer tools: QR code generator, Base64, URL encode/decode, JSON formatter, JS/CSS minify & beautify, escape tools, text formatter, random generators.',
                url: ORIGIN,
                applicationCategory: 'UtilitiesApplication',
                operatingSystem: 'Any',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                featureList: features.map(f => `${f.name} – ${f.desc}`),
                author: { '@type': 'Organization', name: 'Digital Solutions Support', url: `${ORIGIN}/` },
                publisher: { '@type': 'Organization', name: 'Digital Solutions Support', url: `${ORIGIN}/` },
                copyrightHolder: { '@type': 'Organization', name: 'Digital Solutions Support', url: `${ORIGIN}/` },
                copyrightYear: 2026
            },
            {
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: [
                    {
                        '@type': 'Question',
                        name: 'Is DevTools free?',
                        acceptedAnswer: { '@type': 'Answer', text: 'Yes. DevTools is 100% free. No usage limits, no required sign-up, and no hidden fees.' }
                    },
                    {
                        '@type': 'Question',
                        name: 'Is my data uploaded to a server?',
                        acceptedAnswer: { '@type': 'Answer', text: 'No. All tools process data entirely in your browser (client-side). Your content is never uploaded to our servers.' }
                    },
                    {
                        '@type': 'Question',
                        name: 'Does it work on mobile?',
                        acceptedAnswer: { '@type': 'Answer', text: 'Yes. DevTools is fully responsive and works smoothly on desktop, tablet, and mobile.' }
                    },
                    {
                        '@type': 'Question',
                        name: 'Can I generate QR codes?',
                        acceptedAnswer: { '@type': 'Answer', text: 'Yes. Use the QR Code Generator to create free QR codes and QR Files to receive files by scanning QR sequences with your camera.' }
                    }
                ]
            }
        ],
        mainHtml: homeMain
    });

    generatedFiles.push(writeOut('index.html', homeHtml));
}

// ── 2. Category landing pages (/<group>/index.html) ──────────────────────────
for (const g of groups) {
    const items = features.filter(f => f.group === g.id);
    if (!items.length) continue;

    const cardsHtml = items.map(f => `                        <a class="feature-card" href="${esc(f.path)}">
                            <span class="icon" aria-hidden="true">${f.icon}</span>
                            <h3>${esc(f.name)}</h3>
                            <p>${esc(f.desc)}</p>
                        </a>`).join('\n');

    const groupMain = `                <section class="welcome-section">
                    <nav class="breadcrumbs" aria-label="Breadcrumb">
                        <a href="/">Home</a>
                        <span class="sep" aria-hidden="true">/</span>
                        <span aria-current="page">${esc(g.name)}</span>
                    </nav>
                    <p class="lead">${esc(g.desc)}</p>
                    <div class="features-grid" style="margin-top: 20px;">
${cardsHtml}
                    </div>
${renderSiteFooter()}
                </section>`;

    const groupHtml = renderShell({
        title: `${g.title} – DevTools`,
        description: g.desc,
        keywords: items.map(f => f.keywords).filter(Boolean).join(', '),
        canonicalPath: g.path,
        activeId: `group:${g.id}`,
        headerTag: 'h1',
        headerTitle: g.name,
        bodyAttrs: ` data-group="${esc(g.id)}"`,
        jsonLd: [
            {
                '@context': 'https://schema.org',
                '@type': 'CollectionPage',
                name: g.title,
                description: g.desc,
                url: ORIGIN + g.path,
                hasPart: items.map(f => ({
                    '@type': 'WebApplication',
                    name: f.name,
                    url: ORIGIN + f.path,
                    description: f.desc
                }))
            },
            {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
                    { '@type': 'ListItem', position: 2, name: g.name, item: ORIGIN + g.path }
                ]
            }
        ],
        mainHtml: groupMain
    });

    const relOut = path.join(g.path.replace(/^\/|\/$/g, ''), 'index.html');
    generatedFiles.push(writeOut(relOut, groupHtml));
}

// ── 3. Individual tool pages (/<group>/<tool>/index.html) ────────────────────
for (const f of features) {
    const group = groups.find(g => g.id === f.group);
    const siblings = features.filter(x => x.group === f.group && x.id !== f.id);
    const fragmentHtml = fs.readFileSync(path.join(ROOT, f.html), 'utf8').trim();

    const relatedHtml = siblings.length
        ? `\n                    <nav class="related-tools" aria-label="More ${esc(group.name)} tools">
                        <span>More in <a href="${esc(group.path)}">${esc(group.name)}</a>:</span>
${siblings.map(s => `                        <a class="related-pill" href="${esc(s.path)}"><span aria-hidden="true">${s.icon}</span> ${esc(s.name)}</a>`).join('\n')}
                    </nav>`
        : '';

    const toolMain = `                <section class="feature-section" id="tool-root" data-tool="${esc(f.id)}">
                    <nav class="breadcrumbs" aria-label="Breadcrumb">
                        <a href="/">Home</a>
                        <span class="sep" aria-hidden="true">/</span>
                        <a href="${esc(group.path)}">${esc(group.name)}</a>
                        <span class="sep" aria-hidden="true">/</span>
                        <span aria-current="page">${esc(f.name)}</span>
                    </nav>
                    <p class="tool-desc">${esc(f.desc)}</p>
${fragmentHtml}${relatedHtml}
                </section>`;

    const extraHead = f.css
        ? `\n    <link rel="stylesheet" href="${esc(assetUrl(f.css))}">`
        : '';

    const extraScripts = [...(f.libs || [])];
    if (f.js) extraScripts.push(f.js);

    const toolHtml = renderShell({
        title: `${f.title} – DevTools`,
        description: f.desc,
        keywords: f.keywords,
        canonicalPath: f.path,
        activeId: f.id,
        headerTag: 'h1',
        headerTitle: f.name,
        bodyAttrs: ` data-tool="${esc(f.id)}" data-tool-name="${esc(f.name)}"`,
        extraHead,
        jsonLd: [
            {
                '@context': 'https://schema.org',
                '@type': 'WebApplication',
                name: f.title,
                description: f.desc,
                url: ORIGIN + f.path,
                applicationCategory: 'UtilitiesApplication',
                operatingSystem: 'Any',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                isPartOf: { '@type': 'WebSite', name: 'DevTools', url: `${ORIGIN}/` }
            },
            {
                '@context': 'https://schema.org',
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
                    { '@type': 'ListItem', position: 2, name: group.name, item: ORIGIN + group.path },
                    { '@type': 'ListItem', position: 3, name: f.name, item: ORIGIN + f.path }
                ]
            }
        ],
        mainHtml: toolMain,
        extraScripts
    });

    const relOut = path.join(f.path.replace(/^\/|\/$/g, ''), 'index.html');
    generatedFiles.push(writeOut(relOut, toolHtml));
}

// ── 4. Sitemap (/sitemap.xml) ────────────────────────────────────────────────
{
    const urls = [
        { loc: `${ORIGIN}/`, priority: '1.0' },
        ...groups.map(g => ({ loc: ORIGIN + g.path, priority: '0.8' })),
        ...features.map(f => ({ loc: ORIGIN + f.path, priority: '0.9' })),
        { loc: `${ORIGIN}/terms.html`, priority: '0.3' }
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${TODAY}</lastmod>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>
`;
    generatedFiles.push(writeOut('sitemap.xml', xml));
}

console.log(`Built ${generatedFiles.length} files:`);
for (const file of generatedFiles) console.log('  - ' + file);
