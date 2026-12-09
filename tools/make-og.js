#!/usr/bin/env node
'use strict';
/*
 * Genera assets/og.svg (1200x630) y lo renderiza con Chromium (playwright)
 * a assets/og.png para las vistas previas sociales (Open Graph / Twitter).
 *
 *   node tools/make-og.js
 *
 * Requiere el paquete "playwright" instalado (globalmente o en node_modules).
 * No es necesario para publicar la web: og.png se versiona ya generado.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { createRequire } = require('module');
const { execFileSync } = require('child_process');

function loadPlaywright() {
  try {
    return require('playwright');
  } catch (_) {
    const root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    return createRequire(path.join(root, 'noop.js'))('playwright');
  }
}

const W = 1200;
const H = 630;

// Solo fuentes del sistema: sin recursos externos.
const MONO = "ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace";
const SANS = "'Chakra Petch', 'IBM Plex Sans', 'DejaVu Sans', 'Segoe UI', Arial, sans-serif";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Parte Azul y Rojo, boletín diario de ciberseguridad">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070b18"/>
      <stop offset="1" stop-color="#0d1226"/>
    </linearGradient>
    <radialGradient id="glowB" cx="0.1" cy="0.15" r="0.6">
      <stop offset="0" stop-color="#2f7bff" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#2f7bff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowR" cx="0.95" cy="0.9" r="0.6">
      <stop offset="0" stop-color="#ff3b5c" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#ff3b5c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3b8cff"/>
      <stop offset="0.5" stop-color="#3b8cff"/>
      <stop offset="0.5" stop-color="#ff4d6d"/>
      <stop offset="1" stop-color="#ff4d6d"/>
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M40 0H0V40" fill="none" stroke="#9db4ff" stroke-opacity="0.06" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="${W}" height="${H}" fill="url(#glowB)"/>
  <rect width="${W}" height="${H}" fill="url(#glowR)"/>

  <!-- marco tipo terminal -->
  <rect x="48" y="48" width="${W - 96}" height="${H - 96}" rx="20" fill="#0a0f20" fill-opacity="0.72" stroke="#2a3a6a" stroke-width="2"/>
  <circle cx="92" cy="92" r="8" fill="#ff5f57"/>
  <circle cx="120" cy="92" r="8" fill="#febc2e"/>
  <circle cx="148" cy="92" r="8" fill="#28c840"/>
  <text x="${W - 92}" y="99" text-anchor="end" font-family="${MONO}" font-size="20" fill="#6f7fb0">jimmyxd.github.io/cybersecurity-lab</text>

  <!-- escudo azul / diana roja -->
  <g transform="translate(96 168)">
    <path d="M70 0 L140 26 V84 C140 128 108 160 70 176 C32 160 0 128 0 84 V26 Z" fill="#0f2350" stroke="#3b8cff" stroke-width="5"/>
    <path d="M70 34 L106 48 V84 C106 106 90 124 70 134 C50 124 34 106 34 84 V48 Z" fill="#3b8cff" fill-opacity="0.22" stroke="#7fb2ff" stroke-width="2"/>
    <circle cx="228" cy="88" r="70" fill="#2a0e1a" stroke="#ff4d6d" stroke-width="5"/>
    <circle cx="228" cy="88" r="46" fill="none" stroke="#ff4d6d" stroke-width="3" stroke-opacity="0.8"/>
    <circle cx="228" cy="88" r="22" fill="none" stroke="#ff4d6d" stroke-width="3" stroke-opacity="0.8"/>
    <circle cx="228" cy="88" r="7" fill="#ff4d6d"/>
    <path d="M228 8V30M228 146V168M148 88H170M286 88H308" stroke="#ff8aa0" stroke-width="3" stroke-linecap="round"/>
  </g>

  <text x="96" y="420" font-family="${SANS}" font-size="92" font-weight="700" fill="#eaf0ff" letter-spacing="1">Parte <tspan fill="#4b9bff">Azul</tspan> y <tspan fill="#ff5c7c">Rojo</tspan></text>
  <text x="98" y="480" font-family="${SANS}" font-size="38" fill="#b8c4e8">Boletín diario de ciberseguridad</text>
  <text x="98" y="528" font-family="${MONO}" font-size="24" fill="#6f7fb0">$ defensa primero, ataque después · fuentes enlazadas · sin rastreadores</text>

  <rect x="48" y="${H - 54}" width="${W - 96}" height="6" rx="3" fill="url(#bar)"/>
</svg>
`;

async function main() {
  const root = path.resolve(__dirname, '..');
  const dir = path.join(root, 'assets');
  fs.mkdirSync(dir, { recursive: true });
  const svgPath = path.join(dir, 'og.svg');
  const pngPath = path.join(dir, 'og.png');
  fs.writeFileSync(svgPath, SVG);

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(svgPath).href);
    await page.screenshot({ path: pngPath, clip: { x: 0, y: 0, width: W, height: H } });
  } finally {
    await browser.close();
  }
  console.log(`OK: ${path.relative(root, svgPath)} y ${path.relative(root, pngPath)} (${fs.statSync(pngPath).size} bytes)`);
}

main().catch((e) => {
  console.error('make-og falló:', e.message);
  process.exit(1);
});
