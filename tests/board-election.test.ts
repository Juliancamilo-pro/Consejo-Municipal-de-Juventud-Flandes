import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBoardElectionOutcomeServer,
  computeMajorityThreshold,
} from '../src/server/services/roleTransitions.ts';
import {
  BLANK_VOTE_OPTION,
  computeBoardElectionTermWindow,
} from '../src/lib/roleTerms.ts';
import { sanitizePublicVotes } from '../src/server/helpers.ts';
import type { BoardElectionPosition } from '../src/types/cmj.ts';

function samplePositions(): BoardElectionPosition[] {
  return [
    {
      role: 'Presidente',
      candidates: [
        { uid: 'u-ana', fullName: 'Ana Sofía Gómez' },
        { uid: 'u-luis', fullName: 'Luis Carlos Rojas' },
      ],
    },
    {
      role: 'Vicepresidente',
      candidates: [
        { uid: 'u-maria', fullName: 'María Fernanda Díaz' },
        { uid: 'u-juan', fullName: 'Juan Pablo Pérez' },
      ],
    },
    {
      role: 'Secretario',
      candidates: [
        { uid: 'u-camila', fullName: 'Camila Torres' },
        { uid: 'u-mateo', fullName: 'Mateo Castro' },
      ],
    },
  ];
}

test('Mesa Directiva: elección limpia de los 3 cargos produce estado cerrada y 3 ganadores', () => {
  const result = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 6, 'Luis Carlos Rojas': 3, [BLANK_VOTE_OPTION]: 1 },
      Vicepresidente: { 'María Fernanda Díaz': 7, 'Juan Pablo Pérez': 2, [BLANK_VOTE_OPTION]: 1 },
      Secretario: { 'Camila Torres': 5, 'Mateo Castro': 4, [BLANK_VOTE_OPTION]: 1 },
    },
    totalVotes: 10,
    quorumRequired: 6,
    majorityType: 'simple',
  });

  assert.equal(result.status, 'cerrada');
  assert.equal(result.tiedCandidateUids.length, 0);

  const pres = result.boardPositions.find((p) => p.role === 'Presidente');
  const vice = result.boardPositions.find((p) => p.role === 'Vicepresidente');
  const sec = result.boardPositions.find((p) => p.role === 'Secretario');

  assert.equal(pres?.status, 'cerrada');
  assert.equal(pres?.winnerUid, 'u-ana');
  assert.equal(pres?.winnerName, 'Ana Sofía Gómez');

  assert.equal(vice?.status, 'cerrada');
  assert.equal(vice?.winnerUid, 'u-maria');
  assert.equal(vice?.winnerName, 'María Fernanda Díaz');

  assert.equal(sec?.status, 'cerrada');
  assert.equal(sec?.winnerUid, 'u-camila');
  assert.equal(sec?.winnerName, 'Camila Torres');
});

test('Mesa Directiva: empate en Vicepresidente marca estado general empate pero conserva ganadores de otros cargos', () => {
  const result = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 7, 'Luis Carlos Rojas': 2, [BLANK_VOTE_OPTION]: 1 },
      Vicepresidente: { 'María Fernanda Díaz': 5, 'Juan Pablo Pérez': 5, [BLANK_VOTE_OPTION]: 0 },
      Secretario: { 'Camila Torres': 4, 'Mateo Castro': 6, [BLANK_VOTE_OPTION]: 0 },
    },
    totalVotes: 10,
    quorumRequired: 6,
    majorityType: 'simple',
  });

  assert.equal(result.status, 'empate');
  assert.deepEqual(result.tiedCandidateUids.sort(), ['u-juan', 'u-maria']);

  const pres = result.boardPositions.find((p) => p.role === 'Presidente');
  const vice = result.boardPositions.find((p) => p.role === 'Vicepresidente');
  const sec = result.boardPositions.find((p) => p.role === 'Secretario');

  assert.equal(pres?.status, 'cerrada');
  assert.equal(pres?.winnerUid, 'u-ana');

  assert.equal(vice?.status, 'empate');
  assert.equal(vice?.winnerUid, '');
  assert.deepEqual(vice?.tiedCandidateUids?.sort(), ['u-juan', 'u-maria']);

  assert.equal(sec?.status, 'cerrada');
  assert.equal(sec?.winnerUid, 'u-mateo');
});

