# Parte Azul y Rojo

Boletín diario de ciberseguridad en español, presentado como diapositivas.
Primero todo el **equipo azul** (defensa, parches, detección) y después todo el **equipo rojo**
(ataques, campañas, exploits públicos). Cada noticia explica en lenguaje sencillo qué pasa y qué hacer,
e incluye enlaces a sus fuentes.

- Web: <https://jimmyxd.github.io/cybersecurity-lab/>
- Feed RSS: <https://jimmyxd.github.io/cybersecurity-lab/feed.xml>
- Seguridad y divulgación: [SECURITY.md](SECURITY.md)

El boletín **no publica exploits ni código ofensivo**: describe amenazas para que se puedan defender.

## Estructura de archivos

| Archivo | Para qué sirve |
|---------|----------------|
| `index.html`, `app.js`, `style.css` | La web (estática, sin dependencias externas). |
| `editions.json` | **Única fuente de datos**: todas las ediciones, la más reciente primero. |
| `feed.xml`, `sitemap.xml`, `robots.txt` | Generados con `tools/build-feed.js` a partir de `editions.json`. |
| `assets/og.svg`, `assets/og.png` | Imagen para vistas previas sociales (1200x630), generada con `tools/make-og.js`. |
| `tools/validate.js` | Validador estricto de `editions.json` (Node, sin dependencias). |
| `tools/build-feed.js` | Genera feed, sitemap y robots. Determinista. |
| `tools/make-og.js` | Renderiza la imagen OG con Playwright (solo hace falta al cambiar el diseño). |
| `boletin.html` | Redirección antigua a la página principal. |
| `SECURITY.md`, `.well-known/security.txt` | Política de divulgación de vulnerabilidades. |
| `.github/` | Workflow de validación, Dependabot, CODEOWNERS y plantilla de PR. |
| `.nojekyll` | Evita que GitHub Pages procese el sitio con Jekyll (que ignoraría `.well-known/`). |

## Cómo añadir una edición

1. Edita `editions.json` y añade la nueva edición **al principio** de `editions`
   (`n` = número anterior + 1, `date` = `YYYY-MM-DD`). Forma de cada edición:

   ```text
   { n, date, title, lead?, brief[3], blue[], red[], redNote?,
     patch[{cve, prod, cvss, todo, src[nombre, url]}],
     exercise{title, intro, steps[5]}, term{t, d} }
   ```

   Cada noticia de `blue`/`red`: `{tag, cls (crit|warn|info), title, plain, body, todo?, note?, who?, why?, src[[nombre, url], ...]}`
   con **al menos una fuente**. `cvss` admite un número de 0 a 10 con punto decimal o la raya larga si aún no hay puntuación.

2. Valida:

   ```sh
   node tools/validate.js
   ```

   Sale con código 1 y muestra la ruta exacta del problema (por ejemplo `editions[0].blue[2].src[1]`).

3. Regenera feed y sitemap, y haz commit de ellos junto con `editions.json`:

   ```sh
   node tools/build-feed.js
   ```

4. Abre un pull request (la plantilla incluye el checklist de fuentes y seguridad). El workflow
   `Validar boletín` repite la validación y falla si `feed.xml`, `sitemap.xml` o `robots.txt` no están al día.

Requisitos: Node (probado solo con Node 22, el que usa el workflow). No hay `npm install`.

## Arquitectura de seguridad

El diseño asume que **el contenido de `editions.json` no es de confianza**, porque lo prepara una
automatización diaria que lee texto de internet.

- **CSP estricta sin inline**: la web se sirve con una política `Content-Security-Policy` por `<meta>`,
  sin `unsafe-inline`; el JavaScript y el CSS van en archivos propios (`app.js`, `style.css`).
- **Render por DOM API**: el contenido se inserta con `textContent`/`createElement`, nunca con `innerHTML`,
  de modo que aunque llegara una etiqueta HTML se mostraría como texto.
- **Validación doble, servidor y cliente**: `tools/validate.js` corre en CI y antes de publicar; la web
  vuelve a comprobar el esquema al cargar `editions.json` y descarta lo que no cumpla.
- **Lista blanca de URLs**: solo `https://` con hostname, sin credenciales, sin IP, sin puertos, sin
  punycode ni acortadores (bit.ly, t.co, tinyurl, goo.gl...). Los enlaces salen con `rel="noopener noreferrer"`.
- **Sin trackers, sin cookies, sin terceros**: ni analítica, ni fuentes ni scripts remotos. Los únicos
  enlaces salientes son las fuentes de cada noticia, que abre el lector al pulsarlas.
- **Defensas contra inyección de prompts en la automatización diaria**: el validador rechaza frases típicas
  ("ignore previous instructions", "ignora las instrucciones", "system prompt", etc.), caracteres de control,
  bidi y de ancho cero (incluidos los caracteres "etiqueta" que ocultan texto), etiquetas HTML, esquemas
  `javascript:`/`data:`, bloques de código y texto que parezca un exploit (shellcode, `payload:`, reverse shells,
  PowerShell codificado...). Además, la plantilla de PR exige que una persona lea lo generado antes de fusionar.
  Esto reduce el riesgo, no lo elimina: ver límites.
