import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptActaToOfficialFormat,
  analyzeActaOfficialFormat,
  buildActaVerificationUrl,
  computeActaQuorumSnapshot,
  computeCommitmentDisplayStatus,
  computeMajorityOutcome,
  evaluateActaReadiness,
  getAgendaStatusLabel,
  mapSignaturesToInstitutionalSlots,
  resolveAgendaItemsForDisplay,
  serializeAgendaItemsToText,
} from '../src/lib/actasLogic.ts';
import { computeActaVerificationHash } from '../src/server/routes/sessionsAndActas.ts';
import type { PublicCouncilor } from '../src/types/cmj.ts';

function makeCouncilor(uid: string, fullName: string, roleLabel: PublicCouncilor['roleLabel']): PublicCouncilor {
  return {
    id: uid,
    uid,
    fullName,
    roleLabel,
    commissionId: '',
    commissionName: '',
    bio: '',
    photoUrl: '',
    active: true,
  };
}

test('Firmas institucionales: mapea por cargo (Presidente, Vicepresidente, Secretario) y no por orden de firma', () => {
  const councilors: PublicCouncilor[] = [
    makeCouncilor('u-pres', 'María Fernanda López', 'Presidente'),
    makeCouncilor('u-vice', 'Carlos Eduardo Gómez', 'Vicepresidente'),
    makeCouncilor('u-sec', 'Julián Camilo Trujillo Gordillo', 'Secretario'),
    makeCouncilor('u-cons', 'Andrés Felipe Ruiz', 'Consejero'),
  ];

  // Firma únicamente el Secretario primero + un Consejero sin cargo directivo
  const partial = mapSignaturesToInstitutionalSlots({
    scope: 'cmj',
    requiredSignatoryRoles: ['Presidente', 'Vicepresidente', 'Secretario'],
    signatures: [
      {
        uid: 'u-sec',
        name: 'Julián Camilo Trujillo Gordillo',
        roleLabel: 'Secretario',
        signedAt: '2026-12-05T10:00:00.000Z',
        hash: 'SEC1234567890ABC',
        status: 'firmado',
      },
      {
        uid: 'u-cons',
        name: 'Andrés Felipe Ruiz',
        roleLabel: 'Consejero',
        signedAt: '2026-12-05T10:05:00.000Z',
        hash: 'CON1234567890XYZ',
        status: 'firmado',
      },
    ],
    publicCouncilors: councilors,
  });

  assert.equal(partial.completedCount, 1);
  assert.equal(partial.requiredCount, 3);
  assert.equal(partial.isFullySigned, false);
  assert.equal(partial.slots[0].key, 'presidente');
  assert.equal(partial.slots[0].status, 'pendiente');
  assert.equal(partial.slots[0].assignedHolderName, 'María Fernanda López');
  assert.equal(partial.slots[1].key, 'vicepresidente');
  assert.equal(partial.slots[1].status, 'pendiente');
  assert.equal(partial.slots[2].key, 'secretario');
  assert.equal(partial.slots[2].status, 'firmado');
  assert.equal(partial.slots[2].signedByName, 'Julián Camilo Trujillo Gordillo');
  assert.equal(partial.unmatchedSignatures.length, 1);
  assert.equal(partial.unmatchedSignatures[0].uid, 'u-cons');

  // Cuando Presidente y Vicepresidente firman, pasa a firmada completamente (3/3)
  const complete = mapSignaturesToInstitutionalSlots({
    scope: 'cmj',
    requiredSignatoryRoles: ['Presidente', 'Vicepresidente', 'Secretario'],
    signatures: [
      {
        uid: 'u-sec',
        name: 'Julián Camilo Trujillo Gordillo',
        roleLabel: 'Secretario',
        signedAt: '2026-12-05T10:00:00.000Z',
        hash: 'SEC1234567890ABC',
      },
      {
        uid: 'u-pres',
        name: 'María Fernanda López',
        roleLabel: 'Presidente',
        signedAt: '2026-12-05T10:15:00.000Z',
        hash: 'PRE1234567890ABC',
      },
      {
        uid: 'u-vice',
        name: 'Carlos Eduardo Gómez',
        roleLabel: 'Vicepresidente',
        signedAt: '2026-12-05T10:20:00.000Z',
        hash: 'VIC1234567890ABC',
      },
    ],
    publicCouncilors: councilors,
  });

  assert.equal(complete.completedCount, 3);
  assert.equal(complete.requiredCount, 3);
  assert.equal(complete.percent, 100);
  assert.equal(complete.isFullySigned, true);

  // Observación / rechazo de firma se refleja correctamente en la casilla
  const rejected = mapSignaturesToInstitutionalSlots({
    scope: 'cmj',
    requiredSignatoryRoles: ['Presidente', 'Vicepresidente', 'Secretario'],
    signatures: [
      {
        uid: 'u-vice',
        name: 'Carlos Eduardo Gómez',
        roleLabel: 'Vicepresidente',
        signedAt: '2026-12-05T10:25:00.000Z',
        hash: 'REJ1234',
        status: 'rechazado',
        observation: 'Ajustar cifra de quórum en sección 2',
      },
    ],
    publicCouncilors: councilors,
  });

  assert.equal(rejected.rejectedCount, 1);
  assert.equal(rejected.slots[1].status, 'rechazado');
  assert.equal(rejected.slots[1].observation, 'Ajustar cifra de quórum en sección 2');
});

