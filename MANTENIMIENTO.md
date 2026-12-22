# Mantener Latidia

Guía para cuidar y cambiar la app sin ayuda. **La app no depende de Claude ni de ninguna IA para funcionar**: vive en GitHub Pages, tus datos en Firebase y los avisos en Cloudflare, los tres en su plan gratuito.

## Lo que conviene hacer

| Cada cuánto | Qué |
|---|---|
| Al menos cada 2 semanas | **Abre la app.** Los recordatorios se programan para 14 días y se renuevan al abrirla |
| Cada mes | **Ajustes → Exportar respaldo** y guarda el archivo fuera del teléfono |
| Si algo se ve mal | Cierra y abre la app. Si sigue, cierra sesión y vuelve a entrar (tus datos están en tu cuenta) |

## Dónde está cada cosa

| Pieza | Dónde | Para entrar |
|---|---|---|
| App | https://misaelzepeda.github.io/latidia/ | — |
| Código | https://github.com/MisaelZepeda/latidia | Tu cuenta de GitHub |
| Cuentas y datos | [Firebase](https://console.firebase.google.com), proyecto `medicsoft-12861` | Tu cuenta de Google |
| Avisos con la app cerrada | [Cloudflare](https://dash.cloudflare.com) → Workers → `latidia-push` | Tu cuenta de Cloudflare |
| Claves privadas | Carpeta `Latidia-claves` en tu usuario de Windows (**nunca** en GitHub) | — |

## Cambiar algo y publicarlo

1. Edita los archivos y pruébalos en tu computadora:
   ```bash
   python -m http.server 5173
   ```
   Abre `http://localhost:5173`. **Ojo:** ahí entras con tu cuenta real; lo que borres se borra de verdad.
2. Publica con un comando (revisa el código, sube el número de versión, lo manda a GitHub y espera a que esté en línea):
   ```powershell
   powershell -ExecutionPolicy Bypass -File publicar.ps1 "Qué cambié"
   ```
   Para avisar además a tus dispositivos, agrega `-Aviso "Texto de la notificación"`.

> Si publicas a mano, **cambia el número de `CACHE` en `sw.js`**. Sin eso los teléfonos se quedan con la versión anterior.

**Regresar a la versión anterior** si algo salió mal:
```powershell
git revert --no-edit HEAD
```
y después cambia el número de `CACHE` y publica.

## Qué hay en cada archivo

| Archivo | Contenido |
|---|---|
| `js/core.js` | Base de datos del dispositivo, cálculo de tomas y recordatorios (lo comparten la app y el service worker) |
| `js/cloud.js` | Inicio de sesión y sincronización con Firebase |
| `js/app.js` | Pantallas y formularios |
| `js/plus.js` | Tu día, medición guiada, «cuando lo necesite», síntomas, hallazgos, buscador, PIN, copias, colores y **novedades** |
| `js/report-pdf.js` | PDF de reportes y de consulta |
| `js/medlib.js` | Biblioteca de medicamentos: para agregar uno, copia un renglón y cámbialo |
| `js/labs.js` | Lectura de PDF de laboratorio |
| `css/styles.css`, `neu.css`, `plus.css` | Estilo base, neumórfico, colores y ajustes |
| `sw.js` | Uso sin conexión y notificaciones |
| `push-worker/` | Servidor de avisos (Cloudflare) |
| `tests/core.test.js` | Pruebas del cálculo de tomas: `node tests/core.test.js` |

## Reglas para no perder datos

- **No subas el número de versión de las bases** en `DATABASES` (`js/core.js`): puede bloquear el arranque. Para guardar algo nuevo, agrega una base aparte y su nombre a `STORES` en `core.js` y `cloud.js`.
- Agrega campos a los registros; no renombres ni quites los existentes.
- Al cambiar el horario de un medicamento se guarda el anterior en `versions`; al quitarlo se marca `deleted`. Así los reportes de días pasados siguen siendo correctos.
- `js/firebase-config.js` debe conservar la `apiKey` (no es secreta; la protección son las reglas de `firestore.rules`).
- No subas a GitHub la carpeta `Latidia-claves`, respaldos ni estudios médicos: el repositorio es público.
- Agua, hábitos, sal y café no aparecen en los reportes, a propósito.

## Servidor de avisos

Solo hace falta tocarlo si cambias `push-worker/`:
```powershell
cd push-worker
npx wrangler login
npx wrangler deploy
```
Si se perdiera un secreto, vuelve a ponerlo con `npx wrangler secret put VAPID_PRIVATE_JWK` (contenido de `vapid-private.json`) o `npx wrangler secret put ADMIN_KEY` (contenido de `admin-key.txt`).

**No llegan los avisos:** Ajustes → *Avisos con la app cerrada* → **Probar**. Si falla, desactiva y activa las notificaciones de Latidia en el teléfono y ábrela de nuevo. En iPhone debe estar instalada en la pantalla de inicio.

## Si le pides ayuda a otra persona o a otra IA

Pásale el enlace del repositorio y este texto:

> Es una PWA en HTML, CSS y JavaScript puro, sin compilación, con Firebase y un Cloudflare Worker. Lee `README.md` y `MANTENIMIENTO.md` antes de cambiar algo. No dañes los datos guardados, usa solo servicios gratuitos y publica con `publicar.ps1`.
