import nodemailer from 'nodemailer';

export interface MailSendResult {
  sent: boolean;
  provider: 'smtp' | 'resend' | 'preview';
  previewCode?: string;
  previewNote?: string;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isPreviewEnabledWhenUnconfigured(): boolean {
  const flag = (process.env.CMJ_DEV_MAIL_PREVIEW || '').trim().toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  return process.env.NODE_ENV !== 'production';
}

function buildInstitutionalEmailHtml(title: string, bodyParagraphs: string[], highlightCode?: string): string {
  const safeTitle = escapeHtml(title);
  const paragraphsHtml = bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.55;">${escapeHtml(p)}</p>`
    )
    .join('');

  const codeBlock = highlightCode
    ? `<div style="margin:18px 0;padding:14px 18px;border-radius:14px;background:#ecfdf5;border:1px solid #a7f3d0;text-align:center;">
         <div style="font-size:11px;font-weight:700;color:#047857;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:4px;">Código de verificación</div>
         <div style="font-family:monospace;font-size:26px;font-weight:800;letter-spacing:0.2em;color:#064e3b;">${escapeHtml(highlightCode)}</div>
       </div>`
    : '';

  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;">
    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;">
      <div style="height:4px;background:linear-gradient(90deg,#facc15 50%,#1d4ed8 50%,#dc2626 100%);"></div>
      <div style="padding:24px;">
        <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#047857;">
          CMJ Flandes · Consejo Municipal de Juventudes
        </p>
        <h1 style="margin:0 0 16px;font-size:19px;font-weight:800;color:#0f172a;">${safeTitle}</h1>
        ${paragraphsHtml}
        ${codeBlock}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0 14px;" />
        <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
          Flandes, Tolima, Colombia · Canal de participación juvenil (Ley 1622 de 2013 y Ley 1885 de 2018).
          Si no solicitaste esta acción, puedes ignorar este mensaje.
        </p>
      </div>
    </div>
  </div>`;
}

export interface EmailAttachmentInput {
  filename: string;
  contentBase64: string;
  contentType: string;
}

async function dispatchEmail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  previewCode?: string;
  attachments?: EmailAttachmentInput[];
}): Promise<MailSendResult> {
  const from =
    process.env.SMTP_FROM?.trim() || 'CMJ Flandes <no-reply@cmjflandes.gov.co>';
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || '587');
    const secure =
      process.env.SMTP_SECURE?.trim() === 'true' || port === 465;

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure,
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporter.sendMail({
      from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments?.map((att) => ({
        filename: att.filename,
        content: Buffer.from(att.contentBase64, 'base64'),
        contentType: att.contentType,
      })),
    });

    return { sent: true, provider: 'smtp' };
  }

  if (resendKey) {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
        ...(input.attachments?.length
          ? {
              attachments: input.attachments.map((att) => ({
                filename: att.filename,
                content: att.contentBase64,
              })),
            }
          : {}),
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Error enviando correo vía Resend (${resp.status}): ${errText}`);
    }
    return { sent: true, provider: 'resend' };
  }

  // Modo vista previa para pruebas cuando SMTP/Resend aún no están configurados
  if (isPreviewEnabledWhenUnconfigured()) {
    console.info(
      `[CMJ Mail Preview] Para: ${input.to} | Asunto: ${input.subject}${
        input.previewCode ? ` | Código: ${input.previewCode}` : ''
      }${input.attachments?.length ? ` | Adjuntos: ${input.attachments.map((a) => a.filename).join(', ')}` : ''}`
    );
    return {
      sent: false,
      provider: 'preview',
      previewCode: input.previewCode,
      previewNote:
        'El servidor SMTP aún no está configurado; se simuló el envío en modo vista previa.',
    };
  }

  throw new Error(
    'El envío de correo electrónico no está configurado en el servidor (define SMTP_HOST/USER/PASS o RESEND_API_KEY).'
  );
}

export async function sendCitizenVerificationEmail(input: {
  to: string;
  fullName: string;
  code: string;
}): Promise<MailSendResult> {
  const subject = 'Verifica tu correo electrónico — Cuenta Ciudadana CMJ Flandes';
  const paragraphs = [
    `Hola ${input.fullName},`,
    'Gracias por registrarte en el Canal Ciudadano del Consejo Municipal de Juventudes de Flandes.',
    'Ingresa el siguiente código de 6 dígitos en la ventana de verificación para confirmar tu correo electrónico (vence en 30 minutos) y activar tu cuenta de inmediato:',
  ];
  return dispatchEmail({
    to: input.to,
    subject,
    text: `${paragraphs.join('\n\n')}\n\nCódigo: ${input.code}`,
    html: buildInstitutionalEmailHtml('Verifica tu correo electrónico', paragraphs, input.code),
    previewCode: input.code,
  });
}

export async function sendCitizenWelcomeEmail(input: {
  to: string;
  fullName: string;
}): Promise<MailSendResult> {
  const subject = '¡Bienvenido! Tu cuenta ya está activa — CMJ Flandes';
  const paragraphs = [
    `Hola ${input.fullName},`,
    '¡Bienvenido(a) al Canal Ciudadano del Consejo Municipal de Juventudes de Flandes, Tolima!',
    'Tu cuenta ciudadana ya está activa. Puedes iniciar sesión en cualquier momento en el Buzón de Propuestas y Contacto para enviar mensajes directos a los consejeros, adjuntar soportes y consultar tus respuestas con número de radicado oficial.',
  ];
  return dispatchEmail({
    to: input.to,
    subject,
    text: paragraphs.join('\n\n'),
    html: buildInstitutionalEmailHtml('¡Bienvenido! Tu cuenta ya está activa', paragraphs),
  });
}

