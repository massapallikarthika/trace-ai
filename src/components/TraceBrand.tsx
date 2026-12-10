export function TraceWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="10.5" cy="10.5" r="7.5" stroke="#22221F" strokeWidth="1.4" />
        <path
          d="M7.2 10.5C7.2 8.68 8.68 7.2 10.5 7.2C12.32 7.2 13.8 8.68 13.8 10.5"
          stroke="#C4512D"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          d="M9 11.1C9 9.94 9.67 9 10.5 9C11.33 9 12 9.94 12 11.1C12 12.4 11.2 13.4 10.4 13.9"
          stroke="#263A32"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <line
          x1="15.9"
          y1="15.9"
          x2="21"
          y2="21"
          stroke="#22221F"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-serif text-xl font-bold tracking-tight text-[#22221F]">
        TRACE<span className="text-[#C4512D]">.</span>
      </span>
    </span>
  );
}

export function FingerprintMatrixGraphic({ hash = 'FP-4A89C10E' }: { hash?: string }) {
  return (
    <div className="relative flex items-center justify-center p-4 bg-[#F5F2E9] border border-[#D5D1C6]">
      <svg viewBox="0 0 180 120" className="w-full max-w-[200px] h-auto" aria-hidden="true">
        <g stroke="#263A32" strokeWidth="1.15" fill="none" opacity="0.85">
          <path d="M55 95 C50 62, 65 26, 90 26 C115 26, 130 62, 125 95" />
          <path d="M64 96 C60 66, 70 35, 90 35 C110 35, 120 66, 116 96" />
          <path d="M73 97 C71 70, 77 44, 90 44 C103 44, 109 70, 107 97" />
          <path d="M82 98 C81 74, 83 54, 90 54 C97 54, 99 74, 98 98" />
          <path d="M90 64 L90 98" stroke="#C4512D" strokeWidth="1.4" strokeDasharray="3 3" />
        </g>
        <g stroke="#D5D1C6" strokeWidth="1">
          <line x1="12" y1="20" x2="45" y2="20" />
          <line x1="12" y1="20" x2="12" y2="42" />
          <line x1="168" y1="100" x2="135" y2="100" />
          <line x1="168" y1="100" x2="168" y2="78" />
        </g>
        <circle cx="90" cy="54" r="3" fill="#C4512D" />
        <circle cx="71" cy="70" r="2.2" fill="#263A32" />
        <circle cx="110" cy="66" r="2.2" fill="#263A32" />
      </svg>
      <span className="absolute bottom-1.5 right-2 font-mono text-[10px] tracking-wider text-[#66665D]">
        {hash.slice(0, 14)}
      </span>
    </div>
  );
}

export function ForensicDetectiveIllustration() {
  return (
    <svg viewBox="0 0 180 96" className="w-44 h-24 shrink-0" aria-hidden="true">
      <rect x="4" y="8" width="172" height="80" fill="#F5F2E9" stroke="#D5D1C6" strokeWidth="1" />
      {/* Object plate outline */}
      <rect x="26" y="30" width="84" height="44" fill="#FFFFFF" stroke="#22221F" strokeWidth="1.1" />
      <circle cx="76" cy="52" r="14" fill="none" stroke="#22221F" strokeWidth="1.1" />
      <circle cx="76" cy="52" r="6" fill="none" stroke="#66665D" strokeWidth="0.9" />
      {/* Scratch mark inspected under lens */}
      <path d="M32 34 L41 38 L37 42" fill="none" stroke="#C4512D" strokeWidth="1.4" />
      {/* Magnifying lens */}
      <circle cx="44" cy="40" r="22" fill="#FFFFFF" fillOpacity="0.55" stroke="#263A32" strokeWidth="1.6" />
      <circle cx="44" cy="40" r="16" fill="none" stroke="#D5D1C6" strokeWidth="0.8" strokeDasharray="2 2" />
      <line x1="60" y1="56" x2="78" y2="74" stroke="#263A32" strokeWidth="2.4" strokeLinecap="round" />
      {/* Callout ticks */}
      <line x1="118" y1="34" x2="160" y2="34" stroke="#22221F" strokeWidth="1" />
      <line x1="118" y1="46" x2="152" y2="46" stroke="#66665D" strokeWidth="1" />
      <line x1="118" y1="58" x2="162" y2="58" stroke="#C4512D" strokeWidth="1" />
    </svg>
  );
}

