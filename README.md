# FabLy Fonía — Voice Care Lab

> **Prepara, modula y descansa tu voz cada día.**

**FabLy Fonía** es una aplicación web progresiva (PWA) estática, instalable y 100 % funcional sin conexión, pensada para acompañar el cuidado vocal de docentes que dictan jornadas de 5 a 6 horas en modalidad virtual y presencial.

Funciona de forma fluida en celular (ideal apoyado junto a la laptop durante clases virtuales) y en escritorio, y está lista para desplegarse gratis en **GitHub Pages** usando exclusivamente rutas relativas (`./`).

---

## Características principales

- **Voice Lab (Inicio):** Resumen del día (horas dictadas, rutinas completadas, sorbos de agua), accesos directos de un toque e historial reciente.
- **Rutinas guiadas (`js/routines.js`):** 4 rutinas editables (*Calentamiento pre-clase*, *Pausa entre bloques*, *Enfriamiento post-jornada* y *Rescate rápido*) con guía visual orgánica y audio guía opcional sintetizado 100 % en local con Web Audio API (sin archivos MP3 externos).
- **Modo Clase (Monitor silencioso + Hidratación):**
  - Medición RMS 100 % local en el navegador con `Web Audio API` (no graba ni envía audio a ningún servidor).
  - Calibración personal en 5 segundos + deslizador fino de sensibilidad + **Modo Prueba** para simular sin micrófono.
  - Semáforo ambiental 100 % silencioso (Salvia / Ámbar / Coral con pulso lento; nunca emite pitidos que se filtren en Zoom/Meet).
  - **Screen Wake Lock API** para mantener la pantalla encendida durante la clase.
  - Recordatorio visual configurable de agua (cada 15, 20, 25 o 30 min) y contador **+1 sorbo**.
- **Bitácora vocal:** Formulario rápido (≤ 10 s), filtros por modalidad, fatiga y período, y gráfico SVG semanal comparando horas dictadas vs. fatiga vocal.
- **Perfil y sincronización offline-first:** Tema *Eucalipto Nocturno* (por defecto) y *Modo Día*, respaldo en CSV/JSON e integración bidireccional opcional con **Google Sheets**.

---

## Estructura del proyecto

```text
fablyfonia/
├── index.html                 # Estructura PWA, Splash Screen y 5 pestañas
├── manifest.json              # Manifiesto PWA instalable (rutas relativas)
├── sw.js                      # Service Worker con caché offline
├── assets/
│   ├── favicon.svg            # Isotipo modular 3×3
│   ├── icon-192.png           # Ícono PWA 192×192
│   ├── icon-512.png           # Ícono PWA 512×512
│   └── icon-maskable-512.png  # Ícono adaptable Android
├── css/
│   └── styles.css             # Variables CSS (Eucalipto Nocturno + Modo Día)
├── js/
│   ├── app.js                 # Inicio, navegación, tema, splash y SW
│   ├── state.js               # Persistencia local, cola sync y CSV/JSON
│   ├── routines.js            # Datos editables de las 4 rutinas
│   ├── audio.js               # Sintetizador Web Audio offline (rutinas)
│   ├── routines-ui.js         # Catálogo y reproductor visual/sonoro
│   ├── monitor.js             # Monitor silencioso, calibración, Wake Lock y agua
│   ├── bitacora.js            # Formulario rápido, filtros y gráfico semanal SVG
│   ├── sync.js                # Cliente bidireccional para Google Apps Script
│   └── profile.js             # Preferencias, sincronización y exportación
└── google-apps-script/
    └── Code.gs                # Script listo para copiar en Google Sheets
```

---

## 1. Configurar Google Sheets y `Code.gs` (opcional)

La aplicación funciona al 100 % sin conexión y sin cuenta. Si además deseas respaldar y sincronizar tu bitácora entre celular y computadora usando tu propio Google Sheet privado:

