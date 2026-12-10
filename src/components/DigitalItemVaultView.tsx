import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Plus, ScanSearch, Shield, Trash2, Upload } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils.ts';
import { createVaultItem, deleteVaultItem } from '../lib/bureauService.ts';
import { VAULT_SPECIMENS } from '../lib/caseConstants.ts';
import { matchVaultItemAgainstFoundCases } from '../lib/forensicScoring.ts';
import { runWithAbortTimeout } from '../lib/matchingPipeline.ts';
import { formatIstDate, getCurrentIstDefaults } from '../lib/indianGeoTime.ts';
import { FingerprintMatrixGraphic } from './TraceBrand.tsx';
import type {
  DistinctiveMarkAnnotation,
  InvestigationCase,
  VaultItem,
} from '../types.ts';

interface DigitalItemVaultViewProps {
  vaultItems: VaultItem[];
  bureauCases: InvestigationCase[];
  onRefresh: () => Promise<void>;
  onFileLostFromVault: (item: VaultItem) => void;
  onInspectFoundCase?: (foundCase: InvestigationCase) => void;
}

export function DigitalItemVaultView({
  vaultItems,
  bureauCases,
  onRefresh,
  onFileLostFromVault,
  onInspectFoundCase,
}: DigitalItemVaultViewProps) {
  const [showRegister, setShowRegister] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Camera & Optics');
  const [brandModel, setBrandModel] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => getCurrentIstDefaults().dateInput);
  const [privateEvidence, setPrivateEvidence] = useState('');
  const [gallery, setGallery] = useState<string[]>([]);
  const [annotations, setAnnotations] = useState<DistinctiveMarkAnnotation[]>([]);
  const [markLabel, setMarkLabel] = useState('');
  const [markLoc, setMarkLoc] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [vaultNotice, setVaultNotice] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [scanResults, setScanResults] = useState<
    Record<string, Array<{ foundCase: InvestigationCase; score: number; coverage: number }>>
  >({});

  const handleUploadPhoto = async (file: File | undefined) => {
    if (!file || gallery.length >= 4) return;
    try {
      const compressed = await compressImageFile(file, 800, 0.72);
      setGallery((prev) => [...prev.slice(0, 3), compressed]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  };

  const addAnnotation = () => {
    if (!markLabel.trim()) return;
    setAnnotations((prev) => [
      ...prev,
      {
        id: `mark-${Date.now()}`,
        label: markLabel.trim(),
        locationOnItem: markLoc.trim() || 'Exterior body',
        severity: 'distinctive',
        source: 'owner',
      },
    ]);
    setMarkLabel('');
    setMarkLoc('');
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Item name is required.');
      return;
    }
    setBusy(true);
    setVaultNotice('');
    try {
      const res = await runWithAbortTimeout(35_000, (signal) =>
        fetch('/api/agents/vault-fingerprint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: gallery,
            name,
            category,
            brandModel,
            userAnnotations: annotations,
          }),
          signal,
        })
      );
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not generate digital fingerprint.');
      }
      const data = await res.json();
      if (data.analysisNotice) {
        setVaultNotice(String(data.analysisNotice));
      }

      const aiMarks: DistinctiveMarkAnnotation[] = (data.detectedMarks || []).map(
        (m: { id: string; label: string; locationOnItem: string; severity: string }) => ({
          id: m.id,
          label: m.label,
          locationOnItem: m.locationOnItem,
          severity: (['minor', 'distinctive', 'permanent'].includes(m.severity)
            ? m.severity
            : 'distinctive') as DistinctiveMarkAnnotation['severity'],
          source: 'ai',
        })
      );

      await createVaultItem({
        name,
        category,
        brandModel,
        purchaseDate,
        visualCharacteristics: data.visualCharacteristics,
        distinctiveMarks: [...annotations, ...aiMarks].slice(0, 12),
        privateOwnershipEvidence: privateEvidence,
        imageGallery: gallery,
        fingerprintHash: data.fingerprintHash,
        status: 'protected',
      });

      setShowRegister(false);
      setName('');
      setBrandModel('');
      setPrivateEvidence('');
      setGallery([]);
      setAnnotations([]);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vault registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const compareAgainstFound = (item: VaultItem) => {
    const hits = matchVaultItemAgainstFoundCases(item, bureauCases, 25);
    setScanResults((prev) => ({ ...prev, [item.id]: hits }));
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#D5D1C6]">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#263A32] mb-2">
            Agent 3 · Private Digital Item Vault
          </p>
          <h1 className="font-serif text-3xl lg:text-4xl font-semibold">Digital Ownership Passports</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowRegister((v) => !v)}
          aria-expanded={showRegister}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#263A32] text-white text-xs font-semibold hover:bg-[#1a2923] cursor-pointer"
        >
          <Plus size={14} aria-hidden="true" />
          {showRegister ? 'Close Registration Form' : 'Register New Belonging'}
        </button>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D5D1C6] p-4 flex items-center gap-3 text-xs text-[#66665D]">
        <Shield size={16} className="text-[#263A32] shrink-0" />
        <span>
          Your Digital Item Vault is strictly isolated to your authenticated account. Visual fingerprints provide
          structured supporting evidence rather than guaranteed unique identification.
        </span>
      </div>

      {vaultNotice && (
        <div className="bg-[#F5F2E9] border border-[#22221F] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span>{vaultNotice}</span>
          <button type="button" onClick={() => setVaultNotice('')} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Registration Drawer */}
      {showRegister && (
        <form onSubmit={handleRegister} className="bg-white border border-[#22221F] p-6 lg:p-8 space-y-6">
          <h2 className="font-serif text-2xl font-medium border-b border-[#D5D1C6] pb-3">
            Create Digital Ownership Passport
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="vault-item-name" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Item Name *
              </label>
              <input
                id="vault-item-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Leica M2 Rangefinder"
                className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
              />
            </div>
            <div>
              <label htmlFor="vault-item-category" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Category
              </label>
              <input
                id="vault-item-category"
                type="text"
                maxLength={60}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
              />
            </div>
            <div>
              <label htmlFor="vault-item-brand" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Brand &amp; Model
              </label>
              <input
                id="vault-item-brand"
                type="text"
                maxLength={120}
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="e.g. Leitz M2 Silver Chrome"
                className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="vault-purchase-date" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Acquisition Date
              </label>
              <input
                id="vault-purchase-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D5D1C6]"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="vault-private-proof" className="block font-mono text-xs uppercase text-[#66665D] mb-1.5">
                Private Ownership Proof (Serial numbers, receipts, hidden engravings)
              </label>
              <input
                id="vault-private-proof"
                type="text"
                maxLength={2000}
                value={privateEvidence}
                onChange={(e) => setPrivateEvidence(e.target.value)}
                placeholder="Kept private to your account only..."
                className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
              />
            </div>
          </div>

          {/* Multi-photo gallery */}
          <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/40 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#22221F] text-xs font-semibold cursor-pointer">
                <Upload size={14} aria-hidden="true" />
                Add Angle Photo ({gallery.length}/4)
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleUploadPhoto(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              <span className="text-xs text-[#66665D]">Sample studio shots:</span>
              {VAULT_SPECIMENS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => gallery.length < 4 && setGallery((p) => [...p, s.src])}
                  className="px-2.5 py-1 text-xs border border-[#D5D1C6] bg-white hover:bg-[#ECE7DA] cursor-pointer"
                >
                  + {s.label}
                </button>
              ))}
            </div>
            {gallery.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {gallery.map((src, i) => (
                  <div key={i} className="relative border border-[#D5D1C6]">
                    <img src={src} alt={`Angle ${i + 1}`} referrerPolicy="no-referrer" className="w-full aspect-[4/3] object-cover" />
                    <button
                      type="button"
                      onClick={() => setGallery((p) => p.filter((_, idx) => idx !== i))}
                      aria-label={`Remove angle photo ${i + 1}`}
                      className="absolute top-1 right-1 bg-white border border-[#D5D1C6] p-1 text-xs cursor-pointer"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Distinctive Mark Annotations */}
          <div className="space-y-3">
            <p className="font-mono text-xs uppercase text-[#66665D]">
              Annotate Distinctive Scratches, Stickers or Marks
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="vault-mark-label" className="sr-only">Distinctive mark description</label>
                <input
                  id="vault-mark-label"
                  type="text"
                  value={markLabel}
                  onChange={(e) => setMarkLabel(e.target.value)}
                  placeholder="e.g. Brass chip near frame lever"
                  className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
                />
              </div>
              <div>
                <label htmlFor="vault-mark-location" className="sr-only">Mark location on object</label>
                <input
                  id="vault-mark-location"
                  type="text"
                  value={markLoc}
                  onChange={(e) => setMarkLoc(e.target.value)}
                  placeholder="Location on object (e.g. Top-left plate)"
                  className="w-full px-3 py-2 text-sm border border-[#D5D1C6]"
                />
              </div>
              <button
                type="button"
                onClick={addAnnotation}
                className="px-4 py-2 text-xs font-semibold border border-[#22221F] bg-[#F5F2E9] hover:bg-[#ECE7DA] cursor-pointer"
              >
                Add Mark Annotation
              </button>
            </div>
            {annotations.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                {annotations.map((m) => (
                  <span key={m.id} className="border border-[#D5D1C6] px-2.5 py-1 bg-[#F5F2E9]">
                    {m.label} ({m.locationOnItem})
                  </span>
                ))}
              </div>
            )}
          </div>

          {error && <p role="alert" className="text-sm text-[#C4512D]">{error}</p>}

          <div className="flex justify-end gap-3 pt-3 border-t border-[#D5D1C6]">
            <button
              type="button"
              onClick={() => setShowRegister(false)}
              className="px-4 py-2 text-xs border border-[#D5D1C6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Generating Visual Fingerprint...' : 'Seal Vault Passport'}
            </button>
          </div>
        </form>
      )}

      {/* Passport List */}
      {vaultItems.length === 0 ? (
        <div className="bg-white border border-[#D5D1C6] p-10 text-center space-y-3">
          <h2 className="font-serif text-2xl font-medium">No belongings registered in your Vault</h2>
          <p className="text-sm text-[#66665D] max-w-md mx-auto">
            Register cameras, watches, electronics, or heirlooms before travel so Agent 3 can preserve a visual
            fingerprint and private proof of ownership.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {vaultItems.map((item) => {
            const revealed = Boolean(revealedIds[item.id]);
            const foundHits = scanResults[item.id];
            return (
              <article key={item.id} className="bg-white border border-[#D5D1C6] p-6 lg:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#D5D1C6]">
                  <div>
                    <p className="font-mono text-xs text-[#263A32] mb-1">
                      PASSPORT {item.registrationId} <span aria-hidden="true">·</span> ACQUIRED{' '}
                      {formatIstDate(item.purchaseDate)}
                    </p>
                    <h2 className="font-serif text-2xl font-semibold">{item.name}</h2>
                    <p className="text-xs font-mono text-[#66665D] mt-0.5">
                      {item.brandModel || item.category} · {item.fingerprintHash}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => compareAgainstFound(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#22221F] bg-white hover:bg-[#ECE7DA] cursor-pointer"
                    >
                      <ScanSearch size={14} />
                      Compare Against Found
                    </button>
                    <button
                      type="button"
                      onClick={() => onFileLostFromVault(item)}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#C4512D] text-white hover:bg-[#a84222] cursor-pointer"
                    >
                      Report Lost from Passport
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await deleteVaultItem(item.id);
                          await onRefresh();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Unable to remove passport from Vault.');
                        }
                      }}
                      className="p-2 border border-[#D5D1C6] text-[#66665D] hover:text-[#C4512D] cursor-pointer"
                      aria-label={`Remove passport ${item.name}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 space-y-3">
                    {item.imageGallery.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2">
                        {item.imageGallery.map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt={`${item.name} view ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className={`w-full aspect-[4/3] object-cover border border-[#D5D1C6] ${
                              idx === 0 && item.imageGallery.length === 1 ? 'col-span-2' : ''
                            }`}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center text-xs font-mono text-[#66665D]">
                        No photographs attached
                      </div>
                    )}
                    <FingerprintMatrixGraphic hash={item.fingerprintHash} />
                  </div>

                  <div className="lg:col-span-7 space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm border-b border-[#D5D1C6] pb-4">
                      <div>
                        <p className="font-mono text-[11px] uppercase text-[#66665D]">Primary Color</p>
                        <p>{item.visualCharacteristics.primaryColor || 'Unrecorded'}</p>
                      </div>
                      <div>
                        <p className="font-mono text-[11px] uppercase text-[#66665D]">Material</p>
                        <p>{item.visualCharacteristics.material || 'Unrecorded'}</p>
                      </div>
                      <div>
                        <p className="font-mono text-[11px] uppercase text-[#66665D]">Form</p>
                        <p>{item.visualCharacteristics.shape || 'Unrecorded'}</p>
                      </div>
                    </div>

                    <div>
                      <p className="font-mono text-xs uppercase text-[#263A32] mb-2">
                        Annotated Distinctive Markings
                      </p>
                      <ul className="space-y-1 text-sm text-[#22221F]">
                        {item.distinctiveMarks.length === 0 ? (
                          <li className="text-[#66665D]">No marks annotated.</li>
                        ) : (
                          item.distinctiveMarks.map((m) => (
                            <li key={m.id}>
                              · <strong>{m.label}</strong> — {m.locationOnItem}{' '}
                              <span className="font-mono text-[11px] text-[#66665D]">({m.source})</span>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>

                    <div className="border border-[#D5D1C6] p-4 bg-[#F5F2E9]/60 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs uppercase text-[#66665D]">
                          Private Ownership Evidence
                        </span>
                        <button
                          type="button"
                          aria-expanded={revealed}
                          onClick={() => setRevealedIds((p) => ({ ...p, [item.id]: !p[item.id] }))}
                          className="inline-flex items-center gap-1 text-xs font-mono text-[#22221F] hover:underline cursor-pointer"
                        >
                          {revealed ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                          {revealed ? 'Conceal' : 'Reveal'}
                        </button>
                      </div>
                      <p className="text-sm font-mono text-[#22221F]">
                        {revealed
                          ? item.privateOwnershipEvidence || 'No private serial or receipt text saved.'
                          : '•••••••••••••••••••••••••••••••••••• (Protected)'}
                      </p>
                    </div>

                    {foundHits && (
                      <div className="border-t border-[#D5D1C6] pt-4 space-y-2">
                        <p className="font-mono text-xs uppercase text-[#C4512D]">
                          Vault Fingerprint Scan vs. Open Found Reports
                        </p>
                        {foundHits.length === 0 ? (
                          <p className="text-xs text-[#66665D]">
                            No open found reports currently align above threshold.
                          </p>
                        ) : (
                          foundHits.map((hit) => (
                            <div
                              key={hit.foundCase.id}
                              className="flex flex-wrap items-center justify-between gap-2 border border-[#D5D1C6] p-3 bg-[#F5F2E9]/40 text-xs"
                            >
                              <div>
                                <span className="font-mono font-semibold">{hit.foundCase.caseNumber}</span> ·{' '}
                                <span>{hit.foundCase.title}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono tabular-nums text-[#263A32] font-semibold">
                                  {hit.score}/100 ({hit.coverage}% cov.)
                                </span>
                                {onInspectFoundCase && (
                                  <button
                                    type="button"
                                    onClick={() => onInspectFoundCase(hit.foundCase)}
                                    className="px-2.5 py-1 text-[11px] font-mono bg-white border border-[#22221F] hover:bg-[#22221F] hover:text-white transition-colors cursor-pointer"
                                  >
                                    Inspect
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
