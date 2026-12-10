import { useState } from 'react';
import { Bell, CheckCircle2, FilePlus, FolderSearch, KeyRound, RefreshCw, Route, Search } from 'lucide-react';
import type {
  BureauNotification,
  ForensicMatch,
  InvestigationCase,
  ScanProgressState,
  ScanStage,
  ScanSummary,
  VaultItem,
} from '../types.ts';
import { markNotificationRead } from '../lib/bureauService.ts';
import {
  formatIndianLocationLine,
  formatIstDateTime,
  getIstGreeting,
  matchesIndianPlaceQuery,
} from '../lib/indianGeoTime.ts';

const SCAN_STAGES: ScanStage[] = [
  'Retrieving candidate cases',
  'Comparing available evidence',
  'Calculating compatibility',
  'Saving potential matches',
  'Investigation complete',
];

interface BureauDashboardProps {
  mode: 'bureau' | 'investigations';
  userName: string;
  userId: string;
  userCases: InvestigationCase[];
  bureauCases: InvestigationCase[];
  matches: ForensicMatch[];
  vaultItems: VaultItem[];
  notifications: BureauNotification[];
  loading: boolean;
  scanProgress: ScanProgressState | null;
  lastScanSummary: ScanSummary | null;
  onDismissScanSummary: () => void;
  onReportLost: () => void;
  onReportFound: () => void;
  onOpenTrail: () => void;
  onOpenVault: () => void;
  onInspectCase: (c: InvestigationCase) => void;
  onInspectMatch: (m: ForensicMatch) => void;
  onRunCrossMatch: (c: InvestigationCase) => Promise<void>;
  onLoadReferenceCases: () => Promise<void>;
  onRefreshBureau?: () => Promise<void>;
  onOpenNotificationTarget?: (notif: BureauNotification) => void;
  onNotificationRead: (id: string) => void;
}