1. Entra a [Google Sheets](https://sheets.new) y crea una hoja de cálculo nueva (por ejemplo, `FabLy Fonía - Bitácora`).
2. En el menú superior, haz clic en **Extensiones → Apps Script**.
3. Borra el contenido inicial del editor y copia todo el código del archivo [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
4. **(Muy recomendado por seguridad)** Define una clave larga (12+ caracteres) de una de estas dos formas:
   - **Opción A (más segura):** En Apps Script ve a **Configuración del proyecto (⚙️) → Propiedades del script → Agregar propiedad** con nombre `FABLY_PIN` y tu clave secreta como valor.
   - **Opción B (rápida):** En el código busca `var SECURITY_PIN = '';` y escribe tu clave entre comillas, por ejemplo `'Fably-Voz-2026!'`.
   *(El script incluye comparación en tiempo constante, bloqueo automático por 10 minutos tras 5 intentos fallidos y protección contra inyección de fórmulas en celdas. Además, FabLy Fonía envía el PIN exclusivamente en el cuerpo POST, nunca en la URL).*
5. Guarda el proyecto (**Ctrl + S** o ícono de disco).
6. Haz clic en **Implementar → Nueva implementación**.
7. Haz clic en el ícono de engranaje junto a *Seleccionar tipo* y elige **Aplicación web**.
8. Configura exactamente:
   - **Descripción:** `FabLy Fonía Sync`
   - **Ejecutar como:** `Yo` *(tu cuenta de Google)*
   - **Quién tiene acceso:** `Cualquier persona` *(necesario para que GitHub Pages pueda conectarse sin pantalla de login; tu PIN protege el acceso).*
9. Haz clic en **Implementar**, autoriza los permisos cuando Google lo solicite *(si aparece "Google no verificó esta aplicación", pulsa "Configuración avanzada → Ir a…")*.
10. Copia la **URL de la aplicación web** (termina en `/exec`).

> La primera vez que sincronices o pruebes la conexión, el script creará automáticamente la pestaña **`BitacoraVocal`** con todas sus columnas.

---

## 2. Conectar la URL en FabLy Fonía

1. Abre **FabLy Fonía** y ve a la pestaña **Perfil** (abajo a la derecha).
2. En la tarjeta **Sincronización en la nube**, pega la URL terminada en `/exec`.
3. Si definiste un `SECURITY_PIN` en `Code.gs`, escríbelo en **Clave / PIN de seguridad**.
4. Toca **Probar conexión** para confirmar que la hoja responde correctamente.
5. Toca **Sincronizar ahora**. El indicador circular junto al título superior cambiará a:
   - **Verde:** Sincronizado con Google Sheets.
   - **Ámbar:** Cambios pendientes en cola o sin conexión (se enviarán automáticamente al volver internet).
   - **Gris:** Modo solo local (sin URL configurada).

---

## 3. Publicar gratis en GitHub Pages (`/fablyfonia/`)

Como todos los archivos usan rutas relativas (`./`), no necesitas compilador ni paso de *build*:

1. Crea un repositorio en GitHub llamado **`fablyfonia`**.
2. Sube todos los archivos de esta carpeta a la rama `main`:
   ```bash
   git init
   git add .
   git commit -m "Publicar FabLy Fonía — Voice Care Lab"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/fablyfonia.git
   git push -u origin main
   ```
3. En GitHub, entra a **Settings → Pages**.
4. En **Build and deployment → Source**, elige **Deploy from a branch**.
5. Selecciona la rama **`main`** y la carpeta **`/ (root)`**, luego haz clic en **Save**.
6. En 1–2 minutos tu PWA estará activa en:
   `https://TU-USUARIO.github.io/fablyfonia/`

*(Recuerda que el micrófono y el Service Worker requieren HTTPS, que GitHub Pages ofrece automáticamente).*

---

## 4. Instalar la PWA en celular y escritorio

### En Android (Chrome / Edge / Brave)
1. Abre `https://TU-USUARIO.github.io/fablyfonia/` en Chrome.
2. Toca el menú de tres puntos (`⋮`) y selecciona **Instalar aplicación** o **Añadir a pantalla de inicio**.
3. Confirma y ábrela desde tu pantalla de inicio en modo pantalla completa.

### En iPhone / iPad (Safari)
1. Abre la URL en **Safari**.
2. Toca el botón **Compartir** (cuadro con flecha hacia arriba).
3. Desliza y toca **Agregar a inicio** → **Agregar**.

### En computadora (Chrome / Edge)
1. Abre la URL en Chrome o Edge.
2. Haz clic en el ícono de **Instalar** ubicado al extremo derecho de la barra de direcciones.
3. Tendrás **FabLy Fonía** como ventana independiente junto a tus videollamadas.

---

## Personalizar las rutinas

Para ajustar tiempos, textos o agregar nuevos ejercicios, edita directamente el archivo [`js/routines.js`](js/routines.js). Si actualizas archivos después de publicar en GitHub Pages, incrementa `CACHE_NAME` en [`sw.js`](sw.js) (por ejemplo, `fably-fonia-v1.0.1`) para que los dispositivos instalados renueven la caché offline.

---

*Creado por FabLy · Privacidad total: el monitor de volumen procesa el micrófono exclusivamente en la memoria del dispositivo y nunca graba ni transmite audio.*