test('Quórum Sección 2: sin sesión ni asistentes muestra "Asistentes válidos: 0 de 0" y calcula deliberatorio/decisorio', () => {
  const emptySnap = computeActaQuorumSnapshot({
    activeCouncilors: [],
  });
  assert.equal(emptySnap.validAttendees, 0);
  assert.equal(emptySnap.summaryText, 'Asistentes válidos: 0 de 0');
  assert.equal(emptySnap.deliberativeMet, false);
  assert.equal(emptySnap.decisoryMet, false);

  const councilors = Array.from({ length: 9 }, (_, i) =>
    makeCouncilor(`c-${i + 1}`, `Consejero ${i + 1}`, 'Consejero')
  );

  // 3 presentes + 1 tarde = 4 válidos (deliberatorio >= 3 cumplido; decisorio >= 5 no cumplido)
  const delibOnly = computeActaQuorumSnapshot({
    activeCouncilors: councilors,
    manualQuorumRequired: 5,
    attendanceNotes: {
      'c-1': { status: 'presente' },
      'c-2': { status: 'presente' },
      'c-3': { status: 'presente' },
      'c-4': { status: 'tarde' },
      'c-5': { status: 'excusa' },
      'c-6': { status: 'ausente' },
    },
  });
  assert.equal(delibOnly.validAttendees, 4);
  assert.equal(delibOnly.deliberativeMet, true);
  assert.equal(delibOnly.decisoryMet, false);
  assert.equal(delibOnly.excusedCount, 1);
  assert.equal(delibOnly.unexcusedCount, 1);
});

test('Mayorías Sección 5: evalúa simple, absoluta, 2/3 y unanimidad correctamente', () => {
  const unanimous = computeMajorityOutcome({
    tallies: { Sí: 7, No: 0, Abstención: 0, 'En blanco': 0 },
    totalVotesCast: 7,
    quorumRequired: 5,
    majorityType: 'simple',
    totalMembers: 9,
  });
  assert.equal(unanimous.unanimous, true);
  assert.equal(unanimous.approved, true);
  assert.equal(unanimous.label, 'Aprobada por unanimidad');

  const qualifiedFail = computeMajorityOutcome({
    tallies: { Sí: 5, No: 4 },
    totalVotesCast: 9,
    quorumRequired: 5,
    majorityType: 'dos_tercios',
    totalMembers: 9,
  });
  assert.equal(qualifiedFail.approved, false);
});

