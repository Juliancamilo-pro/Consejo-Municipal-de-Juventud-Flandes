import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGET_CATEGORIES,
  FLANDES_SECTORS,
  buildVolunteerVerificationCode,
  computeCouncilorBadges,
  formatTimeRemainingSpanish,
  matchOfflineYouthAssistantFaq,
  summarizeBudgetVotes,
  validateBudgetDistribution,
} from '../src/lib/youthKnowledgeBase.ts';

test('Presupuesto participativo valida suma exacta de 100 puntos', () => {
  const invalidSum = validateBudgetDistribution({
    deporte: 20,
    cultura: 20,
    empleo: 20,
    ambiente: 20,
    educacion: 10,
    saludMental: 5,
  });
  assert.equal(invalidSum.ok, false);

  const negative = validateBudgetDistribution({
    deporte: -5,
    cultura: 25,
    empleo: 20,
    ambiente: 20,
    educacion: 20,
    saludMental: 20,
  });
  assert.equal(negative.ok, false);

  const valid = validateBudgetDistribution({
    deporte: 15,
    cultura: 15,
    empleo: 20,
    ambiente: 10,
    educacion: 25,
    saludMental: 15,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(
      valid.value.deporte +
        valid.value.cultura +
        valid.value.empleo +
        valid.value.ambiente +
        valid.value.educacion +
        valid.value.saludMental,
      100
    );
  }
});

test('summarizeBudgetVotes calcula promedios consistentes y maneja lista vacía', () => {
  const empty = summarizeBudgetVotes([]);
  assert.equal(empty.totalVotes, 0);
  assert.equal(BUDGET_CATEGORIES.length, 6);

  const summary = summarizeBudgetVotes([
    { deporte: 10, cultura: 20, empleo: 30, ambiente: 10, educacion: 20, saludMental: 10 },
    { deporte: 30, cultura: 10, empleo: 10, ambiente: 10, educacion: 30, saludMental: 10 },
  ]);
  assert.equal(summary.totalVotes, 2);
  assert.equal(summary.averages.deporte, 20);
  assert.equal(summary.averages.educacion, 25);
});

test('FLANDES_SECTORS cubre corredor del río Magdalena, barrios urbanos y las 7 veredas oficiales', () => {
  assert.ok(FLANDES_SECTORS.length >= 34);
  assert.ok(FLANDES_SECTORS.some((s) => s.zoneType === 'rio'));
  const ruralSectors = FLANDES_SECTORS.filter((s) => s.zoneType === 'rural');
  assert.equal(ruralSectors.length, 7);
  for (const requiredId of [
    'vereda_topacio',
    'vereda_colegio',
    'vereda_paradero_1',
    'vereda_paradero_2',
    'vereda_camala',
    'vereda_puerta_blanca',
    'vereda_el_paraiso',
  ]) {
    assert.ok(ruralSectors.some((s) => s.id === requiredId), `Falta ${requiredId}`);
  }
  assert.ok(FLANDES_SECTORS.some((s) => s.zoneType === 'urbano'));

  const emptyBudget = summarizeBudgetVotes([]);
  assert.equal(emptyBudget.totalVotes, 0);
  assert.equal(emptyBudget.averages.deporte, 0);
  assert.equal(emptyBudget.averages.educacion, 0);
});

test('computeCouncilorBadges asigna insignias reales por trayectoria y gestión', () => {
  const badges = computeCouncilorBadges({
    roleLabel: 'Presidente',
    verificado: true,
    attendance: {
      totalSessions: 10,
      totalRecorded: 10,
      presente: 9,
      tarde: 0,
      excusa: 1,
      ausente: 0,
      percentage: 90,
      recent: [],
    },
    achievements: [
      { id: 'a1', title: 'Logro 1', description: 'Desc', category: 'proyecto', date: '2026-10-01', source: 'registro' },
      { id: 'a2', title: 'Logro 2', description: 'Desc', category: 'evento', date: '2026-11-01', source: 'registro' },
    ],
    heartsCount: 8,
  });
  const ids = badges.map((b) => b.id);
  assert.ok(ids.includes('mesa'));
  assert.ok(ids.includes('verificado'));
  assert.ok(ids.includes('asistencia'));
  assert.ok(ids.includes('impulsor'));
  assert.ok(ids.includes('respaldo'));
});

test('buildVolunteerVerificationCode genera código único institucional CMJ-VOL', () => {
  const code = buildVolunteerVerificationCode('ab12cd');
  assert.match(code, /^CMJ-VOL-\d{4}-AB12CD$/);
});

test('formatTimeRemainingSpanish detecta plazos cerrados y próximos', () => {
  const past = formatTimeRemainingSpanish('2020-01-01');
  assert.equal(past.expired, true);
  assert.equal(past.label, 'Plazo finalizado');

  const futureDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const soon = formatTimeRemainingSpanish(futureDate);
  assert.equal(soon.expired, false);
});

test('matchOfflineYouthAssistantFaq responde consultas locales sin conexión', () => {
  const resBudget = matchOfflineYouthAssistantFaq('Cómo funciona el presupuesto participativo?');
  assert.equal(resBudget.source, 'offline_faq');
  assert.equal(resBudget.suggestedSection, 'participacion');

  const resLaw = matchOfflineYouthAssistantFaq('Qué hace la ley 1622 del CMJ?');
  assert.equal(resLaw.suggestedSection, 'quienes_somos');

  const resOpp = matchOfflineYouthAssistantFaq('Dónde hay becas o servicio social sena?');
  assert.equal(resOpp.suggestedSection, 'oportunidades');
});