export function BureauDashboard({
  mode,
  userName,
  userId,
  userCases,
  bureauCases,
  matches,
  vaultItems,
  notifications,
  loading,
  scanProgress,
  lastScanSummary,
  onDismissScanSummary,
  onReportLost,
  onReportFound,
  onOpenTrail,
  onOpenVault,
  onInspectCase,
  onInspectMatch,
  onRunCrossMatch,
  onLoadReferenceCases,
  onRefreshBureau,
  onOpenNotificationTarget,
  onNotificationRead,
}: BureauDashboardProps) {
  const [filterType, setFilterType] = useState<'all' | 'lost' | 'found'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [matchingCaseId, setMatchingCaseId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardError, setDashboardError] = useState('');

  const openInvestigationsCount = userCases.filter((c) => c.status !== 'recovered' && c.status !== 'closed').length;
  const potentialMatchesCount = matches.filter((m) => m.status !== 'rejected' && m.status !== 'recovered').length;
  const recoveredCount = userCases.filter((c) => c.status === 'recovered').length;
  const unreadNotifs = notifications.filter((n) => !n.read);

  const getBestMatchForCase = (caseId: string): ForensicMatch | undefined => {
    const related = matches.filter((m) => m.lostCaseId === caseId || m.foundCaseId === caseId);
    if (related.length === 0) return undefined;
    return related.sort((a, b) => b.overallScore - a.overallScore)[0];
  };

  const displayedCases = (mode === 'bureau' ? userCases : bureauCases).filter((c) => {
    if (filterType !== 'all' && c.type !== filterType) return false;
    if (searchTerm.trim()) {
      return matchesIndianPlaceQuery(searchTerm, [
        c.title,
        c.caseNumber,
        c.locationName,
        c.city,
        c.district,
        c.locality,
        c.landmark,
        c.state,
        c.pinCode,
        c.category,
      ]);
    }
    return true;
  });

  const handleLoadSamples = async () => {
    setDashboardError('');
    setSeeding(true);
    try {
      await onLoadReferenceCases();
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Unable to load sample found cases.');
    } finally {
      setSeeding(false);
    }
  };

  const handleCrossMatch = async (c: InvestigationCase) => {
    if (matchingCaseId || scanProgress) return;
    setMatchingCaseId(c.id);
    try {
      await onRunCrossMatch(c);
    } finally {
      setMatchingCaseId(null);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-10">
      {/* Header & Greeting */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#D5D1C6]">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#66665D] mb-2">
            {mode === 'bureau' ? 'The India Recovery Bureau · Personal Desk (IST)' : 'India Bureau Index · Active Dossiers'}
          </p>
          <h1 className="font-serif text-3xl lg:text-4xl font-semibold text-[#22221F]">
            {mode === 'bureau' ? `${getIstGreeting()}, ${userName}.` : 'Active Bureau Investigations'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onReportLost}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus size={14} />
            Report a lost item
          </button>
          <button
            type="button"
            onClick={onReportFound}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#22221F] text-[#22221F] text-xs font-semibold hover:bg-[#ECE7DA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Report a found item
          </button>
          <button
            type="button"
            onClick={onOpenTrail}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#D5D1C6] text-[#22221F] text-xs font-semibold hover:bg-[#ECE7DA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Route size={14} />
            Reconstruct Trail
          </button>
          <button
            type="button"
            onClick={onOpenVault}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#D5D1C6] text-[#263A32] text-xs font-semibold hover:bg-[#ECE7DA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound size={14} />
            Item Vault
          </button>
        </div>
      </div>

      {dashboardError && (
        <div
          role="alert"
          className="bg-white border border-[#C4512D] px-4 py-3 text-xs text-[#C4512D] flex items-center justify-between gap-4"
        >
          <span>{dashboardError}</span>
          <button
            type="button"
            onClick={() => setDashboardError('')}
            className="underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Real Application Data Summary */}
      {mode === 'bureau' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#D5D1C6] bg-white">
          <div className="p-5 border-b lg:border-b-0 border-r border-[#D5D1C6]">
            <p className="font-mono text-xs uppercase tracking-wider text-[#66665D]">Open Investigations</p>
            <p className="font-mono text-3xl font-semibold text-[#22221F] tabular-nums mt-2">
              {openInvestigationsCount}
            </p>
          </div>
          <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#D5D1C6]">
            <p className="font-mono text-xs uppercase tracking-wider text-[#66665D]">Potential Matches</p>
            <p className="font-mono text-3xl font-semibold text-[#C4512D] tabular-nums mt-2">
              {potentialMatchesCount}
            </p>
          </div>
          <div className="p-5 border-r border-[#D5D1C6]">
            <p className="font-mono text-xs uppercase tracking-wider text-[#66665D]">Recovered Items</p>
            <p className="font-mono text-3xl font-semibold text-[#263A32] tabular-nums mt-2">
              {recoveredCount}
            </p>
          </div>
          <div className="p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-[#66665D]">Vault Passports</p>
            <p className="font-mono text-3xl font-semibold text-[#22221F] tabular-nums mt-2">
              {vaultItems.length}
            </p>
          </div>
        </div>
      )}

      {/* Live 5-Stage Scan Progress Banner */}
      {scanProgress && (
        <section
          aria-live="polite"
          className="bg-white border border-[#22221F] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE7DA] pb-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-[#C4512D]">
                Forensic Matching Investigation Active
              </p>
              <p className="text-sm font-medium text-[#22221F] mt-0.5">
                {scanProgress.stage}
                {scanProgress.total > 0 ? ` (${scanProgress.processed}/${scanProgress.total})` : ''}
              </p>
            </div>
            {scanProgress.detail && (
              <span className="font-mono text-xs text-[#66665D]">{scanProgress.detail}</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {SCAN_STAGES.map((stageName, idx) => {
              const activeIdx = SCAN_STAGES.indexOf(scanProgress.stage);
              const isDone = idx < activeIdx;
              const isCurrent = idx === activeIdx;
              return (
                <div
                  key={stageName}
                  className={`border px-3 py-2 text-xs font-mono ${
                    isCurrent
                      ? 'border-[#C4512D] bg-[#F5F2E9] text-[#22221F] font-semibold'
                      : isDone
                      ? 'border-[#263A32] bg-white text-[#263A32]'
                      : 'border-[#D5D1C6] bg-white text-[#66665D]'
                  }`}
                >
                  <span className="block text-[10px] opacity-75">0{idx + 1}</span>
                  <span>{stageName}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Post-Scan Summary / No Matches / Limited Non-AI Notice / Error Banner */}
      {!scanProgress && lastScanSummary && (
        <section
          className={`border p-4 flex flex-wrap items-start justify-between gap-4 ${
            lastScanSummary.error
              ? 'bg-white border-[#C4512D] text-[#C4512D]'
              : lastScanSummary.usedLimitedAnalysis
              ? 'bg-[#F5F2E9] border-[#22221F] text-[#22221F]'
              : 'bg-white border-[#263A32] text-[#22221F]'
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-wider font-semibold">
                Investigation complete
              </span>
              {lastScanSummary.usedLimitedAnalysis && (
                <span className="archival-stamp text-[10px] text-[#C4512D]">
                  Limited Non-AI Analysis
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed">{lastScanSummary.notice}</p>
          </div>
          <button
            type="button"
            onClick={onDismissScanSummary}
            className="text-xs font-mono underline text-[#66665D] hover:text-[#22221F] cursor-pointer"
          >
            Dismiss
          </button>
        </section>
      )}

      {/* Main Split: Case Files & Activity/Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div role="group" aria-label="Filter cases by report type" className="flex items-center gap-1 p-1 bg-[#ECE7DA] border border-[#D5D1C6] self-start">
              {(['all', 'lost', 'found'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={filterType === t}
                  onClick={() => setFilterType(t)}
                  className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                    filterType === t ? 'bg-white text-[#22221F] font-semibold' : 'text-[#66665D] hover:text-[#22221F]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 flex-1 sm:max-w-xs">
              <div className="relative w-full">
                <label htmlFor="bureau-case-search" className="sr-only">
                  Filter dossiers by case number, item, city, or district
                </label>
                <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#66665D]" />
                <input
                  id="bureau-case-search"
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filter by case #, item, city or district..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#D5D1C6]"
                />
              </div>
              {onRefreshBureau && (
                <button
                  type="button"
                  onClick={async () => {
                    if (refreshing) return;
                    setDashboardError('');
                    setRefreshing(true);
                    try {
                      await onRefreshBureau();
                    } catch (err) {
                      setDashboardError(err instanceof Error ? err.message : 'Unable to refresh Bureau records.');
                    } finally {
                      setRefreshing(false);
                    }
                  }}
                  aria-label="Refresh dossiers, matches, and alerts"
                  title="Refresh dossiers, matches, and alerts"
                  className="p-2 bg-white border border-[#D5D1C6] text-[#22221F] hover:bg-[#ECE7DA] shrink-0 cursor-pointer"
                >
                  <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-[#D5D1C6] p-8 space-y-4">
              <div className="h-5 w-48 bg-[#ECE7DA]" />
              <div className="h-24 w-full bg-[#F5F2E9]" />
              <div className="h-24 w-full bg-[#F5F2E9]" />
            </div>
          ) : displayedCases.length === 0 ? (
            <div className="bg-white border border-[#D5D1C6] p-10 text-center space-y-4">
              <FolderSearch size={28} className="mx-auto text-[#66665D]" />
              <h2 className="font-serif text-2xl font-medium">
                {mode === 'bureau' ? 'No personal case files opened yet' : 'No bureau dossiers match your filter'}
              </h2>
              <p className="text-sm text-[#66665D] max-w-md mx-auto leading-relaxed">
                Open a lost or found dossier to activate Agent 1 multimodal analysis, or load four archival reference
                found items into the bureau to test live matching immediately.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onReportLost}
                  className="px-5 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] cursor-pointer"
                >
                  Open a Lost Case
                </button>
                <button
                  type="button"
                  onClick={handleLoadSamples}
                  disabled={seeding}
                  className="px-5 py-2.5 bg-white border border-[#22221F] text-[#22221F] text-xs font-semibold hover:bg-[#ECE7DA] disabled:opacity-50 cursor-pointer"
                >
                  {seeding ? 'Logging Reference Cases...' : 'Load Sample Found Cases'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {displayedCases.map((c) => {
                const bestMatch = getBestMatchForCase(c.id);
                const isOwn = c.ownerId === userId;
                return (
                  <article
                    key={c.id}
                    className="bg-white border border-[#D5D1C6] p-5 flex flex-col sm:flex-row gap-5 items-start"
                  >
                    {c.imageSrc ? (
                      <img
                        src={c.imageSrc}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="w-full sm:w-36 aspect-[4/3] object-cover border border-[#D5D1C6] shrink-0"
                      />
                    ) : (
                      <div className="w-full sm:w-36 aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center text-center p-2 shrink-0">
                        <span className="font-mono text-[10px] uppercase text-[#66665D]">No Photo Attached</span>
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-2 w-full">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono text-[#66665D]">
                          <span className="text-[#22221F] font-semibold">{c.caseNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className={c.type === 'lost' ? 'text-[#C4512D] uppercase' : 'text-[#263A32] uppercase'}>
                            {c.type}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{c.category}</span>
                        </div>

                        <span
                          className={`archival-stamp text-[10px] ${
                            c.status === 'recovered'
                              ? 'text-[#263A32]'
                              : bestMatch
                              ? 'text-[#C4512D]'
                              : 'text-[#66665D]'
                          }`}
                        >
                          {c.status === 'recovered'
                            ? 'RECOVERED'
                            : bestMatch
                            ? `MATCH · ${bestMatch.overallScore}/100`
                            : c.status.toUpperCase()}
                        </span>
                      </div>

                      <h3 className="font-serif text-xl font-medium text-[#22221F] truncate">{c.title}</h3>

                      <p className="text-xs font-mono text-[#66665D]">
                        {formatIndianLocationLine(c)}
                        {c.placeType ? ` (${c.placeType})` : ''} <span aria-hidden="true">·</span>{' '}
                        <span className="tabular-nums">
                          {formatIstDateTime(c.eventTimeStartUtc || c.eventTimestamp, {
                            isApproximate: c.isApproximateTime,
                            timeRangeLabel: c.timeRangeLabel,
                          })}
                        </span>
                      </p>

                      <p className="text-sm text-[#66665D] line-clamp-2 leading-relaxed">{c.description}</p>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE7DA]">
                        <div className="text-xs font-mono text-[#66665D] space-y-1">
                          {bestMatch ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span>
                                Similarity Score:{' '}
                                <strong className="text-[#22221F] tabular-nums">{bestMatch.overallScore}/100</strong>{' '}
                                <span aria-hidden="true">·</span> Evidence Coverage:{' '}
                                <strong className="text-[#263A32] tabular-nums">{bestMatch.evidenceCoverage}%</strong>
                              </span>
                              {bestMatch.analysisMode === 'deterministic_limited' && (
                                <span className="archival-stamp text-[10px] text-[#C4512D]">
                                  Limited Non-AI Analysis
                                </span>
                              )}
                            </div>
                          ) : (
                            <span>{isOwn ? 'Logged by you' : `Reporter: ${c.ownerLabel}`}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {isOwn && c.status !== 'recovered' && c.status !== 'closed' && (
                            <button
                              type="button"
                              onClick={() => handleCrossMatch(c)}
                              disabled={Boolean(matchingCaseId || scanProgress)}
                              className="px-3 py-1.5 text-xs font-mono border border-[#D5D1C6] text-[#22221F] hover:bg-[#F5F2E9] disabled:opacity-50 cursor-pointer"
                            >
                              {matchingCaseId === c.id || scanProgress?.caseId === c.id
                                ? 'Scanning...'
                                : bestMatch
                                ? 'Retry Scan'
                                : 'Scan Matches'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => (bestMatch ? onInspectMatch(bestMatch) : onInspectCase(c))}
                            className="px-3.5 py-1.5 text-xs font-semibold bg-[#22221F] text-white hover:bg-[#C4512D] transition-colors cursor-pointer"
                          >
                            Inspect case
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {bureauCases.length < 4 && (
                <div className="border border-dashed border-[#D5D1C6] bg-[#FFFFFF]/60 p-4 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs text-[#66665D]">
                    Need compatible Found cases in the bureau to test Agent 1 &amp; Agent 4 matching?
                  </span>
                  <button
                    type="button"
                    onClick={handleLoadSamples}
                    disabled={seeding}
                    className="px-3.5 py-1.5 text-xs font-mono border border-[#22221F] bg-white hover:bg-[#ECE7DA] cursor-pointer"
                  >
                    {seeding ? 'Loading...' : 'Load Sample Found Cases'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Notifications & Active Matches */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Active Match Queue */}
          <div className="bg-white border border-[#D5D1C6] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#D5D1C6] pb-3">
              <h2 className="font-serif text-lg font-medium">Match Queue</h2>
              <span className="font-mono text-xs text-[#66665D] tabular-nums">{matches.length}</span>
            </div>

            {matches.length === 0 ? (
              <p className="text-xs text-[#66665D] leading-relaxed">
                No active forensic matches yet. When a new lost or found dossier aligns with another record, it will
                appear here for Evidence Board inspection.
              </p>
            ) : (
              <div className="space-y-3">
                {matches.slice(0, 6).map((m) => (
                  <div key={m.id} className="border border-[#D5D1C6] p-3.5 bg-[#F5F2E9]/50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-xs">
                      <span className="text-[#C4512D] font-semibold tabular-nums">
                        Similarity {m.overallScore}/100
                      </span>
                      <span className="text-[#263A32] tabular-nums">{m.evidenceCoverage}% coverage</span>
                    </div>
                    {m.analysisMode === 'deterministic_limited' && (
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#C4512D]">
                        Limited Non-AI Analysis
                      </p>
                    )}
                    <p className="text-xs text-[#22221F] leading-snug">{m.recommendedAction}</p>
                    <button
                      type="button"
                      onClick={() => onInspectMatch(m)}
                      className="w-full py-1.5 text-xs font-semibold bg-white border border-[#22221F] hover:bg-[#22221F] hover:text-white transition-colors cursor-pointer"
                    >
                      Open Investigation Board
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notifications & Recent Activity */}
          <div className="bg-white border border-[#D5D1C6] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#D5D1C6] pb-3">
              <div className="flex items-center gap-2">
                <Bell size={15} className="text-[#C4512D]" />
                <h2 className="font-serif text-lg font-medium">Bureau Alerts</h2>
              </div>
              <span className="font-mono text-xs text-[#66665D] tabular-nums">
                {unreadNotifs.length} unread
              </span>
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-[#66665D] leading-relaxed">
                No notifications yet. Match discoveries, Agent 4 challenge prompts, and recovery confirmations appear
                here.
              </p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 border border-[#D5D1C6] text-xs space-y-1.5 ${
                      n.read ? 'bg-white text-[#66665D]' : 'bg-[#F5F2E9] text-[#22221F]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#22221F]">{n.title}</span>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await markNotificationRead(n.id);
                              onNotificationRead(n.id);
                            } catch (err) {
                              setDashboardError(err instanceof Error ? err.message : 'Unable to mark alert as read.');
                            }
                          }}
                          className="text-[11px] font-mono text-[#263A32] hover:underline shrink-0 cursor-pointer"
                          title="Mark alert as read"
                          aria-label="Mark alert as read"
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <p className="leading-relaxed">{n.message}</p>
                    {onOpenNotificationTarget && (n.relatedMatchId || n.relatedCaseId) && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!n.read) {
                            await markNotificationRead(n.id).catch(() => {});
                            onNotificationRead(n.id);
                          }
                          onOpenNotificationTarget(n);
                        }}
                        className="text-[11px] font-mono text-[#C4512D] hover:underline cursor-pointer"
                      >
                        Inspect investigation →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