test('Checklist Sección 7 y hash SHA-256: bloquea envío incompleto y detecta alteración de contenido', () => {
  const incomplete = evaluateActaReadiness({
    title: 'Sesión Ordinaria',
    meetingDate: '2026-12-05',
    location: 'Recinto CMJ',
    quorumCount: 0,
    quorumRequired: 5,
    agenda: '',
    development: '',
    propositions: '',
    commitmentsSummary: '',
    closingNotes: '',
    linkedVoteIds: [],
  });
  assert.equal(incomplete.readyToSendForSignature, false);
  assert.ok(incomplete.missingItems.length >= 4);

  const complete = evaluateActaReadiness({
    title: 'Sesión Ordinaria',
    meetingDate: '2026-12-05',
    location: 'Recinto CMJ',
    quorumCount: 6,
    quorumRequired: 5,
    agenda: '1. Verificación de quórum\n2. Plan de trabajo',
    development: 'Se realizó el debate sobre el presupuesto juvenil municipal.',
    propositions: 'Prop. 01 aprobada',
    commitmentsSummary: '1. Entregar informe de gestión — Responsable: Laura',
    closingNotes: 'Siendo las 18:00 se cierra la sesión.',
    linkedVoteIds: ['vote-1'],
    structuredData: {
      agendaApproved: true,
    },
  });
  assert.equal(complete.readyToSendForSignature, true);
  assert.equal(complete.percent, 100);

  const originalHash = computeActaVerificationHash({
    id: 'acta-1',
    consecutive: 'ACTA-2026-001',
    title: 'Sesión Ordinaria',
    meetingDate: '2026-12-05',
    agenda: '1. Quórum',
    development: 'Contenido original',
    propositions: 'Prop. 01',
    commitmentsSummary: 'Compromiso 1',
    closingNotes: 'Cierre',
  });

  const tamperedHash = computeActaVerificationHash({
    id: 'acta-1',
    consecutive: 'ACTA-2026-001',
    title: 'Sesión Ordinaria',
    meetingDate: '2026-12-05',
    agenda: '1. Quórum',
    development: 'Contenido alterado sin firma',
    propositions: 'Prop. 01',
    commitmentsSummary: 'Compromiso 1',
    closingNotes: 'Cierre',
  });

  assert.notEqual(originalHash, tamperedHash);
  assert.equal(buildActaVerificationUrl(originalHash, 'https://cmj.test'), `https://cmj.test/verificar/${originalHash}`);
  assert.equal(
    computeCommitmentDisplayStatus({ status: 'pendiente', dueDate: '2020-01-01' }, '2026-12-05'),
    'vencido'
  );
});

test('Quórum con asistentes manuales y excluidos: recalcula válidos e invitados correctamente', () => {
  const councilors: PublicCouncilor[] = [
    makeCouncilor('c-1', 'Laura Díaz', 'Presidente'),
    makeCouncilor('c-2', 'Mateo Ríos', 'Vicepresidente'),
    makeCouncilor('c-3', 'Sofía Castro', 'Secretario'),
  ];

  // Excluir c-3 y agregar 2 asistentes manuales (1 consejero que cuenta en quórum y 1 invitado externo)
  const snap = computeActaQuorumSnapshot({
    activeCouncilors: councilors,
    excludedCouncilorUids: ['c-3'],
    manualQuorumRequired: 2,
    manualAttendees: [
      {
        id: 'manual-1',
        fullName: 'Camila Rojas',
        roleLabel: 'Consejera Suplente',
        status: 'presente',
        countsForQuorum: true,
      },
      {
        id: 'manual-2',
        fullName: 'Delegado Personería',
        roleLabel: 'Invitado',
        status: 'presente',
        countsForQuorum: false,
      },
    ],
    attendanceNotes: {
      'c-1': { status: 'presente' },
      'c-2': { status: 'salio_antes' },
    },
  });

  // c-1 presente (1) + c-2 salio_antes (1) + manual-1 presente (1) = 3 válidos; manual-2 es invitado
  assert.equal(snap.validAttendees, 3);
  assert.equal(snap.guestCount, 1);
  assert.equal(snap.totalMembers, 3);
  assert.equal(snap.salioAntesCount, 1);
  assert.equal(snap.decisoryMet, true);
});

