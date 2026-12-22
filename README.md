# Latidia — Monitoreo personal de salud

App web progresiva (PWA) para registrar **presión arterial, pulso y otros signos vitales**, controlar la **toma de medicamentos**, llevar un **calendario de citas médicas y exámenes**, generar **reportes por rango de fechas** (PDF / CSV) y recibir **notificaciones** en el celular y la computadora.

HTML + CSS + JavaScript puro, alojada en GitHub Pages, con **inicio de sesión y sincronización en la nube con Firebase** (tus datos en todos tus dispositivos).

> **¿Vas a cambiar o publicar algo?** Lee [MANTENIMIENTO.md](MANTENIMIENTO.md).

## Funciones

| Sección | Qué hace |
|---|---|
| **Datos del paciente** | Nombre, edad, sexo, tipo de sangre, CURP (autocompleta fecha de nacimiento y sexo), NSS, institución, alergias, padecimientos, contacto de emergencia y médico tratante. Se editan en Ajustes y aparecen en los reportes PDF |
| **Inicio** | Última toma, promedios de 7 días, dosis de hoy, próximas citas y tendencia de 14 días |
| **Signos** | Presión (sistólica/diastólica), pulso, temperatura, SpO₂, glucosa y peso. Clasificación automática AHA/ACC 2017 y gráfico |
| **Medicinas** | Presentación (tableta, cápsula, jarabe, suspensión…), dosis con unidad (mg, g, ml, UI…) y cantidad por toma. Frecuencia *cada X horas* desde la primera toma (calcula automáticamente las siguientes tomas, la fecha final y el total del tratamiento) u horarios fijos por día. Marcar dosis tomada/omitida (con confirmación para desmarcar), adherencia, exportación de alarmas al calendario del teléfono (.ics) |
| **Agenda** | Calendario mensual de consultas, exámenes y otros eventos, con recordatorio configurable y aviso un día antes |
| **Agua** | Registro rápido (+250 ml, +500 ml, +1 L u otra cantidad) con meta diaria de 2.5 a 3 L (editable), barra de progreso y últimos 7 días en Inicio. Recordatorios cada 1–3 h dentro de un horario (se saltan si registraste agua hace poco y se detienen al cumplir la meta), con botón «💧 +250 ml» en la notificación. Es solo para seguimiento personal: no aparece en los reportes |
| **Inicio personalizable** | Elige qué secciones ver en Inicio y en qué orden (Personalizar inicio) |
| **Tu día** | Tres anillos en Inicio: dosis, presión y agua |
| **Medición guiada** | Postura, 5 minutos de descanso y dos lecturas con 1 minuto entre ellas |
| **Cuando lo necesite** | Medicamentos sin horario: registra cada toma y avisa si es muy pronto o se llegó al máximo de 24 h |
| **Síntomas** | Registro con intensidad y nota; se incluyen en el resumen de la consulta |
| **Lo que dicen tus datos** | Tendencia de presión, dosis que más se olvida, fin de semana y cumplimiento de la meta |
| **Buscador** | Medicamentos, citas, análisis, notas y acciones (en Más, o Ctrl+K) |
| **Privacidad y copias** | PIN por dispositivo y copia automática diaria (últimas 7) para recuperar datos |
| **Estilos** | Seis colores y estilo clásico o neumórfico (relieve suave), en claro y oscuro; se elige en Ajustes → Apariencia y también cambia el reporte PDF |
| **Experiencia** | Botón + de registro rápido en todas las pantallas, tarjeta «Ahora» en Inicio, «Tomar todas», deslizar dosis (derecha tomada, izquierda omitir), secciones plegables, texto grande opcional, ventanas que se cierran deslizando, meta personal de presión, calendario de presión, detalle al tocar la gráfica y guía de bienvenida |
| **Biblioteca de medicamentos** | ~140 medicamentos comunes en México con sus presentaciones (tableta, cápsula, suspensión, inyección, inhalador…) y concentraciones; se sugieren al escribir el nombre. Para tabletas y cápsulas se registra la forma, el color (dos colores en cápsulas), ranura, grabado y marca; cremas, jarabes, gotas, inyecciones, inhaladores, parches, sobres, supositorios y óvulos tienen su propio dibujo con el color que elijas |
| **Varias lecturas y contexto** | Registra 2–3 lecturas por toma (se guarda el promedio y avisa si difieren mucho) y marca qué pasó antes (café, estrés, sal…). Signos muestra mañana/tarde/noche y qué factores coinciden con presión más alta |
| **Alerta de presión muy alta** | Con 180/110 o más: qué hacer y botones para llamar al 911, al contacto de emergencia o al médico |
| **Inventario de medicamentos** | Unidades que te quedan (se descuentan al marcar dosis), aviso en Inicio y notificación cuando alcanzan para pocos días; botón «Resurtí» |
| **Resumen** | Tu semana (presión vs. semana anterior, dosis, agua, café y sal, racha) y resumen para la próxima consulta con preguntas para el médico, cambios de medicamentos y lo que te indicó; se comparte como texto. Notificación de resumen semanal los domingos |
| **Hábitos** | Sal y café con límite diario, y rachas. Solo para ti: no aparece en los reportes |
| **Análisis** | Resultados de laboratorio: importa el PDF del laboratorio (se lee en el dispositivo con pdf.js; solo se guardan los valores) con pantalla de revisión, o captura manual. Marca valores altos/bajos según la referencia del laboratorio, tendencia por parámetro, aviso de duplicados, enlace desde exámenes de la Agenda y sección opcional en el reporte PDF |
| **Reportes** | Rango por fechas o atajos (7/30/90 días, este mes, mes anterior): promedios, mín–máx, clasificación, promedios por horario, adherencia y tabla. **PDF profesional tamaño carta** (encabezado, datos del paciente y edad, resumen, gráfica, clasificación, medicamentos, detalle y numeración de páginas) y CSV para Excel. En el celular se abre el menú de compartir (guardar en Archivos, imprimir, WhatsApp, correo) |
| **Cuenta** | Inicio de sesión con correo/contraseña o Google, recuperación de contraseña, sincronización en tiempo real y uso sin conexión |
| **Ajustes** | Perfil para reportes, notificaciones, horarios para medir la presión, tema claro/oscuro, respaldo e importación JSON |

