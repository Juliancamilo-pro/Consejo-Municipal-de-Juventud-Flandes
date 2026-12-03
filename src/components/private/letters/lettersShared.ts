import type { IssuedLetterStatus } from '../../../types/cmj';

export const LETTER_CATEGORIES = [
  'Oficio',
  'Citación',
  'Solicitud',
  'Invitación',
  'Constancia',
  'Respuesta',
  'Comunicado',
];

export const LETTER_VARIABLES_CATALOG: Array<{
  key: string;
  label: string;
  defaultExample: string;
}> = [
  { key: 'consecutivo', label: 'Consecutivo oficial', defaultExample: 'OF-2026-001' },
  { key: 'ciudad', label: 'Ciudad y departamento', defaultExample: 'Flandes, Tolima' },
  { key: 'fecha', label: 'Fecha actual', defaultExample: new Date().toLocaleDateString('es-CO') },
  { key: 'destinatario', label: 'Destinatario', defaultExample: 'Secretaría de Gobierno' },
  { key: 'cargo_destinatario', label: 'Cargo destinatario', defaultExample: 'Despacho' },
  { key: 'entidad', label: 'Entidad / Institución', defaultExample: 'Alcaldía Municipal de Flandes' },
  { key: 'comision', label: 'Comisión / Ámbito', defaultExample: 'Plenaria General CMJ' },
  { key: 'asunto', label: 'Asunto', defaultExample: 'Gestión juvenil' },
  { key: 'contenido', label: 'Cuerpo / Contenido', defaultExample: '...' },
  { key: 'firmante', label: 'Nombre firmante', defaultExample: 'Mesa Directiva CMJ' },
  { key: 'cargo_firmante', label: 'Cargo firmante', defaultExample: 'Presidente CMJ' },
];

export const ISSUED_STATUS_LABELS: Record<IssuedLetterStatus, string> = {
  borrador: 'Borrador',
  emitido: 'Emitido',
  enviado: 'Enviado',
  respondido: 'Respondido',
  anulado: 'Anulado',
};

export function renderLetterTemplate(
  bodyTemplate: string,
  vars: Record<string, string>
): string {
  return (bodyTemplate || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, rawKey) => {
    const key = String(rawKey).trim();
    return vars[key] ?? '';
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
