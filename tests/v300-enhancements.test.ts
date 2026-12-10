import test from 'node:test';
import assert from 'node:assert/strict';

import { APP_VERSION, CHANGELOG_RELEASES, getLatestChangelog } from '../src/lib/changelog.ts';
import {
  SUPPORTED_AUDIO_FORMATS,
  getAudioFormatSupportMap,
  pickPlayableAudioUrl,
} from '../src/lib/soundSystem.ts';
import { classifyFile } from '../src/lib/mediaProcessor.ts';
import {
  ALLOWED_CHAT_MIMES,
  classifyAttachmentKind,
  inspectMediaMagic,
  resolveMimeByExt,
} from '../src/server/services/chatMediaValidation.ts';
import {
  ASSISTANT_SUGGESTION_GROUPS,
  detectSuggestedRoutesForQuestion,
  matchOfflineYouthAssistantFaq,
} from '../src/lib/youthKnowledgeBase.ts';

test('v3.0.0 changelog unifies history into strictly 3 major releases with categorized changes', () => {
  assert.equal(APP_VERSION, '3.0.0');
  assert.equal(CHANGELOG_RELEASES.length, 3);
  assert.deepEqual(
    CHANGELOG_RELEASES.map((r) => r.version),
    ['3.0.0', '2.0.0', '1.0.0']
  );

  const [v3, v2, v1] = CHANGELOG_RELEASES;
  assert.equal(v3.isCurrent, true);
  assert.equal(v3.date, 'Diciembre de 2026');
  assert.equal(v2.date, 'Diciembre de 2026');
  assert.equal(v1.date, '02/11/2026');
  assert.equal(getLatestChangelog().version, '3.0.0');

  for (const rel of CHANGELOG_RELEASES) {
    assert.ok(Array.isArray(rel.changes) && rel.changes.length > 0, `Release ${rel.version} needs categorized changes`);
    assert.equal(rel.highlights.length, rel.changes.length);
    for (const item of rel.changes) {
      assert.ok(['nuevo', 'mejorado', 'corregido'].includes(item.type));
      assert.ok(item.text.trim().length > 10);
    }
  }
});

test('audio subsystem lists all 13 supported audio formats and resolves fallback candidates safely', () => {
  const expectedExts = [
    'mp3',
    'wav',
    'ogg',
    'oga',
    'opus',
    'aac',
    'm4a',
    'flac',
    'weba',
    'webm',
    'aiff',
    'amr',
    '3gp',
  ];
  const actualExts = SUPPORTED_AUDIO_FORMATS.map((f) => f.ext);
  for (const ext of expectedExts) {
    assert.ok(actualExts.includes(ext), `Missing audio format descriptor for .${ext}`);
  }

  const supportMap = getAudioFormatSupportMap();
  for (const ext of expectedExts) {
    assert.equal(typeof supportMap[ext], 'boolean');
  }

  assert.equal(pickPlayableAudioUrl([]), null);
  assert.equal(
    pickPlayableAudioUrl(['/sounds/click.opus', '/sounds/click.mp3']),
    '/sounds/click.opus'
  );
});

test('client & server media validators support expanded audio/video formats and block executables', () => {
  const audioExtensions = ['mp3', 'wav', 'ogg', 'oga', 'opus', 'aac', 'm4a', 'flac', 'weba', 'aiff', 'amr', '3ga'];
  for (const ext of audioExtensions) {
    const mime = resolveMimeByExt('', `nota_cmj.${ext}`);
    assert.ok(ALLOWED_CHAT_MIMES.has(mime), `Expected ALLOWED_CHAT_MIMES to allow ${mime} (.${ext})`);
    assert.equal(classifyAttachmentKind(mime, `nota_cmj.${ext}`), 'audio');
    assert.equal(classifyFile({ name: `nota_cmj.${ext}`, type: mime } as File), 'audio');
  }

  assert.equal(classifyAttachmentKind('video/x-matroska', 'jornada.mkv'), 'video');
  assert.equal(classifyFile({ name: 'jornada.mkv', type: '' } as File), 'video');
  assert.equal(classifyFile({ name: 'informe.docx', type: '' } as File), 'word');

  const mzExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);
  assert.equal(inspectMediaMagic(mzExe, 'audio/mpeg').ok, false);

  const htmlPayload = Buffer.from('<!DOCTYPE html><script>alert(1)</script>');
  assert.equal(inspectMediaMagic(htmlPayload, 'text/plain').ok, false);
});

test('Youth Assistant offline FAQ & route detector cover all key CMJ areas and off-topic redirection', () => {
  assert.equal(ASSISTANT_SUGGESTION_GROUPS.length, 4);

  const ideaReply = matchOfflineYouthAssistantFaq('¿Cómo propongo una idea para mi barrio?');
  assert.equal(ideaReply.suggestedSection, 'participacion');
  assert.equal(ideaReply.source, 'offline_faq');

  const budgetReply = matchOfflineYouthAssistantFaq('¿Cómo funciona el presupuesto de 100 puntos?');
  assert.equal(budgetReply.suggestedSection, 'participacion');

  const senaReply = matchOfflineYouthAssistantFaq('¿Hay becas o cursos SENA y servicio social?');
  assert.equal(senaReply.suggestedSection, 'oportunidades');

  const actaReply = matchOfflineYouthAssistantFaq('¿Cómo verifico un certificado o acta SHA-256?');
  assert.equal(actaReply.suggestedSection, 'documentos');

  const offTopicReply = matchOfflineYouthAssistantFaq('Dame una receta de arroz y pronostico de futbol');
  assert.equal(offTopicReply.suggestedSection, 'inicio');
  assert.match(offTopicReply.answer, /CMJ de Flandes/i);

  const routes = detectSuggestedRoutesForQuestion('¿Dónde veo actas SHA-256 y resultados de votaciones?');
  assert.ok(routes.length >= 1);
  assert.ok(routes.some((r) => r.section === 'documentos' || r.section === 'transparencia'));
});