test('Mesa Directiva: Voto en blanco ganando o empatando un cargo produce sin_resultado sin ganador', () => {
  const result = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 2, 'Luis Carlos Rojas': 2, [BLANK_VOTE_OPTION]: 6 },
      Vicepresidente: { 'María Fernanda Díaz': 4, 'Juan Pablo Pérez': 2, [BLANK_VOTE_OPTION]: 4 },
      Secretario: { 'Camila Torres': 8, 'Mateo Castro': 1, [BLANK_VOTE_OPTION]: 1 },
    },
    totalVotes: 10,
    quorumRequired: 6,
    majorityType: 'simple',
  });

  assert.equal(result.status, 'cerrada'); // Secretario sí resultó electo
  const pres = result.boardPositions.find((p) => p.role === 'Presidente');
  const vice = result.boardPositions.find((p) => p.role === 'Vicepresidente');
  const sec = result.boardPositions.find((p) => p.role === 'Secretario');

  assert.equal(pres?.status, 'sin_resultado');
  assert.equal(pres?.winnerUid, '');
  assert.match(pres?.resultSummary || '', /Voto en blanco/);

  assert.equal(vice?.status, 'sin_resultado');
  assert.equal(vice?.winnerUid, '');
  assert.match(vice?.resultSummary || '', /Empate con Voto en blanco/);

  assert.equal(sec?.status, 'cerrada');
  assert.equal(sec?.winnerUid, 'u-camila');
});

test('Mesa Directiva: quórum insuficiente deja los 3 cargos sin_resultado', () => {
  const result = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 5, 'Luis Carlos Rojas': 0 },
      Vicepresidente: { 'María Fernanda Díaz': 5, 'Juan Pablo Pérez': 0 },
      Secretario: { 'Camila Torres': 5, 'Mateo Castro': 0 },
    },
    totalVotes: 5,
    quorumRequired: 7,
    majorityType: 'simple',
  });

  assert.equal(result.status, 'sin_resultado');
  assert.equal(result.winnerUid, '');
  assert.equal(result.boardPositions.length, 3);
  for (const pos of result.boardPositions) {
    assert.equal(pos.status, 'sin_resultado');
    assert.equal(pos.winnerUid, '');
    assert.match(pos.resultSummary || '', /Quórum insuficiente/);
  }
});

