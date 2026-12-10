import { useState } from 'react';
import { ArrowRight, Check, Lock, MapPin, ShieldCheck } from 'lucide-react';
import {
  DigitalPassportIllustration,
  ForensicDetectiveIllustration,
  MemoryReconstructionIllustration,
  OwnershipVerificationIllustration,
  TraceWordmark,
} from './TraceBrand.tsx';

interface LandingPageProps {
  onReportLost: () => void;
  onReportFound: () => void;
  onSignIn: () => void;
}

interface HeroHotspot {
  id: 'brass-chip' | 'leather-strap' | 'lens-hood' | 'top-plate';
  index: string;
  label: string;
  category: string;
  detail: string;
  lostPos: { x: number; y: number };
  foundPos: { x: number; y: number };
}

const HERO_HOTSPOTS: HeroHotspot[] = [
  {
    id: 'brass-chip',
    index: '01',
    label: 'Brass Corner Scratch',
    category: 'Distinctive Marking',
    detail:
      'Irregular brass paint wear along the upper-left corner plate appears identically in both the owner’s pre-loss photo and the station bench intake angle.',
    lostPos: { x: 31, y: 39 },
    foundPos: { x: 31, y: 39 },
  },
  {
    id: 'leather-strap',
    index: '02',
    label: 'Cognac Riveted Strap',
    category: 'Material & Color',
    detail:
      'Hand-worn cognac leather strap with brass eyelets and edge creasing matches across both lighting conditions.',
    lostPos: { x: 18, y: 52 },
    foundPos: { x: 36, y: 78 },
  },
  {
    id: 'lens-hood',
    index: '03',
    label: 'Vented 35mm Lens Hood',
    category: 'Object Geometry',
    detail:
      'Black anodized rectangular-cutout lens hood and silver aperture ring match the exact structural silhouette.',
    lostPos: { x: 50, y: 63 },
    foundPos: { x: 53, y: 65 },
  },
  {
    id: 'top-plate',
    index: '04',
    label: 'Silver Top-Plate Dials',
    category: 'Brand & Hardware',
    detail:
      'Brushed silver chrome top housing, knurled shutter dial, and curved wind lever align across both camera angles.',
    lostPos: { x: 58, y: 33 },
    foundPos: { x: 61, y: 40 },
  },
];

type ChannelKey = 'image' | 'description' | 'location' | 'time' | 'marks';
type JourneyStage = 'reported' | 'matched' | 'verified' | 'recovered';

interface DemoCaseStudy {
  id: 'camera' | 'headphones';
  label: string;
  lostCaseNo: string;
  foundCaseNo: string;
  itemTitle: string;
  lostPhoto: string;
  lostPhotoAlt: string;
  lostAngleNote: string;
  foundPhoto: string;
  foundPhotoAlt: string;
  foundAngleNote: string;
  lostReportSummary: string;
  lostLocation: string;
  foundLocation: string;
  lostTime: string;
  foundTime: string;
  channels: Record<ChannelKey, { label: string; score: number; weight: number; detail: string }>;
  matchingCharacteristics: string[];
  conflictingOrMissing: string[];
  verificationDemo: {
    questions: Array<{ prompt: string; claimantReply: string; assessment: string }>;
    consistencyScore: number;
    riskLabel: string;
  };
  recoveryDemo: {
    handoffSite: string;
    handoffWindow: string;
    custodyNote: string;
  };
}

