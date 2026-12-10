import { useState } from 'react';
import { formatIndianLocationLine, formatIstDateTime } from '../../lib/indianGeoTime.ts';
import type { EvidenceChannelScore, ForensicMatch, InvestigationCase } from '../../types.ts';

interface EvidenceComparisonPanelProps {
  match: ForensicMatch;
  lostCase: InvestigationCase;
  foundCase: InvestigationCase;
}

export function EvidenceComparisonPanel({
  match,
  lostCase,
  foundCase,
}: EvidenceComparisonPanelProps) {
  const [selectedChannel, setSelectedChannel] =
    useState<keyof NonNullable<ForensicMatch['breakdown']>>('image');

  const channels: EvidenceChannelScore[] = [
    match.breakdown.image,
    match.breakdown.description,
    match.breakdown.location,
    match.breakdown.time,
    match.breakdown.distinctiveMarks,
  ];
  const inspectedChannel = match.breakdown[selectedChannel];

  return (
    <section className="bg-white border border-[#D5D1C6] p-6 lg:p-8 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#D5D1C6]">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#C4512D] mb-1">
            Agent 1 · Forensic Investigation Board
          </p>
          <h1 className="font-serif text-3xl font-semibold">Side-by-Side Evidence Table</h1>
        </div>

        <div className="flex items-center gap-8">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
              Similarity / Evidence Score
            </p>
            <p className="font-mono text-3xl font-semibold tabular-nums text-[#22221F]">
              {match.overallScore}
              <span className="text-sm text-[#66665D]">/100</span>
            </p>
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
              Evidence Coverage
            </p>
            <p className="font-mono text-3xl font-semibold tabular-nums text-[#263A32]">
              {match.evidenceCoverage}%
            </p>
          </div>
        </div>
      </div>

      {match.analysisMode === 'deterministic_limited' && (
        <div className="border border-[#C4512D] bg-[#F5F2E9] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="archival-stamp text-[10px] text-[#C4512D]">Limited Non-AI Analysis</span>
          <p className="text-xs font-mono text-[#22221F]">
            {match.analysisNotice ||
              'Evaluated using deterministic attributes, text similarity, Indian location, chronology, and markings while Gemini AI was unavailable.'}
          </p>
        </div>
      )}

      {/* Left / Center Connecting Spine / Right */}
      <div className="grid grid-cols-1 lg:grid-cols-11 gap-6 items-center">
        {/* Lost Item */}
        <div className="lg:col-span-4 border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50 space-y-3">
          <div className="flex items-center justify-between font-mono text-xs">
            <span className="text-[#C4512D] font-semibold">LOST REPORT</span>
            <span>{lostCase.caseNumber}</span>
          </div>
          {lostCase.imageSrc ? (
            <img
              src={lostCase.imageSrc}
              alt={lostCase.title}
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
            />
          ) : (
            <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-4 text-center">
              <span className="font-mono text-xs text-[#66665D]">No Lost Photograph Provided</span>
            </div>
          )}
          <h2 className="font-serif text-lg font-medium">{lostCase.title}</h2>
          <div className="font-mono text-xs text-[#66665D] space-y-1">
            <p>
              {formatIndianLocationLine(lostCase)}
              {lostCase.placeType ? ` (${lostCase.placeType})` : ''}
            </p>
            <p className="tabular-nums">
              {formatIstDateTime(lostCase.eventTimeStartUtc || lostCase.eventTimestamp, {
                isApproximate: lostCase.isApproximateTime,
                timeRangeLabel: lostCase.timeRangeLabel,
              })}
            </p>
          </div>
          <p className="text-xs text-[#66665D] leading-relaxed">{lostCase.description}</p>
        </div>

        {/* Center Connecting Evidence Lines */}
        <div className="lg:col-span-3 flex flex-col items-center justify-center py-2">
          <svg viewBox="0 0 220 150" className="w-full max-w-[220px] h-auto" aria-hidden="true">
            {channels.map((ch, idx) => {
              const y = 18 + idx * 28;
              const strokeColor =
                ch.status === 'matched'
                  ? '#263A32'
                  : ch.status === 'conflict'
                  ? '#C4512D'
                  : ch.status === 'missing'
                  ? '#D5D1C6'
                  : '#66665D';
              return (
                <g key={ch.channel}>
                  <line
                    x1="6"
                    y1={y}
                    x2="214"
                    y2={y}
                    stroke={strokeColor}
                    strokeWidth={selectedChannel === ch.channel ? '2.4' : '1.4'}
                    strokeDasharray={ch.status === 'missing' ? '4 4' : undefined}
                  />
                  <circle cx="6" cy={y} r="3" fill={strokeColor} />
                  <circle cx="214" cy={y} r="3" fill={strokeColor} />
                  <rect x="64" y={y - 9} width="92" height="18" fill="#FFFFFF" stroke={strokeColor} strokeWidth="0.9" />
                  <text
                    x="110"
                    y={y + 3}
                    textAnchor="middle"
                    fontFamily="IBM Plex Mono, monospace"
                    fontSize="8.5"
                    fill="#22221F"
                  >
                    {ch.score}/{ch.weight} {ch.channel.slice(0, 5).toUpperCase()}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="text-[11px] font-mono text-center text-[#66665D] mt-2">
            Not a probability of ownership
          </p>
        </div>

        {/* Found Item */}
        <div className="lg:col-span-4 border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50 space-y-3">
          <div className="flex items-center justify-between font-mono text-xs">
            <span className="text-[#263A32] font-semibold">FOUND REPORT</span>
            <span>{foundCase.caseNumber}</span>
          </div>
          {foundCase.imageSrc ? (
            <img
              src={foundCase.imageSrc}
              alt={foundCase.title}
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
            />
          ) : (
            <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-4 text-center">
              <span className="font-mono text-xs text-[#66665D]">No Found Photograph Provided</span>
            </div>
          )}
          <h2 className="font-serif text-lg font-medium">{foundCase.title}</h2>
          <div className="font-mono text-xs text-[#66665D] space-y-1">
            <p>
              {formatIndianLocationLine(foundCase)}
              {foundCase.placeType ? ` (${foundCase.placeType})` : ''}
            </p>
            <p className="tabular-nums">
              {formatIstDateTime(foundCase.eventTimeStartUtc || foundCase.eventTimestamp, {
                isApproximate: foundCase.isApproximateTime,
                timeRangeLabel: foundCase.timeRangeLabel,
              })}
            </p>
          </div>
          <p className="text-xs text-[#66665D] leading-relaxed">{foundCase.description}</p>
        </div>
      </div>

      {/* Interactive Channel Selector & Breakdown Card */}
      <div className="border-t border-[#D5D1C6] pt-6 space-y-5">
        <div role="tablist" aria-label="Evidence weighting channels" className="flex flex-wrap items-center gap-2">
          {channels.map((ch) => (
            <button
              key={ch.channel}
              type="button"
              role="tab"
              aria-selected={selectedChannel === ch.channel}
              onClick={() => setSelectedChannel(ch.channel)}
              className={`px-3.5 py-2 text-xs font-mono border transition-colors cursor-pointer ${
                selectedChannel === ch.channel
                  ? 'bg-[#22221F] text-white border-[#22221F]'
                  : 'bg-[#F5F2E9] text-[#22221F] border-[#D5D1C6] hover:bg-[#ECE7DA]'
              }`}
            >
              {ch.label} ({ch.score}/{ch.weight})
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          className="border border-[#D5D1C6] p-5 bg-[#F5F2E9]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="font-mono text-xs uppercase text-[#66665D]">
              Channel Inspection · {inspectedChannel.label} · Status: {inspectedChannel.status.toUpperCase()}
            </p>
            <p className="text-sm text-[#22221F]">{inspectedChannel.detail}</p>
          </div>
          <span className="font-mono text-2xl font-semibold tabular-nums text-[#263A32] shrink-0">
            {inspectedChannel.score} / {inspectedChannel.weight} pts
          </span>
        </div>
      </div>

      {/* Matching / Conflicting / Missing Evidence Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#D5D1C6] pt-6">
        <div>
          <h3 className="font-mono text-xs uppercase tracking-wider text-[#263A32] mb-2.5">
            Matching Characteristics
          </h3>
          <ul className="space-y-1.5 text-sm text-[#22221F]">
            {match.matchingCharacteristics.length === 0 ? (
              <li className="text-[#66665D]">No corroborated attributes recorded.</li>
            ) : (
              match.matchingCharacteristics.map((item, i) => <li key={i}>· {item}</li>)
            )}
          </ul>
        </div>

        <div>
          <h3 className="font-mono text-xs uppercase tracking-wider text-[#C4512D] mb-2.5">
            Conflicting Characteristics
          </h3>
          <ul className="space-y-1.5 text-sm text-[#C4512D]">
            {match.conflictingCharacteristics.length === 0 ? (
              <li className="text-[#66665D]">No direct physical contradictions detected.</li>
            ) : (
              match.conflictingCharacteristics.map((item, i) => <li key={i}>· {item}</li>)
            )}
          </ul>
        </div>

        <div>
          <h3 className="font-mono text-xs uppercase tracking-wider text-[#66665D] mb-2.5">
            Missing Evidence
          </h3>
          <ul className="space-y-1.5 text-sm text-[#66665D]">
            {match.missingEvidence.length === 0 ? (
              <li>All 5 weighted channels supplied comparable data.</li>
            ) : (
              match.missingEvidence.map((item, i) => <li key={i}>· {item}</li>)
            )}
          </ul>
        </div>
      </div>

      {/* Investigation Timeline & Recommended Action */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-[#D5D1C6] pt-6">
        <div className="lg:col-span-7">
          <h3 className="font-mono text-xs uppercase tracking-wider text-[#66665D] mb-3">
            Investigation Timeline (IST · Asia/Kolkata)
          </h3>
          <div className="space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-[#ECE7DA] pb-1.5">
              <span className="text-[#C4512D]">01. Reported Loss ({lostCase.caseNumber})</span>
              <span className="tabular-nums text-right">
                {formatIstDateTime(lostCase.eventTimeStartUtc || lostCase.eventTimestamp, {
                  isApproximate: lostCase.isApproximateTime,
                  timeRangeLabel: lostCase.timeRangeLabel,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-[#ECE7DA] pb-1.5">
              <span className="text-[#263A32]">02. Reported Found ({foundCase.caseNumber})</span>
              <span className="tabular-nums text-right">
                {formatIstDateTime(foundCase.eventTimeStartUtc || foundCase.eventTimestamp, {
                  isApproximate: foundCase.isApproximateTime,
                  timeRangeLabel: foundCase.timeRangeLabel,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#22221F]">03. Forensic Match Logged</span>
              <span className="tabular-nums">{match.status.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#F5F2E9] border border-[#D5D1C6] p-4">
          <p className="font-mono text-xs uppercase tracking-wider text-[#263A32] mb-1">
            Recommended Next Action
          </p>
          <p className="text-sm text-[#22221F] leading-relaxed">{match.recommendedAction}</p>
        </div>
      </div>
    </section>
  );
}