export async function sendCitizenPasswordResetEmail(input: {
  to: string;
  fullName: string;
  code: string;
}): Promise<MailSendResult> {
  const subject = 'Recuperación de contraseña — Cuenta Ciudadana CMJ Flandes';
  const paragraphs = [
    `Hola ${input.fullName},`,
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta ciudadana en el portal del CMJ Flandes.',
    'Usa este código de 6 dígitos para crear tu nueva contraseña (vence en 20 minutos):',
  ];
  return dispatchEmail({
    to: input.to,
    subject,
    text: `${paragraphs.join('\n\n')}\n\nCódigo: ${input.code}`,
    html: buildInstitutionalEmailHtml('Restablecer tu contraseña', paragraphs, input.code),
    previewCode: input.code,
  });
}

export async function sendCitizenAccountStatusEmail(input: {
  to: string;
  fullName: string;
  status: 'aprobada' | 'rechazada' | 'suspendida';
  reason?: string;
}): Promise<MailSendResult> {
  const titleMap: Record<typeof input.status, string> = {
    aprobada: '¡Tu cuenta ciudadana fue aprobada!',
    rechazada: 'Solicitud de cuenta ciudadana no aprobada',
    suspendida: 'Tu cuenta ciudadana ha sido suspendida temporalmente',
  };
  const bodyMap: Record<typeof input.status, string[]> = {
    aprobada: [
      `Hola ${input.fullName},`,
      'La Mesa Directiva del CMJ Flandes aprobó tu cuenta ciudadana.',
      'Ya puedes iniciar sesión con tu correo y contraseña en el Buzón de Propuestas y Contacto para enviar mensajes directos a los consejeros y consultar tus respuestas con radicado oficial.',
    ],
    rechazada: [
      `Hola ${input.fullName},`,
      'Tu solicitud de cuenta ciudadana fue revisada por la Mesa Directiva del CMJ Flandes y no fue aprobada en esta oportunidad.',
      input.reason ? `Motivo indicado: ${input.reason}` : 'Puedes comunicarte con el CMJ Flandes si necesitas aclaración.',
    ],
    suspendida: [
      `Hola ${input.fullName},`,
      'Te informamos que tu cuenta ciudadana fue suspendida temporalmente por la Mesa Directiva del CMJ Flandes.',
      input.reason ? `Motivo indicado: ${input.reason}` : 'Comunícate con Secretaría del CMJ para más información.',
    ],
  };

  return dispatchEmail({
    to: input.to,
    subject: `${titleMap[input.status]} — CMJ Flandes`,
    text: bodyMap[input.status].join('\n\n'),
    html: buildInstitutionalEmailHtml(titleMap[input.status], bodyMap[input.status]),
  });
}

export async function sendCitizenReplyNotificationEmail(input: {
  to: string;
  citizenName: string;
  radicado: string;
  councilorName: string;
  subjectTitle: string;
  replyPreview: string;
}): Promise<MailSendResult> {
  const subject = `Nueva respuesta en tu radicado ${input.radicado} — CMJ Flandes`;
  const paragraphs = [
    `Hola ${input.citizenName},`,
    `${input.councilorName} ha enviado una respuesta en tu caso ${input.radicado} ("${input.subjectTitle}").`,
    `Resumen del mensaje: "${input.replyPreview}"`,
    'Ingresa al portal público del CMJ Flandes con tu cuenta ciudadana y abre "Mis mensajes" para ver el detalle completo o continuar la conversación.',
  ];

  return dispatchEmail({
    to: input.to,
    subject,
    text: paragraphs.join('\n\n'),
    html: buildInstitutionalEmailHtml(`Respuesta al radicado ${input.radicado}`, paragraphs),
  });
}

export async function sendCouncilorPasswordResetEmail(input: {
  to: string;
  fullName: string;
  code: string;
}): Promise<MailSendResult> {
  const subject = 'Recuperación de contraseña — Portal Consejeros CMJ Flandes';
  const paragraphs = [
    `Hola ${input.fullName},`,
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta de consejero en el Portal del CMJ Flandes.',
    'Ingresa este código de 6 dígitos en la ventana de recuperación (vence en 20 minutos):',
  ];
  return dispatchEmail({
    to: input.to,
    subject,
    text: `${paragraphs.join('\n\n')}\n\nCódigo: ${input.code}`,
    html: buildInstitutionalEmailHtml('Restablecer contraseña CMJ', paragraphs, input.code),
    previewCode: input.code,
  });
}

export async function sendInstitutionalDocumentEmail(input: {
  to: string;
  recipientName?: string;
  consecutive: string;
  subject: string;
  bodyText: string;
  senderName: string;
  attachment?: EmailAttachmentInput;
}): Promise<MailSendResult> {
  const emailSubject = `[${input.consecutive}] ${input.subject} — CMJ Flandes`;
  const greeting = input.recipientName ? `Estimado(a) ${input.recipientName},` : 'Cordial saludo,';
  const paragraphs = [
    greeting,
    `El Consejo Municipal de Juventudes de Flandes, Tolima remite el oficio institucional ${input.consecutive}: "${input.subject}".`,
    ...input.bodyText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 12),
    `Remitente: ${input.senderName} · Consejo Municipal de Juventudes de Flandes.`,
  ];

  return dispatchEmail({
    to: input.to,
    subject: emailSubject,
    text: paragraphs.join('\n\n'),
    html: buildInstitutionalEmailHtml(`${input.consecutive} · ${input.subject}`, paragraphs),
    attachments: input.attachment ? [input.attachment] : undefined,
  });
}
