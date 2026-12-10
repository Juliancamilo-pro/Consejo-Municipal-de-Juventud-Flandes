# 🏛️ Portal Oficial — CMJ Flandes, Tolima (`v3.0.0`)

Aplicación web oficial, plataforma de participación ciudadana y ecosistema interno de gestión del **Consejo Municipal de Juventudes (CMJ) de Flandes, Tolima, Colombia** (*"Puerta de Oro del Tolima"*).

> **Versión actual:** `3.0.0` (Versión Final) · **Última actualización:** Diciembre de 2026

---

## ✨ Stack Tecnológico

- **Frontend**: React 19 + TypeScript + Vite 8 + PWA (`vite-plugin-pwa`)
- **Estilos, Iconos y Animaciones**: Tailwind CSS v4 (design tokens CSS `--cmj-*`, modo claro/oscuro y **25 temas festivos**), `lucide-react` y Motion (`motion/react`)
- **Audio y Multimedia**: Web Audio API (`src/lib/soundSystem.ts`) con 16 eventos sutiles + reproductor personalizado `AudioPlayer` compatible con **13 formatos de audio** + captura en vivo de audio y cámara
- **Backend y Base de Datos**: Express + Drizzle ORM + PostgreSQL (sesiones seguras con cookies `HttpOnly`, protección RBAC, audit log con cadena SHA-256)
- **IA Opcional y Ofimática**: Google Gemini (`@google/genai`) para el asistente **Flandes Joven** (con respaldo completo offline), exportación/importación Excel (`.xlsx`), Word (`.docx`) y calendario `.ics`

---

## 🚀 Instalación y Comandos Locales

```bash
npm install
cp .env.example .env
npm run dev
```

Comandos de validación y compilación:

```bash
npm run lint                         # Validación estricta TypeScript (tsc --noEmit)
npx tsx --test tests/*.test.ts       # Pruebas unitarias y de integración lógica
npm run build                        # Compilación de producción con Vite
```

---

## 🔐 Variables de Entorno

Define estas variables en `.env` (desarrollo) o en **Vercel → Project Settings → Environment Variables**:

- **Base de datos PostgreSQL**: `DATABASE_URL` (recomendada para Neon, Supabase, Vercel Postgres o Cloud SQL) o bien `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`.
- **Seguridad y sesiones**: `CMJ_SESSION_SECRET` (mínimo 32 caracteres aleatorios), `CMJ_INITIAL_PASSWORD`, `CMJ_INVITE_CODE`.
- **Auto-registro de consejeros**: `CMJ_REGISTRATION_PASSWORD` y `CMJ_ACTIVATION_CODE`.
- **Asistente IA (opcional)**: `GEMINI_API_KEY` (si no se define, **Flandes Joven** responde con la base offline integrada).
- **Correo institucional (opcional)**: SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) o `RESEND_API_KEY`.
- **Límites y actualizaciones**: `APP_URL`, `CITIZEN_MSG_HOURLY_LIMIT`, `CITIZEN_REG_HOURLY_LIMIT`, `CMJ_UPDATE_URGENCY`, `CMJ_MIN_SUPPORTED_VERSION`.

Al iniciar, el servidor crea y migra automáticamente las tablas requeridas en PostgreSQL (`IF NOT EXISTS`).

---

## 📁 Estructura de Carpetas Clave

```text
├── index.html                           # Metadatos SEO, PWA y Google Fonts
├── package.json                         # Dependencias y versión del paquete ("3.0.0")
├── public/                              # Íconos PWA, Service Worker y activos estáticos
├── src/
│   ├── index.css                        # 🎨 Design tokens (--cmj-*), temas claro/oscuro y animaciones
│   ├── types/cmj.ts                     # Tipos compartidos TypeScript de todo el portal
│   ├── lib/
│   │   ├── soundSystem.ts               # 🔊 Motor Web Audio API (16 eventos) y audios personalizados
│   │   ├── festiveThemes.ts             # 🎨 Definición de los 25 temas festivos y calendario
│   │   ├── youthKnowledgeBase.ts        # 🤖 Respuestas offline, chips y rutas de Flandes Joven
│   │   ├── mediaProcessor.ts            # 📸 Recorte, EXIF, WebP/PNG fallback y validación mágica
│   │   ├── changelog.ts                 # 🧾 Historial limpio de 3 versiones (3.0.0 / 2.0.0 / 1.0.0)
│   │   └── offlineLiteStore.ts          # 📶 Caché offline y cola de sincronización
│   ├── components/
│   │   ├── BrandLogo.tsx                # 🏛️ Logotipo/isotipo institucional SVG
│   │   ├── AudioPlayer.tsx              # 🎧 Reproductor con onda interactiva y velocidad 1x–2x
│   │   ├── MediaUploader.tsx            # 📤 Subida, grabación de audio y captura con cámara web
│   │   ├── SoundControlButton.tsx       # 🎚️ Control de volumen y silenciado en cabecera
│   │   ├── PWAUpdatePrompt.tsx          # 🚀 Aviso de actualización y línea de tiempo de versiones
│   │   ├── public/                      # 🌐 Portal público, participación, consejeros y Flandes Joven
│   │   └── private/                     # 🔒 Tablero consejeros, actas, votaciones y chat CMJ
│   └── server/
│       ├── routes/                      # Rutas Express (auth, chat, actas, participación, IA)
│       └── services/                    # Validación multimedia servidor, correos y auditoría SHA-256
└── tests/                               # 🧪 Suites de prueba (node:test via tsx)
```

