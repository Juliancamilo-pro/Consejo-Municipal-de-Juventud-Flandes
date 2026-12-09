# Security Specification — Portal CMJ Flandes

## 1. Data Invariants & Role Matrix
1. **Zero PII in public endpoints & UI (Ley 1581 de 2012)**: `/api/public/state`, `/api/public/councilors/:uid/profile`, `public_councilors` responses, and public React views expose zero personal PII (`email`, `phone`, `documentNumber`, `birthDate`, `neighborhood`, `suspensionReason` are strictly stripped). Survey PII (`survey_responses` emails) and contact inbox (`contact_messages`) are locked strictly behind granular server permissions (`encuestas.ver_respuestas`, `buzon.responder`).
2. **Granular Role Hierarchy & Dynamic Coordinator Scope (`src/lib/permissions.ts`)**:
   - **`Presidente`**: full operational, approval (`actas.aprobar`, `documentos.aprobar` official seal), signature, presidential assignment (`usuarios.asignar_presidencia`), credential rotation, sample purge, and audit oversight.
   - **`Vicepresidente`**: full commission supervision, validations, commitments, votes, portal moderation, and approval step 2/3. Cannot assign `Presidente`, cannot purge database samples, and cannot modify audit logs.
   - **`Secretario`**: sessions, attendance, actas drafting, official letter templates, surveys, citizen inbox responses, documents, and final approval step 3/3. Cannot assign `Presidente` or rotate credentials unless granted.
   - **`Consejero Departamental` (`tier_5_dept`)**: non-leadership municipal representative before the Consejo Departamental de Juventud del Tolima (Ley 1622 de 2013 y Ley 1885 de 2018). Can create/manage departmental proposals (`departamental.propuestas_crear`), youth oversight records (`departamental.veeduria_gestionar`), interlocution reports (`departamental.informes_gestionar`), and propose plenary session agenda points (`sesiones.proponer_agenda`, subject to Mesa Directiva approval). Cannot approve public visibility of departmental items (`departamental.publicacion_aprobar` is strictly Presidencia-only), cannot manage users, and cannot close votes.
   - **`Consejero`**: self-check-in attendance, voting (1 ballot per open vote), own commitments, bank of ideas, own profile, special permission requests, editing description/objective/work plan/goals of their own assigned commission, and publishing/unpublishing institutional actas & documents to Transparencia.
   - **Dynamic Commission Coordinator (`commissions.coordinatorUid`)**: any active councilor assigned as coordinator inherits scoped privileges (`comision.editar_propia`, `comision.miembros_gestionar`, `comision.tareas_gestionar`, `comision.reportes_exportar`, `plan_trabajo.editar`, `documentos.subir`, `galeria.gestionar`) strictly scoped to their `commissionId`.
3. **Sequential 3-Step Special Permission Workflow**:
   - Path: `1. Presidente` (`pendiente_presidente`) -> `2. Vicepresidente` (`pendiente_vicepresidente`) -> `3. Secretario` (`pendiente_secretario`) -> `aprobada`.
   - Mandatory non-gibberish justification (>= 100 chars, anti-repetition check, coherent word diversity).
   - **Anti-Self-Escalation & Anti-Self-Approval**: users cannot edit their own role/tier, cannot approve/decide/delegate/revoke their own request or step (`decidedByUid != requesterUid`), and automatic grants are written server-side into `granted_permissions` with automatic deactivation when `expiresAt` passes or when user is suspended/deleted.
4. **Immutable Audit Trail**: `audit_logs` is strictly append-only (`update`/`delete` blocked) with server-verified `actorUid`.
5. **Storage Rules**: Authenticated uploads bounded by strict size and MIME type limits (`image/*` <= 15 MB, `video/*` <= 150 MB, documents <= 50 MB).

