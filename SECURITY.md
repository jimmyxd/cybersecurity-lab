# Política de seguridad

Gracias por ayudar a mantener seguro el boletín **Parte Azul y Rojo**
(<https://jimmyxd.github.io/cybersecurity-lab/>).

## Cómo avisar de una vulnerabilidad

Usa el aviso **privado** de GitHub:

1. Ve a la pestaña **Security** del repositorio
   [`jimmyxd/cybersecurity-lab`](https://github.com/jimmyxd/cybersecurity-lab).
2. Pulsa **Report a vulnerability** (o abre directamente
   <https://github.com/jimmyxd/cybersecurity-lab/security/advisories/new>).
3. Describe el problema, los pasos para reproducirlo y su impacto.

No hay correo de contacto: todo el seguimiento se hace dentro del aviso privado.
Por favor, **no abras una issue pública ni un pull request** con los detalles de una
vulnerabilidad antes de que esté corregida.

> Para que este canal funcione, el propietario debe tener activado *Private vulnerability
> reporting* en **Settings > Code security** (ver el README). Si el botón no aparece,
> abre una issue pública que diga solo "quiero reportar un problema de seguridad", sin detalles,
> y se te indicará otra vía.

## Alcance

Dentro del alcance:

- Cualquier forma de ejecutar script o inyectar HTML en la web (XSS), saltándose la CSP
  o el renderizado por DOM.
- Que `editions.json` o la automatización diaria puedan hacer que el sitio muestre contenido
  engañoso: enlaces no https, acortadores, esquemas `javascript:`/`data:`, caracteres
  invisibles/bidi, o que se publique código de exploit.
- Fallos del validador (`tools/validate.js`) que dejen pasar contenido que debería rechazar.
- Fallos en los workflows de `.github/` (permisos excesivos, inyección en acciones,
  secretos expuestos).
- Secretos o datos personales publicados por error en el repositorio.
- Toma de control de enlaces o dominios que el sitio referencia (p. ej. dominios caducados).

Fuera del alcance:

- Cabeceras HTTP que GitHub Pages no permite configurar (`frame-ancestors`, `Strict-Transport-Security`
  propio, `X-Frame-Options`, etc.). Es una limitación conocida y documentada en el README.
- Vulnerabilidades de GitHub, de GitHub Pages o de los navegadores: repórtalas a sus responsables.
- Informes automáticos de escáneres sin una prueba de impacto real.
- Denegación de servicio por volumen, ingeniería social o ataques físicos.
- Errores de contenido (una noticia incorrecta, una errata, una fuente que ha cambiado):
  abre una issue normal o un pull request.
- Que una noticia hable de una vulnerabilidad de terceros: es el tema del boletín, no un fallo del sitio.

## Qué esperar (tiempos objetivo)

Es un proyecto personal mantenido por una persona; estos tiempos son objetivos, no un contrato:

| Paso | Objetivo |
|------|----------|
| Acuse de recibo | 5 días naturales |
| Valoración inicial (¿es una vulnerabilidad?) | 10 días naturales |
| Corrección o mitigación de problemas confirmados | 30 días naturales (antes si el riesgo es alto) |
| Divulgación pública coordinada | Tras la corrección, de común acuerdo contigo |

Si lo deseas, se te citará como descubridor en el aviso de seguridad publicado.
No se ofrece recompensa económica.

## Buena fe

Si pruebas de forma responsable (sin dañar datos, sin acceder a información que no sea tuya,
sin degradar el servicio), no se emprenderá ninguna acción contra ti.

## Versiones admitidas

Solo la rama principal publicada en GitHub Pages recibe correcciones.
