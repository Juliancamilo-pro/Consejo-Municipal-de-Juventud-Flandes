import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { citizenPortalConfig } from '../../db/schema.ts';
import type { ChatQuickReply, CitizenPortalConfig } from '../../types/cmj.ts';

export const DEFAULT_QUICK_REPLIES: ChatQuickReply[] = [
  {
    id: 'qr_acuso',
    label: 'Acuso de recibo',
    body: '¡Hola! Acusamos recibo de tu solicitud ante el Consejo Municipal de Juventudes de Flandes. Hemos asignado tu caso y estaremos dando trámite dentro de los términos legales vigentes.',
  },
  {
    id: 'qr_alcaldia',
    label: 'Remisión a Alcaldía / Entidad',
    body: 'El CMJ Flandes, en cumplimiento de sus funciones de interlocución y control social (Ley 1622 de 2013 y Ley 1885 de 2018), trasladará tu inquietud ante la secretaría o dependencia competente de la Alcaldía Municipal para seguimiento formal.',
  },
  {
    id: 'qr_mas_info',
    label: 'Solicitar mayor información',
    body: 'Para atender mejor tu solicitud, por favor indícanos más detalles (ubicación o barrio/vereda, fechas o documentos de soporte que quieras compartir por este chat).',
  },
  {
    id: 'qr_sesion',
    label: 'Invitación a plenaria o comisión',
    body: 'Tu iniciativa es muy valiosa para la juventud de Flandes. Queremos invitarte a socializarla en la próxima sesión o mesa de trabajo de la comisión temática correspondiente.',
  },
  {
    id: 'qr_cierre',
    label: 'Cierre y orientación final',
    body: 'Agradecemos tu participación en el Canal Ciudadano del CMJ Flandes. Con esta orientación damos respuesta a tu solicitud; si requieres radicar un nuevo tema puedes abrir otra comunicación cuando desees.',
  },
];

export const DEFAULT_LEGAL_NOTICE_REGISTER =
  'El Consejo Municipal de Juventudes (CMJ) de Flandes es un mecanismo autónomo de participación, concertación, vigilancia y control social juvenil (Ley 1622 de 2013 y Ley 1885 de 2018). No presta asesoría jurídica privada, atención médica o psicológica ni realiza trámites administrativos propios de la Alcaldía. Tus datos personales serán tratados únicamente para gestionar y responder tus solicitudes conforme a la Ley 1581 de 2012 (Habeas Data), pudiendo conocerlos, actualizarlos, rectificarlos o eliminar tu cuenta en cualquier momento. En situaciones de emergencia o riesgo inmediato, comunícate con la línea 123.';

export const DEFAULT_LEGAL_NOTICE_MAILBOX =
  'Alcance institucional: Las solicitudes ciudadanas se atienden conforme a los términos de referencia de la Ley 1755 de 2015 (hasta 15 días hábiles para peticiones generales, 10 días para documentos o información y 30 días para consultas). El CMJ no sustituye competencias administrativas de la Alcaldía ni brinda conceptos jurídicos, médicos o psicológicos. Está prohibido enviar lenguaje ofensivo, amenazas, spam o proselitismo político partidista; el incumplimiento conlleva la suspensión de la cuenta. Emergencias: línea 123.';

export const DEFAULT_LEGAL_NOTICE_CHAT =
  'Aviso legal del canal ciudadano: Esta conversación tiene carácter de participación y control social juvenil (Ley 1622 / Ley 1885). No reemplaza atención de urgencias (Línea 123) ni trámites oficiales de la Alcaldía. Los datos están protegidos bajo la Ley 1581 de 2012.';

export const DEFAULT_DATA_POLICY_TEXT =
  'Autorizo de manera previa, expresa e informada al Consejo Municipal de Juventudes de Flandes, Tolima, para recolectar y tratar mis datos personales exclusivamente para la validación de mi cuenta ciudadana, el envío de notificaciones por correo electrónico sobre el estado de mis solicitudes y la gestión de respuestas institucionales, en cumplimiento de la Ley 1581 de 2012 y el Decreto 1377 de 2013. Conozco mi derecho a consultar, actualizar, rectificar y suprimir mis datos o eliminar mi cuenta desde mi perfil privado.';

export const DEFAULT_LEGAL_REVIEW_NOTE =
  'Pendiente de revisión jurídica por abogado o Personería Municipal antes de publicación definitiva.';

export async function ensureCitizenPortalConfig(): Promise<CitizenPortalConfig> {
  const [existing] = await db
    .select()
    .from(citizenPortalConfig)
    .where(eq(citizenPortalConfig.id, 'default'))
    .limit(1);

  if (existing) {
    return {
      id: existing.id,
      daysGeneral: existing.daysGeneral,
      daysDocuments: existing.daysDocuments,
      daysConsultations: existing.daysConsultations,
      showSeenToCitizen: existing.showSeenToCitizen,
      requireEmailVerification: Boolean(existing.requireEmailVerification),
      legalNoticeRegister: existing.legalNoticeRegister,
      legalNoticeMailbox: existing.legalNoticeMailbox,
      legalNoticeChat: existing.legalNoticeChat,
      dataPolicyText: existing.dataPolicyText,
      quickReplies:
        Array.isArray(existing.quickReplies) && existing.quickReplies.length > 0
          ? existing.quickReplies
          : DEFAULT_QUICK_REPLIES,
      reviewedByLegal: existing.reviewedByLegal,
      legalReviewNote: existing.legalReviewNote || DEFAULT_LEGAL_REVIEW_NOTE,
      updatedByName: existing.updatedByName || undefined,
      updatedAt: existing.updatedAt ? new Date(existing.updatedAt).toISOString() : undefined,
    };
  }

  await db
    .insert(citizenPortalConfig)
    .values({
      id: 'default',
      daysGeneral: 15,
      daysDocuments: 10,
      daysConsultations: 30,
      showSeenToCitizen: true,
      requireEmailVerification: false,
      legalNoticeRegister: DEFAULT_LEGAL_NOTICE_REGISTER,
      legalNoticeMailbox: DEFAULT_LEGAL_NOTICE_MAILBOX,
      legalNoticeChat: DEFAULT_LEGAL_NOTICE_CHAT,
      dataPolicyText: DEFAULT_DATA_POLICY_TEXT,
      quickReplies: DEFAULT_QUICK_REPLIES,
      reviewedByLegal: false,
      legalReviewNote: DEFAULT_LEGAL_REVIEW_NOTE,
      updatedByUid: 'system',
      updatedByName: 'Sistema CMJ',
    })
    .onConflictDoNothing();

  return {
    id: 'default',
    daysGeneral: 15,
    daysDocuments: 10,
    daysConsultations: 30,
    showSeenToCitizen: true,
    requireEmailVerification: false,
    legalNoticeRegister: DEFAULT_LEGAL_NOTICE_REGISTER,
    legalNoticeMailbox: DEFAULT_LEGAL_NOTICE_MAILBOX,
    legalNoticeChat: DEFAULT_LEGAL_NOTICE_CHAT,
    dataPolicyText: DEFAULT_DATA_POLICY_TEXT,
    quickReplies: DEFAULT_QUICK_REPLIES,
    reviewedByLegal: false,
    legalReviewNote: DEFAULT_LEGAL_REVIEW_NOTE,
  };
}
