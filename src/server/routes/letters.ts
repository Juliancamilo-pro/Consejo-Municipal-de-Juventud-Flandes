import type express from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  documents,
  issuedLetters,
  letterTemplates,
  mediaFiles,
} from '../../db/schema.ts';
import { isLeadershipTier } from '../security.ts';
import {
  type AuthedRequest,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import { sendInstitutionalDocumentEmail } from '../services/mailer.ts';
import type { IssuedLetterStatus, LetterheadConfig } from '../../types/cmj.ts';

interface DefaultTemplateSeed {
  id: string;
  title: string;
  description: string;
  category: string;
  headerText: string;
  footerText: string;
  stampText: string;
  variables: string[];
  signatoryRole: string;
  bodyTemplate: string;
}

export const DEFAULT_CMJ_LETTER_TEMPLATES: DefaultTemplateSeed[] = [
  {
    id: 'tpl_sys_remisorio',
    title: 'Oficio Remisorio a Entidad / Alcaldía',
    description: 'Remisión formal de acuerdos, actas aprobadas o proposiciones a la Administración Municipal o entidades públicas.',
    category: 'Oficio',
    headerText: 'Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Despacho y Secretaría CMJ Flandes',
    footerText: 'Consejo Municipal de Juventudes de Flandes, Tolima · Correspondencia Oficial',
    stampText: 'RADICADO OFICIAL CMJ',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'entidad', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Presidente',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Señor(a):
{{destinatario}}
{{cargo_destinatario}}
{{entidad}}

Asunto: {{asunto}} (Ref. {{consecutivo}})

Respetado(a) {{destinatario}}:

En ejercicio de las competencias de interlocución y concertación juvenil conferidas al Consejo Municipal de Juventudes de Flandes por las Leyes Estatutarias 1622 de 2013 y 1885 de 2018, nos permitimos remitir formalmente para su conocimiento y trámite institucional:

{{contenido}}

Agradecemos acusar recibo del presente oficio y mantener la articulación en beneficio de las juventudes del municipio de Flandes, Tolima.

Cordialmente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_citacion',
    title: 'Citación a Sesión Plenaria o Comisión',
    description: 'Convocatoria oficial a consejeros municipales de juventud con orden del día, lugar, fecha y hora.',
    category: 'Citación',
    headerText: 'Ley Estatutaria 1622 de 2013 · Convocatoria Oficial de Sesión',
    footerText: 'La asistencia puntual garantiza el quórum reglamentario del CMJ Flandes.',
    stampText: 'CITACIÓN OFICIAL',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'comision', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Secretario',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Señor(a) Consejero(a):
{{destinatario}}
{{cargo_destinatario}} · {{comision}}

Asunto: {{asunto}} — Ref. {{consecutivo}}

Cordial saludo:

Por instrucción de la Mesa Directiva del Consejo Municipal de Juventudes de Flandes, Tolima, se cita formalmente a usted a participar en la sesión institucional programada conforme al siguiente detalle y orden del día:

{{contenido}}

En caso de fuerza mayor que impida su asistencia, sírvase radicar la excusa correspondiente en el módulo de Sesiones y Asistencia antes del inicio de la jornada.

Atentamente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_peticion',
    title: 'Solicitud de Información / Derecho de Petición Juvenil',
    description: 'Solicitud respetuosa de informes, cifras o ejecución presupuestal ante secretarías o entes territoriales.',
    category: 'Solicitud',
    headerText: 'Art. 23 C.P. · Ley 1755 de 2015 · Ley 1622 de 2013 · Control y Veeduría Juvenil',
    footerText: 'Término legal de respuesta conforme al Código de Procedimiento Administrativo (Ley 1755 de 2015).',
    stampText: 'SOLICITUD FORMAL CMJ',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'entidad', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Presidente',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Señor(a):
{{destinatario}}
{{cargo_destinatario}}
{{entidad}}

Referencia: {{asunto}} ({{consecutivo}})

Cordial saludo:

El Consejo Municipal de Juventudes de Flandes, Tolima, en ejercicio del derecho fundamental de petición (artículo 23 de la Constitución Política, Ley 1755 de 2015) y de sus funciones de veeduría y control social sobre las políticas públicas de juventud (Ley 1622 de 2013), solicita respetuosamente la siguiente información:

{{contenido}}

La respuesta puede ser remitida al correo institucional del CMJ Flandes haciendo referencia al consecutivo {{consecutivo}}.

Atentamente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_invitacion',
    title: 'Invitación Institucional / Mesa de Concertación',
    description: 'Invitación a actores juveniles, instituciones educativas, CDJ Tolima o autoridades locales.',
    category: 'Invitación',
    headerText: 'Consejo Municipal de Juventudes de Flandes · Articulación Territorial',
    footerText: 'Juventud que decide y construye territorio en Flandes, Tolima.',
    stampText: 'INVITACIÓN INSTITUCIONAL',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'entidad', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Vicepresidente',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Estimado(a):
{{destinatario}}
{{cargo_destinatario}} — {{entidad}}

Asunto: {{asunto}} ({{consecutivo}})

Reciba un cordial y fraterno saludo desde el Consejo Municipal de Juventudes de Flandes, Tolima.

Para nuestra corporación juvenil es muy grato extenderle formal invitación al siguiente espacio de diálogo, participación e incidencia:

{{contenido}}

Su presencia y aportes fortalecen la agenda juvenil de nuestro municipio.

Cordialmente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_constancia',
    title: 'Constancia / Certificación de Participación',
    description: 'Constancia oficial de asistencia, pertenencia a comisión o gestión dentro del CMJ Flandes.',
    category: 'Constancia',
    headerText: 'Secretaría General CMJ Flandes · Constancia Institucional',
    footerText: 'Documento expedido a solicitud del interesado con registro en consecutivo oficial.',
    stampText: 'CONSTANCIA OFICIAL',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'comision', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Secretario',
    bodyTemplate: `{{ciudad}}, {{fecha}}

EL CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES, TOLIMA

HACE CONSTAR QUE:

{{destinatario}}, identificado(a) en la corporación con el rol de {{cargo_destinatario}} y adscrito(a) a {{comision}}, participa y cumple activamente con las funciones institucionales establecidas en la Ley 1622 de 2013:

{{contenido}}

Se expide la presente constancia ({{consecutivo}}) en {{ciudad}}, a los {{fecha}}, para los fines pertinentes.

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_respuesta_ciudadana',
    title: 'Respuesta Oficial a Solicitud Ciudadana',
    description: 'Contestación formal a peticiones, propuestas o quejas radicadas por jóvenes o ciudadanos.',
    category: 'Respuesta',
    headerText: 'Canal Ciudadano CMJ Flandes · Atención y Respuesta Oportuna',
    footerText: 'Consejo Municipal de Juventudes de Flandes, Tolima · Atención Ciudadana',
    stampText: 'RESPUESTA RADICADA',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'entidad', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Secretario',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Estimado(a):
{{destinatario}}
{{entidad}}

Asunto: Respuesta a su comunicación — {{asunto}} (Ref. {{consecutivo}})

Cordial saludo:

El Consejo Municipal de Juventudes de Flandes acusa recibo de su solicitud y, tras su análisis en el marco de nuestras competencias legales y comisiones de trabajo, se permite dar respuesta en los siguientes términos:

{{contenido}}

Reiteramos nuestro compromiso con la transparencia y el diálogo cercano con la ciudadanía flandense.

Cordialmente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
  {
    id: 'tpl_sys_comunicado_acuerdo',
    title: 'Comunicado de Acuerdo o Proposición Aprobada',
    description: 'Divulgación oficial de decisiones adoptadas por votación en sesión plenaria o de comisión.',
    category: 'Comunicado',
    headerText: 'Plenaria CMJ Flandes · Notificación de Acuerdos y Votaciones',
    footerText: 'Decisiones adoptadas democráticamente por el CMJ Flandes, Tolima.',
    stampText: 'ACUERDO APROBADO',
    variables: ['consecutivo', 'ciudad', 'fecha', 'destinatario', 'cargo_destinatario', 'entidad', 'comision', 'asunto', 'contenido', 'firmante', 'cargo_firmante'],
    signatoryRole: 'Presidente',
    bodyTemplate: `{{ciudad}}, {{fecha}}

Para: {{destinatario}} ({{cargo_destinatario}} — {{entidad}})
Comisión / Ámbito: {{comision}}
Referencia: {{consecutivo}}

Asunto: {{asunto}}

El Consejo Municipal de Juventudes de Flandes informa que, surtido el trámite reglamentario de deliberación y votación nominal, se adoptó la siguiente decisión institucional:

{{contenido}}

Solicitamos dar cumplimiento o seguimiento a los compromisos derivados dentro de los plazos establecidos.

Atentamente,

{{firmante}}
{{cargo_firmante}} — CMJ Flandes`,
  },
];

let seededDefaultsInProcess = false;

export async function seedDefaultLetterTemplatesIfMissing() {
  if (seededDefaultsInProcess) return;
  try {
    const existing = await db.select({ id: letterTemplates.id }).from(letterTemplates);
    const existingSet = new Set(existing.map((r) => r.id));
    const missing = DEFAULT_CMJ_LETTER_TEMPLATES.filter((t) => !existingSet.has(t.id));
    if (missing.length > 0) {
      for (const tpl of missing) {
        await db
          .insert(letterTemplates)
          .values({
            id: tpl.id,
            title: tpl.title,
            description: tpl.description,
            category: tpl.category,
            headerText: tpl.headerText,
            footerText: tpl.footerText,
            stampText: tpl.stampText,
            variables: tpl.variables,
            letterheadConfig: {
              orgTitle: 'Consejo Municipal de Juventudes de Flandes, Tolima',
              subtitle: tpl.headerText,
              showEmblem: true,
              showLawLine: true,
            },
            signatureImageUrl: '',
            isSystemDefault: true,
            bodyTemplate: tpl.bodyTemplate,
            signatoryRole: tpl.signatoryRole,
            updatedByUid: 'system',
          })
          .onConflictDoNothing();
      }
    }
    seededDefaultsInProcess = true;
  } catch (err) {
    console.warn('Seed default letter templates skipped:', err);
  }
}

async function allocateAtomicConsecutive(year: number): Promise<string> {
  const [counterRow] = await db
    .execute<{ last_seq: number }>(sql`
      INSERT INTO letter_counters (year, last_seq, updated_at)
      VALUES (${year}, 1, NOW())
      ON CONFLICT (year)
      DO UPDATE SET last_seq = letter_counters.last_seq + 1, updated_at = NOW()
      RETURNING last_seq
    `)
    .then((r) => r.rows);
  const seq = Number(counterRow?.last_seq || 1);
  return `OF-${year}-${String(seq).padStart(3, '0')}`;
}

function sanitizeLetterheadConfig(raw: unknown): LetterheadConfig {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  return {
    orgTitle: typeof obj.orgTitle === 'string' ? obj.orgTitle.trim().slice(0, 140) : undefined,
    subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 220) : undefined,
    showEmblem: obj.showEmblem !== false,
    showLawLine: obj.showLawLine !== false,
  };
}

export function registerLetterRoutes(app: express.Express) {
  // ── Plantillas de Oficios ───────────────────────────────────────────
  app.post(
    '/api/templates',
    requireAuth,
    requirePermission('plantillas.gestionar'),
    async (req: AuthedRequest, res) => {
      try {
        const body = req.body || {};
        const {
          title,
          description,
          category,
          headerText,
          footerText,
          stampText,
          variables,
          letterheadConfig,
          signatureImageUrl,
          bodyTemplate,
          signatoryRole,
        } = body;
        if (!title || !bodyTemplate) {
          res.status(400).json({ error: 'Completa título y cuerpo de la plantilla.' });
          return;
        }
        const id = newId('tpl');
        const cleanVars = Array.isArray(variables)
          ? variables.map((v: unknown) => String(v).trim().slice(0, 60)).filter(Boolean).slice(0, 24)
          : [];
        await db.insert(letterTemplates).values({
          id,
          title: String(title).trim().slice(0, 160),
          description: typeof description === 'string' ? description.trim().slice(0, 400) : '',
          category: String(category || 'Oficio').slice(0, 64),
          headerText: String(headerText || '').slice(0, 500),
          footerText: typeof footerText === 'string' ? footerText.trim().slice(0, 400) : '',
          stampText: typeof stampText === 'string' ? stampText.trim().slice(0, 80) : '',
          variables: cleanVars,
          letterheadConfig: sanitizeLetterheadConfig(letterheadConfig),
          signatureImageUrl:
            typeof signatureImageUrl === 'string' ? signatureImageUrl.trim().slice(0, 500) : '',
          isSystemDefault: false,
          bodyTemplate: String(bodyTemplate).slice(0, 8000),
          signatoryRole: String(signatoryRole || 'Secretario').slice(0, 64),
          updatedByUid: req.authUser!.uid,
        });
        await logServerAudit(
          req.authUser!,
          'Creó plantilla oficial',
          'Plantillas',
          String(title).trim().slice(0, 160)
        );
        res.json({ id, ok: true });
      } catch (error) {
        console.error('Template create failed:', error);
        res.status(500).json({ error: 'No fue posible guardar la plantilla.' });
      }
    }
  );

  app.patch(
    '/api/templates/:id',
    requireAuth,
    requirePermission('plantillas.gestionar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const body = req.body || {};
        const patch: Record<string, unknown> = {
          updatedByUid: req.authUser!.uid,
          updatedAt: new Date(),
        };
        if (typeof body.title === 'string' && body.title.trim()) {
          patch.title = body.title.trim().slice(0, 160);
        }
        if (typeof body.description === 'string') {
          patch.description = body.description.trim().slice(0, 400);
        }
        if (typeof body.category === 'string' && body.category.trim()) {
          patch.category = body.category.trim().slice(0, 64);
        }
        if (typeof body.headerText === 'string') {
          patch.headerText = body.headerText.slice(0, 500);
        }
        if (typeof body.footerText === 'string') {
          patch.footerText = body.footerText.trim().slice(0, 400);
        }
        if (typeof body.stampText === 'string') {
          patch.stampText = body.stampText.trim().slice(0, 80);
        }
        if (Array.isArray(body.variables)) {
          patch.variables = body.variables
            .map((v: unknown) => String(v).trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 24);
        }
        if (body.letterheadConfig && typeof body.letterheadConfig === 'object') {
          patch.letterheadConfig = sanitizeLetterheadConfig(body.letterheadConfig);
        }
        if (typeof body.signatureImageUrl === 'string') {
          patch.signatureImageUrl = body.signatureImageUrl.trim().slice(0, 500);
        }
        if (typeof body.bodyTemplate === 'string' && body.bodyTemplate.trim()) {
          patch.bodyTemplate = body.bodyTemplate.slice(0, 8000);
        }
        if (typeof body.signatoryRole === 'string' && body.signatoryRole.trim()) {
          patch.signatoryRole = body.signatoryRole.trim().slice(0, 64);
        }
        await db.update(letterTemplates).set(patch).where(eq(letterTemplates.id, id));
        await logServerAudit(
          req.authUser!,
          'Actualizó plantilla oficial',
          'Plantillas',
          String(patch.title || id)
        );
        res.json({ ok: true });
      } catch (error) {
        console.error('Template update failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar la plantilla.' });
      }
    }
  );

  app.delete(
    '/api/templates/:id',
    requireAuth,
    requirePermission('plantillas.gestionar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(letterTemplates).where(eq(letterTemplates.id, id));
        await logServerAudit(req.authUser!, 'Eliminó plantilla oficial', 'Plantillas', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Template delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar.' });
      }
    }
  );

  // ── Registro Oficial de Oficios Emitidos ────────────────────────────
  app.post('/api/issued-letters', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (
        !userHasPermission(me, 'plantillas.ver') &&
        !userHasPermission(me, 'plantillas.gestionar')
      ) {
        sendPermissionDenied(res, 'plantillas.ver');
        return;
      }

      const body = req.body || {};
      const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 220) : '';
      const bodyRendered =
        typeof body.bodyRendered === 'string' ? body.bodyRendered.trim().slice(0, 12000) : '';
      if (!subject || !bodyRendered) {
        res.status(400).json({ error: 'Completa asunto y cuerpo del oficio.' });
        return;
      }

      const asDraft = body.status === 'borrador';
      const year = new Date().getFullYear();
      const id = newId('oficio');
      const consecutive = asDraft
        ? `BORRADOR-${year}-${id.slice(-4).toUpperCase()}`
        : await allocateAtomicConsecutive(year);

      const finalBody = bodyRendered.replace(/\{\{\s*consecutivo\s*\}\}/gi, consecutive);
      const cleanVars: Record<string, string> = {};
      if (body.variablesUsed && typeof body.variablesUsed === 'object') {
        for (const [k, v] of Object.entries(body.variablesUsed as Record<string, unknown>)) {
          cleanVars[String(k).slice(0, 60)] = String(v ?? '').slice(0, 1000);
        }
      }
      cleanVars.consecutivo = consecutive;

      const [inserted] = await db
        .insert(issuedLetters)
        .values({
          id,
          consecutive,
          year,
          templateId: typeof body.templateId === 'string' ? body.templateId.slice(0, 80) : '',
          templateTitle:
            typeof body.templateTitle === 'string' ? body.templateTitle.slice(0, 160) : '',
          subject,
          category: typeof body.category === 'string' ? body.category.slice(0, 64) : 'Oficio',
          recipientName:
            typeof body.recipientName === 'string' ? body.recipientName.trim().slice(0, 160) : '',
          recipientRole:
            typeof body.recipientRole === 'string' ? body.recipientRole.trim().slice(0, 120) : '',
          recipientEntity:
            typeof body.recipientEntity === 'string' ? body.recipientEntity.trim().slice(0, 160) : '',
          recipientEmail:
            typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().slice(0, 180) : '',
          commissionId:
            typeof body.commissionId === 'string' ? body.commissionId.trim().slice(0, 80) : '',
          linkedEntityType:
            typeof body.linkedEntityType === 'string' ? body.linkedEntityType.trim().slice(0, 40) : '',
          linkedEntityId:
            typeof body.linkedEntityId === 'string' ? body.linkedEntityId.trim().slice(0, 80) : '',
          senderUid: me.uid,
          senderName: me.fullName,
          senderRole:
            typeof body.senderRole === 'string' && body.senderRole.trim()
              ? body.senderRole.trim().slice(0, 80)
              : me.roleLabel,
          bodyRendered: finalBody,
          variablesUsed: cleanVars,
          status: asDraft ? 'borrador' : 'emitido',
          documentId: '',
          sentAt: '',
          sentByEmail: '',
        })
        .returning();

      await logServerAudit(
        me,
        asDraft ? 'Guardó borrador de oficio' : `Emitió oficio ${consecutive}`,
        'Plantillas',
        subject
      );

      res.json({ ok: true, id, consecutive, letter: inserted });
    } catch (error) {
      console.error('Issued letter create failed:', error);
      res.status(500).json({ error: 'No fue posible registrar el oficio.' });
    }
  });

  app.post('/api/issued-letters/bulk-emit', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (
        !userHasPermission(me, 'plantillas.gestionar') &&
        !isLeadershipTier(me.accessTier)
      ) {
        sendPermissionDenied(res, 'plantillas.gestionar');
        return;
      }

      const body = req.body || {};
      const items = Array.isArray(body.items) ? body.items.slice(0, 80) : [];
      if (items.length === 0) {
        res.status(400).json({ error: 'Incluye al menos un destinatario para emitir en lote.' });
        return;
      }

      const year = new Date().getFullYear();
      const created: Array<typeof issuedLetters.$inferSelect> = [];
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const subject = typeof item.subject === 'string' ? item.subject.trim().slice(0, 220) : '';
        const rawBody = typeof item.bodyRendered === 'string' ? item.bodyRendered.trim().slice(0, 12000) : '';
        if (!subject || !rawBody) continue;
        const consecutive = await allocateAtomicConsecutive(year);
        const finalBody = rawBody.replace(/\{\{\s*consecutivo\s*\}\}/gi, consecutive);
        const id = newId('oficio');
        const [inserted] = await db
          .insert(issuedLetters)
          .values({
            id,
            consecutive,
            year,
            templateId: typeof body.templateId === 'string' ? body.templateId.slice(0, 80) : '',
            templateTitle:
              typeof body.templateTitle === 'string' ? body.templateTitle.slice(0, 160) : '',
            subject,
            category: typeof body.category === 'string' ? body.category.slice(0, 64) : 'Oficio',
            recipientName:
              typeof item.recipientName === 'string' ? item.recipientName.trim().slice(0, 160) : '',
            recipientRole:
              typeof item.recipientRole === 'string' ? item.recipientRole.trim().slice(0, 120) : '',
            recipientEntity:
              typeof item.recipientEntity === 'string' ? item.recipientEntity.trim().slice(0, 160) : '',
            recipientEmail:
              typeof item.recipientEmail === 'string' ? item.recipientEmail.trim().slice(0, 180) : '',
            commissionId:
              typeof item.commissionId === 'string' ? item.commissionId.trim().slice(0, 80) : '',
            linkedEntityType:
              typeof body.linkedEntityType === 'string' ? body.linkedEntityType.slice(0, 40) : '',
            linkedEntityId:
              typeof body.linkedEntityId === 'string' ? body.linkedEntityId.slice(0, 80) : '',
            senderUid: me.uid,
            senderName: me.fullName,
            senderRole: me.roleLabel,
            bodyRendered: finalBody,
            variablesUsed: { consecutivo: consecutive },
            status: 'emitido',
          })
          .returning();
        if (inserted) created.push(inserted);
      }

      await logServerAudit(
        me,
        `Emitió ${created.length} oficios en lote`,
        'Plantillas',
        created.map((c) => c.consecutive).slice(0, 4).join(', ')
      );
      res.json({ ok: true, created });
    } catch (error) {
      console.error('Bulk emit letters failed:', error);
      res.status(500).json({ error: 'No fue posible completar la emisión masiva.' });
    }
  });

  app.patch('/api/issued-letters/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db
        .select()
        .from(issuedLetters)
        .where(eq(issuedLetters.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Oficio no encontrado.' });
        return;
      }

      const canManage =
        existing.senderUid === me.uid ||
        userHasPermission(me, 'plantillas.gestionar') ||
        isLeadershipTier(me.accessTier);
      if (!canManage) {
        sendPermissionDenied(res, 'plantillas.gestionar');
        return;
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const validStatuses: IssuedLetterStatus[] = [
        'borrador',
        'emitido',
        'enviado',
        'respondido',
        'anulado',
      ];
      if (validStatuses.includes(body.status)) {
        // Si pasa de borrador a emitido, asignar consecutivo oficial atómico
        if (existing.status === 'borrador' && body.status === 'emitido' && existing.consecutive.startsWith('BORRADOR-')) {
          const consecutive = await allocateAtomicConsecutive(existing.year || new Date().getFullYear());
          patch.consecutive = consecutive;
          if (typeof body.bodyRendered === 'string') {
            patch.bodyRendered = body.bodyRendered.replace(/\{\{\s*consecutivo\s*\}\}/gi, consecutive);
          } else {
            patch.bodyRendered = existing.bodyRendered.replace(existing.consecutive, consecutive);
          }
        }
        patch.status = body.status;
      }

      if (typeof body.subject === 'string' && body.subject.trim()) {
        patch.subject = body.subject.trim().slice(0, 220);
      }
      if (typeof body.recipientName === 'string') {
        patch.recipientName = body.recipientName.trim().slice(0, 160);
      }
      if (typeof body.recipientRole === 'string') {
        patch.recipientRole = body.recipientRole.trim().slice(0, 120);
      }
      if (typeof body.recipientEntity === 'string') {
        patch.recipientEntity = body.recipientEntity.trim().slice(0, 160);
      }
      if (typeof body.recipientEmail === 'string') {
        patch.recipientEmail = body.recipientEmail.trim().slice(0, 180);
      }
      if (typeof body.bodyRendered === 'string' && existing.status === 'borrador' && !patch.bodyRendered) {
        patch.bodyRendered = body.bodyRendered.slice(0, 12000);
      }

      const [updated] = await db
        .update(issuedLetters)
        .set(patch)
        .where(eq(issuedLetters.id, id))
        .returning();

      await logServerAudit(
        me,
        `Actualizó oficio ${updated?.consecutive || existing.consecutive}`,
        'Plantillas',
        String(patch.status || existing.subject)
      );
      res.json({ ok: true, letter: updated });
    } catch (error) {
      console.error('Issued letter update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar el oficio.' });
    }
  });

  app.post('/api/issued-letters/:id/save-to-documents', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      if (
        !userHasPermission(me, 'documentos.subir') &&
        !userHasPermission(me, 'plantillas.gestionar')
      ) {
        sendPermissionDenied(res, 'documentos.subir');
        return;
      }
      const [letter] = await db
        .select()
        .from(issuedLetters)
        .where(eq(issuedLetters.id, id))
        .limit(1);
      if (!letter) {
        res.status(404).json({ error: 'Oficio no encontrado.' });
        return;
      }

      const body = req.body || {};
      const hasPdf = typeof body.pdfBase64 === 'string' && body.pdfBase64.length > 20;
      const buf = hasPdf
        ? Buffer.from(body.pdfBase64, 'base64')
        : Buffer.from(
            `${letter.consecutive} — ${letter.subject}\n\n${letter.bodyRendered}\n`,
            'utf8'
          );
      if (buf.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'El PDF del oficio supera el límite permitido.' });
        return;
      }
      const mediaId = newId('media');
      const safeFileName = (
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim()
          : `${letter.consecutive}_Oficio_CMJ.${hasPdf ? 'pdf' : 'txt'}`
      )
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 180);
      const mimeType = hasPdf ? 'application/pdf' : 'text/plain';

      await db.insert(mediaFiles).values({
        id: mediaId,
        fileName: safeFileName,
        mimeType,
        fileSize: buf.length,
        contentBase64: buf.toString('base64'),
        uploadedByUid: me.uid,
      });

      const docId = newId('doc');
      const canApprove = userHasPermission(me, 'documentos.aprobar');
      const reqPublic = body.visibility === 'publico' && Boolean(me.active);
      const accessScope = reqPublic ? 'publico' : 'todos_consejeros';

      await db.insert(documents).values({
        id: docId,
        title: `${letter.consecutive} — ${letter.subject}`.slice(0, 180),
        description: `Oficio dirigido a ${letter.recipientName || 'destinatario'} (${letter.recipientEntity || 'Entidad externa'}).`,
        folder: typeof body.folder === 'string' && body.folder.trim() ? body.folder.trim() : 'Oficios',
        category: letter.category || 'Oficio',
        tags: ['oficio', letter.consecutive, letter.category || 'Oficio'].filter(Boolean),
        version: 'v1.0',
        versionHistory: [],
        fileUrl: `/api/media/${mediaId}`,
        storagePath: `db-media/${mediaId}`,
        fileName: safeFileName,
        mimeType,
        fileSize: buf.length,
        visibility: reqPublic ? 'publico' : 'privado',
        status: 'activo',
        accessScope,
        allowedCommissionIds: letter.commissionId ? [letter.commissionId] : [],
        linkedEntityType: 'letter',
        linkedEntityId: letter.id,
        searchText: `${letter.consecutive} ${letter.subject} ${letter.recipientName} ${letter.recipientEntity}`.toLowerCase(),
        commissionId: letter.commissionId || '',
        uploadedByUid: me.uid,
        uploadedByName: me.fullName,
        approvedByPresidente: canApprove && me.roleLabel === 'Presidente',
      });

      await db
        .update(issuedLetters)
        .set({ documentId: docId, updatedAt: new Date() })
        .where(eq(issuedLetters.id, id));

      await logServerAudit(
        me,
        `Archivó oficio ${letter.consecutive} en Documentos`,
        'Documentos',
        letter.subject
      );

      res.json({ ok: true, documentId: docId, fileUrl: `/api/media/${mediaId}` });
    } catch (error) {
      console.error('Save letter to documents failed:', error);
      res.status(500).json({ error: 'No fue posible archivar el oficio en Documentos.' });
    }
  });

  app.post('/api/issued-letters/:id/send-email', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [letter] = await db
        .select()
        .from(issuedLetters)
        .where(eq(issuedLetters.id, id))
        .limit(1);
      if (!letter) {
        res.status(404).json({ error: 'Oficio no encontrado.' });
        return;
      }

      const body = req.body || {};
      const toEmail =
        typeof body.toEmail === 'string' && body.toEmail.trim()
          ? body.toEmail.trim()
          : letter.recipientEmail;
      if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        res.status(400).json({ error: 'Indica un correo electrónico válido para el destinatario.' });
        return;
      }

      const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64 : '';
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 160)
          : `${letter.consecutive}_CMJ_Flandes.pdf`;

      const mailResult = await sendInstitutionalDocumentEmail({
        to: toEmail,
        recipientName: letter.recipientName || undefined,
        consecutive: letter.consecutive,
        subject: letter.subject,
        bodyText: letter.bodyRendered,
        senderName: `${me.fullName} (${letter.senderRole || me.roleLabel})`,
        attachment: pdfBase64
          ? {
              filename: fileName,
              contentBase64: pdfBase64,
              contentType: 'application/pdf',
            }
          : undefined,
      });

      const sentAt = new Date().toISOString();
      await db
        .update(issuedLetters)
        .set({
          status: 'enviado',
          recipientEmail: toEmail,
          sentAt,
          sentByEmail: me.email,
          updatedAt: new Date(),
        })
        .where(eq(issuedLetters.id, id));

      await logServerAudit(
        me,
        `Envió oficio ${letter.consecutive} por correo (${mailResult.provider})`,
        'Plantillas',
        toEmail
      );

      res.json({ ok: true, mailResult, sentAt });
    } catch (error) {
      console.error('Send letter email failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'No fue posible enviar el correo.',
      });
    }
  });

  app.delete('/api/issued-letters/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [letter] = await db
        .select()
        .from(issuedLetters)
        .where(eq(issuedLetters.id, id))
        .limit(1);
      if (!letter) {
        res.json({ ok: true });
        return;
      }
      if (letter.senderUid !== me.uid && !isLeadershipTier(me.accessTier)) {
        sendPermissionDenied(res, 'plantillas.gestionar');
        return;
      }
      await db.delete(issuedLetters).where(eq(issuedLetters.id, id));
      await logServerAudit(me, `Eliminó registro de oficio ${letter.consecutive}`, 'Plantillas', letter.subject);
      res.json({ ok: true });
    } catch (error) {
      console.error('Issued letter delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar el registro del oficio.' });
    }
  });
}
