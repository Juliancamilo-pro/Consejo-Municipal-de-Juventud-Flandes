import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import {
  getBasePermissionsForRole,
  hasPermission,
  isGrantActive,
  resolveEffectivePermissions,
  validatePermissionJustification,
} from '../src/lib/permissions.ts';
import { computeAuditEntryHash, STRUCTURAL_COMMISSIONS_BASE } from '../src/server/helpers.ts';
import { STRUCTURAL_COMMISSIONS } from '../src/lib/seedData.ts';
import {
  containsProfanityOrSpam,
  isBotUserAgent,
  isPublicActaPublished,
  requireCitizenOrCouncilor,
  sanitizeCommentBody,
} from '../src/server/middleware/actorAuth.ts';
import type { GrantedPermission } from '../src/types/cmj.ts';

test('RBAC: Administrador técnico nunca recibe derecho al voto ni por override ni por permiso especial', () => {
  const maliciousGrant: GrantedPermission = {
    id: 'grant-vote-1',
    requestId: 'req-vote-1',
    userUid: 'tech-1',
    userName: 'Soporte Técnico',
    userEmail: 'soporte@cmj.test',
    permissionKey: 'votaciones.votar',
    permissionLabel: 'Emitir voto',
    targetModule: 'Votos y Compromisos',
    durationType: 'permanente',
    grantedAt: new Date(Date.now() - 10_000).toISOString(),
    active: true,
  };

  const base = getBasePermissionsForRole('Administrador técnico', {
    'Administrador técnico': ['votaciones.votar', 'portal.editar'],
  });
  assert.equal(base.includes('votaciones.votar'), false);
  assert.equal(base.includes('portal.editar'), true);

  const effective = resolveEffectivePermissions({
    roleLabel: 'Administrador técnico',
    active: true,
    grantedPermissions: [maliciousGrant],
    rolePermissionOverrides: { 'Administrador técnico': ['votaciones.votar'] },
  });
  assert.equal(effective.includes('votaciones.votar'), false);

  assert.equal(
    hasPermission(
      {
        roleLabel: 'Administrador técnico',
        active: true,
        grantedPermissions: [maliciousGrant],
      },
      'votaciones.votar'
    ),
    false
  );
});

test('RBAC: Coordinador de comisión recibe agenda.gestionar y comision.editar_propia solo en su comisión', () => {
  const ctx = {
    roleLabel: 'Consejero' as const,
    active: true,
    coordinatorCommissionIds: ['comision-2'],
  };

  assert.equal(hasPermission(ctx, 'comision.editar_propia', 'comision-2'), true);
  assert.equal(hasPermission(ctx, 'comision.editar_propia', 'comision-3'), false);
  assert.equal(hasPermission(ctx, 'agenda.gestionar', 'comision-2'), true);
  assert.equal(hasPermission(ctx, 'agenda.gestionar', 'comision-3'), false);
  assert.equal(hasPermission(ctx, 'actas.moderar_comentarios'), false);
});

test('RBAC: Presidente y Secretario tienen permisos base correctos y permisos temporales vencidos caducan', () => {
  assert.equal(
    hasPermission({ roleLabel: 'Presidente', active: true }, 'actas.moderar_comentarios'),
    true
  );
  assert.equal(
    hasPermission({ roleLabel: 'Presidente', active: true }, 'usuarios.asignar_presidencia'),
    true
  );

  const expiredGrant: GrantedPermission = {
    id: 'grant-exp-1',
    requestId: 'req-exp-1',
    userUid: 'cons-1',
    userName: 'Consejero Test',
    userEmail: 'cons@cmj.test',
    permissionKey: 'auditoria.ver',
    permissionLabel: 'Consultar auditoría',
    targetModule: 'Auditoría',
    durationType: 'temporal',
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
    grantedAt: new Date(Date.now() - 3600_000).toISOString(),
    active: true,
  };
  assert.equal(isGrantActive(expiredGrant), false);
  assert.equal(
    hasPermission(
      { roleLabel: 'Consejero', active: true, grantedPermissions: [expiredGrant] },
      'auditoria.ver'
    ),
    false
  );
});

test('RBAC: Validación de justificación rechaza textos cortos o vacíos y acepta justificación real >= 100 chars', () => {
  const shortRes = validatePermissionJustification({
    reason: 'Necesito este permiso rápido por favor gracias',
    purpose: 'Apoyar gestión',
    targetModule: 'Actas Oficiales',
    durationType: 'temporal',
    expiresAt: '2027-01-01T00:00:00Z',
  });
  assert.equal(shortRes.valid, false);

  const validRes = validatePermissionJustification({
    reason:
      'Solicito acceso temporal de apoyo secretarial para consolidar las observaciones de la mesa de juventudes rurales de Flandes durante la jornada de rendición de cuentas.',
    purpose: 'Consolidar observaciones ciudadanas y preparar borrador del acta plenaria.',
    targetModule: 'Actas Oficiales',
    durationType: 'temporal',
    expiresAt: '2027-01-01T00:00:00Z',
  });
  assert.equal(validRes.valid, true);
});

