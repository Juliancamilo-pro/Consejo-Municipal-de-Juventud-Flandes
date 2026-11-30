# Portal Oficial — CMJ Flandes, Tolima

Aplicación web oficial, canal de participación ciudadana y plataforma interna de gestión del **Consejo Municipal de Juventudes (CMJ) de Flandes, Tolima, Colombia**.

## Stack tecnológico

- **Frontend**: React 19 + TypeScript + Vite
- **Estilos y animaciones**: Tailwind CSS v4 (modo claro / oscuro y temas festivos configurables) + Motion (`motion/react`)
- **Backend y persistencia**: Express + Drizzle ORM + PostgreSQL (sesiones con cookies HttpOnly y respaldo en memoria)
- **PWA y utilidades**: Service Worker / Web App Manifest instalable + SheetJS (`xlsx`) para exportación e importación de planillas Excel y CSV

## Instalación local

```bash
npm install
cp .env.example .env
npm run dev
```

Comandos de verificación:

```bash
npm run lint   # Validación estricta TypeScript (tsc --noEmit)
npm run build  # Compilación de producción con Vite
```

## Variables de entorno

Define estas variables en `.env` (desarrollo) o en **Vercel → Project Settings → Environment Variables**:

- **Base de datos PostgreSQL**: `DATABASE_URL` (recomendada para Neon, Supabase, Vercel Postgres o Cloud SQL) o bien `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`.
- **Seguridad y sesiones**: `CMJ_SESSION_SECRET` (mínimo 32 caracteres aleatorios), `CMJ_INITIAL_PASSWORD`, `CMJ_INVITE_CODE`.
- **Auto-registro de consejeros**: `CMJ_REGISTRATION_PASSWORD` y `CMJ_ACTIVATION_CODE`.
- **Correo institucional**: SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) o `RESEND_API_KEY`.
- **Límites y URL**: `APP_URL`, `CITIZEN_MSG_HOURLY_LIMIT`, `CITIZEN_REG_HOURLY_LIMIT`.

Al iniciar, el servidor crea y migra automáticamente las tablas requeridas en PostgreSQL (`IF NOT EXISTS`).

## Arquitectura, seguridad y módulos

- **Seguridad y RBAC**: Control de acceso por rol y permisos granulares en servidor (`PermissionGate` en cliente + middlewares en Express), rate limiting, validación de archivos multimedia (tamaño y MIME), y registro de trazabilidad en `auditHelper`.
- **Portal Público**: Directorio de consejeros, comisiones, noticias, galería, actas aprobadas, convocatorias/encuestas y buzón ciudadano con acceso a **Mi Canal Ciudadano**.
- **Espacio Ciudadano**: Registro y autenticación segura, resumen de radicados, bandeja de casos con seguimiento por etapas y adjuntos protegidos, participación en encuestas, notificaciones y perfil privado (Ley 1581 de 2012).
- **Portal de Consejeros**: Tablero personalizable con widgets (resumen por cargo, chat sin leer, buzón ciudadano, compromisos, sesiones, comisiones y bitácora reciente), sesiones/quórum, actas, votaciones, planillas Excel, documentos, auditoría y editor del portal.
- **Chat CMJ**: Salas generales, por comisión, grupos temáticos (con gobernanza, solicitudes de ingreso, transferencia de administración y enlaces de invitación), mensajes de voz, encuestas internas, mensajes de única lectura y atención de casos ciudadanos.

## Despliegue en Vercel

