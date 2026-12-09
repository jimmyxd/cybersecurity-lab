## Qué cambia

<!-- Una o dos frases. Si es una edición nueva, indica el número (n) y la fecha. -->

## Checklist de contenido (ediciones)

- [ ] Cada noticia tiene al menos una fuente primaria o de referencia, con URL `https://`.
- [ ] Verifiqué los datos clave (CVE, CVSS, fechas, productos) contra la fuente enlazada; no están copiados de un resumen de IA sin comprobar.
- [ ] Sin acortadores de URL, sin IPs, sin puertos ni credenciales en los enlaces.
- [ ] Sin código de exploit, shellcode ni payloads: el boletín explica y defiende, no publica ataques listos para usar.
- [ ] Sin texto copiado literalmente de las fuentes (resumen con mis palabras).
- [ ] Si algo no está confirmado, el texto lo dice (p. ej. "las fuentes discrepan").

## Checklist de seguridad

- [ ] `node tools/validate.js` pasa sin errores.
- [ ] `node tools/build-feed.js` ejecutado y `feed.xml` / `sitemap.xml` incluidos en el commit.
- [ ] No añade scripts ni estilos inline, ni recursos de terceros, ni trackers.
- [ ] No toca `.github/`, `tools/` ni la CSP salvo que sea ese el objetivo del PR (y lo explico arriba).
- [ ] No incluye secretos, tokens ni datos personales.
- [ ] El contenido procedente de la automatización diaria fue leído por una persona antes de fusionar (por si hubiera inyección de prompts en las fuentes).