test('Publicación inteligente: detecta formato distinto y adapta sin perder contenido ni alterar fecha', () => {
  const unstructuredActa = {
    consecutive: 'ACTA-2026-014',
    title: 'Mesa Juvenil Barrio Las Quintas',
    meetingDate: '2026-04-18',
    location: 'Casa de la Cultura de Flandes',
    quorumCount: 4,
    quorumRequired: 5,
    agenda: '',
    development: [
      'Orden del día:',
      '1. Lectura de solicitud comunitaria.',
      'Desarrollo:',
      'Los jóvenes del barrio expusieron la necesidad de iluminación en el polideportivo.',
      'Proposiciones:',
      'Se propone oficiar a Secretaría de Planeación.',
      'Compromisos:',
      'Entregar oficio el lunes — Responsable: Laura Díaz.',
    ].join('\n'),
    propositions: '',
    commitmentsSummary: '',
    closingNotes: '',
    linkedVoteIds: [],
    structuredData: {},
  };

  const analysis = analyzeActaOfficialFormat(unstructuredActa);
  assert.equal(analysis.isOfficialFormat, false);
  assert.ok(analysis.issues.length > 0);

  const adapted = adaptActaToOfficialFormat(unstructuredActa, 'Secretaría CMJ');
  assert.equal(adapted.structuredData.publishedFormatMode, 'oficial');
  assert.ok(adapted.structuredData.originalFormatBackup);
  assert.equal(adapted.backup.development, unstructuredActa.development);
  assert.ok(adapted.agenda.includes('Lectura de solicitud comunitaria'));
  assert.ok(adapted.development.includes('polideportivo'));
  assert.ok(adapted.propositions.includes('Secretaría de Planeación'));
  assert.ok(adapted.commitmentsSummary.includes('Laura Díaz'));
  assert.ok(adapted.closingNotes.includes('2026-04-18'));

  const recheck = analyzeActaOfficialFormat({
    ...unstructuredActa,
    ...adapted,
  });
  assert.equal(recheck.isOfficialFormat, true);
});

test('Orden del día: serializa y resuelve puntos estructurados y texto heredado sin recortar información', () => {
  const serialized = serializeAgendaItemsToText([
    {
      id: 'a1',
      order: 1,
      topic: 'Informes de comisiones permanentes y gestión territorial',
      responsible: 'Coordinadores de Comisión',
      durationMinutes: 30,
      status: 'en_discusion',
    },
    {
      id: 'a2',
      order: 2,
      topic: 'Lectura y aprobación del orden del día (Ley 1622 de 2013)',
      responsible: 'Presidencia',
      durationMinutes: 10,
      status: 'aprobado',
    },
  ]);

  const resolvedFromText = resolveAgendaItemsForDisplay(undefined, serialized);
  assert.equal(resolvedFromText.length, 2);
  assert.equal(
    resolvedFromText[0].topic,
    'Informes de comisiones permanentes y gestión territorial'
  );
  assert.equal(resolvedFromText[0].responsible, 'Coordinadores de Comisión');
  assert.equal(resolvedFromText[0].durationMinutes, 30);
  assert.equal(resolvedFromText[0].status, 'en_discusion');
  assert.equal(getAgendaStatusLabel(resolvedFromText[0].status), 'En discusión');

  assert.equal(
    resolvedFromText[1].topic,
    'Lectura y aprobación del orden del día (Ley 1622 de 2013)'
  );
  assert.equal(resolvedFromText[1].responsible, 'Presidencia');
  assert.equal(resolvedFromText[1].durationMinutes, 10);
  assert.equal(resolvedFromText[1].status, 'aprobado');

  // Paréntesis informativos no reconocidos como metadatos se conservan íntegros
  const legacyWithParens = resolveAgendaItemsForDisplay(
    undefined,
    '1. Revisión de presupuesto juvenil (Vigencia 2026)'
  );
  assert.equal(legacyWithParens.length, 1);
  assert.equal(legacyWithParens[0].topic, 'Revisión de presupuesto juvenil (Vigencia 2026)');
  assert.equal(legacyWithParens[0].durationMinutes, 0);

  // Cadena vacía o marcador "Sin registrar." retorna arreglo vacío
  assert.deepEqual(resolveAgendaItemsForDisplay(undefined, 'Sin registrar.'), []);
});


