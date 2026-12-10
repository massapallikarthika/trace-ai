import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Edit3, MapPin, Plus, Trash2 } from 'lucide-react';
import { saveMemoryInterview } from '../lib/bureauService.ts';
import { runWithAbortTimeout } from '../lib/matchingPipeline.ts';
import type {
  InterviewTurn,
  MemoryInterview,
  SuggestedSearchLocation,
  TimelineEntry,
} from '../types.ts';

interface MemoryReconstructionViewProps {
  ownerId: string;
  existingInterviews: MemoryInterview[];
  onConvertToLostCase: (draft: {
    title: string;
    category: string;
    description: string;
    locationName: string;
    state?: string;
    district?: string;
    city?: string;
    locality?: string;
    landmark?: string;
    pinCode?: string;
    placeType?: string;
    eventTimestamp: string;
  }) => void;
  onInterviewSaved: () => Promise<void>;
}

export function MemoryReconstructionView({
  ownerId,
  existingInterviews,
  onConvertToLostCase,
  onInterviewSaved,
}: MemoryReconstructionViewProps) {
  const [interviewId, setInterviewId] = useState<string | null>(null);
  const [itemSummary, setItemSummary] = useState('');
  const [started, setStarted] = useState(false);

  const [currentQuestion, setCurrentQuestion] = useState(
    'When and where do you remember physically holding or seeing the item with complete certainty?'
  );
  const [questionFocus, setQuestionFocus] = useState('Last confirmed possession');
  const [progressPercent, setProgressPercent] = useState(15);
  const [turns, setTurns] = useState<InterviewTurn[]>([]);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [confirmedFacts, setConfirmedFacts] = useState<string[]>([]);
  const [uncertainInfo, setUncertainInfo] = useState<string[]>([]);
  const [suggestedLocations, setSuggestedLocations] = useState<SuggestedSearchLocation[]>([]);
  const [draftReport, setDraftReport] = useState<{
    title: string;
    category: string;
    description: string;
    locationName: string;
    state?: string;
    district?: string;
    city?: string;
    locality?: string;
    landmark?: string;
    pinCode?: string;
    placeType?: string;
    eventTimestamp: string;
  } | null>(null);

  const [witnessInput, setWitnessInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [analysisNotice, setAnalysisNotice] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  const startSession = (e: FormEvent) => {
    e.preventDefault();
    if (!itemSummary.trim()) return;
    setStarted(true);
    setTurns([
      {
        role: 'agent',
        focus: 'Last confirmed possession',
        text: currentQuestion,
      },
    ]);
  };

  const loadPrevious = (session: MemoryInterview) => {
    setInterviewId(session.id);
    setItemSummary(session.itemSummary);
    setTurns(session.turns);
    setTimeline(session.timeline);
    setConfirmedFacts(session.confirmedFacts);
    setUncertainInfo(session.uncertainInfo);
    setSuggestedLocations(session.suggestedLocations);
    const lastAgent = [...session.turns].reverse().find((t) => t.role === 'agent');
    if (lastAgent) {
      setCurrentQuestion(lastAgent.text);
      setQuestionFocus(lastAgent.focus || 'Trail Reconstruction');
    }
    setProgressPercent(Math.min(95, session.timeline.length * 18 + 20));
    setStarted(true);
  };

  const submitWitnessStatement = async (e: FormEvent) => {
    e.preventDefault();
    if (!witnessInput.trim()) return;
    setError('');
    setBusy(true);

    const updatedTurns: InterviewTurn[] = [
      ...turns,
      { role: 'witness', text: witnessInput.trim() },
    ];

    try {
      const res = await runWithAbortTimeout(35_000, (signal) =>
        fetch('/api/agents/memory-interview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemSummary,
            turns: updatedTurns,
            userMessage: witnessInput.trim(),
            currentTimeline: timeline,
            confirmedFacts,
            uncertainInfo,
          }),
          signal,
        })
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not process witness statement.');
      }
      const data = await res.json();

      const nextTurns: InterviewTurn[] = [
        ...updatedTurns,
        { role: 'agent', text: data.nextQuestion, focus: data.questionFocus },
      ];

      setTurns(nextTurns);
      setCurrentQuestion(data.nextQuestion);
      setQuestionFocus(data.questionFocus);
      setProgressPercent(Math.min(100, Math.max(15, Number(data.progressPercent) || 50)));
      setTimeline(data.updatedTimeline || []);
      setConfirmedFacts(data.confirmedFacts || []);
      setUncertainInfo(data.uncertainInfo || []);
      setSuggestedLocations(data.suggestedLocations || []);
      setDraftReport(data.draftReport || null);
      setAnalysisNotice(typeof data.analysisNotice === 'string' ? data.analysisNotice : '');
      setWitnessInput('');

      const saved = await saveMemoryInterview(interviewId, {
        ownerId,
        itemSummary,
        status: Number(data.progressPercent) >= 90 ? 'completed' : 'in_progress',
        turns: nextTurns,
        timeline: data.updatedTimeline || [],
        confirmedFacts: data.confirmedFacts || [],
        uncertainInfo: data.uncertainInfo || [],
        suggestedLocations: data.suggestedLocations || [],
        generatedCaseId: '',
      });
      setInterviewId(saved.id);
      await onInterviewSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Interview update failed.');
    } finally {
      setBusy(false);
    }
  };

  const updateTimelineEntry = (id: string, patch: Partial<TimelineEntry>) => {
    setTimeline((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  };

  const removeTimelineEntry = (id: string) => {
    setTimeline((prev) => prev.filter((entry) => entry.id !== id));
  };

  const handleGenerateReport = () => {
    const primaryLoc =
      suggestedLocations[0]?.placeName ||
      timeline[timeline.length - 1]?.location ||
      'Transit Corridor';
    const descriptionText = [
      draftReport?.description || itemSummary,
      confirmedFacts.length > 0 ? `Confirmed details: ${confirmedFacts.join('; ')}.` : '',
      timeline.length > 0
        ? `Reconstructed trail: ${timeline
            .map((t) => `${t.timeLabel} at ${t.location} (${t.activity})`)
            .join(' -> ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    onConvertToLostCase({
      title: draftReport?.title || itemSummary.slice(0, 100),
      category: draftReport?.category || 'Other Personal Item',
      description: descriptionText.slice(0, 1800),
      locationName: draftReport?.locationName || primaryLoc,
      state: draftReport?.state,
      district: draftReport?.district,
      city: draftReport?.city,
      locality: draftReport?.locality || primaryLoc,
      landmark: draftReport?.landmark,
      pinCode: draftReport?.pinCode,
      placeType: draftReport?.placeType,
      eventTimestamp: new Date().toISOString(),
    });
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-8">
      <div className="pb-6 border-b border-[#D5D1C6] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#C4512D] mb-2">
            Agent 2 · Cognitive Witness Interview (IST · India)
          </p>
          <h1 className="font-serif text-3xl lg:text-4xl font-semibold">Reconstruct The Trail</h1>
        </div>
        <p className="text-sm text-[#66665D] max-w-md">
          Answer structured recall prompts across campuses, hostels, RTC buses, Metro/Railways, or markets in IST.
          Confirmed facts stay strictly separated from inferred gaps.
        </p>
      </div>

      {!started ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form onSubmit={startSession} className="lg:col-span-7 bg-white border border-[#D5D1C6] p-8 space-y-5">
            <h2 className="font-serif text-2xl font-medium">Begin a Witness Recall Session</h2>
            <p className="text-sm text-[#66665D] leading-relaxed">
              State briefly what went missing. Agent 2 will guide you step by step across Indian transit legs (Metro,
              RTC bus, auto, railway platform), hostel/campus stops, and IST times without requesting personal identity details.
            </p>
            <div>
              <label htmlFor="memory-item-summary" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Missing Object Summary *
              </label>
              <input
                id="memory-item-summary"
                type="text"
                required
                maxLength={300}
                value={itemSummary}
                onChange={(e) => setItemSummary(e.target.value)}
                placeholder="e.g. Vintage silver camera lost during evening commute between Indiranagar Metro & bus stop"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D5D1C6]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] cursor-pointer"
            >
              Start Trail Interview
              <ArrowRight size={14} />
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-[#D5D1C6] p-6 space-y-4">
            <h3 className="font-serif text-lg font-medium border-b border-[#D5D1C6] pb-2">
              Saved Interview Records
            </h3>
            {existingInterviews.length === 0 ? (
              <p className="text-xs text-[#66665D]">No saved trail interviews yet.</p>
            ) : (
              <div className="space-y-3">
                {existingInterviews.map((intv) => (
                  <div key={intv.id} className="border border-[#D5D1C6] p-3 bg-[#F5F2E9]/40 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{intv.itemSummary}</p>
                      <p className="font-mono text-[11px] text-[#66665D]">
                        {intv.timeline.length} timeline events · {intv.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadPrevious(intv)}
                      className="px-3 py-1.5 text-xs font-mono border border-[#22221F] bg-white hover:bg-[#ECE7DA] shrink-0 cursor-pointer"
                    >
                      Resume
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Structured Witness Prompt */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-[#D5D1C6] p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-xs text-[#66665D]">
                  <span>FOCUS: {questionFocus.toUpperCase()}</span>
                  <span className="tabular-nums">{progressPercent}% COMPLETE</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Trail reconstruction progress"
                  aria-valuenow={progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 bg-[#ECE7DA] w-full"
                >
                  <div
                    className="h-full bg-[#263A32] transition-all duration-200"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {analysisNotice && (
                <div className="border border-[#C4512D] bg-[#F5F2E9] p-3 text-xs font-mono text-[#22221F]">
                  {analysisNotice}
                </div>
              )}

              <div className="pt-2">
                <p className="font-mono text-[11px] uppercase text-[#C4512D] mb-2">Current Investigator Prompt</p>
                <p className="font-serif text-xl leading-snug text-[#22221F]">{currentQuestion}</p>
              </div>

              <form onSubmit={submitWitnessStatement} className="space-y-3">
                <label htmlFor="memory-witness-statement" className="sr-only">
                  Witness statement for trail reconstruction
                </label>
                <textarea
                  id="memory-witness-statement"
                  rows={4}
                  value={witnessInput}
                  onChange={(e) => setWitnessInput(e.target.value)}
                  placeholder="Describe where you last held it — e.g. college mess, hostel gate, TSRTC/BMTC bus, Metro platform, auto-rickshaw, temple counter, and approx. IST time (AM/PM)..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                />
                {error && <p role="alert" className="text-xs text-[#C4512D]">{error}</p>}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStarted(false)}
                    className="text-xs font-mono text-[#66665D] hover:text-[#22221F] cursor-pointer"
                  >
                    Switch session
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 bg-[#22221F] text-white text-xs font-semibold hover:bg-[#C4512D] disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Reconstructing...' : 'Record Statement'}
                  </button>
                </div>
              </form>
            </div>

            {/* Quiet Archival Log */}
            <div className="bg-white border border-[#D5D1C6] p-5 space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-wider text-[#66665D] border-b border-[#D5D1C6] pb-2">
                Interview Transcript ({turns.length} entries)
              </h3>
              <div className="space-y-3 max-h-72 overflow-y-auto text-xs">
                {turns.map((t, i) => (
                  <div key={i} className="pb-2 border-b border-[#ECE7DA] last:border-b-0">
                    <span className="font-mono uppercase text-[10px] text-[#66665D] block mb-0.5">
                      {t.role === 'agent' ? 'Investigator' : 'Witness'}
                    </span>
                    <p className="text-[#22221F] leading-relaxed">{t.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live Reconstructed Trail Dossier */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#D5D1C6] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D5D1C6] pb-4">
                <div>
                  <p className="font-mono text-xs uppercase text-[#66665D]">Editable Chronology</p>
                  <h2 className="font-serif text-2xl font-medium">Reconstructed Timeline</h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTimeline((prev) => [
                      ...prev,
                      {
                        id: `manual-${Date.now()}`,
                        timeLabel: 'Approx. time',
                        activity: 'Add recalled activity',
                        location: 'Location',
                        source: 'confirmed',
                        notes: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-[#D5D1C6] hover:bg-[#F5F2E9] cursor-pointer"
                >
                  <Plus size={13} />
                  Add Stop
                </button>
              </div>

              {timeline.length === 0 ? (
                <p className="text-sm text-[#66665D] py-4">
                  Submit your first witness statement on the left to build the chronological trail.
                </p>
              ) : (
                <div className="space-y-3">
                  {timeline.map((entry) => {
                    const isEditing = editingEntryId === entry.id;
                    return (
                      <div key={entry.id} className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/40 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span className="font-semibold text-[#22221F] tabular-nums">{entry.timeLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`archival-stamp text-[10px] ${
                                entry.source === 'confirmed' ? 'text-[#263A32]' : 'text-[#C4512D]'
                              }`}
                            >
                              {entry.source === 'confirmed' ? 'CONFIRMED FACT' : 'AI INFERENCE'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {entry.source === 'inferred' && (
                              <button
                                type="button"
                                onClick={() => updateTimelineEntry(entry.id, { source: 'confirmed' })}
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-[#263A32] hover:underline cursor-pointer"
                              >
                                <Check size={12} /> Confirm
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingEntryId(isEditing ? null : entry.id)}
                              className="text-[#66665D] hover:text-[#22221F] cursor-pointer"
                              aria-label="Edit timeline entry"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeTimelineEntry(entry.id)}
                              className="text-[#66665D] hover:text-[#C4512D] cursor-pointer"
                              aria-label="Delete timeline entry"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                            <input
                              type="text"
                              aria-label="Timeline stop IST time label"
                              value={entry.timeLabel}
                              onChange={(e) => updateTimelineEntry(entry.id, { timeLabel: e.target.value })}
                              className="px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D5D1C6]"
                            />
                            <input
                              type="text"
                              aria-label="Timeline stop location"
                              value={entry.location}
                              onChange={(e) => updateTimelineEntry(entry.id, { location: e.target.value })}
                              className="px-2.5 py-1.5 text-xs bg-white border border-[#D5D1C6]"
                            />
                            <input
                              type="text"
                              aria-label="Timeline stop activity"
                              value={entry.activity}
                              onChange={(e) => updateTimelineEntry(entry.id, { activity: e.target.value })}
                              className="px-2.5 py-1.5 text-xs bg-white border border-[#D5D1C6]"
                            />
                          </div>
                        ) : (
                          <>
                            <p className="text-sm font-medium text-[#22221F]">{entry.activity}</p>
                            <p className="text-xs font-mono text-[#66665D]">Location: {entry.location}</p>
                            {entry.notes && <p className="text-xs text-[#66665D]">{entry.notes}</p>}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Confirmed vs Uncertain */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#D5D1C6]">
                <div>
                  <p className="font-mono text-xs uppercase text-[#263A32] mb-2">Confirmed Information</p>
                  <ul className="space-y-1 text-xs text-[#22221F]">
                    {confirmedFacts.length === 0 ? (
                      <li className="text-[#66665D]">Pending witness statements.</li>
                    ) : (
                      confirmedFacts.map((f, idx) => <li key={idx}>· {f}</li>)
                    )}
                  </ul>
                </div>
                <div>
                  <p className="font-mono text-xs uppercase text-[#C4512D] mb-2">Uncertain Information</p>
                  <ul className="space-y-1 text-xs text-[#66665D]">
                    {uncertainInfo.length === 0 ? (
                      <li>No unresolved gaps flagged yet.</li>
                    ) : (
                      uncertainInfo.map((u, idx) => <li key={idx}>· {u}</li>)
                    )}
                  </ul>
                </div>
              </div>

              {/* Suggested Search Locations */}
              {suggestedLocations.length > 0 && (
                <div className="pt-4 border-t border-[#D5D1C6] space-y-3">
                  <p className="font-mono text-xs uppercase text-[#22221F]">Possible Search Locations</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {suggestedLocations.map((loc, idx) => (
                      <div key={idx} className="border border-[#D5D1C6] p-3 bg-[#F5F2E9]/50 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold flex items-center gap-1.5">
                            <MapPin size={12} className="text-[#C4512D]" />
                            {loc.placeName}
                          </span>
                          <span className="font-mono text-[10px] uppercase text-[#66665D]">{loc.priority}</span>
                        </div>
                        <p className="text-xs text-[#66665D] leading-snug">{loc.reasoning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[#D5D1C6] flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-[#66665D]">
                  Ready to open an official investigation file from this reconstructed trail?
                </span>
                <button
                  type="button"
                  onClick={handleGenerateReport}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] cursor-pointer"
                >
                  Generate Lost-Item Report
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