- **Mínimos permisos**: el workflow solo tiene `contents: read`, no guarda credenciales del checkout y no usa
  secretos. Dependabot mantiene al día las versiones de las acciones.

> Nota: las propiedades de la web (CSP, render por DOM, validación en cliente, sin terceros) son el diseño
> objetivo de `index.html`/`app.js`; compruébalas en esos archivos y en las herramientas de desarrollo del
> navegador antes de darlas por cumplidas. Lo que sí está cubierto por pruebas automáticas de este repositorio
> es el validador (`tools/validate.js`) y la generación del feed.

## Límites (sin adornos)

- **GitHub Pages no permite configurar cabeceras HTTP.** No se puede añadir `frame-ancestors`,
  `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` ni un `Strict-Transport-Security` propio por
  cabecera. Una CSP por `<meta>` no admite `frame-ancestors`, `report-uri` ni `sandbox`, así que la web
  **puede incrustarse en un `<iframe>` ajeno** (clickjacking). Si necesitas cabeceras completas, pon
  **Cloudflare delante de un dominio propio** (reglas de transformación de cabeceras) o usa otro hosting
  que las permita.
- **El validador son heurísticas, no una garantía.** Una lista de frases no detecta toda inyección de
  prompts (otro idioma, paráfrasis), ni todo texto ofensivo. La revisión humana antes de fusionar sigue
  siendo la defensa principal.
- **Las fuentes enlazadas no se verifican.** El validador comprueba la forma de la URL, no que el
  sitio sea de fiar, que el enlace siga vivo ni que respalde lo que dice el texto.
- **Protección de la cuenta y del repositorio**: si alguien controla la cuenta de GitHub, controla el sitio.
  Eso depende de la configuración de la cuenta (tabla siguiente), no del código.
- El feed y el sitemap usan una hora fija (07:00 UTC) por día de edición para ser deterministas.

## Hazlo tú (propietario)

Estas acciones no se pueden hacer desde el código; se activan en GitHub.

| Qué | Dónde / cómo | Por qué |
|-----|--------------|---------|
| 2FA con passkey o llave de seguridad | GitHub > Settings > Password and authentication | Un robo de cuenta equivale a publicar lo que quieran. |
| Secret scanning + push protection | Repo > Settings > Code security (Secret protection) | Bloquea subir tokens y claves por error. |
| Private vulnerability reporting | Repo > Settings > Code security | Hace funcionar el botón "Report a vulnerability" de [SECURITY.md](SECURITY.md). |
| Protección de la rama principal | Repo > Settings > Rules > Rulesets (o Branches) | Exigir PR, revisión de CODEOWNERS, que pase `Validar boletín` y bloquear force-push. |
| Enforce HTTPS en Pages | Repo > Settings > Pages > "Enforce HTTPS" | Fuerza HTTPS en el sitio. |

La disponibilidad exacta de cada opción depende de tu plan de GitHub y de la interfaz actual;
si un nombre no coincide, búscalo por su función.

### Dominio gratuito y propio

- **`jimmyxd.github.io` ya es gratuito y con HTTPS** (certificado gestionado por GitHub). No necesitas nada más.
- **Subdominio gratuito tipo `is-a.dev`**: se solicita con un pull request al repositorio del servicio
  (sigue su guía y sus normas; los requisitos cambian y no están verificados aquí). Después, en este
  repo: archivo `CNAME` con el dominio, y activar el dominio personalizado en Settings > Pages.
- **Dominio propio**:
  1. Crea un archivo `CNAME` en la raíz con una sola línea: el dominio (por ejemplo `boletin.ejemplo.org`).
  2. En tu proveedor DNS crea los registros que indica la documentación de GitHub Pages: para un dominio
     apex, registros `A` y `AAAA` hacia las IP de GitHub Pages (consulta la lista oficial vigente en la
     documentación de GitHub, no las copies de memoria); para un subdominio, un `CNAME` hacia `jimmyxd.github.io`.
  3. Settings > Pages > Custom domain, espera a que GitHub verifique el DNS y activa **Enforce HTTPS**.
  4. Actualiza las URLs de `tools/build-feed.js`, `.well-known/security.txt`, `SECURITY.md` y `assets/og.svg`,
     y regenera con `node tools/build-feed.js`.

## Comandos útiles

```sh
node tools/validate.js        # validar editions.json (código 1 si hay errores)
node tools/build-feed.js      # regenerar feed.xml, sitemap.xml y robots.txt si falta
node tools/make-og.js         # regenerar assets/og.svg y assets/og.png (requiere playwright)
```

## Origen del repositorio

El repositorio nació como laboratorio personal de ciberseguridad (SOC, pentesting y análisis defensivo en
un entorno aislado con VirtualBox, Docker, DVWA y Metasploitable2). Hoy su contenido principal es este boletín.
