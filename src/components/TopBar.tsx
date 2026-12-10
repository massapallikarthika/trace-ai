import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { TraceWordmark } from './TraceBrand.tsx';

export type AppView =
  | 'landing'
  | 'bureau'
  | 'investigations'
  | 'trail'
  | 'vault'
  | 'board';

interface TopBarProps {
  currentView: AppView;
  isSignedIn: boolean;
  onNavigate: (view: AppView, anchor?: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenCase: () => void;
}

export function TopBar({
  currentView,
  isSignedIn,
  onNavigate,
  onSignIn,
  onSignOut,
  onOpenCase,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (view: AppView, anchor?: string) => {
    setMobileOpen(false);
    onNavigate(view, anchor);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F5F2E9]/95 backdrop-blur-none border-b border-[#D5D1C6]">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleLink(isSignedIn ? 'bureau' : 'landing')}
          className="cursor-pointer focus-visible:outline-[#C4512D] whitespace-nowrap shrink-0"
          aria-label="TRACE AI Home"
        >
          <TraceWordmark />
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        {!isSignedIn ? (
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#66665D]">
            <button
              type="button"
              onClick={() => handleLink('landing', 'how-it-works')}
              className="hover:text-[#22221F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => handleLink('landing', 'demonstration')}
              className="hover:text-[#22221F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Investigations
            </button>
            <button
              type="button"
              onClick={() => handleLink('landing', 'vault-overview')}
              className="hover:text-[#22221F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Item Vault
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="text-[#22221F] hover:text-[#C4512D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          </nav>
        ) : (
          <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#66665D]">
            <button
              type="button"
              onClick={() => handleLink('bureau')}
              aria-current={currentView === 'bureau' ? 'page' : undefined}
              className={`hover:text-[#22221F] underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'bureau' ? 'text-[#22221F] underline font-semibold' : ''
              }`}
            >
              Bureau
            </button>
            <button
              type="button"
              onClick={() => handleLink('investigations')}
              aria-current={currentView === 'investigations' || currentView === 'board' ? 'page' : undefined}
              className={`hover:text-[#22221F] underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'investigations' || currentView === 'board'
                  ? 'text-[#22221F] underline font-semibold'
                  : ''
              }`}
            >
              Investigations
            </button>
            <button
              type="button"
              onClick={() => handleLink('trail')}
              aria-current={currentView === 'trail' ? 'page' : undefined}
              className={`hover:text-[#22221F] underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'trail' ? 'text-[#22221F] underline font-semibold' : ''
              }`}
            >
              Trail Interview
            </button>
            <button
              type="button"
              onClick={() => handleLink('vault')}
              aria-current={currentView === 'vault' ? 'page' : undefined}
              className={`hover:text-[#22221F] underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'vault' ? 'text-[#22221F] underline font-semibold' : ''
              }`}
            >
              Item Vault
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="hover:text-[#C4512D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign out
            </button>
          </nav>
        )}

        {/* Zone 3: 1 primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={isSignedIn ? onOpenCase : onSignIn}
            className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-semibold tracking-wide bg-[#C4512D] text-white hover:bg-[#a84222] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open a case
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 border border-[#D5D1C6] text-[#22221F] cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
          >
            {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="md:hidden border-t border-[#D5D1C6] bg-[#FFFFFF] px-6 py-4 flex flex-col gap-3 text-sm"
        >
          {!isSignedIn ? (
            <>
              <button
                type="button"
                onClick={() => handleLink('landing', 'how-it-works')}
                className="text-left py-2 text-[#22221F]"
              >
                How it works
              </button>
              <button
                type="button"
                onClick={() => handleLink('landing', 'demonstration')}
                className="text-left py-2 text-[#22221F]"
              >
                Investigations
              </button>
              <button
                type="button"
                onClick={() => handleLink('landing', 'vault-overview')}
                className="text-left py-2 text-[#22221F]"
              >
                Item Vault
              </button>
              <button type="button" onClick={onSignIn} className="text-left py-2 font-semibold text-[#C4512D]">
                Sign in
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleLink('bureau')}
                aria-current={currentView === 'bureau' ? 'page' : undefined}
                className="text-left py-2 text-[#22221F]"
              >
                Bureau
              </button>
              <button
                type="button"
                onClick={() => handleLink('investigations')}
                aria-current={currentView === 'investigations' || currentView === 'board' ? 'page' : undefined}
                className="text-left py-2 text-[#22221F]"
              >
                Investigations
              </button>
              <button
                type="button"
                onClick={() => handleLink('trail')}
                aria-current={currentView === 'trail' ? 'page' : undefined}
                className="text-left py-2 text-[#22221F]"
              >
                Trail Interview
              </button>
              <button
                type="button"
                onClick={() => handleLink('vault')}
                aria-current={currentView === 'vault' ? 'page' : undefined}
                className="text-left py-2 text-[#22221F]"
              >
                Item Vault
              </button>
              <button type="button" onClick={onOpenCase} className="text-left py-2 font-semibold text-[#C4512D]">
                Open a case
              </button>
              <button type="button" onClick={onSignOut} className="text-left py-2 text-[#66665D]">
                Sign out
              </button>
            </>
          )}
        </div>
      )}
    </header>
  );
}