## 2. Adversarial Payloads Verified Blocked
1. Unauthenticated access to `/api/private/state`, `/api/permissions/*`, `/api/departamental/*`, or `/api/survey-responses` -> `401`/`403`
2. `Consejero` or `Consejero Departamental` calling privileged routes (`POST /api/councilors`, `PATCH /api/portal-settings`, `PATCH /api/actas/:id` status `aprobada`) -> `403 PERMISSION_DENIED_REQUESTABLE`
3. User attempting self-role escalation (`PATCH /api/councilors/:ownUid` with `roleLabel` or `active`) -> `403`
4. `Vicepresidente`/`Secretario` attempting to create/edit/delete a `Presidente` account -> `403`
5. Approver attempting to approve or delegate their own `permission_requests` item -> `403`
6. Skipping approval order (e.g., `Secretario` deciding a `pendiente_presidente` request) -> `409`
7. Coordinator modifying another commission (`PATCH /api/commissions/:otherId` or `/members`) -> `403`
8. Spoofed `actorUid` or modifying/deleting `audit_logs` -> Blocked
9. Suspended/deleted user retaining commission coordinator privileges or active `granted_permissions` -> Auto-revoked on suspension/deletion
10. Temporal grant past `expiresAt` -> Auto-deactivated during session resolution
11. `Consejero Departamental` (or `Vicepresidente`/`Secretario`) attempting to set `publicApproved=true` or call `POST /api/departamental/:kind/:id/publish-decision` -> `403` (Presidencia-only)
12. `Consejero Departamental` attempting to edit session directly instead of proposing an agenda item (`PATCH /api/sessions/:id`) -> `403`
13. **Canal Ciudadano (registro inmediato y aislamiento)**: las cuentas ciudadanas (`citizen_accounts`) quedan activas inmediatamente al registrarse (sin cola previa de aprobación) con límite horario en PostgreSQL (`CITIZEN_REG_HOURLY_LIMIT`) y cookies/tokens independientes que nunca otorgan acceso al panel privado de consejeros. La Mesa Directiva conserva moderación posterior (suspender, reactivar o anonimizar/eliminar).
14. **Elección Mesa Directiva, Voto Secreto y Relevo Automático (`v1.7.5`)**:
    - Emisión de tarjetón único protegida con bloqueo transaccional `FOR UPDATE` en PostgreSQL y restricción única `(vote_id, voter_uid)` en `vote_receipts` (un único tarjetón por consejero habilitado; `Administrador técnico` excluido de votar o postularse).
    - **Aislamiento estricto del voto secreto**: cuando `voteMode === 'secreto'`, `nominalBallots`, `boardNominalBallots` y `auditHistory` omiten por completo la identidad y la selección individual. La tabla `vote_receipts` almacena únicamente `(id, vote_id, voter_uid, receipt_code, cast_at)` sin ninguna columna de selección.
    - **Cero filtración de conteo parcial**: mientras `status === 'abierta'` o `'programada'`, las APIs privadas y públicas ocultan `tallies`, `boardTallies`, `winnerUid` y `winnerName`, exponiendo solo conteo de participación y progreso de quórum.
    - **Activación automática 1 de enero de 2027 (`America/Bogota`)**: el cron autenticado `/api/cron/role-transitions` (protegido por `Authorization: Bearer ${CRON_SECRET}` con comparación en tiempo constante) y la sincronización pasiva ejecutan `processDueRoleTransitions()` de forma idempotente al cumplirse la fecha configurada (`BOARD_TERM_START_DATE`, por defecto `2027-01-01`).
15. **Google Workspace, Seguridad Opcional (TOTP) y Reglas Firebase (`v1.8.0`)**:
    - **Tokens OAuth estrictamente en memoria**: la conexión con Gmail, Drive y Docs mantiene el `accessToken` únicamente en memoria de ejecución (sin `localStorage` ni `sessionStorage`) y exige modal de confirmación explícito antes de enviar correos, renombrar, crear o mover archivos a la papelera.
    - **2FA opcional y desactivado por defecto**: no se habilita ni exige verificación por teléfono/SMS; cada consejero decide libremente desde **Mi seguridad** si desea activar o desactivar una aplicación autenticadora (`TotpMultiFactorGenerator` con QR RFC 6238). Si una cuenta Google ya cuenta con TOTP activo, `getMultiFactorResolver` lo resuelve mediante `MfaChallengeModal`.
    - **Reglas Firebase endurecidas (`firestore.rules` y `storage.rules`)**: `isSignedIn()` admite cuentas con proveedor `password` o `google.com` verificadas (`email_verified == true`); `isBootstrapSecretary()` exige además `email_verified == true`; `/user_security/{uid}` restringido exclusivamente al propietario autenticado (`isOwner(uid)`).
    - **Política de Tratamiento de Datos (Ley 1581 de 2012)**: accesible desde el pie de página del portal público y referenciada en el formulario de contacto ciudadano.
