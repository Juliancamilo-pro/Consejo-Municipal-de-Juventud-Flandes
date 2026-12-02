/**
 * Script idempotente de migración y respaldo para Asistencias y Actas (v1.6.0).
 * Uso: npx tsx scripts/migrate-attendance-actas.ts
 */
import 'dotenv/config';
import { db, ensureDatabaseTables, hasDatabaseConfig, pool } from '../src/db/index.ts';
import { actas, attendanceHistory, attendanceRecords, sessions } from '../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import { isAttendanceStatus } from '../src/lib/attendanceUtils.ts';

async function main() {
  if (!hasDatabaseConfig) {
    console.error('[migrate-attendance-actas] No hay DATABASE_URL configurada en el entorno.');
    process.exit(1);
  }

  console.log('[migrate-attendance-actas] Verificando esquema y tablas...');
  await ensureDatabaseTables();

  const allSessions = await db.select().from(sessions);
  let insertedRecords = 0;
  let insertedHistory = 0;
  let updatedExcuses = 0;

  for (const sess of allSessions) {
    const legacyAttendance = (sess.attendance || {}) as Record<string, string>;
    for (const [uid, status] of Object.entries(legacyAttendance)) {
      if (!isAttendanceStatus(status)) continue;
      const recordId = `${sess.id}:${uid}`;
      const inserted = await db
        .insert(attendanceRecords)
        .values({
          id: recordId,
          sessionId: sess.id,
          uid,
          status,
          channel: 'legacy',
          checkInAt: '',
          recordedByUid: sess.createdByUid,
          recordedByName: 'Migración v1.6.0',
          reason: 'Backfill idempotente desde sessions.attendance',
        })
        .onConflictDoNothing()
        .returning({ id: attendanceRecords.id });

      if (inserted.length > 0) {
        insertedRecords += 1;
        await db.insert(attendanceHistory).values({
          id: `hist_${sess.id}_${uid}_legacy`,
          sessionId: sess.id,
          uid,
          previousStatus: '',
          newStatus: status,
          channel: 'legacy',
          actorUid: sess.createdByUid,
          actorName: 'Migración v1.6.0',
          reason: 'Registro histórico inicial migrado',
        }).onConflictDoNothing();
        insertedHistory += 1;
      }
    }

    const excuses = { ...(sess.excuses || {}) };
    let excuseDirty = false;
    for (const [uid, ex] of Object.entries(excuses)) {
      if (!ex.status) {
        excuses[uid] = {
          ...ex,
          status: legacyAttendance[uid] === 'excusa' ? 'aprobada' : 'pendiente',
          reviewedAt: legacyAttendance[uid] === 'excusa' ? ex.submittedAt : undefined,
          reviewedByName: legacyAttendance[uid] === 'excusa' ? 'Migración histórica' : undefined,
        };
        excuseDirty = true;
        updatedExcuses += 1;
      }
    }
    if (excuseDirty) {
      await db.update(sessions).set({ excuses }).where(eq(sessions.id, sess.id));
    }
  }

  const allActas = await db.select().from(actas);
  let updatedActas = 0;
  const nowIso = new Date().toISOString();
  for (const acta of allActas) {
    if (
      (acta.status === 'aprobada' || acta.status === 'firmada' || acta.status === 'archivada') &&
      acta.publicVisibility === 'oculto' &&
      !acta.publicPublishedAt
    ) {
      await db
        .update(actas)
        .set({
          publicVisibility: 'publicado',
          publicPublishedAt: acta.updatedAt ? new Date(acta.updatedAt).toISOString() : nowIso,
        })
        .where(eq(actas.id, acta.id));
      updatedActas += 1;
    }
  }

  console.log(
    `[migrate-attendance-actas] Completado. Registros asistencia creados: ${insertedRecords}, historial: ${insertedHistory}, excusas normalizadas: ${updatedExcuses}, actas públicas actualizadas: ${updatedActas}.`
  );
  await pool.end();
}

main().catch((err) => {
  console.error('[migrate-attendance-actas] Error:', err);
  process.exit(1);
});
