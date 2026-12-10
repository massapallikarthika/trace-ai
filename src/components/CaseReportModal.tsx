import { useEffect, useState, type FormEvent } from 'react';
import { Crosshair, ExternalLink, MapPin, Upload, X } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils.ts';
import { createInvestigationCase, fetchBureauCases } from '../lib/bureauService.ts';
import { ITEM_CATEGORIES, REFERENCE_SPECIMENS } from '../lib/caseConstants.ts';
import { extractDeterministicProfile } from '../lib/forensicScoring.ts';
import { runMatchingScan, runWithAbortTimeout } from '../lib/matchingPipeline.ts';
import {
  buildGoogleMapsSearchUrl,
  formatIndianLocationLine,
  formatIstDate,
  getCurrentIstDefaults,
  getGoogleMapsEmbedUrl,
  getIstParts,
  INDIAN_PLACE_TYPES,
  INDIAN_STATE_NAMES,
  IST_APPROX_WINDOWS,
  isValidIndianPinCode,
  istExactToUtcIso,
  istWindowToUtcRange,
} from '../lib/indianGeoTime.ts';
import type {
  BureauNotification,
  CaseType,
  ForensicMatch,
  ForensicProfile,
  InvestigationCase,
  ScanSummary,
} from '../types.ts';

interface CaseReportModalProps {
  initialType: CaseType;
  prefill?: {
    title?: string;
    category?: string;
    description?: string;
    locationName?: string;
    state?: string;
    district?: string;
    city?: string;
    locality?: string;
    landmark?: string;
    pinCode?: string;
    placeType?: string;
    eventTimestamp?: string;
    imageSrc?: string;
    linkedVaultId?: string;
  };
  existingBureauCases: InvestigationCase[];
  existingNotifications?: BureauNotification[];
  onClose: () => void;
  onCreated: (newCase: InvestigationCase, matches: ForensicMatch[], scanSummary?: ScanSummary) => void;
}

