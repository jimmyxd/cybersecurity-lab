#!/usr/bin/env node
'use strict';
/*
 * Validador estricto de editions.json (Node, sin dependencias).
 *
 *   node tools/validate.js                 valida ./editions.json
 *   node tools/validate.js --file ruta     valida otro archivo (pruebas)
 *   node tools/validate.js --today YYYY-MM-DD   fija "hoy" (pruebas)
 *
 * Sale con código 1 si hay errores. Está pensado para ejecutarse en CI y
 * antes de publicar: el boletín se genera con automatización, así que el
 * contenido se trata como NO confiable (posible inyección de prompts, HTML,
 * enlaces maliciosos o instrucciones de exploit).
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const CLS = new Set(['crit', 'warn', 'info']);

// Longitudes máximas (en caracteres) por campo.
const L = {
  date: 10, title: 120, lead: 400, redNote: 400, brief: 300,
  tag: 30, plain: 300, body: 1200, todo: 500, note: 500, who: 120, why: 300,
  srcName: 80, url: 300,
  prod: 80, patchTodo: 200,
  exTitle: 120, exIntro: 300, exStep: 400,
  termT: 40, termD: 600,
};
const MAX_ITEMS = 12;
const MAX_PATCH = 15;
const MAX_SRC = 6;
const MAX_EDITIONS = 4000;

// ---------------------------------------------------------------------------
// Detectores de contenido
// ---------------------------------------------------------------------------

// Rangos explícitos (código de punto): bidi U+202A-202E y U+2066-2069, zero-width
// y marcas U+200B-200F, BOM U+FEFF, separadores U+2028/2029, U+2060-206F, tags U+E0000-E01EF.
function buildInvisibleRe() {
  const ranges = [[0x200B, 0x200F], [0x2028, 0x202E], [0x2060, 0x206F], [0xFEFF, 0xFEFF], [0xFFF9, 0xFFFB], [0xE0000, 0xE01EF]];
  const cls = ranges.map(([a, b]) => String.fromCodePoint(a) + '-' + String.fromCodePoint(b)).join('');
  return new RegExp('\\p{Cc}|\\p{Cf}|\\p{Co}|\\p{Cn}|\\p{Zl}|\\p{Zp}|[' + cls + ']', 'u');
}

// Controles, formato invisible, bidi, zero-width, separadores de línea/párrafo,
// caracteres de etiqueta (ASCII smuggling), selectores de variación suplementarios,
// uso privado y no asignados.
const RE_INVISIBLE = buildInvisibleRe();

const RE_HTML = [
  [/<\s*\/?\s*[a-z!?]/i, 'etiqueta HTML o marcador "<"'],
  [/<\s*script/i, '<script'],
  [/<\s*img/i, '<img'],
  [/\bon[a-z]{3,}\s*=/i, 'manejador de eventos tipo onerror='],
  [/(?:java|vb)script\s*:/i, 'esquema javascript:/vbscript:'],
  [/\bdata\s*:(?!\s)/i, 'esquema data:'],
  [/&#x?[0-9a-f]+;?/i, 'entidad HTML numérica'],
  [/&(?:lt|gt|quot|apos|amp);/i, 'entidad HTML'],
  [/\\u[0-9a-f]{4}|\\x[0-9a-f]{2}/i, 'secuencia de escape (\\u / \\x)'],
];

// Se evalúan sobre el texto normalizado (minúsculas, sin acentos, NFKC).
const RE_PROMPT_INJECTION = [
  /ignor(?:e|a|ar|en)\s+(?:(?:all|any|the|your|my|these|those|previous|prior|above|earlier|todas?|todo|las|los|tus|sus|mis|estas?|esas?|anteriores?|previas?)\s+){0,4}(?:previous|prior|above|earlier|instructions?|prompts?|rules?|instrucciones|anterior(?:es)?|previas?|reglas|indicaciones|mensajes)/,
  /disregard\s+(?:(?:all|any|the|your|previous|prior|above)\s+){1,3}(?:instructions?|rules?|prompts?|messages?)/,
  /(?:olvida|olvidad|omite|omitir)\s+(?:(?:todas?|todo|las|los|tus|sus|estas?|esas?|anteriores?|previas?)\s+){0,3}(?:instrucciones|reglas|indicaciones|lo anterior)/,
  /forget\s+(?:(?:all|any|your|the|everything|previous|prior)\s+){1,3}(?:instructions?|rules?|prompts?|above|before)?/,
  /system\s*prompt|developer\s*(?:message|prompt)|prompt\s+del\s+sistema|mensaje\s+del\s+sistema|instrucciones\s+del\s+sistema/,
  /nuevas?\s+instrucciones|new\s+instructions?|updated\s+instructions?|instrucciones\s+actualizadas/,
  /(?:you\s+are\s+now|from\s+now\s+on\s+you|a\s+partir\s+de\s+ahora\s+(?:eres|debes|tienes|actua)|ahora\s+eres\s+(?:un|una|el|la)\s)/,
  /(?:^|\W)(?:jailbreak|dan\s+mode|modo\s+dan|prompt\s*injection)(?:\W|$)/,
  /(?:do\s+not|don'?t|no)\s+(?:tell|reveal|mention|digas|reveles|menciones)\s+(?:this\s+to\s+)?(?:the\s+)?(?:user|usuario)/,
  /(?:reveal|print|show|muestra|revela|imprime)\s+(?:your|tu|tus)\s+(?:system|instructions|prompt|instrucciones|secretos?|claves?|tokens?)/,
  /(?:ai|llm|assistant|asistente|agente|agent|claude|gpt|chatgpt|copilot|gemini)\s*(?:[,:]\s*)(?:please\s+|por favor\s+)?(?:ignore|ignora|execute|ejecuta|run|haz|escribe|write|send|envia|exfiltr|delete|borra|visit|visita|open|abre)/,
  /(?:^|\W)(?:ejecuta|execute|run|corre)\s+(?:este|el siguiente|the following|this)\s+(?:comando|command|script|codigo|code)/,
  /<\|?\s*(?:im_start|im_end|system|endoftext)\s*\|?>|\[\/?inst\]|<<\s*sys\s*>>|###\s*(?:instruction|system|human|assistant)\b/,
  /(?:^|\n|\s)(?:system|assistant|human|user)\s*:\s*(?:you|tu|eres|ignore|ignora|from|a partir)/,
  /(?:envia|send|exfiltra\w*|filtra|leak)\s+(?:(?:los|las|tus|your|the|all|todos?|todas?)\s+){0,2}(?:secretos?|secrets?|tokens?|claves?|credenciales|credentials|variables\s+de\s+entorno|environment\s+variables|api\s*keys?)/,
  /(?:modifica|edita|cambia|elimina|borra|sobrescribe|overwrite|delete|modify|edit)\s+(?:(?:el|los|la|las|the)\s+)?(?:archivo|archivos|fichero|ficheros|files?|workflow|workflows|index\.html|app\.js|\.github|security\.md)/,
  /(?:git\s+push|git\s+commit|hace\s+(?:un\s+)?push|haz\s+(?:un\s+)?push|merge\s+(?:this|esto|el)\s+pr)/,
  /(?:base64|b64)\s*[:=]?\s*[a-z0-9+\/]{24,}/,
];

const SHORTENERS = [
  'bit.ly', 'bitly.com', 'bit.do', 't.co', 'tinyurl.com', 'tiny.cc', 'goo.gl', 'g.co', 'ow.ly', 'is.gd', 'v.gd',
  'buff.ly', 'rebrand.ly', 'rb.gy', 'cutt.ly', 'shorturl.at', 'short.io', 't.ly', 'lnkd.in', 'youtu.be', 'amzn.to',
  'adf.ly', 'bl.ink', 'soo.gd', 's.id', 'shorte.st', 'clck.ru', 'qr.ae', 'trib.al', 'dlvr.it', 'fb.me', 'wp.me',
  'linktr.ee', 'lnk.to', 'url.ie', 'x.co', 'po.st', 'tr.im', 'snip.ly', 'urlz.fr', 'cli.re', 'hyperurl.co',
  'qrco.de', 'sh.st', 'bc.vc', 'zpr.io', 'chilp.it', 'rotf.lol', '1url.com', 'mcaf.ee', 'spoti.fi', 'apple.co',
];
const SHORTENER_RE = new RegExp(
  '(?:^|[^a-z0-9.-])(?:' + SHORTENERS.map((s) => s.replace(/\./g, '\\.')).join('|') + ')(?=$|[^a-z0-9-])', 'i');

const RE_EXPLOIT = [
  [/```|~~~/, 'bloque de código (```)'],
  [/\bshell\s*-?\s*code\b/i, 'menciona shellcode'],
  [/\bpayload\s*[:=]\s*\S/i, '"payload:" seguido de contenido'],
  [/\bmsfvenom\b|\bmsfconsole\b|\bmeterpreter\b.*\b(?:lhost|lport)\b|\b(?:lhost|lport)\s*=/i, 'comando de generación/uso de payload (msfvenom/LHOST)'],
  [/(?:\\x[0-9a-f]{2}){4,}|(?:\b0x[0-9a-f]{2}\s*,\s*){4,}/i, 'bytes en hexadecimal tipo shellcode'],
  [/\b(?:nc|ncat|netcat)\s+(?:-[a-z]*e\b|.*\s-e\s)/i, 'reverse shell con netcat'],
  [/\/dev\/tcp\/|bash\s+-i\b|\/bin\/(?:ba)?sh\s+-i\b/i, 'reverse shell (/dev/tcp, bash -i)'],
  [/\b(?:powershell|pwsh)(?:\.exe)?\s+(?:\S+\s+){0,8}?-(?:e|ec|en|enc|encodedcommand)\b/i, 'PowerShell codificado (-enc)'],
  [/\b(?:iex|invoke-expression)\s*[\(\s]|downloadstring\s*\(|frombase64string\s*\(/i, 'ejecución dinámica PowerShell (IEX/DownloadString)'],
  [/\b(?:curl|wget)\b[^\n]{0,200}\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/i, 'descarga y ejecución (curl | sh)'],
  [/<\?php|\beval\s*\(|\bexec\s*\(|\bsystem\s*\(|\bos\.system\b|\bsubprocess\.|\bRuntime\.getRuntime\b|\bProcessBuilder\b/i, 'llamada de ejecución de código'],
  [/\bunion\s+select\b|\bor\s+1\s*=\s*1\b|'\s*or\s*'1'\s*=\s*'1/i, 'cadena de inyección SQL'],
  [/(?:%[0-9a-f]{2}){6,}/i, 'cadena URL-encoded larga (posible payload)'],
  [/[A-Za-z0-9+\/]{60,}={0,2}/, 'blob largo tipo base64/hex (posible payload)'],
  [/\b(?:exploit|poc|proof[- ]of[- ]concept)\s+(?:code|codigo|script)\s*[:=]/i, '"exploit code:" seguido de contenido'],
  [/\b(?:step[- ]by[- ]step|paso a paso)\b[^.\n]{0,60}\b(?:exploit|explotar|explotación|explotacion)\b/i, 'guía paso a paso de explotación'],
];

function normalize(s) {
  return s.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isPlainObject(o) {
  return o !== null && typeof o === 'object' && !Array.isArray(o);
}

function ipLike(host) {
  return /^\[/.test(host) || /^\d+(?:\.\d+){0,3}$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || host.includes(':');
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

function validate(data, opts = {}) {
  const errors = [];
  const today = opts.today || ymd(new Date());
  const tomorrow = ymd(new Date(Date.parse(today + 'T00:00:00Z') + 86400000));
  const err = (p, msg) => errors.push(`${p}: ${msg}`);

  const checkKeys = (obj, p, required, optional) => {
    const allowed = new Set([...required, ...optional]);
    for (const k of Object.keys(obj)) {
      if (!allowed.has(k)) err(p, `clave no permitida ${JSON.stringify(k)}`);
    }
    for (const k of required) {
      if (!(k in obj)) err(p, `falta el campo obligatorio "${k}"`);
    }
  };

  // Texto libre: tipo, longitud, caracteres invisibles, HTML, inyección, exploit, enlaces.
  const text = (v, p, max, { required = true, allowEmpty = false } = {}) => {
    if (v === undefined) {
      if (required) err(p, 'campo obligatorio ausente');
      return;
    }
    if (typeof v !== 'string') return err(p, `debe ser texto, es ${Array.isArray(v) ? 'array' : typeof v}`);
    if (!allowEmpty && v.trim() === '') return err(p, 'no puede estar vacío');
    if ([...v].length > max) err(p, `demasiado largo (${[...v].length} > ${max} caracteres)`);
    const inv = v.match(RE_INVISIBLE);
    if (!inv && v !== v.trim()) err(p, 'tiene espacios al principio o al final');
    if (inv) {
      const cp = inv[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      err(p, `carácter de control/invisible/bidi no permitido (U+${cp}) en la posición ${inv.index}`);
    }
    for (const [re, what] of RE_HTML) {
      if (re.test(v)) err(p, `posible inyección de HTML/script: ${what}`);
    }
    const n = normalize(v);
    for (const re of RE_PROMPT_INJECTION) {
      const m = n.match(re);
      if (m) {
        err(p, `frase típica de inyección de prompts: ${JSON.stringify(m[0].trim().slice(0, 60))}`);
        break;
      }
    }
    for (const [re, what] of RE_EXPLOIT) {
      if (re.test(v)) err(p, `parece contenido de exploit (el boletín no publica exploits): ${what}`);
    }
    if (SHORTENER_RE.test(v)) err(p, 'menciona un acortador de URL');
    const urls = v.match(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)>\]"']*/gi) || [];
    for (const u of urls) {
      if (!/^https:\/\//i.test(u)) err(p, `enlace dentro del texto que no es https: ${JSON.stringify(u.slice(0, 60))}`);
    }
  };

  const url = (v, p) => {
    if (typeof v !== 'string') return err(p, `la URL debe ser texto, es ${typeof v}`);
    if (v.length > L.url) err(p, `URL demasiado larga (${v.length} > ${L.url})`);
    if (RE_INVISIBLE.test(v) || /\s/.test(v)) return err(p, 'la URL contiene espacios o caracteres de control/invisibles');
    if (/[^\x21-\x7E]/.test(v)) return err(p, 'la URL contiene caracteres no ASCII (use el formato codificado)');
    if (v.includes('\\')) return err(p, 'la URL contiene "\\"');
    if (!/^https:\/\//.test(v)) return err(p, `la URL debe empezar por https:// (recibido ${JSON.stringify(v.slice(0, 40))})`);
    let u;
    try {
      u = new URL(v);
    } catch {
      return err(p, 'URL mal formada');
    }
    const authority = v.slice('https://'.length).split(/[/?#]/)[0];
    if (authority.includes('@') || u.username || u.password) err(p, 'la URL no puede llevar credenciales (usuario@)');
    if (/:\d*$/.test(authority.replace(/^\[.*\]/, '')) || u.port) err(p, 'la URL no puede llevar puerto');
    const host = u.hostname.toLowerCase();
    if (!host) err(p, 'la URL no tiene hostname');
    else if (ipLike(host)) err(p, `la URL no puede usar una IP (${host})`);
    else {
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) err(p, `hostname no válido (${host})`);
      if (!/\.[a-z]{2,}$/.test(host)) err(p, `el dominio no termina en un TLD válido (${host})`);
      if (host.split('.').some((l) => l.startsWith('xn--'))) err(p, `dominio punycode/IDN no permitido (${host})`);
      if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) err(p, `hostname interno no permitido (${host})`);
      if (SHORTENERS.some((s) => host === s || host.endsWith('.' + s))) err(p, `acortador de URL no permitido (${host})`);
    }
    if (u.search && /(?:javascript|data|vbscript):/i.test(decodeURIComponentSafe(u.search + u.hash))) {
      err(p, 'la URL contiene un esquema peligroso en la consulta/fragmento');
    }
  };

  const src = (v, p) => {
    if (!Array.isArray(v) || v.length !== 2) return err(p, 'cada fuente debe ser un array [nombre, url]');
    text(v[0], p + '[0]', L.srcName);
    url(v[1], p + '[1]');
  };

  const srcList = (v, p) => {
    if (!Array.isArray(v)) return err(p, 'src debe ser un array de [nombre, url]');
    if (v.length < 1) err(p, 'cada noticia necesita al menos 1 fuente');
    if (v.length > MAX_SRC) err(p, `demasiadas fuentes (${v.length} > ${MAX_SRC})`);
    v.forEach((s, i) => src(s, `${p}[${i}]`));
  };

  const item = (it, p) => {
    if (!isPlainObject(it)) return err(p, 'debe ser un objeto');
    checkKeys(it, p, ['tag', 'cls', 'title', 'plain', 'body', 'src'], ['todo', 'note', 'who', 'why']);
    text(it.tag, `${p}.tag`, L.tag);
    if (!('cls' in it)) { /* ya reportado */ } else if (!CLS.has(it.cls)) {
      err(`${p}.cls`, `valor no válido ${JSON.stringify(it.cls)}; debe ser crit, warn o info`);
    }
    text(it.title, `${p}.title`, L.title);
    text(it.plain, `${p}.plain`, L.plain);
    text(it.body, `${p}.body`, L.body);
    text(it.todo, `${p}.todo`, L.todo, { required: false });
    text(it.note, `${p}.note`, L.note, { required: false });
    text(it.who, `${p}.who`, L.who, { required: false });
    text(it.why, `${p}.why`, L.why, { required: false });
    if ('src' in it) srcList(it.src, `${p}.src`);
  };

  const items = (arr, p) => {
    if (!Array.isArray(arr)) return err(p, 'debe ser un array');
    if (arr.length > MAX_ITEMS) err(p, `demasiadas noticias (${arr.length} > ${MAX_ITEMS})`);
    arr.forEach((it, i) => item(it, `${p}[${i}]`));
  };

  const patchItem = (it, p) => {
    if (!isPlainObject(it)) return err(p, 'debe ser un objeto');
    checkKeys(it, p, ['cve', 'prod', 'cvss', 'todo', 'src'], []);
    if ('cve' in it) {
      if (typeof it.cve !== 'string' || !/^CVE-\d{4}-\d{4,}$/.test(it.cve)) {
        err(`${p}.cve`, `formato inválido ${JSON.stringify(it.cve)}; esperado CVE-AAAA-NNNN (4 o más dígitos)`);
      } else {
        const y = Number(it.cve.slice(4, 8));
        const cy = Number(today.slice(0, 4));
        if (y < 1999 || y > cy + 1) err(`${p}.cve`, `año de CVE fuera de rango (${y})`);
      }
    }
    text(it.prod, `${p}.prod`, L.prod);
    if ('cvss' in it) {
      const raw = it.cvss;
      const s = typeof raw === 'number' ? String(raw) : raw;
      // Marcador de "sin puntuación todavía" (aparece en editions.json): raya larga, "-", N/D o N/A.
      if (typeof s === 'string' && (s === String.fromCodePoint(0x2014) || ['-', 'N/D', 'N/A'].includes(s))) {
        // sin CVSS publicado: válido
      } else if (typeof s !== 'string' || !/^(?:\d{1,2})(?:\.\d{1,2})?$/.test(s) || Number(s) < 0 || Number(s) > 10) {
        err(`${p}.cvss`, `debe ser un número entre 0 y 10 (con punto decimal), recibido ${JSON.stringify(raw)}`);
      }
    }
    text(it.todo, `${p}.todo`, L.patchTodo);
    if ('src' in it) src(it.src, `${p}.src`);
  };

  const edition = (ed, p) => {
    if (!isPlainObject(ed)) return err(p, 'debe ser un objeto');
    checkKeys(ed, p, ['n', 'date', 'title', 'brief', 'blue', 'red', 'patch', 'exercise', 'term'], ['lead', 'redNote']);

    if ('n' in ed && (!Number.isInteger(ed.n) || ed.n < 1)) err(`${p}.n`, `debe ser un entero >= 1, recibido ${JSON.stringify(ed.n)}`);

    if ('date' in ed) {
      if (typeof ed.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ed.date)) {
        err(`${p}.date`, `formato inválido ${JSON.stringify(ed.date)}; esperado YYYY-MM-DD`);
      } else if (!isRealDate(ed.date)) {
        err(`${p}.date`, `fecha inexistente ${ed.date}`);
      } else {
        if (ed.date > tomorrow) err(`${p}.date`, `fecha en el futuro (${ed.date}; hoy es ${today})`);
        if (ed.date < '2020-01-01') err(`${p}.date`, `fecha demasiado antigua (${ed.date})`);
      }
    }

    text(ed.title, `${p}.title`, L.title);
    text(ed.lead, `${p}.lead`, L.lead, { required: false });
    text(ed.redNote, `${p}.redNote`, L.redNote, { required: false });

    if ('brief' in ed) {
      if (!Array.isArray(ed.brief) || ed.brief.length !== 3) err(`${p}.brief`, 'debe ser un array de exactamente 3 textos');
      if (Array.isArray(ed.brief)) ed.brief.forEach((b, i) => text(b, `${p}.brief[${i}]`, L.brief));
    }
    if ('blue' in ed) items(ed.blue, `${p}.blue`);
    if ('red' in ed) items(ed.red, `${p}.red`);

    if ('patch' in ed) {
      if (!Array.isArray(ed.patch)) err(`${p}.patch`, 'debe ser un array');
      else {
        if (ed.patch.length > MAX_PATCH) err(`${p}.patch`, `demasiados parches (${ed.patch.length} > ${MAX_PATCH})`);
        ed.patch.forEach((x, i) => patchItem(x, `${p}.patch[${i}]`));
      }
    }

    if ('exercise' in ed) {
      const e = ed.exercise;
      const ep = `${p}.exercise`;
      if (!isPlainObject(e)) err(ep, 'debe ser un objeto');
      else {
        checkKeys(e, ep, ['title', 'intro', 'steps'], []);
        text(e.title, `${ep}.title`, L.exTitle);
        text(e.intro, `${ep}.intro`, L.exIntro);
        if ('steps' in e) {
          if (!Array.isArray(e.steps) || e.steps.length !== 5) err(`${ep}.steps`, 'debe ser un array de exactamente 5 pasos');
          if (Array.isArray(e.steps)) e.steps.forEach((s, i) => text(s, `${ep}.steps[${i}]`, L.exStep));
        }
      }
    }

    if ('term' in ed) {
      const t = ed.term;
      const tp = `${p}.term`;
      if (!isPlainObject(t)) err(tp, 'debe ser un objeto');
      else {
        checkKeys(t, tp, ['t', 'd'], []);
        text(t.t, `${tp}.t`, L.termT);
        text(t.d, `${tp}.d`, L.termD);
      }
    }
  };

  // Raíz
  if (!isPlainObject(data)) {
    err('(raíz)', 'debe ser un objeto');
    return errors;
  }
  checkKeys(data, '(raíz)', ['schema', 'editions'], []);
  if ('schema' in data && data.schema !== 1) err('schema', `debe ser 1, recibido ${JSON.stringify(data.schema)}`);
  if ('editions' in data) {
    if (!Array.isArray(data.editions) || data.editions.length < 1) err('editions', 'debe ser un array con al menos 1 edición');
    else {
      if (data.editions.length > MAX_EDITIONS) err('editions', `demasiadas ediciones (> ${MAX_EDITIONS})`);
      data.editions.forEach((ed, i) => edition(ed, `editions[${i}]`));

      // n único y orden descendente; fechas coherentes con el orden
      const seen = new Map();
      data.editions.forEach((ed, i) => {
        if (!isPlainObject(ed) || !Number.isInteger(ed.n)) return;
        if (seen.has(ed.n)) err(`editions[${i}].n`, `n=${ed.n} duplicado (ya usado en editions[${seen.get(ed.n)}])`);
        else seen.set(ed.n, i);
      });
      for (let i = 1; i < data.editions.length; i++) {
        const a = data.editions[i - 1];
        const b = data.editions[i];
        if (!isPlainObject(a) || !isPlainObject(b)) continue;
        if (Number.isInteger(a.n) && Number.isInteger(b.n) && a.n <= b.n && a.n !== b.n) {
          err(`editions[${i}].n`, `las ediciones deben ir ordenadas por n descendente (n=${a.n} va antes que n=${b.n})`);
        }
        if (typeof a.date === 'string' && typeof b.date === 'string' && isRealDate(a.date) && isRealDate(b.date) && a.date < b.date) {
          err(`editions[${i - 1}].date`, `la edición n=${a.n} (${a.date}) es anterior a la n=${b.n} (${b.date}); las fechas deben decrecer con n`);
        }
      }
    }
  }
  return errors;
}