---

## 🎨 Guía Rápida de Personalización (`// EDITAR AQUÍ:`)

Busca el marcador `// EDITAR AQUÍ:` dentro del proyecto para encontrar al instante los puntos seguros de edición:

1. **Colores base, radios, sombras y contrastes**
   - Archivo: `src/index.css` (`:root` y `.dark`).
   - Ajusta `--cmj-bg`, `--cmj-surface`, `--cmj-accent`, `--cmj-accent-strong` y `--cmj-accent-contrast`.
2. **Los 25 temas festivos y reglas automáticas de calendario**
   - Archivo: `src/lib/festiveThemes.ts` (`FESTIVE_THEMES`) y `src/components/theme/ThemeBackdrop.tsx`.
   - También puedes crear temas y programar fechas desde la interfaz en **Editor del Portal → Identidad y Temas**.
3. **Tipografías (Google Fonts)**
   - Archivos: `index.html` (enlace de Google Fonts) y `src/index.css` (`--font-sans`, `--font-display`).
4. **Logotipo, favicons e identidad visual**
   - Archivo: `src/components/BrandLogo.tsx` y recursos en `public/`.
5. **Textos públicos, menú de navegación y secciones del portal**
   - Archivos: `src/components/public/PublicPortal.tsx`, `src/components/public/PublicSections.tsx` y `src/components/private/layout/PrivateSidebar.tsx`.
6. **Iconos y animaciones**
   - Iconos vectoriales importados desde `lucide-react`.
   - Animaciones CSS (`.cmj-msg-enter`, transiciones y soporte `prefers-reduced-motion` / `.cmj-no-motion`) en `src/index.css`.
7. **Sonidos de la interfaz y archivos propios (`.mp3`, `.wav`, `.ogg`, `.opus`, etc.)**
   - Archivo: `src/lib/soundSystem.ts`.
   - Por defecto usa tonos suaves generados por **Web Audio API**. Para usar archivos propios, coloca los audios en `public/sounds/` y descomenta las rutas dentro de `CUSTOM_SOUND_ASSETS` (acepta arreglos con múltiples formatos para fallback automático).
8. **Cargador multimedia, cámara y formatos aceptados**
   - Cliente: `src/components/MediaUploader.tsx` y `src/lib/mediaProcessor.ts`.
   - Servidor: `src/server/services/chatMediaValidation.ts` (`ALLOWED_CHAT_MIMES` y validación de cabeceras mágicas).
9. **Chat interno CMJ**
   - Carpeta: `src/components/private/chat/` (`ConversationView.tsx`, `MessageBubble.tsx`, `Composer.tsx`, `useChatController.ts`).
10. **Asistente inteligente "Flandes Joven"**
    - Conocimiento offline y chips sugeridos: `src/lib/youthKnowledgeBase.ts` (`ASSISTANT_SUGGESTION_GROUPS` y `OFFLINE_FAQ_RULES`).
    - Prompt e integración Gemini: `src/server/routes/civicEngagement.ts` (`POST /api/public/assistant`).
    - Interfaz e historial local: `src/components/public/YouthAssistantDrawer.tsx`.
11. **Publicar una futura versión (ej. `4.0.0`)**
    - Cambia `"version"` en `package.json`.
    - Actualiza `APP_VERSION`, `APP_RELEASE_DATE` y agrega la entrada con `isCurrent: true` al inicio de `CHANGELOG_RELEASES` en `src/lib/changelog.ts`.

---

## 🌐 Despliegue en Vercel y Sistema PWA

1. Importa el repositorio en [Vercel](https://vercel.com/) y configura las variables de entorno en **Production** y **Preview**.
2. Configuración recomendada:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. `vercel.json` enruta `/api/*` hacia `api/index.ts` y el resto hacia `index.html`.
4. Verifica el estado del servidor y la base de datos en `/api/health?db=1`.
5. El gestor PWA (`src/lib/updateManager.tsx` + `src/components/PWAUpdatePrompt.tsx`) detecta nuevas versiones desde `/api/version` sin interrumpir formularios sucios, votaciones abiertas ni grabaciones de audio, y ofrece la línea de tiempo con las **3 versiones principales** del portal.
