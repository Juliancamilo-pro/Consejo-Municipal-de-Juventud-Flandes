import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBoardElectionOutcomeServer,
  computeMajorityThreshold,
} from '../src/server/services/roleTransitions.ts';
import { BLANK_VOTE_OPTION } from '../src/lib/roleTerms.ts';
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
