import { useMemo } from 'react';
import { apiRequest, triggerPortalRefresh } from '../lib/apiClient';
import type {
  Commission,
  CommissionTask,
  Commitment,
  PortalActa,
  PortalDocument,
  PublicCouncilor,
  WorkPlanItem,
} from '../types/cmj';

export interface CommissionWorkspaceSummary {
  commission: Commission;
  members: PublicCouncilor[];
  tasks: CommissionTask[];
  openTasksCount: number;
  doneTasksCount: number;
  compliancePct: number;
  commitmentsCount: number;
  actasCount: number;
  documentsCount: number;
  workPlansCount: number;
}

export function useCommissions(params: {
  commissions: Commission[];
  commissionTasks: CommissionTask[];
  publicCouncilors: PublicCouncilor[];
  commitments?: Commitment[];
  actas?: PortalActa[];
  documents?: PortalDocument[];
  workPlans?: WorkPlanItem[];
}) {
  const {
    commissions,
    commissionTasks,
    publicCouncilors,
    commitments = [],
    actas = [],
    documents = [],
    workPlans = [],
  } = params;

  const sortedCommissions = useMemo(
    () => [...commissions].sort((a, b) => a.number - b.number),
    [commissions]
  );

  const summaryById = useMemo(() => {
    const map = new Map<string, CommissionWorkspaceSummary>();
    for (const c of sortedCommissions) {
      const members = publicCouncilors.filter((u) => u.active && u.commissionId === c.id);
      const tasks = commissionTasks.filter((t) => t.commissionId === c.id);
      const doneTasksCount = tasks.filter((t) => t.status === 'hecha').length;
      const openTasksCount = tasks.length - doneTasksCount;
      const compliancePct = tasks.length > 0 ? Math.round((doneTasksCount / tasks.length) * 100) : 100;
      map.set(c.id, {
        commission: c,
        members,
        tasks,
        openTasksCount,
        doneTasksCount,
        compliancePct,
        commitmentsCount: commitments.filter((cm) => cm.commissionId === c.id).length,
        actasCount: actas.filter((a) => a.commissionId === c.id).length,
        documentsCount: documents.filter((d) => d.commissionId === c.id && d.status !== 'papelera').length,
        workPlansCount: workPlans.filter((w) => w.commissionId === c.id).length,
      });
    }
    return map;
  }, [sortedCommissions, publicCouncilors, commissionTasks, commitments, actas, documents, workPlans]);

  const updateCommission = async (id: string, payload: Partial<Commission>) => {
    await apiRequest(`/api/commissions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    });
    triggerPortalRefresh();
  };

  return {
    sortedCommissions,
    summaryById,
    updateCommission,
  };
}
