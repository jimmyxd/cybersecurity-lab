#!/usr/bin/env node
'use strict';
/*
 * Genera feed.xml (RSS 2.0), sitemap.xml y, si no existe, robots.txt
 * usando SOLO editions.json. Es determinista: mismo input, mismo output
 * (no usa la fecha actual; lastBuildDate sale de la edición más reciente).
 *
 *   node tools/build-feed.js [--out DIR] [--file editions.json]
 *
 * Antes de escribir nada valida editions.json con tools/validate.js.
 */

const fs = require('fs');
const path = require('path');
const { loadAndValidate } = require('./validate');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://jimmyxd.github.io/cybersecurity-lab/';
const FEED_URL = SITE + 'feed.xml';
const SITE_TITLE = 'Parte Azul y Rojo';
const SITE_DESC = 'Boletín diario de ciberseguridad en español: primero la defensa (equipo azul) y después el ataque (equipo rojo), con fuentes enlazadas.';
const MAX_FEED_ITEMS = 30;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// YYYY-MM-DD -> "Wed, 09 Dec 2026 07:00:00 +0000" (RFC-822, hora fija para ser determinista)
function rfc822(date, hour = 7) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hour));
  const pad = (n) => String(n).padStart(2, '0');
  return `${DAYS[dt.getUTCDay()]}, ${pad(dt.getUTCDate())} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()} ${pad(hour)}:00:00 +0000`;
}

function buildFeed(editions) {
  const latest = editions[0];
  const items = editions.slice(0, MAX_FEED_ITEMS).map((ed) => {
    const link = `${SITE}#ed-${ed.n}`;
    // La descripción es HTML mínimo (solo <p>/<ul>/<li>) construido por nosotros;
    // el contenido ya validado se escapa antes y luego se vuelve a escapar como XML.
    const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = '<ul>' + ed.brief.map((b) => `<li>${htmlEsc(b)}</li>`).join('') + '</ul>';
    return [
      '    <item>',
      `      <title>${xmlEscape(`#${ed.n} · ${ed.title}`)}</title>`,
      `      <link>${xmlEscape(link)}</link>`,
      `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
      `      <pubDate>${rfc822(ed.date)}</pubDate>`,
      `      <description>${xmlEscape(html)}</description>`,
      '    </item>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${xmlEscape(SITE_TITLE)}</title>`,
    `    <link>${xmlEscape(SITE)}</link>`,
    `    <description>${xmlEscape(SITE_DESC)}</description>`,
    '    <language>es</language>',
    `    <atom:link href="${xmlEscape(FEED_URL)}" rel="self" type="application/rss+xml"/>`,
    `    <lastBuildDate>${rfc822(latest.date)}</lastBuildDate>`,
    '    <ttl>1440</ttl>',
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

function buildSitemap(editions) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${xmlEscape(SITE)}</loc>`,
    `    <lastmod>${editions[0].date}</lastmod>`,
    '    <changefreq>daily</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

const ROBOTS = `User-agent: *
Allow: /

Sitemap: ${SITE}sitemap.xml
`;

function main() {
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const out = path.resolve(opt('--out') || ROOT);
  const file = path.resolve(opt('--file') || path.join(ROOT, 'editions.json'));

  const { data, errors } = loadAndValidate(file);
  if (errors.length) {
    console.error(`No se genera nada: ${path.basename(file)} no es válido.`);
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'feed.xml'), buildFeed(data.editions));
  fs.writeFileSync(path.join(out, 'sitemap.xml'), buildSitemap(data.editions));
  const robots = path.join(out, 'robots.txt');
  const wroteRobots = !fs.existsSync(robots);
  if (wroteRobots) fs.writeFileSync(robots, ROBOTS);
  console.log(`OK: feed.xml (${Math.min(data.editions.length, MAX_FEED_ITEMS)} items), sitemap.xml${wroteRobots ? ', robots.txt (nuevo)' : ''} en ${out}`);
}

module.exports = { buildFeed, buildSitemap, xmlEscape, rfc822 };
if (require.main === module) main();