test('Mesa Directiva: mayorías reglamentarias (absoluta y dos_tercios) se evalúan independientemente por cargo', () => {
  assert.equal(computeMajorityThreshold(10, 'absoluta'), 6);
  assert.equal(computeMajorityThreshold(10, 'dos_tercios'), 7);

  // Con 10 votos en absoluta se requieren 6 votos; Presidente saca 6 (gana), Vicepresidente saca 5 (no alcanza mayoría absoluta), Secretario saca 7 (gana)
  const absResult = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 6, 'Luis Carlos Rojas': 2, [BLANK_VOTE_OPTION]: 2 },
      Vicepresidente: { 'María Fernanda Díaz': 5, 'Juan Pablo Pérez': 3, [BLANK_VOTE_OPTION]: 2 },
      Secretario: { 'Camila Torres': 7, 'Mateo Castro': 2, [BLANK_VOTE_OPTION]: 1 },
    },
    totalVotes: 10,
    quorumRequired: 6,
    majorityType: 'absoluta',
  });

  assert.equal(absResult.status, 'cerrada');
  assert.equal(absResult.boardPositions[0].status, 'cerrada');
  assert.equal(absResult.boardPositions[0].winnerUid, 'u-ana');
  assert.equal(absResult.boardPositions[1].status, 'sin_resultado');
  assert.equal(absResult.boardPositions[1].winnerUid, '');
  assert.equal(absResult.boardPositions[2].status, 'cerrada');
  assert.equal(absResult.boardPositions[2].winnerUid, 'u-camila');

  // Con 10 votos en dos_tercios se requieren 7 votos; Presidente con 6 no alcanza
  const twoThirdsResult = computeBoardElectionOutcomeServer({
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 6, 'Luis Carlos Rojas': 2, [BLANK_VOTE_OPTION]: 2 },
      Vicepresidente: { 'María Fernanda Díaz': 7, 'Juan Pablo Pérez': 2, [BLANK_VOTE_OPTION]: 1 },
      Secretario: { 'Camila Torres': 4, 'Mateo Castro': 4, [BLANK_VOTE_OPTION]: 2 },
    },
    totalVotes: 10,
    quorumRequired: 6,
    majorityType: 'dos_tercios',
  });

  assert.equal(twoThirdsResult.status, 'empate');
  assert.equal(twoThirdsResult.boardPositions[0].status, 'sin_resultado');
  assert.equal(twoThirdsResult.boardPositions[1].status, 'cerrada');
  assert.equal(twoThirdsResult.boardPositions[1].winnerUid, 'u-maria');
  assert.equal(twoThirdsResult.boardPositions[2].status, 'empate');
});

test('Mesa Directiva: ventana de mandato de 1 año programa para 1 ene 2027 si cierra antes, o activa inmediato desde esa fecha', () => {
  const beforeJan = computeBoardElectionTermWindow('2026-12-15T18:00:00.000Z');
  assert.equal(beforeJan.configuredStartDate, '2027-01-01');
  assert.equal(beforeJan.activateImmediately, false);
  // 2027-01-01 00:00:00 COT == 2027-01-01T05:00:00.000Z
  assert.equal(beforeJan.startDateUtcIso, '2027-01-01T05:00:00.000Z');
  // 2027-12-31 23:59:59 COT == 2028-01-01T04:59:59.000Z
  assert.equal(beforeJan.endDateUtcIso, '2028-01-01T04:59:59.000Z');
  // 2026-12-31 23:59:59 COT == 2027-01-01T04:59:59.000Z
  assert.equal(beforeJan.outgoingEndDateUtcIso, '2027-01-01T04:59:59.000Z');

  const onOrAfterJan = computeBoardElectionTermWindow('2027-02-10T15:30:00.000Z');
  assert.equal(onOrAfterJan.activateImmediately, true);
  assert.equal(onOrAfterJan.startDateUtcIso, '2027-02-10T15:30:00.000Z');
  assert.equal(onOrAfterJan.endDateUtcIso, '2028-02-10T15:29:59.000Z');
  assert.equal(onOrAfterJan.outgoingEndDateUtcIso, '2027-02-10T15:30:00.000Z');

  const customYear = computeBoardElectionTermWindow('2027-09-01T12:00:00.000Z', '2028-01-01');
  assert.equal(customYear.configuredStartDate, '2028-01-01');
  assert.equal(customYear.activateImmediately, false);
  assert.equal(customYear.startDateUtcIso, '2028-01-01T05:00:00.000Z');
  assert.equal(customYear.endDateUtcIso, '2029-01-01T04:59:59.000Z');
});