## Configurar Firebase (login y sincronización)

Sin configurar, la app funciona en **modo local** (datos solo en el dispositivo). Para activar el login:

1. Entra a [console.firebase.google.com](https://console.firebase.google.com) → **Agregar proyecto** (puedes desactivar Google Analytics). El plan gratuito *Spark* es suficiente.
2. **Authentication** → *Comenzar* → pestaña **Método de inicio de sesión**: habilita **Correo electrónico/contraseña** y (opcional) **Google**.
3. **Authentication → Configuración → Dominios autorizados** → *Agregar dominio*: `TU_USUARIO.github.io` (`localhost` ya viene incluido).
4. **Firestore Database** → *Crear base de datos* → modo **producción** → elige la región más cercana (p. ej. `us-central1` o `southamerica-east1`).
5. En Firestore → pestaña **Reglas**, reemplaza el contenido por el de [`firestore.rules`](firestore.rules) y pulsa **Publicar**. Así cada usuario solo puede ver sus propios datos.
6. **Configuración del proyecto** (engrane) → *Tus apps* → ícono **</>** (Web) → registra la app → copia el objeto `firebaseConfig` y pega sus valores en [`js/firebase-config.js`](js/firebase-config.js).
7. Sube los cambios a GitHub. Listo: abre la app, crea tu cuenta y entra con la misma cuenta en el celular y la computadora.

> Los valores de `firebase-config.js` no son secretos (Firebase los expone a propósito); la protección de los datos la dan las reglas de Firestore y el login.

**Cómo se guardan los datos:** Firestore en `users/{tuUID}/vitals|meds|intakes|appts` y `users/{tuUID}/kv/settings`. Cada dispositivo mantiene además una copia local (IndexedDB) que permite usar la app sin conexión y enviar recordatorios; los cambios hechos sin conexión se suben solos al reconectar. Al **cerrar sesión** se borra la copia local del dispositivo (tus datos siguen en tu cuenta). Si ya tenías datos antes de iniciar sesión, se suben automáticamente a tu cuenta la primera vez.

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub (por ejemplo `medicsoft`).
2. Sube el contenido de esta carpeta:
   ```bash
   git remote add origin https://github.com/TU_USUARIO/medicsoft.git
   git push -u origin main
   ```
3. En GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`.
4. En uno o dos minutos estará en `https://TU_USUARIO.github.io/medicsoft/`.

## Instalar la app

- **Android (Chrome):** abre la URL → menú ⋮ → *Instalar aplicación*.
- **iPhone/iPad (Safari, iOS 16.4+):** botón *Compartir* → *Agregar a pantalla de inicio*. Abre la app desde el ícono y luego activa las notificaciones en *Ajustes*.
- **Windows/Mac (Chrome o Edge):** ícono de instalar en la barra de direcciones, o el botón *Instalar app* en la barra lateral.

## Cómo funcionan las notificaciones

- **Con la app cerrada:** un servidor propio en **Cloudflare Workers (plan gratuito)** envía notificaciones **Web Push** a cada dispositivo aunque Latidia esté cerrada (iPhone con iOS 16.4+ y la app instalada en la pantalla de inicio; Android; Windows/Mac). Se activa en **Ajustes → Avisos con la app cerrada**.
  - La app envía al servidor (con la sesión de Firebase) los recordatorios de los próximos 14 días; se renuevan cada vez que se abre la app.
  - "✔ Tomada" y "⏰ 10 min" funcionan desde la notificación; si una dosis no se marca, llega un segundo aviso a los 30 min (configurable).
  - Código en [`push-worker/`](push-worker/). Publicar cambios: `cd push-worker && npx wrangler deploy`. La clave VAPID privada vive solo como secreto en Cloudflare (`npx wrangler secret put VAPID_PRIVATE_JWK`).
- **Sin servidor** (o sin conexión) la app usa avisos locales mientras está abierta o minimizada.
- **Respaldo:** "Añadir a calendario" (Medicamentos y Agenda) crea alarmas en el calendario del teléfono.

## Privacidad y datos

Con Firebase configurado, tus datos se guardan en tu propio proyecto de Firebase, protegidos por tu cuenta y las reglas de seguridad; nadie más puede leerlos. En **Ajustes → Exportar respaldo** puedes descargar una copia en JSON cuando quieras. En modo local, los datos viven solo en el dispositivo.

## Desarrollo local

```bash
python -m http.server 5173
```
Abre `http://localhost:5173`. (El service worker y las notificaciones requieren `localhost` o HTTPS.)

Para publicar usa `publicar.ps1`: revisa el código y cambia el número de `CACHE` en `sw.js`, que es lo que hace que los dispositivos descarguen la versión nueva.

---
*Latidia es una herramienta de registro personal, no un dispositivo médico. Ante valores alarmantes o síntomas, consulta a tu médico.*