export function MemoryReconstructionIllustration() {
  return (
    <svg viewBox="0 0 180 96" className="w-44 h-24 shrink-0" aria-hidden="true">
      <rect x="4" y="8" width="172" height="80" fill="#F5F2E9" stroke="#D5D1C6" strokeWidth="1" />
      {/* Chronological baseline */}
      <line x1="20" y1="68" x2="160" y2="68" stroke="#D5D1C6" strokeWidth="1" />
      {/* Confirmed path (solid) + Inferred path (dashed) */}
      <path d="M28 52 L72 34 L112 48" fill="none" stroke="#263A32" strokeWidth="1.6" />
      <path d="M112 48 L150 28" fill="none" stroke="#C4512D" strokeWidth="1.6" strokeDasharray="4 3" />
      {/* Waypoint nodes */}
      <circle cx="28" cy="52" r="4" fill="#263A32" />
      <circle cx="72" cy="34" r="4" fill="#263A32" />
      <circle cx="112" cy="48" r="4" fill="#FFFFFF" stroke="#263A32" strokeWidth="1.6" />
      <circle cx="150" cy="28" r="4.5" fill="#C4512D" />
      {/* Timestamp ticks */}
      <line x1="28" y1="64" x2="28" y2="72" stroke="#22221F" strokeWidth="1" />
      <line x1="72" y1="64" x2="72" y2="72" stroke="#22221F" strokeWidth="1" />
      <line x1="112" y1="64" x2="112" y2="72" stroke="#66665D" strokeWidth="1" />
      <line x1="150" y1="64" x2="150" y2="72" stroke="#C4512D" strokeWidth="1" />
    </svg>
  );
}

export function DigitalPassportIllustration() {
  return (
    <svg viewBox="0 0 180 96" className="w-44 h-24 shrink-0" aria-hidden="true">
      <rect x="4" y="8" width="172" height="80" fill="#F5F2E9" stroke="#D5D1C6" strokeWidth="1" />
      {/* Passport booklet */}
      <rect x="22" y="18" width="136" height="60" fill="#FFFFFF" stroke="#22221F" strokeWidth="1.1" />
      <line x1="90" y1="18" x2="90" y2="78" stroke="#D5D1C6" strokeWidth="1" />
      {/* Left page: Annotated item */}
      <rect x="32" y="28" width="46" height="34" fill="#F5F2E9" stroke="#D5D1C6" strokeWidth="1" />
      <circle cx="55" cy="45" r="9" fill="none" stroke="#22221F" strokeWidth="1.1" />
      <circle cx="67" cy="36" r="2.5" fill="#C4512D" />
      <line x1="67" y1="36" x2="82" y2="30" stroke="#C4512D" strokeWidth="0.9" />
      {/* Right page: Visual fingerprint ridge */}
      <g transform="translate(102, 26)" stroke="#263A32" strokeWidth="1" fill="none">
        <path d="M6 34 C4 18, 12 6, 22 6 C32 6, 40 18, 38 34" />
        <path d="M12 34 C11 21, 16 12, 22 12 C28 12, 33 21, 32 34" />
        <path d="M18 34 C18 24, 20 18, 22 18 C24 18, 26 24, 26 34" />
      </g>
      <line x1="100" y1="68" x2="146" y2="68" stroke="#66665D" strokeWidth="1" />
    </svg>
  );
}

export function OwnershipVerificationIllustration() {
  return (
    <svg viewBox="0 0 180 96" className="w-44 h-24 shrink-0" aria-hidden="true">
      <rect x="4" y="8" width="172" height="80" fill="#F5F2E9" stroke="#D5D1C6" strokeWidth="1" />
      {/* Sealed dossier document */}
      <rect x="30" y="18" width="94" height="62" fill="#FFFFFF" stroke="#22221F" strokeWidth="1.1" />
      <line x1="42" y1="30" x2="96" y2="30" stroke="#22221F" strokeWidth="1.2" />
      <line x1="42" y1="40" x2="112" y2="40" stroke="#D5D1C6" strokeWidth="3" />
      <line x1="42" y1="50" x2="104" y2="50" stroke="#D5D1C6" strokeWidth="3" />
      <line x1="42" y1="60" x2="86" y2="60" stroke="#D5D1C6" strokeWidth="3" />
      {/* Wax seal / verification stamp */}
      <circle cx="132" cy="54" r="18" fill="#FFFFFF" stroke="#263A32" strokeWidth="1.5" />
      <circle cx="132" cy="54" r="13" fill="none" stroke="#C4512D" strokeWidth="1" strokeDasharray="2 2" />
      <path d="M126 54 L130 58 L139 49" fill="none" stroke="#263A32" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
