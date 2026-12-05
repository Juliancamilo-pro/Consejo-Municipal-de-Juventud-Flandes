import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderKanban,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  AUDIT_COMPARISON_MATRIX,
  BASE_ROLE_PERMISSIONS,
  COORDINATOR_SCOPED_PERMISSIONS,
  getBasePermissionsForRole,
  isGrantActive,
  PERMISSIONS_CATALOG,
} from '../../lib/permissions';
import { formatBogotaDateTime } from '../../lib/roleTerms';
import type { PermissionKey, PrivateModule, RoleLabel } from '../../types/cmj';
import { usePermissions } from './PermissionGate';

const ROLE_CARDS: {
  role: RoleLabel | 'Coordinador';
  title: string;
  accentClass: string;
  description: string;
  permissions: string[];
}[] = [
  {
    role: 'Presidente',
    title: 'Presidente',
    accentClass: 'text-emerald-700 dark:text-emerald-400',
    description:
      'Representante y máxima autoridad del CMJ (Ley 1622 de 2013 y Ley 1885 de 2018). Convoca sesiones, aprueba actas y publicaciones, designa presidencia y ejecuta el Paso 1/3 de solicitudes especiales.',
    permissions: [
      'Acceso total a módulos institucionales, usuarios, seguridad y auditoría',
      'Paso 1/3 obligatorio en solicitudes de permisos especiales y revocación',
      'Aprobación final de actas, documentos públicos y depuración de plataforma',
    ],
  },
  {
    role: 'Vicepresidente',
    title: 'Vicepresidente',
    accentClass: 'text-blue-700 dark:text-cyan-400',
    description:
      'Suple las ausencias de la Presidencia, supervisa transversalmente las 5 comisiones, valida compromisos y planillas, y ejecuta el Paso 2/3 del flujo de permisos.',
    permissions: [
      'Supervisión de las 5 comisiones, planillas de seguimiento y compromisos',
      'Paso 2/3 en aprobación secuencial y delegación por ausencia',
      'Supervisión de votaciones y agenda institucional sin asignar Presidencia',
    ],
  },
  {
    role: 'Secretario',
    title: 'Secretario',
    accentClass: 'text-indigo-700 dark:text-indigo-400',
    description:
      'Ministro de fe del CMJ: redacta actas, administra asistencia y quórum, custodia el archivo documental, responde buzón ciudadano y firma el Paso 3/3 final.',
    permissions: [
      'Control de sesiones, asistencia, emisión de actas y plantillas de oficios',
      'Gestión de encuestas, respuestas ciudadanas y archivo documental',
      'Paso 3/3 final de validación y activación automática de permisos especiales',
    ],
  },
  {
    role: 'Coordinador',
    title: 'Coordinador de Comisión (Rol Dinámico)',
    accentClass: 'text-teal-700 dark:text-teal-400',
    description:
      'Cualquier consejero designado como coordinador de una comisión adquiere permisos operativos exclusivamente dentro de su comisión asignada, sin escalar a otras comisiones.',
    permissions: [
      'Editar descripción, plan de trabajo y portada de SU comisión únicamente',
      'Agregar o retirar integrantes activos y administrar tareas y agenda de SU comisión',
      'Subir evidencias y documentos vinculados a SU comisión',
    ],
  },
  {
    role: 'Consejero Departamental',
    title: 'Consejero Departamental (Tolima)',
    accentClass: 'text-purple-700 dark:text-purple-400',
    description:
      'Representante municipal ante el Consejo Departamental de Juventud del Tolima (Ley 1622 de 2013 y Ley 1885 de 2018). Formula propuestas, ejerce veeduría juvenil, rinde informes de interlocución y propone puntos al orden del día.',
    permissions: [
      'Crear propuestas ante la administración, registros de veeduría e informes departamentales',
      'Proponer puntos al orden del día de sesiones para aprobación de Mesa Directiva',
      'Puede publicar actas y documentos institucionales en Transparencia; el sello oficial de aprobación sigue a cargo de Presidencia',
    ],
  },
  {
    role: 'Consejero',
    title: 'Consejero',
    accentClass: 'text-amber-700 dark:text-amber-400',
    description:
      'Participa con voz y voto en sesiones, registra su asistencia por código, cumple sus compromisos, participa en el banco de ideas y puede solicitar permisos especiales justificados.',
    permissions: [
      'Registro de asistencia con código, emisión de voto y actualización de perfil',
      'Gestión de sus tareas asignadas, compromisos propios y banco de ideas',
      'Solicitud de permisos temporales o permanentes con justificación (>=100 caracteres)',
    ],
  },
  {
    role: 'Administrador técnico',
    title: 'Administrador técnico',
    accentClass: 'text-violet-700 dark:text-violet-400',
    description:
      'Soporte operativo, configuración visual del portal, plantillas, auditoría y gestión de cuentas sin participación ni voto en decisiones plenarias o elecciones internas.',
    permissions: [
      'Edición del portal público, temas festivos, galería y plantillas de oficios',
      'Consulta y exportación de auditoría y gestión operativa de cuentas',
      'Restricción estricta: NO tiene derecho a voto ni a decidir mociones o elecciones',
    ],
  },
];