test('Actas públicas: Sin cuenta no hay corazón ni comentario (requireCitizenOrCouncilor responde 401 AUTH_REQUIRED)', async () => {
  const req = {
    headers: {},
    method: 'POST',
  } as unknown as Request;

  let statusCode = 0;
  let bodyPayload: Record<string, unknown> = {};
  let nextCalled = false;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: Record<string, unknown>) {
      bodyPayload = payload;
      return this;
    },
  } as unknown as Response;

  await requireCitizenOrCouncilor(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
  assert.equal(bodyPayload.code, 'AUTH_REQUIRED');
});

test('Actas públicas: Visibilidad programada y sanitización/antispam de comentarios', () => {
  assert.equal(
    isPublicActaPublished({ status: 'aprobada', publicVisibility: 'publicado' }),
    true
  );
  assert.equal(
    isPublicActaPublished({ status: 'borrador', publicVisibility: 'publicado' }),
    true
  );
  assert.equal(
    isPublicActaPublished({ status: 'borrador', publicVisibility: 'oculto' }),
    false
  );
  assert.equal(
    isPublicActaPublished({
      status: 'firmada',
      publicVisibility: 'programado',
      publicPublishAt: new Date(Date.now() + 86_400_000).toISOString(),
    }),
    false
  );
  assert.equal(
    isPublicActaPublished({
      status: 'firmada',
      publicVisibility: 'programado',
      publicPublishAt: new Date(Date.now() - 10_000).toISOString(),
    }),
    true
  );

  const sanitized = sanitizeCommentBody('<script>alert(1)</script>Excelente gestión\u0000\n\n\n\nen Flandes');
  assert.equal(sanitized.includes('<script>'), false);
  assert.equal(sanitized.includes('\u0000'), false);
  assert.equal(sanitized, 'alert(1)Excelente gestión\n\nen Flandes');

  assert.ok(containsProfanityOrSpam('a'));
  assert.ok(containsProfanityOrSpam('https://a.co https://b.co https://c.co'));
  assert.ok(containsProfanityOrSpam('aaaaaaaaaaaaaaaaaaaa'));
  assert.equal(containsProfanityOrSpam('Excelente iniciativa juvenil para el municipio de Flandes.'), null);

  assert.equal(isBotUserAgent('curl/8.0.1'), true);
  assert.equal(isBotUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'), false);
});

test('Auditoría: Cadena SHA-256 es determinista y detecta alteraciones en registros', () => {
  const baseInput = {
    prevHash: 'GENESIS',
    id: 'audit-1',
    actorUid: 'u-1',
    actorName: 'María López',
    actorRoleLabel: 'Presidente',
    action: 'Aprobar acta ACT-001',
    module: 'Actas Oficiales',
    targetTitle: 'ACT-001 Sesión Ordinaria',
    severity: 'info' as const,
    diffJson: {
      before: { status: 'en_revision' },
      after: { status: 'aprobada' },
      changedFields: ['status'],
    },
  };

  const hashA = computeAuditEntryHash(baseInput);
  const hashB = computeAuditEntryHash({ ...baseInput });
  assert.equal(hashA, hashB);
  assert.match(hashA, /^[a-f0-9]{64}$/);

  const tampered = computeAuditEntryHash({
    ...baseInput,
    action: 'Alterar acta ACT-001',
  });
  assert.notEqual(hashA, tampered);
});

test('Comisiones: Las 5 comisiones oficiales de Flandes conservan nombres exactos y orden 1..5', () => {
  const expectedNames = [
    'Comisión 1 - Educación, Emprendimiento y Empleo',
    'Comisión 2 - Libertad Religiosa, Inclusión Social y Medio Ambiente',
    'Comisión 3 - Equidad de Género, Salud y Deporte',
    'Comisión 4 - Cultura, Turismo, Arte y Tecnologías de la Información',
    'Comisión 5 - Participación Política, Agendas Públicas y Liderazgo',
  ];
  assert.equal(STRUCTURAL_COMMISSIONS.length, 5);
  assert.equal(STRUCTURAL_COMMISSIONS_BASE.length, 5);
  expectedNames.forEach((name, idx) => {
    assert.equal(STRUCTURAL_COMMISSIONS[idx].number, idx + 1);
    assert.equal(STRUCTURAL_COMMISSIONS[idx].name, name);
    assert.equal(STRUCTURAL_COMMISSIONS_BASE[idx].number, idx + 1);
    assert.equal(STRUCTURAL_COMMISSIONS_BASE[idx].name, name);
  });
});
