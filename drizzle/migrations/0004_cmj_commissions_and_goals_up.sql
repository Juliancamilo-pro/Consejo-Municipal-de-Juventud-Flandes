-- Migración 0004: Objetivos/metas de comisiones y actualización oficial de nombres de las 5 comisiones CMJ Flandes
ALTER TABLE commissions ADD COLUMN IF NOT EXISTS objective TEXT NOT NULL DEFAULT '';
ALTER TABLE commissions ADD COLUMN IF NOT EXISTS goals JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE commissions
SET name = 'Comisión 1 - Educación, Emprendimiento y Empleo',
    objective = CASE WHEN objective = '' THEN 'Impulsar oportunidades de educación, emprendimiento juvenil y empleabilidad digna para los jóvenes de Flandes.' ELSE objective END,
    updated_at = NOW()
WHERE id = 'comision-1';

UPDATE commissions
SET name = 'Comisión 2 - Libertad Religiosa, Inclusión Social y Medio Ambiente',
    objective = CASE WHEN objective = '' THEN 'Promover el respeto por la diversidad espiritual, la inclusión social sin barreras y el cuidado sostenible del ambiente en Flandes.' ELSE objective END,
    updated_at = NOW()
WHERE id = 'comision-2';

UPDATE commissions
SET name = 'Comisión 3 - Equidad de Género, Salud y Deporte',
    objective = CASE WHEN objective = '' THEN 'Fomentar la equidad de género, el bienestar físico y mental, y los escenarios deportivos y recreativos juveniles.' ELSE objective END,
    updated_at = NOW()
WHERE id = 'comision-3';

UPDATE commissions
SET name = 'Comisión 4 - Cultura, Turismo, Arte y Tecnologías de la Información',
    objective = CASE WHEN objective = '' THEN 'Visibilizar el talento artístico, fortalecer el turismo local y acercar la apropiación tecnológica a la juventud flandense.' ELSE objective END,
    updated_at = NOW()
WHERE id = 'comision-4';

UPDATE commissions
SET name = 'Comisión 5 - Participación Política, Agendas Públicas y Liderazgo',
    objective = CASE WHEN objective = '' THEN 'Consolidar el liderazgo juvenil, la incidencia en políticas públicas municipales y el control social transparente.' ELSE objective END,
    updated_at = NOW()
WHERE id = 'comision-5';

UPDATE public_councilors pc
SET commission_name = c.name
FROM commissions c
WHERE pc.commission_id = c.id
  AND pc.commission_id IN ('comision-1', 'comision-2', 'comision-3', 'comision-4', 'comision-5');

UPDATE chat_rooms cr
SET name = c.name
FROM commissions c
WHERE cr.commission_id = c.id
  AND cr.type = 'commission'
  AND cr.commission_id IN ('comision-1', 'comision-2', 'comision-3', 'comision-4', 'comision-5');