const MATRIX_ROLES: { key: RoleLabel; short: string }[] = [
  { key: 'Presidente', short: 'Pres.' },
  { key: 'Vicepresidente', short: 'Vice.' },
  { key: 'Secretario', short: 'Sec.' },
  { key: 'Consejero Departamental', short: 'Cons. Dept.' },
  { key: 'Consejero', short: 'Cons.' },
  { key: 'Administrador técnico', short: 'Admin. Téc.' },
];

export function RoleGuideModule({
  roleLabel,
  onNavigateModule,
  rolePermissionOverrides: overridesProp,
}: {
  roleLabel: RoleLabel;
  onNavigateModule?: (mod: PrivateModule) => void;
  rolePermissionOverrides?: Record<string, PermissionKey[]>;
}) {
  const {
    coordinatorCommissionIds,
    grantedPermissions,
    rolePermissionOverrides: overridesCtx,
    can,
    openRequestPermission,
  } = usePermissions();

  const overrides = overridesProp || overridesCtx;

  const [moduleFilter, setModuleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [myViewMode, setMyViewMode] = useState<'activos' | 'solicitables'>('activos');

  const modules = useMemo(() => {
    const map = new Map<string, string>();
    PERMISSIONS_CATALOG.forEach((p) => {
      if (!map.has(p.moduleLabel)) map.set(p.moduleLabel, p.moduleLabel);
    });
    return Array.from(map.values());
  }, []);

  const activeGrantsMap = useMemo(() => {
    const map = new Map<PermissionKey, (typeof grantedPermissions)[number]>();
    grantedPermissions.forEach((g) => {
      if (isGrantActive(g)) map.set(g.permissionKey, g);
    });
    return map;
  }, [grantedPermissions]);

  const rolePermSets = useMemo(() => {
    const map: Record<RoleLabel, Set<PermissionKey>> = {
      Presidente: new Set(getBasePermissionsForRole('Presidente', overrides)),
      Vicepresidente: new Set(getBasePermissionsForRole('Vicepresidente', overrides)),
      Secretario: new Set(getBasePermissionsForRole('Secretario', overrides)),
      'Consejero Departamental': new Set(getBasePermissionsForRole('Consejero Departamental', overrides)),
      Consejero: new Set(getBasePermissionsForRole('Consejero', overrides)),
      'Administrador técnico': new Set(getBasePermissionsForRole('Administrador técnico', overrides)),
    };
    return map;
  }, [overrides]);

  const myCapabilities = useMemo(() => {
    return PERMISSIONS_CATALOG.map((item) => {
      const enabled = can(item.key);
      const grant = activeGrantsMap.get(item.key);
      const isCoordScoped =
        coordinatorCommissionIds.length > 0 && COORDINATOR_SCOPED_PERMISSIONS.includes(item.key);
      return { item, enabled, grant, isCoordScoped };
    });
  }, [can, activeGrantsMap, coordinatorCommissionIds]);

  const activeMyCount = useMemo(
    () => myCapabilities.filter((c) => c.enabled).length,
    [myCapabilities]
  );

  const requestableAvailable = useMemo(
    () => myCapabilities.filter((c) => !c.enabled && c.item.requestable),
    [myCapabilities]
  );

  const visibleMyList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list =
      myViewMode === 'activos'
        ? myCapabilities.filter((c) => c.enabled)
        : requestableAvailable;
    return list.filter(
      (c) =>
        (moduleFilter === 'all' || c.item.moduleLabel === moduleFilter) &&
        (!q ||
          c.item.label.toLowerCase().includes(q) ||
          c.item.description.toLowerCase().includes(q) ||
          c.item.moduleLabel.toLowerCase().includes(q) ||
          c.item.key.toLowerCase().includes(q))
    );
  }, [myCapabilities, requestableAvailable, myViewMode, moduleFilter, search]);

  const legacyContextMap = useMemo(() => {
    const map = new Map<PermissionKey, string>();
    AUDIT_COMPARISON_MATRIX.forEach((row) => map.set(row.permissionKey, row.currentState));
    return map;
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PERMISSIONS_CATALOG.filter(
      (item) =>
        (moduleFilter === 'all' || item.moduleLabel === moduleFilter) &&
        (!q ||
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.moduleLabel.toLowerCase().includes(q) ||
          item.key.toLowerCase().includes(q))
    );
  }, [moduleFilter, search]);

  const hasLiveOverrides = Boolean(overrides && Object.keys(overrides).length > 0);

  return (
    <div className="space-y-6">
      {/* Encabezado y tarjetas de roles */}
      <div className="cmj-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Guía Institucional de Roles y Permisos · CMJ Flandes
              </h2>
              <p className="text-xs text-slate-500">
                Marco legal: Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Matriz sincronizada en tiempo real.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openRequestPermission()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="h-4 w-4" />
            Solicitar permiso especial
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 text-xs">
          {ROLE_CARDS.map((card) => {
            const isCurrent =
              card.role === roleLabel ||
              (card.role === 'Coordinador' && coordinatorCommissionIds.length > 0);
            return (
              <div
                key={card.role}
                className={`rounded-2xl border p-5 space-y-3 transition-colors ${
                  isCurrent
                    ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className={`font-bold text-sm flex items-center gap-1.5 ${card.accentClass}`}>
                    {card.role === 'Coordinador' && <FolderKanban className="h-4 w-4 shrink-0" />}
                    {card.title}
                  </h3>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                      <CheckCircle2 className="h-3 w-3" /> Tu cargo
                    </span>
                  )}
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {card.description}
                </p>
                <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {card.permissions.map((perm) => (
                    <li key={perm} className="flex items-start gap-1.5">
                      <span className="text-emerald-600 dark:text-emerald-400">•</span>
                      <span>{perm}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Qué puedo hacer yo (panel dinámico en vivo) */}
      <div className="cmj-card p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              ¿Qué puedo hacer yo ahora? ({activeMyCount} de {PERMISSIONS_CATALOG.length} permisos activos)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cargo: <strong className="text-slate-800 dark:text-slate-200">{roleLabel}</strong>
              {coordinatorCommissionIds.length > 0 &&
                ` · Coordinador en ${coordinatorCommissionIds.length} comisión(es)`}
              {activeGrantsMap.size > 0 && ` · ${activeGrantsMap.size} permiso(s) especial(es) activo(s)`}
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setMyViewMode('activos')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                myViewMode === 'activos'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              Mis permisos activos ({activeMyCount})
            </button>
            <button
              type="button"
              onClick={() => setMyViewMode('solicitables')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                myViewMode === 'solicitables'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              Disponibles para solicitar ({requestableAvailable.length})
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar acción, módulo o permiso (ej. actas, agenda, galería)..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            aria-label="Filtrar por módulo"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="all">Todos los módulos ({PERMISSIONS_CATALOG.length})</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {visibleMyList.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No se encontraron permisos en esta vista para tu filtro actual.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {visibleMyList.map(({ item, enabled, grant, isCoordScoped }) => (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900 dark:text-white">{item.label}</span>
                    {grant && (
                      <span className="rounded bg-indigo-50 dark:bg-indigo-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                        Especial{grant.expiresAt ? ` hasta ${formatBogotaDateTime(grant.expiresAt)}` : ''}
                      </span>
                    )}
                    {!grant && isCoordScoped && (
                      <span className="rounded bg-teal-50 dark:bg-teal-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                        Por coordinación
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono-num">
                    {item.moduleLabel} · {item.key}
                  </p>
                </div>

                {enabled ? (
                  onNavigateModule ? (
                    <button
                      type="button"
                      onClick={() => onNavigateModule(item.module)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer shrink-0"
                    >
                      Ir <ArrowRight className="h-3 w-3" />
                    </button>
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      openRequestPermission({
                        permissionKey: item.key,
                        targetModule: item.module,
                      })
                    }
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                  >
                    Solicitar
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Flujo de aprobación secuencial */}
      <div className="cmj-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Flujo Secuencial Obligatorio de Permisos Especiales (3 Pasos)
          </h3>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Cualquier permiso adicional fuera de tu cargo base debe solicitarse con justificación obligatoria (mínimo 100 caracteres reales). Se aprueba estrictamente en orden, bloqueando la auto-aprobación:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: 'Paso 1 de 3',
              role: 'Presidente',
              detail:
                'Evalúa pertinencia institucional, riesgo y alcance. Si rechaza o supera 48h, alerta a la Mesa Directiva.',
            },
            {
              step: 'Paso 2 de 3',
              role: 'Vicepresidente',
              detail:
                'Verifica coordinación operativa y cobertura entre comisiones una vez Presidencia haya aprobado.',
            },
            {
              step: 'Paso 3 de 3',
              role: 'Secretario',
              detail:
                'Valida trazabilidad legal y otorga la firma final que activa automáticamente el permiso en servidor y cliente.',
            },
          ].map((item, idx) => (
            <div
              key={item.step}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <span>{item.step}</span>
                {idx < 2 && <ArrowRight className="h-3.5 w-3.5 hidden md:inline text-slate-400" />}
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">{item.role}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Matriz completa dinámica reflejando overrides en vivo */}
      <div className="cmj-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Matriz Completa de Permisos ({filteredCatalog.length} acciones)
            </h3>
            <p className="text-xs text-slate-500">
              Refleja los permisos base de cada cargo más cualquier ajuste configurado por Presidencia en Permisos y Solicitudes.
            </p>
          </div>
          {hasLiveOverrides && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              Incluye ajustes vigentes de Mesa
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-2 font-semibold">Módulo</th>
                <th className="py-2.5 px-2 font-semibold">Permiso y detalle</th>
                {MATRIX_ROLES.map((r) => (
                  <th key={r.key} className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    {r.short}
                  </th>
                ))}
                <th className="py-2.5 px-2 font-semibold text-center">Coord. Com.</th>
                <th className="py-2.5 px-2 font-semibold text-center">Solicitable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredCatalog.map((row) => {
                const isCoord = COORDINATOR_SCOPED_PERMISSIONS.includes(row.key);
                const legacyNote = legacyContextMap.get(row.key);
                return (
                  <tr
                    key={row.key}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-2.5 px-2 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.moduleLabel}
                    </td>
                    <td className="py-2.5 px-2 text-slate-700 dark:text-slate-200 max-w-[300px]">
                      <div className="font-semibold">{row.label}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {legacyNote ? `${row.description} (${legacyNote})` : row.description}
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-400">{row.key}</div>
                    </td>
                    {MATRIX_ROLES.map((r) => {
                      const hasPerm = rolePermSets[r.key].has(row.key);
                      const isOverridden =
                        Boolean(overrides?.[r.key]) &&
                        hasPerm !== BASE_ROLE_PERMISSIONS[r.key].includes(row.key);
                      if (r.key === 'Administrador técnico' && row.key === 'votaciones.votar') {
                        return (
                          <td
                            key={r.key}
                            className="py-2.5 px-2 text-center font-semibold text-rose-700 dark:text-rose-400"
                          >
                            <span className="inline-flex items-center gap-0.5">
                              <Lock className="h-3 w-3" /> Sin voto
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td
                          key={r.key}
                          className={`py-2.5 px-2 text-center ${
                            hasPerm
                              ? 'font-bold text-emerald-700 dark:text-emerald-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {hasPerm ? (isOverridden ? 'Sí*' : 'Sí') : isOverridden ? 'No*' : 'No'}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-2 text-center font-semibold text-teal-700 dark:text-teal-300">
                      {isCoord ? 'Su comisión' : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {row.requestable ? (
                        <span className="rounded bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Sí
                        </span>
                      ) : (
                        <span className="text-slate-400">No</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export default RoleGuideModule;