const DEMO_STUDIES: DemoCaseStudy[] = [
  {
    id: 'camera',
    label: 'Sample A · 35mm Camera',
    lostCaseNo: 'DEMO-L-0104',
    foundCaseNo: 'DEMO-F-0118',
    itemTitle: 'Silver 35mm Rangefinder Camera with Cognac Strap',
    lostPhoto: '/src/assets/images/evidence_leather_camera_1796879184510.jpg',
    lostPhotoAlt: 'Sample lost 35mm rangefinder camera photographed from a low front angle on warm paper',
    lostAngleNote: 'Front three-quarter view · Owner desk intake',
    foundPhoto: '/src/assets/images/evidence_camera_angle_two_1796880077483.jpg',
    foundPhotoAlt: 'Sample found 35mm rangefinder camera photographed from an overhead angle on a station bench',
    foundAngleNote: 'High top-down view · Station bench intake',
    lostReportSummary:
      'Owner reported misplacing a vintage silver and black 35mm rangefinder camera with a cognac leather strap and a noticeable brass corner chip while changing platforms at Secunderabad Junction.',
    lostLocation: 'Secunderabad Junction Concourse, Hyderabad · 02:20 PM IST',
    foundLocation: 'Platform 1 Bench, Secunderabad Station · 04:05 PM IST',
    lostTime: '08/12/2026 · 02:20 PM IST',
    foundTime: '08/12/2026 · 04:05 PM IST',
    channels: {
      image: {
        label: 'Image Evidence',
        score: 33,
        weight: 35,
        detail: 'Silver top plate, black vulcanite body, vented 35mm lens hood, and cognac strap match across different angles.',
      },
      description: {
        label: 'Description Similarity',
        score: 17,
        weight: 20,
        detail: 'Both reports cite mechanical rangefinder controls, cognac leather strap, and corner brass wear.',
      },
      location: {
        label: 'Location Proximity',
        score: 14,
        weight: 15,
        detail: '400 m apart inside Secunderabad Railway Station (Telangana · PIN 500003).',
      },
      time: {
        label: 'Time Compatibility',
        score: 10,
        weight: 10,
        detail: 'Found 1 hour 45 minutes after the owner’s last confirmed possession in IST.',
      },
      marks: {
        label: 'Distinctive Markings',
        score: 18,
        weight: 20,
        detail: 'Brass-exposed paint chip on upper-left plate corroborated across both angles.',
      },
    },
    matchingCharacteristics: [
      'Brass-exposed corner wear near top-left frame lever',
      'Cognac leather strap with brass rivets and edge patina',
      'Vented 35mm black metal lens hood attached',
      'Recovered within 1 hr 45 min and 400 m inside Secunderabad Junction',
    ],
    conflictingOrMissing: [
      'Serial number omitted from public listing; held privately for Agent 4 verification',
    ],
    verificationDemo: {
      questions: [
        {
          prompt: 'What type and frame count of film is currently loaded inside the camera?',
          claimantReply: 'Black-and-white Ilford HP5 400, around frame 18 or 19.',
          assessment: 'Matches finder’s private inspection note (Ilford HP5, counter at 19).',
        },
        {
          prompt: 'Describe the accessory inside the front lens filter thread or cap.',
          claimantReply: 'A small yellow contrast filter ring screwed onto the lens.',
          assessment: 'Corroborated; detail was not visible in public dossier.',
        },
        {
          prompt: 'What number is engraved on the top accessory shoe mount?',
          claimantReply: 'Serial ends in 4508.',
          assessment: 'Exact suffix match with holder’s confidential record (1024508).',
        },
      ],
      consistencyScore: 96,
      riskLabel: 'Low Fraud Risk (Sample Result)',
    },
    recoveryDemo: {
      handoffSite: 'Secunderabad Junction RPF Lost Property & Station Master Desk',
      handoffWindow: 'Same-day pickup · 05:30 PM – 06:15 PM IST',
      custodyNote: 'Sample demonstration completed: ownership confirmed without exposing private notes publicly.',
    },
  },
  {
    id: 'headphones',
    label: 'Sample B · Wireless Headphones',
    lostCaseNo: 'DEMO-L-0219',
    foundCaseNo: 'DEMO-F-0231',
    itemTitle: 'Matte Charcoal Headphones with Terracotta Triangle Decal',
    lostPhoto: '/src/assets/images/evidence_headphones_case_1796879184567.jpg',
    lostPhotoAlt: 'Sample lost matte charcoal wireless headphones standing upright on a travertine table',
    lostAngleNote: 'Standing side view · Study desk reference',
    foundPhoto: '/src/assets/images/evidence_headphones_angle_two_1796880077114.jpg',
    foundPhotoAlt: 'Sample found matte charcoal wireless headphones folded flat on a metro transit seat',
    foundAngleNote: 'Folded top-down view · Metro coach intake',
    lostReportSummary:
      'Owner reported leaving matte charcoal over-ear wireless headphones with a small terracotta geometric triangle sticker on the right earcup during the morning Purple Line Metro commute.',
    lostLocation: 'Indiranagar Namma Metro Gate B, Bengaluru · 08:05 AM IST',
    foundLocation: 'Namma Metro Purple Line Coach 3 · 08:30 AM IST',
    lostTime: '07/12/2026 · 08:05 AM IST',
    foundTime: '07/12/2026 · 08:30 AM IST',
    channels: {
      image: {
        label: 'Image Evidence',
        score: 32,
        weight: 35,
        detail: 'Matte charcoal earcup finish, headband hinge geometry, and terracotta decal align across both views.',
      },
      description: {
        label: 'Description Similarity',
        score: 16,
        weight: 20,
        detail: 'Shared mentions of over-ear wireless model, matte black housing, and geometric sticker.',
      },
      location: {
        label: 'Location Proximity',
        score: 15,
        weight: 15,
        detail: 'Recovered 650 m along the Indiranagar–MG Road Purple Line Metro corridor (Bengaluru · PIN 560038).',
      },
      time: {
        label: 'Time Compatibility',
        score: 10,
        weight: 10,
        detail: 'Found 25 minutes after boarding window in IST.',
      },
      marks: {
        label: 'Distinctive Markings',
        score: 18,
        weight: 20,
        detail: 'Terracotta triangular decal placement on outer earcup matches both angles.',
      },
    },
    matchingCharacteristics: [
      'Terracotta geometric triangle decal on outer earcup',
      'Matte charcoal headband and oval synthetic leather pads',
      'Reported along identical Bengaluru Purple Line Metro corridor',
    ],
    conflictingOrMissing: [
      'Braided USB-C cable photographed on owner desk was not found on metro seat',
    ],
    verificationDemo: {
      questions: [
        {
          prompt: 'What custom Bluetooth pairing name appears when these headphones power on?',
          claimantReply: 'Assigned as "Ananya-Studio-WH" in device settings.',
          assessment: 'Matches finder’s private device check.',
        },
        {
          prompt: 'Which side has a minor seam nick on the inner earcup foam?',
          claimantReply: 'Inner right earcup near the bottom seam.',
          assessment: 'Consistent with unphotographed inner wear.',
        },
        {
          prompt: 'Were the headphones left inside a hard shell case or loose?',
          claimantReply: 'Loose, folded flat without the hard case.',
          assessment: 'Matches metro coach intake condition.',
        },
      ],
      consistencyScore: 94,
      riskLabel: 'Low Fraud Risk (Sample Result)',
    },
    recoveryDemo: {
      handoffSite: 'Indiranagar Namma Metro Station Customer Care & Lost Property Counter',
      handoffWindow: 'Next morning · 09:00 AM – 12:00 PM IST',
      custodyNote: 'Sample demonstration completed: rightful owner verified prior to pickup release.',
    },
  },
];

