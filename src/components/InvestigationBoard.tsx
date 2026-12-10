import { ArrowLeft } from 'lucide-react';
import { Agent4VerificationPanel } from './investigation/Agent4VerificationPanel.tsx';
import { EvidenceComparisonPanel } from './investigation/EvidenceComparisonPanel.tsx';
import { SoloCaseDossierView } from './investigation/SoloCaseDossierView.tsx';
import type {
  ForensicMatch,
  InvestigationCase,
  OwnershipVerification,
} from '../types.ts';

interface InvestigationBoardProps {
  match: ForensicMatch | null;
  soloCase: InvestigationCase | null;
  allCases: InvestigationCase[];
  verifications: OwnershipVerification[];
  currentUserId: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

export function InvestigationBoard({
  match,
  soloCase,
  allCases,
  verifications,
  currentUserId,
  onBack,
  onRefresh,
}: InvestigationBoardProps) {
  if (!match && soloCase) {
    return <SoloCaseDossierView soloCase={soloCase} onBack={onBack} />;
  }

  const lostCase = match ? allCases.find((c) => c.id === match.lostCaseId) : undefined;
  const foundCase = match ? allCases.find((c) => c.id === match.foundCaseId) : undefined;

  if (!match || !lostCase || !foundCase) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] mb-6 cursor-pointer"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Recovery Bureau
        </button>
        <div className="bg-white border border-[#D5D1C6] p-8">
          <p className="text-sm text-[#66665D]">This investigation match record could not be loaded.</p>
        </div>
      </div>
    );
  }

  const activeVerification = verifications.find((v) => v.matchId === match.id);

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] cursor-pointer"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Recovery Bureau
        </button>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="text-[#66665D]">
            {lostCase.caseNumber} ↔ {foundCase.caseNumber}
          </span>
          <span className="archival-stamp text-[10px] text-[#C4512D]">{match.status.toUpperCase()}</span>
        </div>
      </div>

      <EvidenceComparisonPanel match={match} lostCase={lostCase} foundCase={foundCase} />

      <Agent4VerificationPanel
        match={match}
        lostCase={lostCase}
        foundCase={foundCase}
        activeVerification={activeVerification}
        currentUserId={currentUserId}
        onRefresh={onRefresh}
      />
    </div>
  );
}
