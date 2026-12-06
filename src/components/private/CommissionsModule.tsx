import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useCommissions } from '../../hooks/useCommissions';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { computeCommissionAttendanceRate } from '../../lib/attendanceUtils';
import { deleteStorageFile } from '../../lib/storageUtils';
import type {
  AccessTier,
  AttendanceRecord,
  Commission,
  CommissionGoal,
  CommissionTask,
  Commitment,
  CouncilSession,
  DocumentsFilterPrefill,
  GalleryItem,
  LetterComposerPrefill,
  PortalActa,
  PortalDocument,
  PrivateModule,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  TaskStatus,
  WorkPlanItem,
} from '../../types/cmj';
import { MediaPreviewModal, type PreviewMediaPayload } from '../MediaPreviewModal';
import { MediaUploader, type UploadedFileInfo } from '../MediaUploader';
import { ExportMenu } from '../export/ExportMenu';
import { useToast } from '../ToastProvider';
import { ConfirmDialog } from '../ui/DataTableUI';
import type { AgendaPrefill } from './AgendaCalendarModule';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { recordAudit } from './auditHelper';
import { CommissionOverviewCard } from './commissions/CommissionOverviewCard';
import { CommissionTasksPanel } from './commissions/CommissionTasksPanel';
import { CommissionWorkspaceSidebar } from './commissions/CommissionWorkspaceSidebar';