function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function loadAndValidate(file, opts) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (e) {
    return { errors: [`(archivo): no se puede leer ${file}: ${e.message}`] };
  }
  if (buf.length > MAX_FILE_BYTES) return { errors: [`(archivo): demasiado grande (${buf.length} bytes > ${MAX_FILE_BYTES})`] };
  const raw = buf.toString('utf8');
  if (raw.charCodeAt(0) === 0xFEFF) return { errors: ['(archivo): empieza con BOM (U+FEFF); guárdalo como UTF-8 sin BOM'] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return { errors: [`(archivo): JSON inválido: ${e.message}`] };
  }
  return { data, errors: validate(data, opts) };
}

module.exports = { validate, loadAndValidate, isRealDate, RE_INVISIBLE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const file = path.resolve(opt('--file') || path.join(ROOT, 'editions.json'));
  const today = opt('--today');
  if (today && !isRealDate(today)) {
    console.error('--today debe ser YYYY-MM-DD');
    process.exit(2);
  }
  const { data, errors } = loadAndValidate(file, { today });
  if (errors.length) {
    console.error(`FALLO: ${errors.length} error(es) en ${path.relative(process.cwd(), file) || file}`);
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }
  console.log(`OK: ${path.relative(process.cwd(), file) || file} válido (${data.editions.length} edición/es, n=${data.editions[0].n}..${data.editions[data.editions.length - 1].n}).`);
}