export function LandingPage({ onReportLost, onReportFound, onSignIn }: LandingPageProps) {
  const [activeHotspotId, setActiveHotspotId] = useState<HeroHotspot['id']>('brass-chip');
  const [selectedDemoId, setSelectedDemoId] = useState<'camera' | 'headphones'>('camera');
  const [journeyStage, setJourneyStage] = useState<JourneyStage>('matched');
  const [inspectedChannel, setInspectedChannel] = useState<ChannelKey>('image');
  const [simulateMissingPhoto, setSimulateMissingPhoto] = useState(false);

  const activeHotspot = HERO_HOTSPOTS.find((h) => h.id === activeHotspotId) || HERO_HOTSPOTS[0];
  const demo = DEMO_STUDIES.find((d) => d.id === selectedDemoId) || DEMO_STUDIES[0];

  const imageScore = simulateMissingPhoto ? 0 : demo.channels.image.score;
  const compositeScore =
    imageScore +
    demo.channels.description.score +
    demo.channels.location.score +
    demo.channels.time.score +
    demo.channels.marks.score;
  const coverage = simulateMissingPhoto ? 65 : 100;

  const channelEntries: Array<{ key: ChannelKey; label: string; score: number; weight: number; detail: string }> = [
    { key: 'image', ...demo.channels.image, score: imageScore },
    { key: 'description', ...demo.channels.description },
    { key: 'location', ...demo.channels.location },
    { key: 'time', ...demo.channels.time },
    { key: 'marks', ...demo.channels.marks },
  ];
  const activeChannel = channelEntries.find((c) => c.key === inspectedChannel) || channelEntries[0];

  return (
    <div className="bg-[#F5F2E9] text-[#22221F]">
      {/* HERO SECTION */}
      <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24 border-b border-[#D5D1C6]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="font-mono text-xs tracking-[0.2em] uppercase text-[#66665D]">
              The Intelligent Recovery Bureau
            </p>
            <h1
              className="font-serif font-semibold text-[#22221F] leading-[1.06] tracking-tight"
              style={{ fontSize: 'clamp(2.5rem, 4.4vw, 4rem)', textWrap: 'balance' }}
            >
              Every lost object leaves a trail.
            </h1>
            <p className="text-base lg:text-lg text-[#66665D] leading-relaxed max-w-[54ch]">
              TRACE AI pairs forensic multimodal vision with structured witness interviews, private digital item
              passports, and privacy-preserving ownership verification—turning fragmented recollections into verifiable
              recoveries.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onReportLost}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#C4512D] text-white text-sm font-semibold hover:bg-[#a84222] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Report a lost item
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={onReportFound}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white border border-[#22221F] text-[#22221F] text-sm font-semibold hover:bg-[#ECE7DA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Report a found item
              </button>
            </div>

            <div className="pt-6 border-t border-[#D5D1C6] grid grid-cols-3 gap-4 sm:gap-6 max-w-lg">
              <div>
                <p className="font-mono text-xs text-[#66665D] uppercase tracking-wider">Architecture</p>
                <p className="font-serif text-base font-medium mt-1">4 Forensic Agents</p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#66665D] uppercase tracking-wider">Scoring</p>
                <p className="font-serif text-base font-medium mt-1">5 Weighted Channels</p>
              </div>
              <div>
                <p className="font-mono text-xs text-[#66665D] uppercase tracking-wider">Custody</p>
                <p className="font-serif text-base font-medium mt-1">Privacy-Preserving Verification</p>
              </div>
            </div>
          </div>

          {/* Interactive Multi-Angle Evidence-Board Demonstration */}
          <div className="lg:col-span-6">
            <div className="paper-surface border border-[#D5D1C6] p-5 lg:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D5D1C6]">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#C4512D]">
                  Interactive Demonstration · Sample Evidence Board
                </span>
                <span className="archival-stamp text-[10px] text-[#66665D]">
                  Illustrative Only
                </span>
              </div>

              {/* Dual-angle comparison with SVG connection lines & interactive hotspots */}
              <div className="relative bg-[#F5F2E9] border border-[#D5D1C6] p-3 sm:p-4">
                {/* Connecting SVG lines bridging the two angles */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="hidden sm:block pointer-events-none absolute inset-0 w-full h-full z-10"
                  aria-hidden="true"
                >
                  {HERO_HOTSPOTS.map((spot) => {
                    const isActive = spot.id === activeHotspotId;
                    const x1 = 4 + spot.lostPos.x * 0.43;
                    const y1 = 10 + spot.lostPos.y * 0.72;
                    const x2 = 53 + spot.foundPos.x * 0.43;
                    const y2 = 10 + spot.foundPos.y * 0.72;
                    return (
                      <path
                        key={spot.id}
                        d={`M ${x1} ${y1} C 48 ${y1}, 52 ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={isActive ? '#C4512D' : '#263A32'}
                        strokeWidth={isActive ? '0.6' : '0.35'}
                        strokeDasharray={isActive ? 'none' : '1.4 1.4'}
                        opacity={isActive ? 0.95 : 0.35}
                      />
                    );
                  })}
                </svg>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 relative z-20">
                  {/* Lost Intake Angle */}
                  <div className="bg-white border border-[#D5D1C6] p-2.5 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#66665D]">
                      <span className="text-[#C4512D] font-semibold">LOST ANGLE · DEMO-0104</span>
                      <span>DESK VIEW</span>
                    </div>
                    <div className="relative aspect-[4/3] overflow-hidden border border-[#D5D1C6]">
                      <img
                        src="/src/assets/images/evidence_leather_camera_1796879184510.jpg"
                        alt="Sample lost vintage rangefinder camera shown from a front desk angle"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {HERO_HOTSPOTS.map((spot) => {
                        const isActive = spot.id === activeHotspotId;
                        return (
                          <button
                            key={spot.id}
                            type="button"
                            onClick={() => setActiveHotspotId(spot.id)}
                            onMouseEnter={() => setActiveHotspotId(spot.id)}
                            aria-label={`Inspect ${spot.label} on lost photograph`}
                            aria-pressed={isActive}
                            style={{ left: `${spot.lostPos.x}%`, top: `${spot.lostPos.y}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 font-mono text-[10px] font-semibold border transition-transform cursor-pointer flex items-center justify-center ${
                              isActive
                                ? 'bg-[#C4512D] text-white border-white scale-110 z-30'
                                : 'bg-white/95 text-[#22221F] border-[#22221F] hover:scale-105'
                            }`}
                          >
                            {spot.index}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Found Intake Angle */}
                  <div className="bg-white border border-[#D5D1C6] p-2.5 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#66665D]">
                      <span className="text-[#263A32] font-semibold">FOUND ANGLE · DEMO-0118</span>
                      <span>BENCH VIEW</span>
                    </div>
                    <div className="relative aspect-[4/3] overflow-hidden border border-[#D5D1C6]">
                      <img
                        src="/src/assets/images/evidence_camera_angle_two_1796880077483.jpg"
                        alt="Sample found vintage rangefinder camera shown from a high station bench angle"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {HERO_HOTSPOTS.map((spot) => {
                        const isActive = spot.id === activeHotspotId;
                        return (
                          <button
                            key={spot.id}
                            type="button"
                            onClick={() => setActiveHotspotId(spot.id)}
                            onMouseEnter={() => setActiveHotspotId(spot.id)}
                            aria-label={`Inspect ${spot.label} on found photograph`}
                            aria-pressed={isActive}
                            style={{ left: `${spot.foundPos.x}%`, top: `${spot.foundPos.y}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 font-mono text-[10px] font-semibold border transition-transform cursor-pointer flex items-center justify-center ${
                              isActive
                                ? 'bg-[#263A32] text-white border-white scale-110 z-30'
                                : 'bg-white/95 text-[#22221F] border-[#22221F] hover:scale-105'
                            }`}
                          >
                            {spot.index}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Hotspot Selector Buttons & Active Callout */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {HERO_HOTSPOTS.map((spot) => {
                  const isActive = spot.id === activeHotspotId;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => setActiveHotspotId(spot.id)}
                      aria-pressed={isActive}
                      className={`px-2.5 py-2 text-left border text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#22221F] text-white border-[#22221F]'
                          : 'bg-[#F5F2E9]/70 text-[#22221F] border-[#D5D1C6] hover:bg-[#ECE7DA]'
                      }`}
                    >
                      <span className="font-mono text-[10px] block opacity-80">{spot.index}</span>
                      <span className="font-medium truncate block">{spot.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#F5F2E9] border border-[#D5D1C6] p-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-[#C4512D] font-semibold">
                    HOTSPOT {activeHotspot.index} · {activeHotspot.label.toUpperCase()}
                  </span>
                  <span className="text-[#263A32]">{activeHotspot.category}</span>
                </div>
                <p className="text-xs text-[#22221F] leading-relaxed">{activeHotspot.detail}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOUR SPECIALIZED AI AGENTS */}
      <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 py-20 border-b border-[#D5D1C6]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 mb-14">
          <div className="lg:col-span-5">
            <p className="font-mono text-xs tracking-[0.18em] uppercase text-[#C4512D] mb-2">
              Specialized Intelligence
            </p>
            <h2 className="font-serif text-3xl lg:text-4xl font-semibold leading-tight" style={{ textWrap: 'balance' }}>
              Four agents built like a forensic investigation bureau.
            </h2>
          </div>
          <div className="lg:col-span-7 flex items-end">
            <p className="text-[#66665D] leading-relaxed max-w-[60ch]">
              Instead of relying on keyword searches and unverified messages, TRACE separates visual evidence matching,
              memory recall, pre-loss item registration, and ownership verification into four clear, auditable steps.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 border-t border-[#D5D1C6]">
          <div className="py-8 md:pr-10 border-b md:border-r border-[#D5D1C6] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#66665D] mb-1.5">01 · Agent One</p>
                <h3 className="font-serif text-2xl font-medium">Forensic Detective</h3>
              </div>
              <ForensicDetectiveIllustration />
            </div>
            <p className="text-sm text-[#66665D] leading-relaxed">
              Examines photos and descriptions to spot brand details, colors, scratches, stickers, and damage—then
              compares lost and found reports using five clear evidence weights so missing details never inflate a
              score.
            </p>
            <p className="font-mono text-xs text-[#263A32]">
              Image 35% · Description 20% · Markings 20% · Location 15% · Time 10%
            </p>
          </div>

          <div className="py-8 md:pl-10 border-b border-[#D5D1C6] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#66665D] mb-1.5">02 · Agent Two</p>
                <h3 className="font-serif text-2xl font-medium">Memory Reconstruction</h3>
              </div>
              <MemoryReconstructionIllustration />
            </div>
            <p className="text-sm text-[#66665D] leading-relaxed">
              Guides you through calm, step-by-step questions about where you went and what you carried, building an
              editable timeline that clearly separates facts you remember from suggested search areas.
            </p>
            <p className="font-mono text-xs text-[#263A32]">
              Confirmed facts vs. suggested possibilities · Editable timeline
            </p>
          </div>

          <div className="py-8 md:pr-10 border-b md:border-b-0 md:border-r border-[#D5D1C6] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#66665D] mb-1.5">03 · Agent Three</p>
                <h3 className="font-serif text-2xl font-medium">Digital Item Fingerprint</h3>
              </div>
              <DigitalPassportIllustration />
            </div>
            <p className="text-sm text-[#66665D] leading-relaxed">
              Lets you save multi-angle photos, custom wear annotations, and private proof in a personal Digital Item
              Vault before anything is lost—making future matching faster while keeping private details hidden.
            </p>
            <p className="font-mono text-xs text-[#263A32]">
              Private owner custody · Supporting visual passport
            </p>
          </div>

          <div className="py-8 md:pl-10 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#66665D] mb-1.5">04 · Agent Four</p>
                <h3 className="font-serif text-2xl font-medium">Ownership Verification &amp; Fraud Detection</h3>
              </div>
              <OwnershipVerificationIllustration />
            </div>
            <p className="text-sm text-[#66665D] leading-relaxed">
              Creates private questions based on details only the true owner would know—checking answers for accuracy
              and spotting guesswork or suspicious claims before arranging a safe, neutral handoff.
            </p>
            <p className="font-mono text-xs text-[#263A32]">
              Privacy-preserving challenge · Consistency &amp; fraud screening
            </p>
          </div>
        </div>
      </section>

      {/* HOW AN INVESTIGATION WORKS */}
      <section className="max-w-[1200px] mx-auto px-6 py-18 border-b border-[#D5D1C6]">
        <p className="font-mono text-xs tracking-[0.18em] uppercase text-[#66665D] mb-2">
          Investigation Protocol
        </p>
        <h2 className="font-serif text-3xl font-semibold mb-10">How an investigation proceeds</h2>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 lg:gap-8">
          {[
            {
              step: 'Stage 01',
              title: 'Forensic Intake',
              desc: 'Upload a photograph or begin a Memory Reconstruction interview. Agent 1 logs physical traits without inventing unstated details.',
            },
            {
              step: 'Stage 02',
              title: 'Weighted Comparison',
              desc: 'Compatible lost and found dossiers are scored across five channels, keeping missing evidence clearly visible.',
            },
            {
              step: 'Stage 03',
              title: 'Evidence Board Review',
              desc: 'Inspect matching traits, conflicting attributes, and timeline alignment side by side before opening verification.',
            },
            {
              step: 'Stage 04',
              title: 'Challenge & Recovery',
              desc: 'Agent 4 tests private ownership knowledge, screens for fraud risk, and coordinates a neutral-site handoff.',
            },
          ].map((item) => (
            <div key={item.step} className="paper-surface border border-[#D5D1C6] p-6">
              <p className="font-mono text-xs text-[#C4512D] mb-2">{item.step}</p>
              <h3 className="font-serif text-xl font-medium mb-2">{item.title}</h3>
              <p className="text-sm text-[#66665D] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* INTERACTIVE SAMPLE INVESTIGATION JOURNEY */}
      <section id="demonstration" className="max-w-[1200px] mx-auto px-6 py-20 border-b border-[#D5D1C6]">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div>
            <p className="font-mono text-xs tracking-[0.18em] uppercase text-[#C4512D] mb-2">
              Interactive Sample Investigation · Demonstration Data Only
            </p>
            <h2 className="font-serif text-3xl font-semibold" style={{ textWrap: 'balance' }}>
              Follow a sample case from loss report to verified recovery
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DEMO_STUDIES.map((study) => (
              <button
                key={study.id}
                type="button"
                onClick={() => setSelectedDemoId(study.id)}
                aria-pressed={selectedDemoId === study.id}
                className={`px-3.5 py-2 text-xs font-mono border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDemoId === study.id
                    ? 'bg-[#22221F] text-white border-[#22221F]'
                    : 'bg-white text-[#22221F] border-[#D5D1C6] hover:bg-[#ECE7DA]'
                }`}
              >
                {study.label}
              </button>
            ))}
          </div>
        </div>

        {/* Journey Stepper */}
        <div className="grid grid-cols-2 md:grid-cols-4 border border-b-0 border-[#D5D1C6] bg-[#ECE7DA]/60">
          {(
            [
              { id: 'reported', num: '01', label: 'Lost Report' },
              { id: 'matched', num: '02', label: 'Forensic Match' },
              { id: 'verified', num: '03', label: 'Ownership Verification' },
              { id: 'recovered', num: '04', label: 'Safe Recovery' },
            ] as const
          ).map((step) => {
            const active = journeyStage === step.id;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setJourneyStage(step.id)}
                aria-pressed={active}
                className={`px-4 py-3.5 text-left border-b md:border-r last:border-r-0 border-[#D5D1C6] transition-colors cursor-pointer ${
                  active ? 'bg-white text-[#22221F]' : 'text-[#66665D] hover:bg-white/60'
                }`}
              >
                <span className="font-mono text-[10px] uppercase tracking-wider block text-[#C4512D]">
                  Stage {step.num}
                </span>
                <span className="font-serif text-sm sm:text-base font-medium">{step.label}</span>
              </button>
            );
          })}
        </div>

        <div className="paper-surface border border-[#D5D1C6] p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#D5D1C6] font-mono text-xs text-[#66665D]">
            <span>
              ILLUSTRATIVE RECORD · {demo.lostCaseNo} ↔ {demo.foundCaseNo}
            </span>
            <span className="archival-stamp text-[10px] text-[#263A32]">
              Demonstration Data · Not Real User Records
            </span>
          </div>

          {journeyStage === 'reported' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50">
                <img
                  src={demo.lostPhoto}
                  alt={demo.lostPhotoAlt}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover border border-[#D5D1C6] mb-3"
                />
                <p className="font-mono text-[11px] text-[#66665D]">{demo.lostAngleNote}</p>
              </div>
              <div className="lg:col-span-7 space-y-4">
                <p className="font-mono text-xs uppercase text-[#C4512D]">
                  Stage 01 · Owner Intake ({demo.lostCaseNo})
                </p>
                <h3 className="font-serif text-2xl font-semibold">{demo.itemTitle}</h3>
                <p className="text-sm text-[#66665D] leading-relaxed">{demo.lostReportSummary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#D5D1C6] text-xs font-mono">
                  <div>
                    <span className="text-[#66665D] block">LAST CONFIRMED LOCATION</span>
                    <span className="text-[#22221F] font-medium">{demo.lostLocation}</span>
                  </div>
                  <div>
                    <span className="text-[#66665D] block">REPORTED TIMESTAMP</span>
                    <span className="text-[#22221F] font-medium tabular-nums">{demo.lostTime}</span>
                  </div>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setJourneyStage('matched')}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#22221F] text-white text-xs font-semibold hover:bg-[#C4512D] transition-colors cursor-pointer"
                  >
                    Proceed to Forensic Match
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {journeyStage === 'matched' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Multi-Angle Comparison */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50">
                  <div className="flex items-center justify-between font-mono text-xs text-[#66665D] mb-3">
                    <span>LOST ANGLE</span>
                    <span>{demo.lostCaseNo}</span>
                  </div>
                  {simulateMissingPhoto ? (
                    <div className="aspect-[4/3] border border-dashed border-[#D5D1C6] bg-[#F5F2E9] flex flex-col items-center justify-center p-4 text-center mb-3">
                      <span className="font-mono text-xs text-[#C4512D] uppercase mb-1">Evidence Missing</span>
                      <span className="text-xs text-[#66665D]">
                        No photograph uploaded; image channel scores 0/35 and lowers coverage.
                      </span>
                    </div>
                  ) : (
                    <img
                      src={demo.lostPhoto}
                      alt={demo.lostPhotoAlt}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover border border-[#D5D1C6] mb-3"
                    />
                  )}
                  <p className="font-serif text-base font-medium mb-1">{demo.itemTitle}</p>
                  <p className="font-mono text-xs text-[#66665D] flex items-center gap-1.5">
                    <MapPin size={12} /> {demo.lostLocation}
                  </p>
                </div>

                <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50">
                  <div className="flex items-center justify-between font-mono text-xs text-[#263A32] mb-3">
                    <span>FOUND ANGLE</span>
                    <span>{demo.foundCaseNo}</span>
                  </div>
                  <img
                    src={demo.foundPhoto}
                    alt={demo.foundPhotoAlt}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover border border-[#D5D1C6] mb-3"
                  />
                  <p className="font-serif text-base font-medium mb-1">{demo.itemTitle}</p>
                  <p className="font-mono text-xs text-[#66665D] flex items-center gap-1.5">
                    <MapPin size={12} /> {demo.foundLocation}
                  </p>
                </div>

                <div className="sm:col-span-2 border-t border-[#D5D1C6] pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-wider text-[#263A32] mb-2">
                      Matching Characteristics
                    </p>
                    <ul className="space-y-1.5 text-sm text-[#22221F]">
                      {demo.matchingCharacteristics.map((item) => (
                        <li key={item} className="leading-snug">
                          · {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-mono text-xs uppercase tracking-wider text-[#C4512D] mb-2">
                      Missing or Held Evidence
                    </p>
                    <ul className="space-y-1.5 text-sm text-[#66665D]">
                      {simulateMissingPhoto && (
                        <li className="text-[#C4512D]">
                          · Lost photograph unavailable — image weight (35%) unverified.
                        </li>
                      )}
                      {demo.conflictingOrMissing.map((item) => (
                        <li key={item} className="leading-snug">
                          · {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Right: Interactive 5-Channel Evidence Inspector */}
              <div className="lg:col-span-5 border border-[#D5D1C6] p-6 bg-[#F5F2E9]/40 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase text-[#66665D]">Sample Score Breakdown</span>
                  <button
                    type="button"
                    onClick={() => setSimulateMissingPhoto((v) => !v)}
                    aria-pressed={simulateMissingPhoto}
                    className={`px-2.5 py-1 text-[11px] font-mono border transition-colors cursor-pointer ${
                      simulateMissingPhoto
                        ? 'bg-[#C4512D] text-white border-[#C4512D]'
                        : 'bg-white text-[#22221F] border-[#D5D1C6] hover:bg-[#ECE7DA]'
                    }`}
                  >
                    {simulateMissingPhoto ? 'Missing Photo Active' : 'Simulate Missing Photo'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4 pb-4 border-b border-[#D5D1C6]">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
                      Sample Evidence Score
                    </p>
                    <p className="font-mono text-3xl font-semibold text-[#22221F] tabular-nums mt-1">
                      {compositeScore}
                      <span className="text-sm text-[#66665D]">/100</span>
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
                      Evidence Coverage
                    </p>
                    <p className="font-mono text-3xl font-semibold text-[#263A32] tabular-nums mt-1">
                      {coverage}%
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {channelEntries.map((ch) => {
                    const isSelected = ch.key === inspectedChannel;
                    return (
                      <button
                        key={ch.key}
                        type="button"
                        onClick={() => setInspectedChannel(ch.key)}
                        aria-pressed={isSelected}
                        className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-white border-[#22221F]'
                            : 'bg-transparent border-transparent hover:bg-white/60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono mb-1">
                          <span className="text-[#22221F] font-medium">{ch.label}</span>
                          <span className="tabular-nums text-[#66665D]">
                            {ch.score}/{ch.weight} pts
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#ECE7DA] overflow-hidden">
                          <div
                            className="h-full transition-all duration-200"
                            style={{
                              width: `${(ch.score / ch.weight) * 100}%`,
                              backgroundColor: ch.score === 0 ? '#D5D1C6' : '#263A32',
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="bg-white border border-[#D5D1C6] p-3.5 text-xs space-y-1">
                  <p className="font-mono uppercase text-[#263A32]">
                    Inspected Category · {activeChannel.label}
                  </p>
                  <p className="text-[#22221F] leading-relaxed">
                    {activeChannel.score === 0
                      ? 'Missing evidence on lost report; zero points awarded rather than inflating the score.'
                      : activeChannel.detail}
                  </p>
                </div>

                <p className="text-[11px] text-[#66665D] leading-relaxed">
                  Sample values demonstrate the five-channel scoring model and are not a probability of ownership.
                </p>
              </div>
            </div>
          )}

          {journeyStage === 'verified' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F5F2E9] border border-[#D5D1C6] p-4 font-mono text-xs">
                <span>AGENT 4 · PRIVACY-PRESERVING CHALLENGE (SAMPLE)</span>
                <span className="text-[#263A32] font-semibold">
                  Consistency: {demo.verificationDemo.consistencyScore}/100 · {demo.verificationDemo.riskLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {demo.verificationDemo.questions.map((q, idx) => (
                  <div key={q.prompt} className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/40 space-y-3">
                    <p className="font-mono text-[11px] uppercase text-[#66665D]">Challenge 0{idx + 1}</p>
                    <p className="font-serif text-base font-medium text-[#22221F]">{q.prompt}</p>
                    <div className="border-t border-[#D5D1C6] pt-2.5 text-xs space-y-1.5">
                      <p className="text-[#22221F]">
                        <strong>Sample Claimant Reply:</strong> {q.claimantReply}
                      </p>
                      <p className="text-[#263A32] font-mono text-[11px]">{q.assessment}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setJourneyStage('recovered')}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#263A32] text-white text-xs font-semibold hover:bg-[#1a2923] transition-colors cursor-pointer"
                >
                  View Safe Recovery Handoff
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {journeyStage === 'recovered' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-8 space-y-4">
                <div className="inline-flex items-center gap-2 font-mono text-xs uppercase text-[#263A32]">
                  <Check size={15} />
                  Stage 04 · Sample Handoff &amp; Closure
                </div>
                <h3 className="font-serif text-2xl font-semibold">{demo.itemTitle}</h3>
                <p className="text-sm text-[#66665D] leading-relaxed">{demo.recoveryDemo.custodyNote}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#D5D1C6] text-xs font-mono">
                  <div>
                    <span className="text-[#66665D] block">NEUTRAL EXCHANGE SITE</span>
                    <span className="text-[#22221F] font-medium">{demo.recoveryDemo.handoffSite}</span>
                  </div>
                  <div>
                    <span className="text-[#66665D] block">SCHEDULED WINDOW</span>
                    <span className="text-[#22221F] font-medium">{demo.recoveryDemo.handoffWindow}</span>
                  </div>
                </div>
              </div>
              <div className="md:col-span-4 border border-[#D5D1C6] p-5 bg-[#F5F2E9] text-center space-y-3">
                <span className="archival-stamp text-xs text-[#263A32]">DEMO · RECOVERED</span>
                <p className="text-xs text-[#66665D] leading-relaxed">
                  Illustrative walkthrough only. Sign in to file or inspect real cases in the Recovery Bureau.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2 bg-[#22221F] text-white text-xs font-semibold hover:bg-[#C4512D] transition-colors cursor-pointer"
                >
                  Open Real Bureau Workspace
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* PRIVACY-PRESERVING OWNERSHIP VERIFICATION & TRUST */}
      <section id="vault-overview" className="max-w-[1200px] mx-auto px-6 py-20 border-b border-[#D5D1C6]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#263A32]">
              <ShieldCheck size={15} />
              Privacy-Preserving Verification
            </div>
            <h2 className="font-serif text-3xl font-semibold">
              Verify rightful owners without exposing private evidence
            </h2>
            <p className="text-sm text-[#66665D] leading-relaxed">
              When a potential match appears, finders do not have to guess who is telling the truth—and owners never
              have to broadcast serial numbers publicly. Agent 4 generates three targeted challenge questions from
              sealed private observations and scores claimant replies for specificity, consistency, and fraud signals.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#263A32] text-white text-sm font-semibold hover:bg-[#1b2a24] transition-colors cursor-pointer"
              >
                Enter Recovery Bureau
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 paper-surface border border-[#D5D1C6] p-8 space-y-6">
            <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#C4512D]">
              <Lock size={14} />
              Privacy &amp; Data Custody Principles
            </div>
            <div className="space-y-4 text-sm text-[#66665D] leading-relaxed">
              <p>
                <strong className="text-[#22221F] font-semibold">Isolated Digital Item Vault:</strong> Pre-registered
                passports, serial numbers, and purchase evidence remain readable strictly by your authenticated account.
              </p>
              <p>
                <strong className="text-[#22221F] font-semibold">No Continuous Tracking:</strong> Witness interviews
                reconstruct timelines solely from what you choose to share during an investigation—never via background
                GPS monitoring.
              </p>
              <p>
                <strong className="text-[#22221F] font-semibold">Honest Uncertainty:</strong> Missing photographs or
                incomplete details reduce Evidence Coverage transparently rather than inflating match confidence.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* MINIMAL EDITORIAL FOOTER */}
      <footer className="max-w-[1200px] mx-auto px-6 py-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#66665D]">
        <div className="space-y-2">
          <TraceWordmark />
          <p>Autonomous Forensic Intelligence &amp; Recovery System</p>
        </div>
        <div className="flex flex-wrap items-center gap-6 font-mono">
          <button type="button" onClick={onReportLost} className="hover:text-[#22221F] cursor-pointer">
            Report Lost
          </button>
          <button type="button" onClick={onReportFound} className="hover:text-[#22221F] cursor-pointer">
            Report Found
          </button>
          <button type="button" onClick={onSignIn} className="hover:text-[#22221F] cursor-pointer">
            Sign in
          </button>
        </div>
      </footer>
    </div>
  );
}
