import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase.ts';
import {
  ensureUserProfile,
  fetchBureauCases,
  fetchUserCases,
  fetchUserInterviews,
  fetchUserMatches,
  fetchUserNotifications,
  fetchUserVaultItems,
  fetchUserVerifications,
  seedReferenceBureauCases,
} from './lib/bureauService.ts';
import { runMatchingScan } from './lib/matchingPipeline.ts';
import { TopBar, type AppView } from './components/TopBar.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { BureauDashboard } from './components/BureauDashboard.tsx';
import { CaseReportModal } from './components/CaseReportModal.tsx';
import { InvestigationBoard } from './components/InvestigationBoard.tsx';
import { MemoryReconstructionView } from './components/MemoryReconstructionView.tsx';
import { DigitalItemVaultView } from './components/DigitalItemVaultView.tsx';
import type {
  BureauNotification,
  CaseType,
  ForensicMatch,
  InvestigationCase,
  MemoryInterview,
  OwnershipVerification,
  ScanProgressState,
  ScanSummary,
  VaultItem,
} from './types.ts';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<AppView>('landing');
  const [authError, setAuthError] = useState('');

  const [loadingData, setLoadingData] = useState(false);
  const [userCases, setUserCases] = useState<InvestigationCase[]>([]);
  const [bureauCases, setBureauCases] = useState<InvestigationCase[]>([]);
  const [matches, setMatches] = useState<ForensicMatch[]>([]);
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [verifications, setVerifications] = useState<OwnershipVerification[]>([]);
  const [interviews, setInterviews] = useState<MemoryInterview[]>([]);
  const [notifications, setNotifications] = useState<BureauNotification[]>([]);

  const [activeMatch, setActiveMatch] = useState<ForensicMatch | null>(null);
  const [activeSoloCase, setActiveSoloCase] = useState<InvestigationCase | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgressState | null>(null);
  const [lastScanSummary, setLastScanSummary] = useState<ScanSummary | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<CaseType>('lost');
  const [modalPrefill, setModalPrefill] = useState<{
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
  } | undefined>(undefined);

  const loadBureauData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      await ensureUserProfile();
      const [uCases, bCases, uMatches, uVault, uVerifs, uInts, uNotifs] = await Promise.all([
        fetchUserCases(uid),
        fetchBureauCases(),
        fetchUserMatches(uid),
        fetchUserVaultItems(uid),
        fetchUserVerifications(uid),
        fetchUserInterviews(uid),
        fetchUserNotifications(uid),
      ]);
      setUserCases(uCases);
      setBureauCases(bCases);
      setMatches(uMatches);
      setVaultItems(uVault);
      setVerifications(uVerifs);
      setInterviews(uInts);
      setNotifications(uNotifs);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setView((prev) => (prev === 'landing' ? 'bureau' : prev));
        loadBureauData(firebaseUser.uid);
      } else {
        setView('landing');
        setUserCases([]);
        setBureauCases([]);
        setMatches([]);
        setVaultItems([]);
        setVerifications([]);
        setInterviews([]);
        setNotifications([]);
      }
    });
    return unsub;
  }, [loadBureauData]);

  // Periodic background sync for cross-account matches & notifications
  useEffect(() => {
    if (!user || scanProgress || modalOpen) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadBureauData(user.uid).catch(() => {});
    }, 25_000);
    return () => clearInterval(interval);
  }, [user, scanProgress, modalOpen, loadBureauData]);

  const deduplicatedCases = useMemo(() => {
    const byId = new Map<string, InvestigationCase>();
    for (const c of userCases) byId.set(c.id, c);
    for (const c of bureauCases) byId.set(c.id, c);
    return Array.from(byId.values());
  }, [userCases, bureauCases]);

  const handleSignIn = async (pendingType?: CaseType) => {
    setAuthError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && pendingType) {
        setModalType(pendingType);
        setModalPrefill(undefined);
        setModalOpen(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setView('landing');
  };

  const handleNavigate = (nextView: AppView, anchor?: string) => {
    setView(nextView);
    if (anchor) {
      setTimeout(() => {
        const el = document.getElementById(anchor);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openReportModal = (type: CaseType, prefill?: typeof modalPrefill) => {
    if (!user) {
      handleSignIn(type);
      return;
    }
    setModalType(type);
    setModalPrefill(prefill);
    setModalOpen(true);
  };

  const handleRunCrossMatch = async (targetCase: InvestigationCase) => {
    if (!user || scanProgress) return;
    setLastScanSummary(null);
    setScanProgress({
      caseId: targetCase.id,
      stage: 'Retrieving candidate cases',
      processed: 0,
      total: 0,
      detail: 'Starting Bureau match investigation...',
    });

    try {
      const { summary } = await runMatchingScan({
        targetCase,
        currentUserId: user.uid,
        existingMatches: matches,
        existingNotifications: notifications,
        notifyRecipient: 'both',
        onProgress: (next) => setScanProgress(next),
      });

      setLastScanSummary(summary);
      try {
        await loadBureauData(user.uid);
      } catch (refreshErr) {
        if (!summary.error) {
          setLastScanSummary({
            ...summary,
            error:
              refreshErr instanceof Error
                ? refreshErr.message
                : 'Scan completed, but refreshing Bureau records failed.',
          });
        }
      }
    } catch (err) {
      setLastScanSummary({
        caseId: targetCase.id,
        scannedCount: 0,
        matchesFound: 0,
        newMatchesSaved: 0,
        incompatibleSkipped: 0,
        usedLimitedAnalysis: false,
        notice: err instanceof Error ? err.message : 'Unable to complete match scan.',
        error: err instanceof Error ? err.message : 'Unable to complete match scan.',
      });
    } finally {
      setScanProgress(null);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F2E9] flex items-center justify-center">
        <p className="font-mono text-xs uppercase tracking-widest text-[#66665D]">
          Opening TRACE Recovery Bureau...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F2E9] text-[#22221F]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-[#22221F] focus:text-white focus:px-4 focus:py-2 focus:text-xs focus:font-mono"
      >
        Skip to main content
      </a>
      <TopBar
        currentView={view}
        isSignedIn={Boolean(user)}
        onNavigate={handleNavigate}
        onSignIn={() => handleSignIn()}
        onSignOut={handleSignOut}
        onOpenCase={() => openReportModal('lost')}
      />

      {authError && (
        <div className="max-w-[1200px] mx-auto px-6 pt-4">
          <div
            role="alert"
            className="bg-white border border-[#C4512D] px-4 py-3 text-xs text-[#C4512D] flex items-center justify-between"
          >
            <span>{authError}</span>
            <button type="button" onClick={() => setAuthError('')} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {!user || view === 'landing' ? (
          <LandingPage
            onReportLost={() => openReportModal('lost')}
            onReportFound={() => openReportModal('found')}
            onSignIn={() => handleSignIn()}
          />
        ) : view === 'bureau' || view === 'investigations' ? (
          <BureauDashboard
            mode={view}
            userName={user.displayName?.split(' ')[0] || 'Investigator'}
            userId={user.uid}
            userCases={userCases}
            bureauCases={bureauCases}
            matches={matches}
            vaultItems={vaultItems}
            notifications={notifications}
            loading={loadingData}
            onReportLost={() => openReportModal('lost')}
            onReportFound={() => openReportModal('found')}
            onOpenTrail={() => handleNavigate('trail')}
            onOpenVault={() => handleNavigate('vault')}
            onInspectCase={(c) => {
              setActiveMatch(null);
              setActiveSoloCase(c);
              setView('board');
            }}
            onInspectMatch={(m) => {
              setActiveSoloCase(null);
              setActiveMatch(m);
              setView('board');
            }}
            scanProgress={scanProgress}
            lastScanSummary={lastScanSummary}
            onDismissScanSummary={() => setLastScanSummary(null)}
            onRunCrossMatch={handleRunCrossMatch}
            onLoadReferenceCases={async () => {
              await seedReferenceBureauCases();
              await loadBureauData(user.uid);
            }}
            onRefreshBureau={() => loadBureauData(user.uid)}
            onOpenNotificationTarget={(notif) => {
              if (notif.relatedMatchId) {
                const matched = matches.find((m) => m.id === notif.relatedMatchId);
                if (matched) {
                  setActiveSoloCase(null);
                  setActiveMatch(matched);
                  setView('board');
                  return;
                }
              }
              if (notif.relatedCaseId) {
                const target = deduplicatedCases.find((c) => c.id === notif.relatedCaseId);
                if (target) {
                  setActiveMatch(null);
                  setActiveSoloCase(target);
                  setView('board');
                }
              }
            }}
            onNotificationRead={(id) =>
              setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
            }
          />
        ) : view === 'board' ? (
          <InvestigationBoard
            match={
              activeMatch
                ? matches.find((m) => m.id === activeMatch.id) || activeMatch
                : null
            }
            soloCase={activeSoloCase}
            allCases={deduplicatedCases}
            verifications={verifications}
            currentUserId={user.uid}
            onBack={() => setView('bureau')}
            onRefresh={() => loadBureauData(user.uid)}
          />
        ) : view === 'trail' ? (
          <MemoryReconstructionView
            ownerId={user.uid}
            existingInterviews={interviews}
            onConvertToLostCase={(draft) => openReportModal('lost', draft)}
            onInterviewSaved={() => loadBureauData(user.uid)}
          />
        ) : (
          <DigitalItemVaultView
            vaultItems={vaultItems}
            bureauCases={bureauCases}
            onRefresh={() => loadBureauData(user.uid)}
            onInspectFoundCase={(foundCase) => {
              setActiveMatch(null);
              setActiveSoloCase(foundCase);
              setView('board');
            }}
            onFileLostFromVault={(item) =>
              openReportModal('lost', {
                title: item.name,
                category: item.category,
                description: `${item.brandModel}. Distinctive marks: ${item.distinctiveMarks
                  .map((m) => `${m.label} (${m.locationOnItem})`)
                  .join('; ')}`,
                imageSrc: item.imageGallery[0] || '',
                linkedVaultId: item.id,
              })
            }
          />
        )}
      </main>

      {modalOpen && user && (
        <CaseReportModal
          initialType={modalType}
          prefill={modalPrefill}
          existingBureauCases={bureauCases}
          existingNotifications={notifications}
          onClose={() => setModalOpen(false)}
          onCreated={async (_createdCase, newMatches, scanSummary) => {
            setModalOpen(false);
            if (scanSummary) setLastScanSummary(scanSummary);
            await loadBureauData(user.uid);
            if (newMatches.length > 0) {
              setActiveSoloCase(null);
              setActiveMatch(newMatches[0]);
              setView('board');
            } else {
              setView('bureau');
            }
          }}
        />
      )}
    </div>
  );
}