export function CommissionsModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  myCommissionId,
  commissions,
  commissionTasks,
  publicCouncilors,
  documents,
  galleryItems,
  sessions = [],
  attendanceRecords = [],
  actas = [],
  commitments = [],
  workPlans = [],
  roleTerms = [],
  preselectedCommissionId = null,
  onClearPreselectedCommission,
  onOpenDocuments,
  onEmitLetter,
  onOpenChatRoom,
  onScheduleAgenda,
  onNavigateModule,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  myCommissionId: string;
  commissions: Commission[];
  commissionTasks: CommissionTask[];
  publicCouncilors: PublicCouncilor[];
  documents: PortalDocument[];
  galleryItems: GalleryItem[];
  sessions?: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  actas?: PortalActa[];
  commitments?: Commitment[];
  workPlans?: WorkPlanItem[];
  roleTerms?: RoleTerm[];
  preselectedCommissionId?: string | null;
  onClearPreselectedCommission?: () => void;
  onOpenDocuments?: (prefill: DocumentsFilterPrefill) => void;
  onEmitLetter?: (prefill: LetterComposerPrefill) => void;
  onOpenChatRoom?: (roomId: string) => void;
  onScheduleAgenda?: (prefill: AgendaPrefill) => void;
  onNavigateModule?: (mod: PrivateModule) => void;
}) {
  const { showToast } = useToast();
  const { can, isCoordinatorOf } = usePermissions();
  const { sortedCommissions } = useCommissions({
    commissions,
    commissionTasks,
    publicCouncilors,
    commitments,
    actas,
    documents,
    workPlans,
  });

  const [selectedId, setSelectedId] = useState(
    preselectedCommissionId || myCommissionId || sortedCommissions[0]?.id || 'comision-1'
  );

  useEffect(() => {
    if (preselectedCommissionId) {
      setSelectedId(preselectedCommissionId);
      onClearPreselectedCommission?.();
    }
  }, [preselectedCommissionId, onClearPreselectedCommission]);

  const currentComm =
    sortedCommissions.find((c) => c.id === selectedId) || sortedCommissions[0];

  const [memberCandidateUid, setMemberCandidateUid] = useState('');
  const [updatingMember, setUpdatingMember] = useState(false);

  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editObjective, setEditObjective] = useState('');
  const [editWorkPlan, setEditWorkPlan] = useState('');
  const [editGoals, setEditGoals] = useState<CommissionGoal[]>([]);
  const [editCoordUid, setEditCoordUid] = useState('');
  const [editAccentColor, setEditAccentColor] = useState('#2563EB');
  const [editIconName, setEditIconName] = useState('BookOpen');
  const [editingComm, setEditingComm] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssigned, setTaskAssigned] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [addingTask, setAddingTask] = useState(false);

  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | TaskStatus>('all');
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageSize, setTaskPageSize] = useState(8);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskAssigned, setEditTaskAssigned] = useState('');
  const [editTaskDue, setEditTaskDue] = useState('');
  const [editTaskStatus, setEditTaskStatus] = useState<TaskStatus>('pendiente');

  const [deleteTaskTarget, setDeleteTaskTarget] = useState<CommissionTask | null>(null);
  const [deleteGalleryTarget, setDeleteGalleryTarget] = useState<GalleryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [evidTitle, setEvidTitle] = useState('');
  const [evidAltText, setEvidAltText] = useState('');
  const [preview, setPreview] = useState<PreviewMediaPayload | null>(null);

  if (!currentComm) return null;

  const isGlobalCommAdmin = can('comision.editar_todas');
  const canAssignCoord = can('comision.coordinador_asignar');
  const isCoord = isCoordinatorOf(currentComm.id) || currentComm.coordinatorUid === uid;
  const canEditThisComm =
    isGlobalCommAdmin ||
    can('comision.editar_propia', currentComm.id) ||
    (Boolean(myCommissionId) && myCommissionId === currentComm.id);
  const canManageMembers =
    isGlobalCommAdmin || can('comision.miembros_gestionar', currentComm.id);
  const canManageTasks =
    isGlobalCommAdmin || can('comision.tareas_gestionar', currentComm.id);
  const canExportComm =
    can('comision.reportes_exportar', currentComm.id) || isGlobalCommAdmin;
  const canUploadCommGallery = can('galeria.gestionar', currentComm.id);
  const canScheduleCommAgenda = can('agenda.gestionar', currentComm.id);
  const canUseChat = can('chat.usar');

  const members = publicCouncilors.filter(
    (c) => c.active && c.commissionId === currentComm.id
  );
  const availableMemberCandidates = publicCouncilors.filter(
    (c) => c.active && c.commissionId !== currentComm.id
  );
  const allTasks = commissionTasks.filter((t) => t.commissionId === currentComm.id);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return allTasks
      .filter((t) => taskStatusFilter === 'all' || t.status === taskStatusFilter)
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          (t.assignedName || '').toLowerCase().includes(q)
      );
  }, [allTasks, taskSearch, taskStatusFilter]);

  const totalTaskPages = Math.max(1, Math.ceil(filteredTasks.length / taskPageSize));
  const safeTaskPage = Math.min(taskPage, totalTaskPages);
  const pagedTasks = filteredTasks.slice(
    (safeTaskPage - 1) * taskPageSize,
    safeTaskPage * taskPageSize
  );

  const commDocs = documents.filter((d) => d.commissionId === currentComm.id);
  const commGallery = galleryItems.filter((g) => g.commissionId === currentComm.id);
  const commCommitments = commitments.filter((c) => c.commissionId === currentComm.id);
  const commWorkPlans = workPlans.filter((w) => w.commissionId === currentComm.id);

  const commSessionIds = new Set(
    sessions.filter((s) => s.commissionId === currentComm.id).map((s) => s.id)
  );
  const commActas = actas.filter(
    (a) =>
      a.commissionId === currentComm.id ||
      (a.sessionId ? commSessionIds.has(a.sessionId) : false)
  );
  const commAttendance = useMemo(
    () =>
      computeCommissionAttendanceRate(
        currentComm.id,
        sessions,
        publicCouncilors,
        attendanceRecords
      ),
    [currentComm.id, sessions, publicCouncilors, attendanceRecords]
  );

  const tasksDoneCount = allTasks.filter((t) => t.status === 'hecha').length;
  const progressPct = allTasks.length
    ? Math.round(
        allTasks.reduce(
          (acc, t) => acc + (t.status === 'hecha' ? 100 : t.status === 'en_curso' ? 50 : 0),
          0
        ) / allTasks.length
      )
    : 0;

  const buildCommissionExportOptions = () => {
    const taskColumns = [
      { key: 'titulo', header: 'Tarea / Entregable', type: 'text' as const, minWidth: 28, maxWidth: 48, wrap: true },
      { key: 'responsable', header: 'Responsable', type: 'text' as const, minWidth: 18, maxWidth: 28 },
      { key: 'estado', header: 'Estado', type: 'text' as const, minWidth: 14, maxWidth: 18, align: 'center' as const },
      { key: 'limite', header: 'Fecha Límite', type: 'date' as const, minWidth: 14, maxWidth: 16 },
    ];
    const taskRows = allTasks.map((t) => ({
      titulo: t.title,
      responsable: t.assignedName || 'Sin asignar',
      estado: t.status === 'hecha' ? 'Hecha' : t.status === 'en_curso' ? 'En curso' : 'Pendiente',
      limite: t.dueDate || '',
    }));
    const kpis = [
      { label: 'Total tareas', value: allTasks.length },
      { label: 'Hechas', value: tasksDoneCount },
      { label: 'En curso', value: allTasks.filter((t) => t.status === 'en_curso').length },
      { label: 'Avance %', value: `${progressPct}%` },
    ];

    return {
      fileType: 'Comisiones-Tareas',
      fileDetail: currentComm.name.slice(0, 22),
      reportTitle: `Plan y Tareas de ${currentComm.name}`,
      subtitle: `Coordinación: ${currentComm.coordinatorName || 'Por asignar'}`,
      moduleName: 'Comisiones',
      generatedBy: actorName,
      includeSummarySheet: true,
      signatures: {
        scope: 'commission' as const,
        commissionId: currentComm.id,
        roleTerms,
        publicCouncilors,
        commissions,
      },
      kpis,
      columns: taskColumns,
      rows: taskRows,
      sections: currentComm.workPlanSummary
        ? [{ heading: 'Plan de Trabajo de la Comisión', body: currentComm.workPlanSummary }]
        : undefined,
      sheets: [
        {
          name: `Tareas Com. ${currentComm.number}`,
          title: `Tareas de ${currentComm.name}`,
          signatures: {
            scope: 'commission' as const,
            commissionId: currentComm.id,
            roleTerms,
            publicCouncilors,
            commissions,
          },
          kpis,
          columns: taskColumns,
          rows: taskRows,
        },
        {
          name: 'Todas las Comisiones',
          title: 'Consolidado General de las Comisiones CMJ',
          signatures: {
            scope: 'cmj' as const,
            roleTerms,
            publicCouncilors,
            commissions,
          },
          columns: [
            { key: 'numero', header: 'N.º', type: 'integer' as const, minWidth: 8, maxWidth: 10 },
            { key: 'nombre', header: 'Comisión', type: 'text' as const, minWidth: 24, maxWidth: 36 },
            { key: 'coordinador', header: 'Coordinador(a)', type: 'text' as const, minWidth: 20, maxWidth: 30 },
            { key: 'integrantes', header: 'Integrantes', type: 'integer' as const, minWidth: 13, maxWidth: 16 },
            { key: 'tareasTotal', header: 'Tareas', type: 'integer' as const, minWidth: 11, maxWidth: 14 },
            { key: 'avance', header: 'Avance %', type: 'percent' as const, minWidth: 12, maxWidth: 16 },
          ],
          rows: sortedCommissions.map((c) => {
            const cTasks = commissionTasks.filter((t) => t.commissionId === c.id);
            const cPct = cTasks.length
              ? cTasks.reduce(
                  (acc, t) => acc + (t.status === 'hecha' ? 1 : t.status === 'en_curso' ? 0.5 : 0),
                  0
                ) / cTasks.length
              : 0;
            return {
              numero: c.number,
              nombre: c.name,
              coordinador: c.coordinatorName || 'Por asignar',
              integrantes: publicCouncilors.filter((m) => m.active && m.commissionId === c.id).length,
              tareasTotal: cTasks.length,
              avance: cPct,
            };
          }),
        },
      ],
    };
  };

  const openEditComm = () => {
    setEditName(currentComm.name);
    setEditDesc(currentComm.description);
    setEditObjective(currentComm.objective || '');
    setEditWorkPlan(currentComm.workPlanSummary || '');
    setEditGoals(
      Array.isArray(currentComm.goals)
        ? currentComm.goals.map((g) => ({ ...g }))
        : []
    );
    setEditCoordUid(currentComm.coordinatorUid || '');
    setEditAccentColor(currentComm.accentColor || '#2563EB');
    setEditIconName(currentComm.iconName || 'BookOpen');
    setEditingComm(true);
  };

  const handleSaveComm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const coord = publicCouncilors.find((c) => c.uid === editCoordUid && c.active);
      const cleanGoals = editGoals
        .map((g) => ({
          id: g.id,
          title: g.title.trim(),
          progress: Math.max(0, Math.min(100, Math.round(Number(g.progress) || 0))),
          status: g.status,
          dueDate: g.dueDate?.trim() || undefined,
        }))
        .filter((g) => g.title.length > 0);
      const payload: Record<string, unknown> = {
        description: editDesc.trim(),
        objective: editObjective.trim(),
        workPlanSummary: editWorkPlan.trim(),
        goals: cleanGoals,
      };
      if (isGlobalCommAdmin) {
        payload.name = editName.trim() || currentComm.name;
        payload.accentColor = editAccentColor;
        payload.iconName = editIconName;
      }
      if (canAssignCoord) {
        if (coord) {
          payload.coordinatorUid = coord.uid;
          payload.coordinatorName = coord.fullName;
        } else {
          payload.coordinatorUid = '';
          payload.coordinatorName = 'Por asignar';
        }
      }
      await apiRequest(`/api/commissions/${encodeURIComponent(currentComm.id)}`, {
        method: 'PATCH',
        body: payload,
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Actualizó información de comisión',
        module: 'Comisiones',
        targetTitle: currentComm.name,
      });
      setEditingComm(false);
      showToast('Comisión actualizada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar la comisión',
        'error'
      );
    }
  };

  const handleMemberChange = async (action: 'add' | 'remove', targetUid: string) => {
    if (!targetUid) return;
    setUpdatingMember(true);
    try {
      await apiRequest(`/api/commissions/${encodeURIComponent(currentComm.id)}/members`, {
        method: 'PATCH',
        body: { action, targetUid },
      });
      setMemberCandidateUid('');
      showToast(
        action === 'add' ? 'Integrante vinculado a la comisión' : 'Integrante retirado de la comisión',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar la membresía',
        'error'
      );
    } finally {
      setUpdatingMember(false);
    }
  };

  const handleCoverUploaded = async (files: UploadedFileInfo[]) => {
    const first = files[0];
    if (!first) return;
    try {
      if (currentComm.storagePath) {
        await deleteStorageFile(currentComm.storagePath, currentComm.coverUrl);
      }
      await apiRequest(`/api/commissions/${encodeURIComponent(currentComm.id)}`, {
        method: 'PATCH',
        body: {
          coverUrl: first.url,
          storagePath: first.storagePath || '',
        },
      });
      showToast('Portada de comisión actualizada', 'success');
    } catch {
      showToast('Error al guardar la portada', 'error');
    }
  };

  const handleRemoveCover = async () => {
    try {
      if (currentComm.storagePath) {
        await deleteStorageFile(currentComm.storagePath, currentComm.coverUrl);
      }
      await apiRequest(`/api/commissions/${encodeURIComponent(currentComm.id)}`, {
        method: 'PATCH',
        body: {
          coverUrl: '',
          storagePath: '',
        },
      });
      showToast('Portada eliminada', 'info');
    } catch {
      showToast('No se pudo quitar la portada', 'error');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setAddingTask(true);
    try {
      await apiRequest('/api/commission-tasks', {
        method: 'POST',
        body: {
          commissionId: currentComm.id,
          title: taskTitle.trim(),
          status: 'pendiente' as TaskStatus,
          assignedName: taskAssigned.trim() || actorName,
          dueDate: taskDue,
        },
      });
      setTaskTitle('');
      setTaskAssigned('');
      setTaskDue('');
      showToast('Tarea agregada a la comisión', 'success');
    } catch {
      showToast('No se pudo crear la tarea', 'error');
    } finally {
      setAddingTask(false);
    }
  };

  const cycleTaskStatus = async (task: CommissionTask) => {
    const next: TaskStatus =
      task.status === 'pendiente'
        ? 'en_curso'
        : task.status === 'en_curso'
        ? 'hecha'
        : 'pendiente';
    try {
      await apiRequest(`/api/commission-tasks/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        body: { status: next },
      });
    } catch {
      showToast('Error al actualizar tarea', 'error');
    }
  };

  const startEditTask = (task: CommissionTask) => {
    setEditingTaskId(task.id);
    setEditTaskTitle(task.title);
    setEditTaskAssigned(task.assignedName || '');
    setEditTaskDue(task.dueDate || '');
    setEditTaskStatus(task.status);
  };

  const handleSaveEditTask = async (task: CommissionTask) => {
    if (!editTaskTitle.trim()) return;
    try {
      await apiRequest(`/api/commission-tasks/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        body: {
          title: editTaskTitle.trim(),
          assignedName: editTaskAssigned.trim(),
          dueDate: editTaskDue,
          status: editTaskStatus,
        },
      });
      setEditingTaskId(null);
      showToast('Tarea actualizada', 'success');
    } catch {
      showToast('No se pudo actualizar la tarea', 'error');
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/commission-tasks/${encodeURIComponent(deleteTaskTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTaskTarget(null);
      showToast('Tarea eliminada', 'info');
    } catch {
      showToast('No tienes permisos para eliminar esta tarea', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleEvidenceUploaded = async (files: UploadedFileInfo[]) => {
    try {
      for (const file of files) {
        const cleanBase = evidTitle.trim() || file.fileName.replace(/\.[^.]+$/, '') || 'Evidencia';
        const resolvedAlt =
          evidAltText.trim().length >= 3
            ? evidAltText.trim()
            : `${cleanBase} — Evidencia de ${currentComm.name}`;
        await apiRequest('/api/gallery', {
          method: 'POST',
          body: {
            title: cleanBase,
            description: `Evidencia de ${currentComm.name}`,
            altText: resolvedAlt,
            mediaType: file.category === 'video' ? 'video' : 'image',
            videoSource: file.videoSource || 'upload',
            url: file.url,
            thumbnailUrl: file.thumbnailUrl || '',
            storagePath: file.storagePath || '',
            thumbnailStoragePath: file.thumbnailStoragePath || '',
            commissionId: currentComm.id,
            status: 'publicado',
          },
        });
      }
      setEvidTitle('');
      setEvidAltText('');
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Subió evidencia multimedia de comisión',
        module: 'Comisiones',
        targetTitle: currentComm.name,
      });
      showToast('Evidencia guardada en la galería', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo registrar la evidencia en el servidor',
        'error'
      );
    }
  };

  const handleConfirmDeleteGalleryItem = async () => {
    if (!deleteGalleryTarget) return;
    setDeleting(true);
    try {
      await deleteStorageFile(deleteGalleryTarget.storagePath, deleteGalleryTarget.url);
      if (deleteGalleryTarget.thumbnailStoragePath) {
        await deleteStorageFile(
          deleteGalleryTarget.thumbnailStoragePath,
          deleteGalleryTarget.thumbnailUrl
        );
      }
      await apiRequest(`/api/gallery/${encodeURIComponent(deleteGalleryTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteGalleryTarget(null);
      showToast('Evidencia eliminada del portal y archivo', 'info');
    } catch {
      showToast('No se pudo eliminar la evidencia', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {sortedCommissions.map((comm) => (
            <button
              key={comm.id}
              type="button"
              onClick={() => {
                setSelectedId(comm.id);
                setEditingComm(false);
                setTaskPage(1);
              }}
              className={`min-h-[40px] rounded-2xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                currentComm.id === comm.id
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
              }`}
            >
              {comm.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onEmitLetter && (
            <button
              type="button"
              onClick={() =>
                onEmitLetter({
                  templateCategory: 'Oficio',
                  subject: `Gestión de ${currentComm.name}`,
                  commissionId: currentComm.id,
                  linkedEntityType: 'comision',
                  linkedEntityId: currentComm.id,
                  variables: {
                    asunto: `Gestión de ${currentComm.name}`,
                    contenido: `Desde la ${currentComm.name} del Consejo Municipal de Juventudes de Flandes, nos dirigimos respetuosamente para articular acciones frente a ${currentComm.description}.`,
                  },
                })
              }
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
            >
              Oficio de comisión
            </button>
          )}
          {canExportComm && (
            <ExportMenu
              compact
              formats={['xlsx', 'pdf', 'csv', 'docx']}
              getOptions={buildCommissionExportOptions}
            />
          )}
        </div>
      </div>

      <CommissionOverviewCard
        commission={currentComm}
        membersCount={members.length}
        isCoord={isCoord}
        canEditThisComm={canEditThisComm}
        isGlobalCommAdmin={isGlobalCommAdmin}
        canAssignCoord={canAssignCoord}
        canScheduleMeeting={canScheduleCommAgenda && Boolean(onScheduleAgenda)}
        canUseChat={canUseChat && Boolean(onOpenChatRoom)}
        progressPct={progressPct}
        tasksDone={tasksDoneCount}
        tasksTotal={allTasks.length}
        attendancePct={commAttendance.pct}
        attendanceRecorded={commAttendance.recordedEntries}
        attendanceAttended={commAttendance.attendedEntries}
        attendanceMembers={commAttendance.memberCount}
        publicCouncilors={publicCouncilors}
        editingComm={editingComm}
        editName={editName}
        editDesc={editDesc}
        editObjective={editObjective}
        editWorkPlan={editWorkPlan}
        editGoals={editGoals}
        editCoordUid={editCoordUid}
        editAccentColor={editAccentColor}
        editIconName={editIconName}
        onSetEditName={setEditName}
        onSetEditDesc={setEditDesc}
        onSetEditObjective={setEditObjective}
        onSetEditWorkPlan={setEditWorkPlan}
        onSetEditGoals={setEditGoals}
        onSetEditCoordUid={setEditCoordUid}
        onSetEditAccentColor={setEditAccentColor}
        onSetEditIconName={setEditIconName}
        onOpenEdit={openEditComm}
        onCancelEdit={() => setEditingComm(false)}
        onSaveEdit={handleSaveComm}
        onCoverUploaded={handleCoverUploaded}
        onRemoveCover={handleRemoveCover}
        onOpenChat={onOpenChatRoom ? () => onOpenChatRoom(`chat_comm_${currentComm.id}`) : undefined}
        onScheduleMeeting={
          onScheduleAgenda
            ? () =>
                onScheduleAgenda({
                  title: `Reunión ${currentComm.name}`,
                  eventType: 'comision',
                  commissionId: currentComm.id,
                  openModal: true,
                })
            : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <CommissionTasksPanel
          uid={uid}
          commission={currentComm}
          myCommissionId={myCommissionId}
          canManageTasks={canManageTasks}
          taskTitle={taskTitle}
          taskAssigned={taskAssigned}
          taskDue={taskDue}
          addingTask={addingTask}
          taskSearch={taskSearch}
          taskStatusFilter={taskStatusFilter}
          filteredTasksCount={filteredTasks.length}
          pagedTasks={pagedTasks}
          taskPage={safeTaskPage}
          taskPageSize={taskPageSize}
          editingTaskId={editingTaskId}
          editTaskTitle={editTaskTitle}
          editTaskAssigned={editTaskAssigned}
          editTaskDue={editTaskDue}
          commCommitments={commCommitments}
          commWorkPlans={commWorkPlans}
          onSetTaskTitle={setTaskTitle}
          onSetTaskAssigned={setTaskAssigned}
          onSetTaskDue={setTaskDue}
          onSetTaskSearch={setTaskSearch}
          onSetTaskStatusFilter={setTaskStatusFilter}
          onSetTaskPage={setTaskPage}
          onSetTaskPageSize={setTaskPageSize}
          onSetEditTaskTitle={setEditTaskTitle}
          onSetEditTaskAssigned={setEditTaskAssigned}
          onSetEditTaskDue={setEditTaskDue}
          onCancelEditTask={() => setEditingTaskId(null)}
          onAddTask={handleAddTask}
          onCycleTaskStatus={cycleTaskStatus}
          onStartEditTask={startEditTask}
          onSaveEditTask={handleSaveEditTask}
          onRequestDeleteTask={setDeleteTaskTarget}
          onNavigateModule={onNavigateModule}
        />

        <CommissionWorkspaceSidebar
          commission={currentComm}
          members={members}
          availableMemberCandidates={availableMemberCandidates}
          canManageMembers={canManageMembers}
          memberCandidateUid={memberCandidateUid}
          updatingMember={updatingMember}
          commDocs={commDocs}
          commActas={commActas}
          onSetMemberCandidateUid={setMemberCandidateUid}
          onMemberChange={handleMemberChange}
          onOpenDocuments={onOpenDocuments}
          onPreviewDoc={setPreview}
          onNavigateModule={onNavigateModule}
        />
      </div>

      {/* Evidencias y Galería de la comisión */}
      <div className="cmj-card p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Evidencias y Galería de {currentComm.name}
          </h3>
          <p className="text-xs text-slate-500">
            Sube fotos (optimización automática WebP), videos MP4 o enlaza YouTube/Vimeo con texto alternativo accesible.
          </p>
        </div>

        {canUploadCommGallery ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
              <div>
                <label htmlFor="comm-evid-title" className="cmj-label">
                  Título descriptivo (opcional)
                </label>
                <input
                  id="comm-evid-title"
                  type="text"
                  value={evidTitle}
                  onChange={(e) => setEvidTitle(e.target.value)}
                  placeholder="Ej: Jornada juvenil en Flandes"
                  className="cmj-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="comm-evid-alt" className="cmj-label">
                  Texto alternativo accesible (alt)
                </label>
                <input
                  id="comm-evid-alt"
                  type="text"
                  value={evidAltText}
                  onChange={(e) => setEvidAltText(e.target.value)}
                  placeholder="Descripción breve para lectores de pantalla"
                  className="cmj-input text-xs"
                />
              </div>
            </div>

            <MediaUploader
              storageFolder={`gallery/${currentComm.id}`}
              imagePreset="gallery"
              multiple
              allowExternalVideo
              label="Subir evidencias de la comisión"
              onUploaded={handleEvidenceUploaded}
            />
          </div>
        ) : (
          <PermissionDeniedBanner
            permission="galeria.gestionar"
            commissionId={currentComm.id}
            compact
            customText="Solo Mesa Directiva o Coordinación de esta comisión pueden subir evidencias."
          />
        )}

        {commGallery.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {commGallery.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col"
              >
                <button
                  type="button"
                  onClick={() =>
                    setPreview({
                      title: g.title,
                      subtitle: g.description,
                      url: g.url,
                      thumbnailUrl: g.thumbnailUrl,
                      videoSource: g.videoSource,
                      mediaType: g.mediaType,
                    })
                  }
                  className="aspect-[4/3] bg-slate-900 overflow-hidden cursor-pointer"
                >
                  <img
                    src={g.thumbnailUrl || g.url}
                    alt={g.altText || g.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="p-3 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold truncate">{g.title}</p>
                  {(canUploadCommGallery || g.authorUid === uid) && (
                    <button
                      type="button"
                      onClick={() => setDeleteGalleryTarget(g)}
                      title="Eliminar de galería y Storage"
                      aria-label={`Eliminar evidencia ${g.title}`}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTaskTarget)}
        title="Eliminar tarea de comisión"
        description={
          deleteTaskTarget
            ? `¿Deseas eliminar la tarea "${deleteTaskTarget.title}" de ${currentComm.name}?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDeleteTask}
        onCancel={() => setDeleteTaskTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteGalleryTarget)}
        title="Eliminar evidencia multimedia"
        description={
          deleteGalleryTarget
            ? `¿Seguro deseas eliminar "${deleteGalleryTarget.title}" de la galería institucional?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDeleteGalleryItem}
        onCancel={() => setDeleteGalleryTarget(null)}
      />

      <MediaPreviewModal item={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
