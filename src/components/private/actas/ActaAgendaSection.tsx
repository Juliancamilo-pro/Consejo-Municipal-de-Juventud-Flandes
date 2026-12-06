import React from 'react';
import type {
  ActaStructuredData,
  CouncilVote,
  PublicCouncilor,
} from '../../../types/cmj';
import { OrdenDelDiaEditor } from '../../actas/OrdenDelDia';

export function ActaAgendaSection(props: {
  locked: boolean;
  editAgenda: string;
  onAgendaChange: (text: string) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  activeCouncilors: PublicCouncilor[];
  votes: CouncilVote[];
}) {
  return <OrdenDelDiaEditor {...props} />;
}