1. Importa el repositorio en [Vercel](https://vercel.com/) y configura las variables de entorno en **Production** y **Preview**.
2. Configuración de build:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. `vercel.json` enruta `/api/*` hacia `api/index.ts` y el resto hacia `index.html`.
4. Comprueba el estado de la base de datos en `https://tu-dominio.vercel.app/api/health?db=1`.

## Sistema de Temas Festivos y Calendario Institucional

El portal soporta **25 temas integrados** (Institucional, Flandes y Tolima, Fechas de Colombia y Eventos/Modos Especiales) más **temas personalizados** y **programación por rangos de fechas**.

### Cómo funcionan los modos
- **Manual**: el equipo editorial elige cualquier tema integrado o personalizado en **Editor del Portal → Identidad y Temas**.
- **Automático (`auto`)**: el portal evalúa la fecha actual en zona horaria `America/Bogota` contra las reglas del calendario (fechas fijas como el 5 de enero o 20 de julio, fechas móviles por día de semana como Día de la Madre o Día de la Juventud, y fechas relativas a Semana Santa mediante cómputo gregoriano).
- **Programado (`programado`)**: evalúa los rangos creados en la tabla `theme_schedules` ordenados por prioridad (`priority`). Si hay un rango activo hoy, sobreescribe al tema automático o manual.

### Cómo agregar un tema nuevo en código
1. Agrega el identificador al tipo `BuiltinFestiveThemeId` en `src/types/cmj.ts`.
2. Añade la definición completa (paletas `light` y `dark` con contraste AA, `patternId`, `ambientEffect`, `soundPreset` y `calendarRule` opcional) en `FESTIVE_THEMES` dentro de `src/lib/festiveThemes.ts`.
3. Opcionalmente añade motivos específicos en `src/components/theme/ThemeBackdrop.tsx`.

### Cómo programar o crear temas personalizados desde la UI
- **Programar por fechas**: en **Editor del Portal → Identidad y Temas → Programación de Fechas**, selecciona el tema, define fecha inicial/final (`AAAA-MM-DD`), prioridad y textos opcionales de banner o saludo.
- **Crear tema personalizado**: usa el panel **Creador de Temas Personalizados** definiendo nombre, saludo, texto del cintillo, 3 colores hexadecimales (con verificación de contraste WCAG), patrón SVG, efecto ambiental e imagen opcional de banner.

## Sistema de Actualizaciones PWA y Modo Sin Conexión

La aplicación integra un gestor centralizado (`src/lib/updateManager.tsx` + `src/components/PWAUpdatePrompt.tsx`) con **Vite PWA**, sondeo de versión contra `GET /api/version`, coordinación multi-pestaña (`BroadcastChannel`) y protección de borradores y sesiones en vivo.

### Cómo publicar una nueva versión y actualizar el Changelog
1. Incrementa `"version"` en `package.json` (por ejemplo, `"1.6.0"`).
2. Registra la nueva entrada al inicio de `CHANGELOG_RELEASES` y actualiza `APP_VERSION` y `APP_RELEASE_DATE` en `src/lib/changelog.ts`.
3. Al desplegar, los clientes detectarán la diferencia entre la versión instalada y `/api/version` y mostrarán automáticamente el modal **"Novedades de la versión"** una sola vez tras actualizar.

### Niveles de urgencia de actualización
Puedes controlar la urgencia desde `CHANGELOG_RELEASES` o con variables de entorno en el servidor (sin recompilar en emergencias):
- `normal` (Nivel 1 — Opcional): muestra un aviso no intrusivo en esquina con opciones **"Actualizar ahora"**, **"Novedades"** y **"Más tarde"** (posponer 5 min, 1 hora, mañana o al cerrar sesión). Nunca interrumpe formularios sucios, grabaciones de audio, votaciones abiertas ni sesiones en vivo.
- `recommended` (Nivel 2 — Recomendada): muestra una barra superior persistente con botón **"Guardar borrador y actualizar"** para proteger borradores del chat y formularios.
- `critical` (Nivel 3 — Crítica): se activa cuando `APP_DEFAULT_URGENCY === 'critical'`, cuando `CMJ_UPDATE_URGENCY=critical`, o cuando la versión del cliente es menor que `CMJ_MIN_SUPPORTED_VERSION`. Muestra una cuenta regresiva de 20 segundos, vacía y persiste los borradores locales antes de recargar el Service Worker.

Variables opcionales de control en servidor (`.env` o Vercel):
- `CMJ_UPDATE_URGENCY`: `normal` | `recommended` | `critical`
- `CMJ_MIN_SUPPORTED_VERSION`: versión mínima semántica permitida (ej. `1.5.0`)
- `CMJ_CRITICAL_UPDATE_MESSAGE`: mensaje personalizado para actualizaciones críticas

### Soporte sin conexión
- El Service Worker aplica `NetworkOnly` para `/api/version`, `NetworkFirst` para `/api/themes` y precarga recursos de temas activos.
- El indicador inferior muestra el estado sin conexión y recupera acciones pendientes al restablecer la red (`Conexión restablecida`).