export function CaseReportModal({
  initialType,
  prefill,
  existingBureauCases,
  existingNotifications = [],
  onClose,
  onCreated,
}: CaseReportModalProps) {
  const initialIst = prefill?.eventTimestamp
    ? getIstParts(prefill.eventTimestamp) || getCurrentIstDefaults()
    : null;
  const currentIst = getCurrentIstDefaults();

  const [type, setType] = useState<CaseType>(initialType);
  const [title, setTitle] = useState(prefill?.title || '');
  const [category, setCategory] = useState<string>(prefill?.category || ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState(prefill?.description || '');

  // Indian Location System
  const [stateName, setStateName] = useState(
    prefill?.state && INDIAN_STATE_NAMES.includes(prefill.state) ? prefill.state : ''
  );
  const [district, setDistrict] = useState(prefill?.district || '');
  const [city, setCity] = useState(prefill?.city || '');
  const [locality, setLocality] = useState(prefill?.locality || prefill?.locationName || '');
  const [landmark, setLandmark] = useState(prefill?.landmark || '');
  const [pinCode, setPinCode] = useState(prefill?.pinCode || '');
  const [placeType, setPlaceType] = useState(
    prefill?.placeType && (INDIAN_PLACE_TYPES as readonly string[]).includes(prefill.placeType)
      ? prefill.placeType
      : INDIAN_PLACE_TYPES[0]
  );

  // Explicit optional coordinates (never pre-filled with fake defaults)
  const [hasCoordinates, setHasCoordinates] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');

  // Indian Standard Time (Asia/Kolkata, 12-hour AM/PM or Approximate Range)
  const [istDate, setIstDate] = useState(
    initialIst && 'isoDateInput' in initialIst ? initialIst.isoDateInput : currentIst.dateInput
  );
  const [timePrecision, setTimePrecision] = useState<'exact' | 'approximate'>('exact');
  const [hour12, setHour12] = useState<number>(initialIst ? initialIst.hour12 : currentIst.hour12);
  const [minute, setMinute] = useState<number>(initialIst ? initialIst.minute : currentIst.minute);
  const [period, setPeriod] = useState<'AM' | 'PM'>(initialIst ? initialIst.period : currentIst.period);
  const [approxWindowId, setApproxWindowId] = useState<string>(IST_APPROX_WINDOWS[1].id);

  const [imageSrc, setImageSrc] = useState(prefill?.imageSrc || '');
  const [secretDetails, setSecretDetails] = useState('');
  const [serialOrEngraving, setSerialOrEngraving] = useState('');
  const [hiddenContents, setHiddenContents] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setImageSrc(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const handleDetectGps = () => {
    setGpsNotice('');
    if (!('geolocation' in navigator)) {
      setGpsNotice('Browser GPS is unavailable on this device. Manual locality fields remain sufficient.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(5));
        setLongitude(pos.coords.longitude.toFixed(5));
        setHasCoordinates(true);
        setGpsNotice(
          `Captured device GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}). Clear if you are reporting from elsewhere.`
        );
        setLocatingGps(false);
      },
      (geoErr) => {
        setLocatingGps(false);
        setGpsNotice(
          geoErr.code === 1
            ? 'Location permission declined. Your report will use State/City/Locality/PIN instead.'
            : 'Unable to acquire GPS fix. Please enter State, City, Locality, or PIN code manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleClearCoordinates = () => {
    setHasCoordinates(false);
    setLatitude('');
    setLongitude('');
    setGpsNotice('');
  };

  const composedLocationName = formatIndianLocationLine({
    landmark,
    locality,
    city,
    district,
    state: stateName,
    pinCode,
  });

  const parsedLat = Number.parseFloat(latitude);
  const parsedLng = Number.parseFloat(longitude);
  const validManualCoords =
    hasCoordinates &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180 &&
    (Math.abs(parsedLat) > 0.0001 || Math.abs(parsedLng) > 0.0001);

  const mapsEmbedUrl = getGoogleMapsEmbedUrl({
    hasCoordinates: validManualCoords,
    latitude: validManualCoords ? parsedLat : undefined,
    longitude: validManualCoords ? parsedLng : undefined,
    queryText: composedLocationName !== 'Location unspecified' ? composedLocationName : undefined,
  });

  const mapsSearchUrl = buildGoogleMapsSearchUrl({
    hasCoordinates: validManualCoords,
    latitude: validManualCoords ? parsedLat : undefined,
    longitude: validManualCoords ? parsedLng : undefined,
    queryText: composedLocationName !== 'Location unspecified' ? `${composedLocationName}, India` : 'India',
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim() || !description.trim()) {
      setError('Please complete item headline and physical description.');
      return;
    }
    if (!stateName.trim() || !city.trim() || !locality.trim()) {
      setError('Please provide State / UT, City / Town / Village, and Locality / Area in India.');
      return;
    }
    if (pinCode.trim() && !isValidIndianPinCode(pinCode)) {
      setError('Indian PIN code must be 6 digits and cannot start with 0 (e.g., 500003).');
      return;
    }
    if (!istDate) {
      setError('Please select the date (DD/MM/YYYY) in IST.');
      return;
    }

    let startUtcIso: string;
    let endUtcIso: string;
    let timeRangeLabel = '';

    if (timePrecision === 'exact') {
      startUtcIso = istExactToUtcIso(istDate, hour12, minute, period);
      endUtcIso = startUtcIso;
      const hh = String(hour12).padStart(2, '0');
      const mm = String(minute).padStart(2, '0');
      timeRangeLabel = `${hh}:${mm} ${period} IST`;
    } else {
      const range = istWindowToUtcRange(istDate, approxWindowId);
      startUtcIso = range.startUtcIso;
      endUtcIso = range.endUtcIso;
      timeRangeLabel = range.timeRangeLabel;
    }

    setSubmitting(true);
    try {
      setStageMessage('Agent 1 extracting visual & physical attributes (30s cap)...');
      let profile: ForensicProfile;
      try {
        const extractRes = await runWithAbortTimeout(32_000, (signal) =>
          fetch('/api/agents/forensic-extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageSrc,
              title,
              category,
              description,
              locationName: `${placeType}: ${composedLocationName}`,
            }),
            signal,
          })
        );
        if (extractRes.ok) {
          const extractData = await extractRes.json();
          profile = extractData.profile;
        } else {
          profile = extractDeterministicProfile({
            title,
            category,
            description,
            hasImage: Boolean(imageSrc),
          });
        }
      } catch {
        profile = extractDeterministicProfile({
          title,
          category,
          description,
          hasImage: Boolean(imageSrc),
        });
      }

      setStageMessage('Logging numbered dossier in UTC/IST into TRACE Bureau...');
      const createdCase = await createInvestigationCase({
        type,
        title,
        category,
        description,
        locationName: composedLocationName,
        country: 'India',
        state: stateName,
        district: district.trim() || city.trim(),
        city: city.trim(),
        locality: locality.trim(),
        landmark: landmark.trim(),
        pinCode: pinCode.trim(),
        placeType,
        hasCoordinates: validManualCoords,
        latitude: validManualCoords ? parsedLat : 0,
        longitude: validManualCoords ? parsedLng : 0,
        eventTimestamp: startUtcIso,
        eventTimeStartUtc: startUtcIso,
        eventTimeEndUtc: endUtcIso,
        isApproximateTime: timePrecision === 'approximate',
        timeRangeLabel,
        imageSrc,
        forensicProfile: profile,
        linkedVaultId: prefill?.linkedVaultId,
        privateSecret: {
          secretDetails,
          serialOrEngraving,
          hiddenContents,
        },
      });

      const { summary, savedMatches } = await runMatchingScan({
        targetCase: createdCase,
        currentUserId: createdCase.ownerId,
        existingNotifications,
        notifyRecipient: 'both',
        onProgress: (p) => {
          setStageMessage(p.detail ? `${p.stage}: ${p.detail}` : p.stage);
        },
        deps: {
          fetchBureauCasesFn: async () => {
            try {
              const fresh = await fetchBureauCases();
              return fresh.length > 0 ? fresh : existingBureauCases;
            } catch {
              return existingBureauCases;
            }
          },
        },
      });

      onCreated(createdCase, savedMatches, summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit case dossier.');
    } finally {
      setSubmitting(false);
      setStageMessage('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-report-modal-title"
      className="fixed inset-0 z-50 bg-[#22221F]/40 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-[#22221F] max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 lg:p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#D5D1C6] mb-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[#C4512D] mb-1">
              Forensic Dossier Intake · India (IST / UTC+05:30)
            </p>
            <h2 id="case-report-modal-title" className="font-serif text-2xl font-semibold">
              Open Investigation Case
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 border border-[#D5D1C6] hover:bg-[#F5F2E9] cursor-pointer"
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Type Switch */}
          <div className="grid grid-cols-2 gap-3">
            {(['lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                onClick={() => setType(t)}
                className={`py-2.5 px-4 text-sm font-medium border transition-colors cursor-pointer ${
                  type === t
                    ? 'bg-[#22221F] text-white border-[#22221F]'
                    : 'bg-[#F5F2E9] text-[#22221F] border-[#D5D1C6]'
                }`}
              >
                {t === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="case-title-input" className="block text-xs font-mono uppercase tracking-wider text-[#66665D] mb-1.5">
                Item Name / Headline *
              </label>
              <input
                id="case-title-input"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Vintage 35mm Rangefinder Camera"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
              />
            </div>

            <div>
              <label htmlFor="case-category-select" className="block text-xs font-mono uppercase tracking-wider text-[#66665D] mb-1.5">
                Category *
              </label>
              <select
                id="case-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="case-description-input" className="block text-xs font-mono uppercase tracking-wider text-[#66665D] mb-1.5">
              Physical Description &amp; Distinctive Wear *
            </label>
            <textarea
              id="case-description-input"
              required
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe color, brand, materials, scratches, stickers, strap, or transit sleeve observed..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
            />
          </div>

          {/* INDIAN TIME SYSTEM (IST / UTC+05:30) */}
          <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/40 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-[#22221F] font-medium">
                  Date &amp; Time in Indian Standard Time (IST · Asia/Kolkata)
                </p>
                <p className="text-[11px] text-[#66665D]">
                  Converted automatically from IST (UTC+05:30) to UTC for accurate midnight &amp; cross-day comparisons.
                </p>
              </div>
              <div className="flex items-center border border-[#D5D1C6] bg-white">
                <button
                  type="button"
                  aria-pressed={timePrecision === 'exact'}
                  onClick={() => setTimePrecision('exact')}
                  className={`px-3 py-1 text-xs font-mono cursor-pointer ${
                    timePrecision === 'exact' ? 'bg-[#22221F] text-white' : 'text-[#66665D]'
                  }`}
                >
                  Exact 12-hr IST
                </button>
                <button
                  type="button"
                  aria-pressed={timePrecision === 'approximate'}
                  onClick={() => setTimePrecision('approximate')}
                  className={`px-3 py-1 text-xs font-mono cursor-pointer ${
                    timePrecision === 'approximate' ? 'bg-[#22221F] text-white' : 'text-[#66665D]'
                  }`}
                >
                  Approx. Time Range
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label htmlFor="case-ist-date" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Date ({istDate ? formatIstDate(istDate) : 'DD/MM/YYYY'}) *
                </label>
                <input
                  id="case-ist-date"
                  type="date"
                  required
                  value={istDate}
                  onChange={(e) => setIstDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                />
              </div>

              {timePrecision === 'exact' ? (
                <div className="md:col-span-7 grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="case-ist-hour" className="block text-xs font-mono uppercase text-[#66665D] mb-1">Hour</label>
                    <select
                      id="case-ist-hour"
                      value={hour12}
                      onChange={(e) => setHour12(Number(e.target.value))}
                      className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="case-ist-minute" className="block text-xs font-mono uppercase text-[#66665D] mb-1">Min</label>
                    <select
                      id="case-ist-minute"
                      value={minute}
                      onChange={(e) => setMinute(Number(e.target.value))}
                      className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                    >
                      {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                        <option key={m} value={m}>
                          {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="case-ist-period" className="block text-xs font-mono uppercase text-[#66665D] mb-1">AM / PM</label>
                    <select
                      id="case-ist-period"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value as 'AM' | 'PM')}
                      className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                    >
                      <option value="AM">AM (IST)</option>
                      <option value="PM">PM (IST)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="md:col-span-7">
                  <label htmlFor="case-ist-band" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                    Approximate IST Time Band
                  </label>
                  <select
                    id="case-ist-band"
                    value={approxWindowId}
                    onChange={(e) => setApproxWindowId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                  >
                    {IST_APPROX_WINDOWS.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* INDIAN LOCATION SYSTEM */}
          <div className="border border-[#D5D1C6] p-4 bg-[#FFFFFF] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-[#263A32] font-medium flex items-center gap-1.5">
                  <MapPin size={13} aria-hidden="true" />
                  {type === 'lost' ? 'Last Known Indian Location' : 'Found Indian Location'} (Default: India)
                </p>
                <p className="text-[11px] text-[#66665D]">
                  Supports all 28 States &amp; 8 Union Territories. GPS coordinates are strictly optional.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDetectGps}
                  disabled={locatingGps}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-[#22221F] bg-[#F5F2E9] hover:bg-[#ECE7DA] cursor-pointer"
                >
                  <Crosshair size={13} aria-hidden="true" />
                  {locatingGps ? 'Locating...' : 'Use Current GPS'}
                </button>
                {hasCoordinates && (
                  <button
                    type="button"
                    onClick={handleClearCoordinates}
                    className="px-2.5 py-1.5 text-xs font-mono border border-[#D5D1C6] text-[#C4512D] hover:bg-[#F5F2E9] cursor-pointer"
                  >
                    Clear GPS
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="case-country-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">Country</label>
                <input
                  id="case-country-input"
                  type="text"
                  value="India"
                  readOnly
                  className="w-full px-3 py-2 text-sm bg-[#F5F2E9] border border-[#D5D1C6] text-[#66665D]"
                />
              </div>
              <div>
                <label htmlFor="case-state-select" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  State / Union Territory *
                </label>
                <select
                  id="case-state-select"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                >
                  <option value="">Select State / UT...</option>
                  {INDIAN_STATE_NAMES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="case-place-type-select" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Place Type
                </label>
                <select
                  id="case-place-type-select"
                  value={placeType}
                  onChange={(e) => setPlaceType(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                >
                  {INDIAN_PLACE_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="case-district-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">District</label>
                <input
                  id="case-district-input"
                  type="text"
                  maxLength={80}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="e.g. Y.S.R. Kadapa / Bengaluru Urban"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="case-city-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  City / Town / Village *
                </label>
                <input
                  id="case-city-input"
                  type="text"
                  required
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Hyderabad / Pune / Varanasi"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="case-pincode-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  6-Digit PIN Code (Optional)
                </label>
                <input
                  id="case-pincode-input"
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="e.g. 500003"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D5D1C6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="case-locality-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Locality / Area / Campus *
                </label>
                <input
                  id="case-locality-input"
                  type="text"
                  required
                  maxLength={100}
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="e.g. Secunderabad Junction / Indiranagar"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="case-landmark-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Landmark / Gate / Platform / Bus Bay
                </label>
                <input
                  id="case-landmark-input"
                  type="text"
                  maxLength={120}
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="e.g. Platform 1 Foot-Over-Bridge / Hostel Mess"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#ECE7DA]">
              <div>
                <label htmlFor="case-latitude-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Latitude (Optional GPS)
                </label>
                <input
                  id="case-latitude-input"
                  type="number"
                  step="0.00001"
                  value={latitude}
                  onChange={(e) => {
                    setLatitude(e.target.value);
                    setHasCoordinates(Boolean(e.target.value && longitude));
                  }}
                  placeholder="Leave blank if unknown"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F5F2E9]/30 border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="case-longitude-input" className="block text-xs font-mono uppercase text-[#66665D] mb-1">
                  Longitude (Optional GPS)
                </label>
                <input
                  id="case-longitude-input"
                  type="number"
                  step="0.00001"
                  value={longitude}
                  onChange={(e) => {
                    setLongitude(e.target.value);
                    setHasCoordinates(Boolean(latitude && e.target.value));
                  }}
                  placeholder="Leave blank if unknown"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F5F2E9]/30 border border-[#D5D1C6]"
                />
              </div>
            </div>

            {gpsNotice && <p className="text-xs font-mono text-[#263A32]">{gpsNotice}</p>}
            {!validManualCoords && (
              <p className="text-[11px] font-mono text-[#66665D]">
                No GPS coordinates attached. Forensic scoring will compare PIN code, city, district, locality, and
                landmark while flagging positional uncertainty honestly.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono pt-1">
              <span className="text-[#66665D] truncate">
                Recorded Address: <strong className="text-[#22221F]">{composedLocationName}</strong>
              </span>
              <a
                href={mapsSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#263A32] hover:underline shrink-0"
              >
                Verify on Google Maps
                <ExternalLink size={12} />
              </a>
            </div>

            {mapsEmbedUrl && (
              <div className="border border-[#D5D1C6] h-44 w-full overflow-hidden">
                <iframe
                  title="Reported Indian Location Map"
                  src={mapsEmbedUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            )}
          </div>

          {/* Evidence Photograph */}
          <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-[#22221F] font-medium">
                Evidence Photograph (Optional — missing photo lowers coverage)
              </span>
              {imageSrc && (
                <button
                  type="button"
                  onClick={() => setImageSrc('')}
                  className="text-xs font-mono text-[#C4512D] hover:underline cursor-pointer"
                >
                  Remove photo
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#22221F] text-xs font-semibold cursor-pointer hover:bg-[#ECE7DA]">
                <Upload size={14} aria-hidden="true" />
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              <span className="text-xs text-[#66665D]">Or select an archival specimen to test:</span>
              {REFERENCE_SPECIMENS.map((spec) => (
                <button
                  key={spec.label}
                  type="button"
                  aria-pressed={imageSrc === spec.src}
                  onClick={() => setImageSrc(spec.src)}
                  className={`px-2.5 py-1 text-xs border cursor-pointer ${
                    imageSrc === spec.src
                      ? 'bg-[#263A32] text-white border-[#263A32]'
                      : 'bg-white text-[#66665D] border-[#D5D1C6] hover:text-[#22221F]'
                  }`}
                >
                  {spec.label}
                </button>
              ))}
            </div>

            {imageSrc && (
              <img
                src={imageSrc}
                alt="Uploaded evidence preview"
                referrerPolicy="no-referrer"
                className="w-48 aspect-[4/3] object-cover border border-[#D5D1C6]"
              />
            )}
          </div>

          {/* Private Verification Details */}
          <div className="border border-[#D5D1C6] p-4 bg-[#FFFFFF] space-y-3">
            <p className="font-mono text-xs uppercase tracking-wider text-[#263A32] font-medium">
              Private Verification Clues (Hidden from Public Bureau · Used by Agent 4)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="case-secret-serial" className="sr-only">Serial fragment, initials, or hidden mark</label>
                <input
                  id="case-secret-serial"
                  type="text"
                  maxLength={200}
                  value={serialOrEngraving}
                  onChange={(e) => setSerialOrEngraving(e.target.value)}
                  placeholder="Serial fragment, initials, or hidden mark"
                  className="w-full px-3 py-2 text-sm bg-[#F5F2E9]/50 border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="case-secret-contents" className="sr-only">Contents inside case or pocket</label>
                <input
                  id="case-secret-contents"
                  type="text"
                  maxLength={500}
                  value={hiddenContents}
                  onChange={(e) => setHiddenContents(e.target.value)}
                  placeholder="Contents inside case/pocket (e.g. Metro card, hostel tag)"
                  className="w-full px-3 py-2 text-sm bg-[#F5F2E9]/50 border border-[#D5D1C6]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="case-secret-other" className="sr-only">Additional private verification detail</label>
              <input
                id="case-secret-other"
                type="text"
                maxLength={1500}
                value={secretDetails}
                onChange={(e) => setSecretDetails(e.target.value)}
                placeholder="Any other private detail only the true holder or owner knows"
                className="w-full px-3 py-2 text-sm bg-[#F5F2E9]/50 border border-[#D5D1C6]"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#C4512D] border border-[#C4512D] bg-[#F5F2E9] px-4 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#D5D1C6]">
            <span className="font-mono text-xs text-[#66665D]">
              {submitting ? stageMessage : 'Agent 1 will extract structured attributes on submission.'}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm border border-[#D5D1C6] hover:bg-[#F5F2E9] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-semibold bg-[#C4512D] text-white hover:bg-[#a84222] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Analyzing & Logging...' : 'Submit Case Dossier'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