test('Transparencia pública: oculta conteos parciales en votación abierta y elimina votos nominales en modo secreto', () => {
  const baseRow = {
    id: 'vote-1',
    title: 'Elección Mesa Directiva 2027',
    description: 'Elección oficial',
    kind: 'eleccion_mesa_directiva',
    voteScope: 'plenaria',
    commissionId: '',
    sessionId: '',
    targetRole: '',
    targetCommissionId: '',
    candidates: [],
    boardPositions: samplePositions(),
    boardTallies: {
      Presidente: { 'Ana Sofía Gómez': 6, 'Luis Carlos Rojas': 2 },
    },
    boardNominalBallots: {
      'u-ana': { Presidente: 'Ana Sofía Gómez' },
    },
    allowSelfVote: true,
    allowMultiRoleCandidate: false,
    winnerUid: 'u-ana',
    winnerName: 'Ana Sofía Gómez',
    tiedCandidateUids: [],
    parentVoteId: '',
    voteMode: 'secreto',
    majorityType: 'simple',
    options: [],
    tallies: { 'Ana Sofía Gómez': 6 },
    nominalBallots: { 'u-ana': 'Ana Sofía Gómez' },
    voterUids: ['u-ana', 'u-luis', 'u-maria'],
    quorumRequired: 6,
    opensAt: '2026-12-10T13:00:00.000Z',
    closesAt: '2026-12-10T18:00:00.000Z',
    scrutinyCompletedAt: '2026-12-10T18:05:00.000Z',
    termStartDate: '2027-01-01T05:00:00.000Z',
    termEndDate: '2028-01-01T04:59:59.000Z',
    status: 'abierta',
    resultSummary: 'Resumen interno',
    deadline: '',
    publicVisibility: 'publicado',
    publicPublishAt: '',
    publicPublishedAt: '2026-12-10T13:00:00.000Z',
    publicApprovedByUid: 'u-ana',
    publicApprovedByName: 'Ana Sofía Gómez',
    createdByUid: 'u-ana',
    createdAt: new Date('2026-12-10T12:00:00.000Z'),
    updatedAt: new Date('2026-12-10T12:00:00.000Z'),
  };

  const councilors = [
    { uid: 'u-ana', fullName: 'Ana Sofía Gómez' },
    { uid: 'u-luis', fullName: 'Luis Carlos Rojas' },
  ];

  // 1) Abierta: no debe filtrar tallies, boardTallies, winnerName ni nominalBallots
  const openRes = sanitizePublicVotes([baseRow as never], [], councilors);
  assert.equal(openRes.length, 1);
  assert.equal(openRes[0].totalVotesCast, 3);
  assert.equal(openRes[0].tallies, undefined);
  assert.equal(openRes[0].boardTallies, undefined);
  assert.equal(openRes[0].nominalBallots, undefined);
  assert.equal(openRes[0].boardNominalBallots, undefined);
  assert.equal(openRes[0].winnerName, undefined);

  // 2) Cerrada en modo secreto: muestra conteos y periodo 1 año, pero NUNCA nominalBallots ni boardNominalBallots
  const closedSecretRow = { ...baseRow, status: 'cerrada' };
  const secretRes = sanitizePublicVotes([closedSecretRow as never], [], councilors);
  assert.equal(secretRes.length, 1);
  assert.deepEqual(secretRes[0].boardTallies, baseRow.boardTallies);
  assert.equal(secretRes[0].winnerName, 'Ana Sofía Gómez');
  assert.equal(secretRes[0].termStartDate, '2027-01-01T05:00:00.000Z');
  assert.equal(secretRes[0].termEndDate, '2028-01-01T04:59:59.000Z');
  assert.equal(secretRes[0].nominalBallots, undefined);
  assert.equal(secretRes[0].boardNominalBallots, undefined);

  // 3) Publicación programada en el futuro: oculta conteos y marca totalVotesCast en 0
  const scheduledRow = {
    ...closedSecretRow,
    publicVisibility: 'programado',
    publicPublishAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
  const futureRes = sanitizePublicVotes([scheduledRow as never], [], councilors);
  assert.equal(futureRes[0].isScheduledFuture, true);
  assert.equal(futureRes[0].totalVotesCast, 0);
  assert.equal(futureRes[0].boardTallies, undefined);
});
