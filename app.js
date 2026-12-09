/* Parte Azul y Rojo - app.js
 *
 * Seguridad (resumen):
 *  - CSP estricta en index.html: solo scripts/estilos/datos del propio sitio, sin nada en línea.
 *  - Todo el contenido se pinta con la API del DOM (createElement + textContent). En este archivo
 *    no se usa ninguna API que interprete texto como HTML o como codigo (nada de asignar marcado,
 *    escribir en el documento, ejecutar cadenas ni construir funciones desde texto).
 *  - editions.json se trata como NO fiable: se valida tipo, longitud y formato de cada campo,
 *    y lo inválido se descarta (la edición entera si falla su estructura).
 *  - Los enlaces externos solo pueden ser https:// con nombre de dominio (sin usuario:clave, sin IP
 *    literal, sin puertos raros) y siempre llevan rel="noopener noreferrer nofollow ugc" target="_blank".
 *  - localStorage siempre dentro de try/catch y con los valores validados al leerlos.
 */
(function () {
  'use strict';

  var DOC = document;
  var ROOT = DOC.documentElement;
  var DATA_URL = 'editions.json';
  var REL = 'noopener noreferrer nofollow ugc';

  function $(id) { return DOC.getElementById(id); }

  /* ------------------------------------------------------------------ anti-framing */
  /* Defensa en profundidad: GitHub Pages no permite cabeceras (X-Frame-Options / frame-ancestors, que
   * ademas se ignora en <meta> CSP), asi que esto es solo un freno por JavaScript y se puede esquivar
   * (p. ej. con iframe sandbox). Se permite incrustar dentro de claude.ai (modo artifact / vista previa).
   * Si el navegador no informa de los origenes padre (location.ancestorOrigins no existe), se trata
   * como marco ajeno. Cualquier error aqui se ignora para no romper la pagina. */
  function isForeignFrame() {
    try {
      if (window.top === window.self) { return false; }
    } catch (e) { /* acceso denegado a top: estamos en un marco de otro origen */ }
    try {
      var ao = window.location.ancestorOrigins;
      if (!ao || !ao.length) { return true; }
      for (var i = 0; i < ao.length; i++) {
        var host = new URL(ao[i]).hostname.toLowerCase();
        var ok = host === 'claude.ai' || /\.claude\.ai$/.test(host) ||
                 host === 'claudeusercontent.com' || /\.claudeusercontent\.com$/.test(host);
        if (!ok) { return true; }
      }
      return false;
    } catch (e2) {
      return true;
    }
  }
  if (isForeignFrame()) {
    ROOT.classList.add('is-framed');
    var fr = $('framed');
    if (fr) { fr.hidden = false; }
    return; /* no se carga ni se pinta nada */
  }

  /* ------------------------------------------------------------------ almacenamiento */
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, String(v)); } catch (e) { /* modo privado, cuota... */ } }
  };
  function readScale() {
    var n = parseFloat(store.get('scale'));
    if (isFinite(n) && n >= 0.9 && n <= 1.5) { return Math.round(n * 10) / 10; }
    return 1;
  }
  function readTheme() {
    var t = store.get('theme');
    return (t === 'light' || t === 'dark') ? t : 'auto';
  }
  function readDone(n, len) {
    var out = [];
    try {
      var arr = JSON.parse(store.get('ex-' + n) || '[]');
      if (Array.isArray(arr)) {
        arr.forEach(function (k) {
          if (typeof k === 'number' && k % 1 === 0 && k >= 0 && k < len && out.indexOf(k) < 0) { out.push(k); }
        });
      }
    } catch (e) { /* valor corrupto: se ignora */ }
    return out;
  }

  /* ------------------------------------------------------------------ validación de datos */
  var CLS = ['crit', 'warn', 'info'];
  var CTRL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
  var HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  var URL_RE = /^https:\/\/[^\s\\\u0000-\u001F\u007F-\u009F]+$/i;

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /* Texto: debe ser string, no pasar de max; se quitan controles y caracteres bidi/invisibles. */
  function txt(v, max, min) {
    if (typeof v !== 'string' || v.length > max) { return null; }
    var s = v.replace(CTRL, '').trim();
    return s.length < (min || 0) ? null : s;
  }
  function optTxt(out, key, v, max, rep) {
    if (v === undefined || v === null || v === '') { return; }
    var s = txt(v, max, 1);
    if (s === null) { rep.d++; } else { out[key] = s; }
  }
  /* URL: solo https:// con nombre de dominio. Devuelve la URL normalizada o null. */
  function safeUrl(v) {
    if (typeof v !== 'string' || v.length > 2048 || !URL_RE.test(v)) { return null; }
    var u;
    try { u = new URL(v); } catch (e) { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) { return null; }
    var host = u.hostname.toLowerCase();
    if (host.length > 253 || !HOST_RE.test(host)) { return null; } /* sin IPv6 ni 'localhost' */
    var tld = host.slice(host.lastIndexOf('.') + 1);
    if (tld.length < 2 || /^[0-9]+$/.test(tld)) { return null; }  /* IPv4 (incluidas formas decimal/hex) */
    return u.href;
  }
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) { return false; }
    var p = s.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return p[0] >= 2000 && p[0] <= 2100 && d.getUTCFullYear() === p[0] &&
      d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
  }
  function vPair(p) {
    if (!Array.isArray(p) || p.length !== 2) { return null; }
    var name = txt(p[0], 80, 1), url = safeUrl(p[1]);
    return name && url ? [name, url] : null;
  }
  function vSrcList(a, rep) {
    var out = [];
    if (a === undefined || a === null) { return out; }
    if (!Array.isArray(a) || a.length > 12) { rep.d++; return out; }
    a.forEach(function (p) { var s = vPair(p); if (s) { out.push(s); } else { rep.d++; } });
    return out;
  }
  function vItem(o, rep) {
    if (!isObj(o)) { return null; }
    var tag = txt(o.tag, 40, 1), title = txt(o.title, 200, 1), body = txt(o.body, 3000, 1);
    if (!tag || !title || !body || CLS.indexOf(o.cls) < 0) { return null; }
    var it = { tag: tag, cls: o.cls, title: title, body: body, src: vSrcList(o.src, rep) };
    optTxt(it, 'plain', o.plain, 600, rep);
    optTxt(it, 'who', o.who, 400, rep);
    optTxt(it, 'why', o.why, 500, rep);
    optTxt(it, 'todo', o.todo, 1200, rep);
    optTxt(it, 'note', o.note, 1000, rep);
    return it;
  }
  function vPatch(o) {
    if (!isObj(o)) { return null; }
    var cve = txt(o.cve, 40, 1), prod = txt(o.prod, 120, 1);
    if (!cve || !prod) { return null; }
    var p = { cve: cve, prod: prod, cvss: '', todo: '', src: null };
    if (typeof o.cvss === 'string') { p.cvss = txt(o.cvss, 10, 0) || ''; }
    if (typeof o.todo === 'string') { p.todo = txt(o.todo, 400, 0) || ''; }
    p.src = vPair(o.src);
    return p;
  }
  function vExercise(o, rep) {
    if (!isObj(o) || !Array.isArray(o.steps) || o.steps.length > 15) { return null; }
    var title = txt(o.title, 140, 1);
    if (!title) { return null; }
    var steps = [];
    o.steps.forEach(function (s) { var t = txt(s, 300, 1); if (t) { steps.push(t); } else { rep.d++; } });
    if (!steps.length) { return null; }
    var ex = { title: title, steps: steps };
    optTxt(ex, 'intro', o.intro, 500, rep);
    return ex;
  }
  function vTerm(o) {
    if (!isObj(o)) { return null; }
    var t = txt(o.t, 60, 1), d = txt(o.d, 700, 1);
    return t && d ? { t: t, d: d } : null;
  }
  function vList(a, fn, rep) {
    var out = [];
    a.forEach(function (x) { var v = fn(x, rep); if (v) { out.push(v); } else { rep.d++; } });
    return out;
  }
  function vEdition(o, rep) {
    if (!isObj(o)) { return null; }
    if (typeof o.n !== 'number' || o.n % 1 !== 0 || o.n < 1 || o.n > 99999) { return null; }
    if (!validDate(o.date)) { return null; }
    var title = txt(o.title, 160, 1);
    if (!title) { return null; }
    if (!Array.isArray(o.brief) || !Array.isArray(o.blue) || !Array.isArray(o.red)) { return null; }
    if (o.patch !== undefined && !Array.isArray(o.patch)) { return null; }
    if (o.brief.length > 8 || o.blue.length > 40 || o.red.length > 40 || (o.patch && o.patch.length > 60)) { return null; }
    var brief = [];
    o.brief.forEach(function (b) { var t = txt(b, 400, 1); if (t) { brief.push(t); } else { rep.d++; } });
    if (!brief.length) { return null; }
    var ed = {
      n: o.n, date: o.date, title: title, brief: brief,
      blue: vList(o.blue, vItem, rep),
      red: vList(o.red, vItem, rep),
      patch: vList(o.patch || [], function (p) { return vPatch(p); }, rep),
      exercise: null, term: null
    };
    if (o.exercise !== undefined && o.exercise !== null) {
      ed.exercise = vExercise(o.exercise, rep);
      if (!ed.exercise) { rep.d++; }
    }
    if (o.term !== undefined && o.term !== null) {
      ed.term = vTerm(o.term);
      if (!ed.term) { rep.d++; }
    }
    optTxt(ed, 'redNote', o.redNote, 800, rep);
    optTxt(ed, 'lead', o.lead, 600, rep);
    return ed;
  }
  /* Devuelve {editions, dropped, droppedEditions} o lanza Error si el formato general no vale. */
  function validate(raw) {
    if (!isObj(raw) || raw.schema !== 1 || !Array.isArray(raw.editions)) { throw new Error('schema'); }
    var rep = { d: 0 }, eds = [], seen = {}, lost = 0;
    raw.editions.slice(0, 400).forEach(function (o) {
      var e = vEdition(o, rep);
      if (e && !seen['n' + e.n]) { seen['n' + e.n] = 1; eds.push(e); } else { lost++; }
    });
    eds.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.n - a.n; });
    return { editions: eds, dropped: rep.d, lost: lost + Math.max(0, raw.editions.length - 400) };
  }

  /* ------------------------------------------------------------------ utilidades DOM */
  function h(tag, cls, text) {
    var e = DOC.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined && text !== null) { e.textContent = text; }
    return e;
  }
  function kv(parent, tag, cls, text) { var e = h(tag, cls, text); parent.appendChild(e); return e; }
  function fmtDate(d, long) {
    var p = d.split('-');
    var x = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12));
    try {
      return x.toLocaleDateString('es-ES', long
        ? { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
        : { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return d; }
  }
  function extLink(name, url) {
    var a = h('a', null, name);
    a.setAttribute('href', url);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', REL);
    a.setAttribute('title', 'Abre ' + name + ' en una pestaña nueva');
    return a;
  }
  function reducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ estado y referencias */
  var deck = $('main'), seg = $('seg'), sel = $('ed'), topBar = $('topbar'), botBar = $('bot');
  var state = { eds: [], ei: -1, slides: [], cur: 0 };
  var SITE_NOTE = 'Las noticias salen de medios y agregadores especializados. Son fuentes secundarias: antes de actuar sobre un fallo, confirma los detalles en el aviso del fabricante o en el catálogo KEV de CISA. Cuando dos fuentes no coinciden, la diapositiva lo dice.';

  /* ------------------------------------------------------------------ construcción de diapositivas */
  function buildEdition(ed) {
    var slides = [], tones = [], titles = [];
    function addSlide(cls, tone, title) {
      var s = h('div', 'slide' + (cls ? ' ' + cls : ''));
      s.setAttribute('role', 'group');
      s.setAttribute('aria-roledescription', 'diapositiva');
      s.setAttribute('tabindex', '-1');
      var inner = kv(s, 'div', 'in');
      slides.push(s); tones.push(tone); titles.push(title);
      return inner;
    }
    function chip(cls, t) { return h('span', 'chip ' + cls, t); }

    /* portada con "En 60 segundos" */
    var c = kv(addSlide('', 'n', 'Portada'), 'div', 'cover');
    var kick = kv(c, 'div', 'kick');
    kick.appendChild(chip('info', 'Edición nº ' + ed.n));
    kv(kick, 'span', null, fmtDate(ed.date, true));
    var h1 = kv(c, 'h1', null);
    h1.appendChild(DOC.createTextNode('Parte '));
    kv(h1, 'span', 'b', 'Azul');
    h1.appendChild(DOC.createTextNode(' y '));
    kv(h1, 'span', 'r', 'Rojo');
    kv(c, 'div', 'split').setAttribute('aria-hidden', 'true');
    kv(c, 'p', 'edtitle', ed.title);
    if (ed.lead) { kv(c, 'p', 'lead', ed.lead); }
    var sixty = kv(c, 'section', 'sixty');
    sixty.setAttribute('aria-labelledby', 'h-60');
    var h60 = kv(sixty, 'h2', null, 'En 60 segundos');
    h60.id = 'h-60';
    var ol = kv(sixty, 'ol', 'brief');
    ed.brief.forEach(function (b) { kv(kv(ol, 'li', null), 'span', null, b); });
    var row = kv(c, 'div', 'row');
    var start = kv(row, 'button', 'btn start', 'Empezar →');
    start.type = 'button';
    var meta = kv(row, 'p', 'meta');
    kv(meta, 'b', null, String(ed.blue.length));
    meta.appendChild(DOC.createTextNode(' noticias de defensa · '));
    kv(meta, 'b', null, String(ed.red.length));
    meta.appendChild(DOC.createTextNode(' de ataque · '));
    kv(meta, 'b', null, String(ed.patch.length));
    meta.appendChild(DOC.createTextNode(' fallos en la tabla'));
    start.addEventListener('click', function () { go(1, { focus: true }); });
    kv(row, 'p', 'hint', 'Desliza, usa las flechas o pulsa 1-9.');

    /* secciones azul y roja */
    function section(key, label, sub, list, cls) {
      if (!list.length) { return; }
      var first = slides.length;
      var d = addSlide(cls + ' div', key, label);
      var k1 = kv(d, 'div', 'kick');
      kv(k1, 'span', 'dot').setAttribute('aria-hidden', 'true');
      kv(k1, 'span', null, 'Parte ' + (key === 'b' ? '1' : '2') + ' de 2');
      kv(d, 'h2', null, label);
      kv(d, 'p', 'sub', sub);
      var ul = kv(d, 'ul', 'agenda');
      list.forEach(function (it, k) {
        var b = kv(kv(ul, 'li', null), 'button', null);
        b.type = 'button';
        kv(b, 'span', 'n', String(k + 1));
        kv(b, 'span', 't', it.title);
        b.appendChild(chip(it.cls, it.tag));
        b.addEventListener('click', function () { go(first + 1 + k, { focus: true }); });
      });
      list.forEach(function (it, k) {
        var n = kv(addSlide(cls, key, it.title), 'div', 'news');
        var kk = kv(n, 'div', 'kick');
        kv(kk, 'span', 'dot').setAttribute('aria-hidden', 'true');
        kv(kk, 'span', null, label + ' · ' + (k + 1) + ' de ' + list.length);
        kk.appendChild(chip(it.cls, it.tag));
        kv(n, 'h2', null, it.title);
        if (it.plain) {
          var p = kv(n, 'div', 'plain');
          kv(p, 'h3', 'lab', 'En palabras sencillas');
          kv(p, 'p', null, it.plain);
        }
        if (it.who || it.why) {
          var f = kv(n, 'div', 'facts');
          if (it.who) { var w = kv(f, 'div', 'fact'); kv(w, 'h3', 'lab', 'A quién afecta'); kv(w, 'p', null, it.who); }
          if (it.why) { var y = kv(f, 'div', 'fact'); kv(y, 'h3', 'lab', 'Por qué importa'); kv(y, 'p', null, it.why); }
        }
        kv(n, 'p', 'body', it.body);
        if (it.todo) { var t = kv(n, 'div', 'todo'); kv(t, 'h3', 'lab', 'Qué hacer'); kv(t, 'p', null, it.todo); }
        if (it.note) { var nt = kv(n, 'div', 'note'); kv(nt, 'h3', 'lab', 'Ojo: las fuentes no coinciden'); kv(nt, 'p', null, it.note); }
        if (it.src.length) {
          var s = kv(n, 'p', 'src');
          s.appendChild(DOC.createTextNode('Fuentes: '));
          it.src.forEach(function (x) { s.appendChild(extLink(x[0], x[1])); });
        }
      });
    }
    section('b', 'AZUL', 'Equipo azul: defensa, parches y detección', ed.blue, 'blue-s');
    var redFirst = slides.length;
    section('r', 'ROJO', 'Equipo rojo: ataques, exploits y campañas', ed.red, 'red-s');
    if (ed.redNote && slides.length > redFirst) {
      var rn = kv(slides[slides.length - 1].querySelector('.news'), 'div', 'note');
      kv(rn, 'h3', 'lab', 'Nota');
      kv(rn, 'p', null, ed.redNote);
    }

    /* tabla de fallos */
    if (ed.patch.length) {
      var pt = addSlide('', 'n', 'Fallos de esta edición');
      kv(pt, 'div', 'kick', 'Parchea primero');
      kv(pt, 'h2', null, 'Fallos de esta edición');
      var tw = kv(pt, 'div', 'tw');
      var tb = kv(tw, 'table', null);
      tb.setAttribute('role', 'table');
      var heads = ['CVE', 'Producto', 'CVSS', 'Qué hacer', 'Fuente'];
      var thead = kv(tb, 'thead', null);
      var hr = kv(thead, 'tr', null);
      hr.setAttribute('role', 'row');
      heads.forEach(function (t) { var th = kv(hr, 'th', null, t); th.setAttribute('scope', 'col'); th.setAttribute('role', 'columnheader'); });
      var tbody = kv(tb, 'tbody', null);
      ed.patch.forEach(function (p) {
        var tr = kv(tbody, 'tr', null);
        tr.setAttribute('role', 'row');
        function cell(label) { var td = kv(tr, 'td', null); td.setAttribute('role', 'cell'); td.setAttribute('data-label', label); return td; }
        cell(heads[0]).textContent = p.cve;
        cell(heads[1]).textContent = p.prod;
        var n = parseFloat(p.cvss);
        kv(cell(heads[2]), 'span', 'cv ' + (n >= 9 ? 'h' : 'n'), p.cvss && isFinite(n) ? p.cvss : '—');
        cell(heads[3]).textContent = p.todo;
        var sc = cell(heads[4]);
        if (p.src) { sc.appendChild(extLink(p.src[0], p.src[1])); } else { sc.textContent = '—'; }
      });
    }

    /* práctica + palabra del día */
    if (ed.exercise || ed.term) {
      var pr = addSlide('', 'n', 'Para practicar');
      kv(pr, 'div', 'kick', ed.exercise ? 'Para practicar' : 'Palabra del día');
      var two = kv(pr, 'div', ed.exercise && ed.term ? 'two' : 'two solo');
      if (ed.exercise) {
        var card = kv(two, 'div', 'card');
        kv(card, 'h3', null, ed.exercise.title);
        if (ed.exercise.intro) { kv(card, 'p', null, ed.exercise.intro); }
        var steps = kv(card, 'ul', 'steps');
        var done = readDone(ed.n, ed.exercise.steps.length);
        var prog = kv(card, 'div', 'prog');
        prog.setAttribute('role', 'status');
        var boxes = [];
        var updateProg = function () {
          var cnt = boxes.filter(function (b) { return b.checked; }).length;
          prog.textContent = cnt + ' de ' + boxes.length + ' pasos hechos';
        };
        ed.exercise.steps.forEach(function (s, k) {
          var lab = kv(kv(steps, 'li', null), 'label', null);
          var cb = kv(lab, 'input', null);
          cb.type = 'checkbox';
          cb.checked = done.indexOf(k) > -1;
          kv(lab, 'span', null, s);
          boxes.push(cb);
          cb.addEventListener('change', function () {
            var ds = [];
            boxes.forEach(function (b, i) { if (b.checked) { ds.push(i); } });
            store.set('ex-' + ed.n, JSON.stringify(ds));
            updateProg();
          });
        });
        updateProg();
      }
      if (ed.term) {
        var tc = kv(two, 'div', 'card term');
        kv(tc, 'h3', 'kick', 'Palabra del día');
        var dl = kv(tc, 'dl', null);
        kv(dl, 'dt', null, ed.term.t);
        kv(dl, 'dd', null, ed.term.d);
      }
    }

    /* final + archivo */
    var en = addSlide('end', 'n', 'Antes de irte');
    kv(en, 'div', 'kick', 'Antes de irte');
    kv(en, 'h2', null, 'Cómo leer este boletín');
    kv(en, 'p', null, SITE_NOTE);
    kv(en, 'p', null, 'Todo el contenido ofensivo se explica para entender y defender. Practica solo en entornos propios.');
    var rp = kv(en, 'p', null);
    var rl = kv(rp, 'a', null, 'Suscríbete por RSS (feed.xml)');
    rl.setAttribute('href', 'feed.xml');
    kv(en, 'h3', 'kick', 'Ediciones anteriores');
    var arch = kv(en, 'ul', 'arch');
    state.eds.forEach(function (x, k) {
      var b = kv(kv(arch, 'li', null), 'button', null);
      b.type = 'button';
      kv(b, 'span', 'd', fmtDate(x.date));
      kv(b, 'span', null, 'Nº ' + x.n + ' · ' + x.title);
      if (x.n === ed.n) { b.setAttribute('aria-current', 'true'); }
      b.addEventListener('click', function () { openEdition(k); });
    });

    slides.forEach(function (s, k) {
      s.setAttribute('aria-label', 'Diapositiva ' + (k + 1) + ' de ' + slides.length + ': ' + titles[k]);
    });
    return { slides: slides, tones: tones };
  }

  /* ------------------------------------------------------------------ navegación */
  function clampIdx(i) { return Math.max(0, Math.min(state.slides.length - 1, i)); }

  function hashFor(ei, si) {
    var n = state.eds[ei].n;
    return '#ed-' + n + (si > 0 ? '-slide-' + (si + 1) : '');
  }
  function updateHash() {
    if (state.ei < 0) { return; }
    var hsh = hashFor(state.ei, state.cur);
    if (window.location.hash === hsh) { return; }
    try { window.history.replaceState(null, '', hsh); } catch (e) { /* p. ej. iframe sandbox */ }
  }
  function mark() {
    var total = state.slides.length;
    $('cnt').textContent = (state.cur + 1) + '/' + total;
    $('prev').disabled = state.cur <= 0;
    $('next').disabled = state.cur >= total - 1;
    var bar = $('bar');
    bar.style.setProperty('--p', total > 1 ? String(state.cur / (total - 1)) : '1');
    Array.prototype.forEach.call(seg.children, function (b, k) {
      b.classList.toggle('on', k === state.cur);
      if (k === state.cur) { b.setAttribute('aria-current', 'true'); } else { b.removeAttribute('aria-current'); }
    });
    state.slides.forEach(function (s, k) { s.setAttribute('tabindex', k === state.cur ? '0' : '-1'); });
    updateHash();
  }
  function focusSlide(force) {
    var s = state.slides[state.cur];
    var a = DOC.activeElement;
    if (s && (force || !a || a === DOC.body || deck.contains(a))) { try { s.focus({ preventScroll: true }); } catch (e) { s.focus(); } }
  }
  function go(i, opts) {
    opts = opts || {};
    if (!state.slides.length) { return; }
    i = clampIdx(i);
    state.cur = i;
    deck.scrollTo({ left: i * deck.clientWidth, behavior: (opts.instant || reducedMotion()) ? 'auto' : 'smooth' });
    mark();
    if (opts.focus) { focusSlide(); }
  }
  function render(ei, si) {
    var ed = state.eds[ei];
    var built = buildEdition(ed);
    state.ei = ei;
    state.slides = built.slides;
    deck.textContent = '';
    built.slides.forEach(function (s) { deck.appendChild(s); });
    seg.textContent = '';
    built.tones.forEach(function (t, k) {
      var b = h('button', t);
      b.type = 'button';
      b.setAttribute('tabindex', '-1'); /* las flechas, Anterior/Siguiente y 1-9 ya cubren el teclado */
      b.setAttribute('aria-label', 'Ir a la diapositiva ' + (k + 1));
      b.addEventListener('click', function () { go(k, { focus: true }); });
      seg.appendChild(b);
    });
    sel.value = String(ei);
    DOC.title = 'Parte Azul y Rojo · Edición nº ' + ed.n + ' · ' + fmtDate(ed.date);
    botBar.hidden = false;
    go(si || 0, { instant: true });
  }
  function parseHash() {
    var m = /^#ed-(\d{1,5})(?:-slide-(\d{1,3}))?$/.exec(window.location.hash);
    if (!m) { return { ei: 0, si: 0 }; }
    var ei = 0;
    for (var i = 0; i < state.eds.length; i++) { if (state.eds[i].n === +m[1]) { ei = i; break; } }
    return { ei: ei, si: m[2] ? Math.max(0, +m[2] - 1) : 0 };
  }
  function route() {
    if (!state.eds.length) { return; }
    if (window.location.hash && !/^#ed-\d{1,5}(?:-slide-\d{1,3})?$/.test(window.location.hash)) { return; }
    var r = parseHash();
    if (r.ei !== state.ei) { render(r.ei, r.si); } else { go(r.si, { instant: true }); }
  }
  function openEdition(i) {
    var h2 = hashFor(i, 0);
    if (window.location.hash === h2) { render(i, 0); } else { window.location.hash = h2; }
  }

  /* ------------------------------------------------------------------ avisos, tema, tamaño, toast */
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }
  function showNotice(msg) {
    $('noticeText').textContent = msg;
    $('notice').hidden = false;
  }

  var THEMES = ['auto', 'light', 'dark'];
  var THEME_TXT = { auto: 'automático', light: 'claro', dark: 'oscuro' };
  var THEME_LBL = { auto: 'Auto', light: 'Claro', dark: 'Oscuro' };
  var THEME_COLOR = { dark: '#070b18', light: '#f3f6fc' };
  var theme = 'auto';
  function applyTheme(t) {
    theme = t;
    if (t === 'auto') { ROOT.removeAttribute('data-theme'); } else { ROOT.setAttribute('data-theme', t); }
    var b = $('theme');
    b.setAttribute('data-mode', t);
    b.setAttribute('aria-label', 'Cambiar tema. Ahora: ' + THEME_TXT[t]);
    $('themeLbl').textContent = THEME_LBL[t];
    $('tc-dark').setAttribute('content', t === 'light' ? THEME_COLOR.light : THEME_COLOR.dark);
    $('tc-light').setAttribute('content', t === 'dark' ? THEME_COLOR.dark : THEME_COLOR.light);
  }
  var scale = 1;
  function applyScale(s) {
    scale = s;
    ROOT.style.setProperty('--scale', String(s));
    store.set('scale', s);
    $('fm').disabled = s <= 0.9;
    $('fp').disabled = s >= 1.5;
  }
  function currentUrl() {
    var base;
    try { base = window.location.href.split('#')[0]; } catch (e) { base = ''; }
    return base + (state.ei >= 0 ? hashFor(state.ei, state.cur) : '');
  }
  function copyLink() {
    var url = currentUrl();
    var fail = function () { toast('No se pudo copiar. Copia la dirección desde la barra del navegador.'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast('Enlace de esta diapositiva copiado'); }, fail);
        return;
      }
    } catch (e) { /* cae al aviso */ }
    fail();
  }

  /* ------------------------------------------------------------------ mensajes y arranque */
  function showMessage(title, paragraphs, retry) {
    state.slides = []; state.ei = -1;
    deck.textContent = '';
    seg.textContent = '';
    botBar.hidden = true;
    var s = h('div', 'slide status');
    s.setAttribute('role', 'group');
    var inn = kv(s, 'div', 'in');
    kv(inn, 'h2', null, title);
    paragraphs.forEach(function (p) { kv(inn, 'p', 'plainmsg', p); });
    if (retry) {
      var b = kv(inn, 'button', 'btn', 'Reintentar');
      b.type = 'button';
      b.addEventListener('click', start);
    }
    deck.appendChild(s);
    deck.scrollTo({ left: 0, behavior: 'auto' });
  }

  var tm;
  function wire() {
    $('prev').addEventListener('click', function () { go(state.cur - 1); });
    $('next').addEventListener('click', function () { go(state.cur + 1); });
    deck.addEventListener('scroll', function () {
      clearTimeout(tm);
      tm = setTimeout(function () {
        if (!state.slides.length || !deck.clientWidth) { return; }
        var i = clampIdx(Math.round(deck.scrollLeft / deck.clientWidth));
        if (i !== state.cur) { state.cur = i; mark(); }
      }, 80);
    }, { passive: true });
    window.addEventListener('resize', function () {
      if (state.slides.length) { deck.scrollTo({ left: state.cur * deck.clientWidth, behavior: 'auto' }); }
    });
    DOC.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) { return; }
      var t = e.target && e.target.tagName;
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') { return; }
      if (!state.slides.length) { return; }
      var k = e.key, target = null;
      if (k === 'ArrowRight') { target = state.cur + 1; }
      else if (k === 'ArrowLeft') { target = state.cur - 1; }
      else if (k === 'Home') { target = 0; }
      else if (k === 'End') { target = state.slides.length - 1; }
      else if (/^[1-9]$/.test(k)) { target = +k - 1; }
      if (target === null) { return; }
      e.preventDefault();
      go(target, { focus: true });
    });
    window.addEventListener('hashchange', route);
    sel.addEventListener('change', function () { openEdition(+sel.value); });
    $('theme').addEventListener('click', function () {
      var t = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
      applyTheme(t);
      store.set('theme', t);
      toast('Tema: ' + THEME_TXT[t]);
    });
    $('fp').addEventListener('click', function () { applyScale(Math.min(1.5, Math.round((scale + 0.1) * 10) / 10)); });
    $('fm').addEventListener('click', function () { applyScale(Math.max(0.9, Math.round((scale - 0.1) * 10) / 10)); });
    $('print').addEventListener('click', function () { try { window.print(); } catch (e) { toast('No se pudo abrir la impresión.'); } });
    $('copy').addEventListener('click', copyLink);
    $('noticeClose').addEventListener('click', function () { $('notice').hidden = true; });
    $('skip').addEventListener('click', function (e) { e.preventDefault(); focusSlide(true); });
  }

  function load() {
    return fetch(DATA_URL, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) {
        if (!r.ok) { throw new Error('http'); }
        return r.text();
      })
      .then(function (t) {
        if (t.length > 1500000) { throw new Error('big'); }
        return JSON.parse(t);
      });
  }
  function start() {
    showMessage('Cargando el boletín…', []);
    load().then(function (raw) {
      var res = validate(raw);
      state.eds = res.editions;
      sel.textContent = '';
      state.eds.forEach(function (e, i) {
        var o = h('option', null, 'Nº ' + e.n + ' · ' + fmtDate(e.date));
        o.value = String(i);
        sel.appendChild(o);
      });
      if (!state.eds.length) {
        showMessage('No hay ediciones que mostrar', ['El archivo de ediciones no contiene ninguna edición con formato válido.'], true);
        return;
      }
      var r = parseHash();
      render(r.ei, r.si);
      if (res.dropped || res.lost) {
        var parts = [];
        if (res.lost) { parts.push(res.lost + (res.lost === 1 ? ' edición' : ' ediciones')); }
        if (res.dropped) { parts.push(res.dropped + (res.dropped === 1 ? ' elemento' : ' elementos')); }
        showNotice('Aviso: se omitieron ' + parts.join(' y ') + ' por no tener un formato válido. El resto se muestra con normalidad.');
      }
    }).catch(function (err) {
      var isFile = window.location.protocol === 'file:';
      var bad = err && (err.message === 'schema' || err instanceof SyntaxError);
      if (bad) {
        showMessage('No se pudo leer el boletín', ['El archivo de ediciones tiene un formato que esta página no reconoce. Prueba a recargar dentro de unos minutos.'], true);
      } else if (isFile) {
        showMessage('Abre el boletín desde un servidor', [
          'Estás abriendo el archivo directamente (file://), y el navegador no permite cargar las ediciones así.',
          'Sirve la carpeta con un servidor estático, por ejemplo: python3 -m http.server, y abre http://localhost:8000/.'
        ], false);
      } else {
        showMessage('No se pudieron cargar las ediciones', [
          'Parece que no hay conexión o que el archivo de ediciones no está disponible ahora mismo.',
          'Comprueba tu conexión y vuelve a intentarlo.'
        ], true);
      }
    });
  }

  applyTheme(readTheme());
  applyScale(readScale());
  topBar.hidden = false;
  wire();
  start();
})();
