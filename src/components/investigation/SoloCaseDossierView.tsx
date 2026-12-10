import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  buildGoogleMapsSearchUrl,
  formatIndianLocationLine,
  formatIstDateTime,
  getGoogleMapsEmbedUrl,
} from '../../lib/indianGeoTime.ts';
import type { InvestigationCase } from '../../types.ts';

interface SoloCaseDossierViewProps {
  soloCase: InvestigationCase;
  onBack: () => void;
}

export function SoloCaseDossierView({ soloCase, onBack }: SoloCaseDossierViewProps) {
  const fp = soloCase.forensicProfile;
  const formattedLoc = formatIndianLocationLine(soloCase);
  const hasCoords =
    soloCase.hasCoordinates !== false &&
    (Math.abs(soloCase.latitude) > 0.0001 || Math.abs(soloCase.longitude) > 0.0001);

  const soloMap = getGoogleMapsEmbedUrl({
    hasCoordinates: hasCoords,
    latitude: soloCase.latitude,
    longitude: soloCase.longitude,
    queryText: formattedLoc,
  });

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] cursor-pointer"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Back to Recovery Bureau
      </button>

      <div className="bg-white border border-[#D5D1C6] p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between font-mono text-xs text-[#66665D]">
            <span>{soloCase.caseNumber}</span>
            <span className="archival-stamp text-[10px] text-[#22221F]">{soloCase.type.toUpperCase()}</span>
          </div>
          {soloCase.imageSrc ? (
            <img
              src={soloCase.imageSrc}
              alt={soloCase.title}
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
            />
          ) : (
            <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-6 text-center">
              <span className="font-mono text-xs text-[#66665D]">No evidence photograph uploaded</span>
            </div>
          )}
          <div className="text-xs font-mono text-[#66665D] space-y-1.5">
            <p>
              Location: {formattedLoc}
              {soloCase.placeType ? ` (${soloCase.placeType})` : ''}
            </p>
            <p>
              Time (IST):{' '}
              {formatIstDateTime(soloCase.eventTimeStartUtc || soloCase.eventTimestamp, {
                isApproximate: soloCase.isApproximateTime,
                timeRangeLabel: soloCase.timeRangeLabel,
              })}
            </p>
            <p>
              GPS Coordinates:{' '}
              {hasCoords
                ? `${soloCase.latitude.toFixed(4)}, ${soloCase.longitude.toFixed(4)}`
                : 'Not provided (locality comparison only)'}
            </p>
            <p>Status: {soloCase.status.toUpperCase()}</p>
            <a
              href={buildGoogleMapsSearchUrl({
                hasCoordinates: hasCoords,
                latitude: soloCase.latitude,
                longitude: soloCase.longitude,
                queryText: formattedLoc,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#263A32] hover:underline pt-1"
            >
              View Location in Google Maps
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
          {soloMap && (
            <div className="border border-[#D5D1C6] h-44 w-full overflow-hidden">
              <iframe
                title="Case Location Map"
                src={soloMap}
                className="w-full h-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[#C4512D] mb-1">
              Agent 1 · Extracted Forensic Profile
            </p>
            <h1 className="font-serif text-3xl font-semibold">{soloCase.title}</h1>
            <p className="text-sm text-[#66665D] mt-2 leading-relaxed">{soloCase.description}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-b border-[#D5D1C6] py-5 text-sm">
            <div>
              <p className="font-mono text-[11px] uppercase text-[#66665D]">Category</p>
              <p className="font-medium mt-0.5">{fp.category || soloCase.category}</p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase text-[#66665D]">Brand / Model</p>
              <p className="font-medium mt-0.5">{fp.brandModel || 'Unknown'}</p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase text-[#66665D]">Colors</p>
              <p className="font-medium mt-0.5">
                {fp.primaryColor}
                {fp.secondaryColor ? ` / ${fp.secondaryColor}` : ''}
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase text-[#66665D]">Material</p>
              <p className="font-medium mt-0.5">{fp.material || 'Unknown'}</p>
            </div>
            <div className="col-span-2">
              <p className="font-mono text-[11px] uppercase text-[#66665D]">Shape / Structure</p>
              <p className="font-medium mt-0.5">{fp.shape || 'Unknown'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div>
              <p className="font-mono text-xs uppercase text-[#263A32] mb-2">Scratches &amp; Damage</p>
              <ul className="space-y-1 text-[#66665D]">
                {[...(fp.scratches || []), ...(fp.damage || [])].length === 0 ? (
                  <li>None documented</li>
                ) : (
                  [...(fp.scratches || []), ...(fp.damage || [])].map((s, idx) => <li key={idx}>· {s}</li>)
                )}
              </ul>
            </div>
            <div>
              <p className="font-mono text-xs uppercase text-[#263A32] mb-2">Stickers &amp; Distinctive Marks</p>
              <ul className="space-y-1 text-[#66665D]">
                {[...(fp.stickers || []), ...(fp.distinctiveMarks || [])].length === 0 ? (
                  <li>None documented</li>
                ) : (
                  [...(fp.stickers || []), ...(fp.distinctiveMarks || [])].map((s, idx) => (
                    <li key={idx}>· {s}</li>
                  ))
                )}
              </ul>
            </div>
          </div>

          <p className="text-xs font-mono text-[#66665D] bg-[#F5F2E9] border border-[#D5D1C6] p-3">
            Extractor Note: {fp.confidenceNotes}
          </p>
        </div>
      </div>
    </div>
  );
}
