import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  DEFAULT_AVATAR,
  DEFAULT_STUDIO_BLOCKS,
  EXPERIENCES,
} from './data/experiences';
import {
  AppTab,
  AvatarConfig,
  CatalogItem,
  Experience,
  StudioBlock,
} from './types/roblox';
import { DiscoverView } from './components/DiscoverView';
import { AvatarView } from './components/AvatarView';
import { StudioView } from './components/StudioView';
import { CatalogView } from './components/CatalogView';
import { AILabView } from './components/AILabView';
import { GameViewport3D } from './components/GameViewport3D';
import { sfx } from './audio/sfx';
import {
  auth,
  CloudStudioWorld,
  fetchPublicCloudWorlds,
  formatAuthError,
  loadOrCreateCloudAccount,
  saveCloudAccountPatch,
  saveCloudStudioWorld,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';

const STORAGE_KEYS = {
  avatar: 'weblox_web_avatar_v1',
  robux: 'weblox_web_robux_v1',
  owned: 'weblox_web_owned_v1',
  liked: 'weblox_web_liked_v1',
  studio: 'weblox_web_studio_v1',
};

const STUDIO_PLAYTEST_EXP: Experience = {
  id: 'studio-custom',
  title: 'My Studio World',
  creator: 'You',
  genre: 'Sandbox',
  description: 'Custom world built in WeBlox Studio.',
  activePlayers: 1,
  likePercent: 100,
  visits: '1',
  thumbnail: '',
  objective: 'Explore and playtest your custom 3D creation!',
  controlsHint: 'WASD Move · Space Jump · Drag/Q/E Orbit Camera · R Respawn',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('discover');
  const [activeExperience, setActiveExperience] = useState<Experience | null>(null);
  const [activeWorldBlocks, setActiveWorldBlocks] = useState<StudioBlock[] | null>(
    null
  );
  const [dailyClaimed, setDailyClaimed] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authSigningIn, setAuthSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [communityWorlds, setCommunityWorlds] = useState<CloudStudioWorld[]>([]);
  const isHydratingCloudRef = useRef(false);

  const [avatar, setAvatar] = useState<AvatarConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.avatar);
      return saved ? { ...DEFAULT_AVATAR, ...JSON.parse(saved) } : DEFAULT_AVATAR;
    } catch {
      return DEFAULT_AVATAR;
    }
  });

  const [robux, setRobux] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.robux);
      return saved ? Number(saved) : 1250;
    } catch {
      return 1250;
    }
  });

  const [ownedIds, setOwnedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.owned);
      return saved ? JSON.parse(saved) : ['hat-cap'];
    } catch {
      return ['hat-cap'];
    }
  });

  const [likedIds, setLikedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.liked);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [studioBlocks, setStudioBlocks] = useState<StudioBlock[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.studio);
      return saved ? JSON.parse(saved) : DEFAULT_STUDIO_BLOCKS;
    } catch {
      return DEFAULT_STUDIO_BLOCKS;
    }
  });

  // Load public community studio worlds on mount
  useEffect(() => {
    fetchPublicCloudWorlds()
      .then((worlds) => setCommunityWorlds(worlds))
      .catch((err) => console.error('Failed to fetch community worlds:', err));
  }, []);

  // Listen to Firebase Auth state and hydrate cloud account
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) return;

      isHydratingCloudRef.current = true;
      try {
        const cloud = await loadOrCreateCloudAccount(nextUser, {
          displayName: avatar.displayName,
          robux,
          avatar,
          ownedIds,
          likedIds,
        });
        setAvatar({ ...DEFAULT_AVATAR, ...cloud.avatar });
        setRobux(cloud.robux);
        setOwnedIds(cloud.ownedIds);
        setLikedIds(cloud.likedIds);
        const today = new Date().toISOString().slice(0, 10);
        setDailyClaimed(cloud.dailyClaimedDate === today);
      } catch (err) {
        console.error('Cloud account sync error:', err);
      } finally {
        window.setTimeout(() => {
          isHydratingCloudRef.current = false;
        }, 120);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // LocalStorage persistence
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.avatar, JSON.stringify(avatar));
    } catch {}
  }, [avatar]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.robux, String(robux));
    } catch {}
  }, [robux]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.owned, JSON.stringify(ownedIds));
    } catch {}
  }, [ownedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.liked, JSON.stringify(likedIds));
    } catch {}
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.studio, JSON.stringify(studioBlocks));
    } catch {}
  }, [studioBlocks]);

  // Debounced Firestore account persistence when signed in
  useEffect(() => {
    if (!user || isHydratingCloudRef.current) return;
    const timer = window.setTimeout(() => {
      const today = new Date().toISOString().slice(0, 10);
      saveCloudAccountPatch(user.uid, {
        avatar,
        robux,
        ownedIds,
        likedIds,
        ...(dailyClaimed ? { dailyClaimedDate: today } : {}),
      }).catch((err) => console.error('Debounced cloud save failed:', err));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [user, avatar, robux, ownedIds, likedIds, dailyClaimed]);

  const handleSignIn = async () => {
    if (authSigningIn) return;
    setAuthError(null);
    setAuthSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const parsed = formatAuthError(err);
      if (!parsed.isCancellation) {
        console.warn(`Google Sign-In (${parsed.code}): ${parsed.message}`);
      }
      setAuthError(parsed.message);
    } finally {
      setAuthSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch (err) {
      const parsed = formatAuthError(err);
      setAuthError(parsed.message);
    }
  };

  const handlePublishWorld = async (title: string, genre: string) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const saved = await saveCloudStudioWorld(user, title, genre, studioBlocks, true);
    setCommunityWorlds((prev) => [saved, ...prev.filter((w) => w.id !== saved.id)]);
  };

  const handlePlayCommunityWorld = (world: CloudStudioWorld) => {
    setActiveWorldBlocks(world.blocks);
    setActiveExperience({
      id: 'studio-custom',
      title: world.title,
      creator: world.creatorName,
      genre: (world.genre as Experience['genre']) || 'Sandbox',
      description: `Community WeBlox Studio world by ${world.creatorName}.`,
      activePlayers: 1,
      likePercent: 100,
      visits: '1',
      thumbnail: '',
      objective: 'Explore this community-built 3D creation!',
      controlsHint: 'WASD Move · Space Jump · Drag/Q/E Orbit Camera · R Respawn',
    });
  };

  const handleEarnRobux = (amount: number) => {
    setRobux((prev) => prev + amount);
  };

  const handleToggleLike = (id: string) => {
    sfx.playClick();
    setLikedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBuyItem = (item: CatalogItem) => {
    if (robux < item.price || ownedIds.includes(item.id)) return;
    setRobux((r) => r - item.price);
    setOwnedIds((prev) => [...prev, item.id]);
    setAvatar((prev) => ({ ...prev, ...item.applyPatch }));
  };

  const handleEquipItem = (item: CatalogItem) => {
    setAvatar((prev) => ({ ...prev, ...item.applyPatch }));
  };

  // Fullscreen Playable 3D Experience View
  if (activeExperience) {
    return (
      <div className="fixed inset-0 w-screen h-screen bg-[#111216] overflow-hidden">
        <GameViewport3D
          experience={activeExperience}
          avatar={avatar}
          studioBlocks={activeWorldBlocks ?? studioBlocks}
          onExit={() => {
            setActiveExperience(null);
            setActiveWorldBlocks(null);
          }}
          onEarnRobux={handleEarnRobux}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#111216] text-[#F2F3F5]">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (5 single-line nav links) — Zone 3 (1 primary CTA) */}
      <header className="sticky top-0 z-30 bg-[#1B1D22] border-b border-[#2E3138]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            onClick={() => setActiveTab('discover')}
            className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <g transform="rotate(14 12 12)">
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="2.5"
                  fill="currentColor"
                />
                <rect x="9.5" y="9.5" width="5" height="5" fill="#1B1D22" />
              </g>
            </svg>
            <span>WeBlox</span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                { id: 'discover', label: 'Discover' },
                { id: 'avatar', label: 'Avatar' },
                { id: 'create', label: 'Create' },
                { id: 'catalog', label: 'Catalog' },
                { id: 'lab', label: 'AI Lab' },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                onClick={() => setActiveTab(nav.id)}
                className={`py-2 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === nav.id
                    ? 'text-white border-[#0074E0]'
                    : 'text-[#9CA3AF] border-transparent hover:text-white'
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action CTA */}
          <div className="hidden sm:flex items-center shrink-0">
            <button
              onClick={() => {
                setActiveWorldBlocks(null);
                setActiveExperience(EXPERIENCES[0]);
              }}
              className="px-4 py-2 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Quick Play
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {activeTab === 'discover' && (
          <DiscoverView
            avatar={avatar}
            robux={robux}
            likedIds={likedIds}
            user={user}
            authLoading={authLoading}
            authSigningIn={authSigningIn}
            authError={authError}
            onDismissAuthError={() => setAuthError(null)}
            communityWorlds={communityWorlds}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onPlayCommunityWorld={handlePlayCommunityWorld}
            onToggleLike={handleToggleLike}
            onPlayExperience={(exp) => {
              setActiveWorldBlocks(null);
              setActiveExperience(exp);
            }}
            onClaimDaily={() => {
              if (!dailyClaimed) {
                sfx.playPurchase();
                setDailyClaimed(true);
                handleEarnRobux(100);
              }
            }}
            dailyClaimed={dailyClaimed}
          />
        )}

        {activeTab === 'avatar' && (
          <AvatarView
            avatar={avatar}
            ownedIds={ownedIds}
            onChangeAvatar={(patch) =>
              setAvatar((prev) => ({ ...prev, ...patch }))
            }
            onResetAvatar={() => setAvatar(DEFAULT_AVATAR)}
          />
        )}

        {activeTab === 'create' && (
          <StudioView
            blocks={studioBlocks}
            user={user}
            authSigningIn={authSigningIn}
            authError={authError}
            onDismissAuthError={() => setAuthError(null)}
            onSignIn={handleSignIn}
            onPublishWorld={handlePublishWorld}
            onAddBlock={(b) => setStudioBlocks((prev) => [...prev, b])}
            onRemoveBlock={(id) =>
              setStudioBlocks((prev) => prev.filter((b) => b.id !== id))
            }
            onUndo={() =>
              setStudioBlocks((prev) =>
                prev.length > 0 ? prev.slice(0, -1) : prev
              )
            }
            onResetTemplate={() => setStudioBlocks(DEFAULT_STUDIO_BLOCKS)}
            onPlaytest={() => {
              setActiveWorldBlocks(null);
              setActiveExperience(STUDIO_PLAYTEST_EXP);
            }}
          />
        )}

        {activeTab === 'catalog' && (
          <CatalogView
            robux={robux}
            ownedIds={ownedIds}
            avatar={avatar}
            onBuyItem={handleBuyItem}
            onEquipItem={handleEquipItem}
          />
        )}

        {activeTab === 'lab' && (
          <AILabView
            onPlayExperience={(exp) => {
              setActiveWorldBlocks(null);
              setActiveExperience(exp);
            }}
          />
        )}
      </main>

      {/* Clean Quiet Footer */}
      <footer className="border-t border-[#2E3138] bg-[#16181E] mt-12">
        <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#9CA3AF]">
          <span>WeBlox Platform · Interactive 3D Worlds &amp; Studio</span>
          <div className="flex items-center gap-6">
            <button
              onClick={() => setActiveTab('discover')}
              className="hover:text-white transition-colors"
            >
              Discover
            </button>
            <button
              onClick={() => setActiveTab('avatar')}
              className="hover:text-white transition-colors"
            >
              Avatar
            </button>
            <button
              onClick={() => setActiveTab('create')}
              className="hover:text-white transition-colors"
            >
              Studio
            </button>
            <button
              onClick={() => setActiveTab('catalog')}
              className="hover:text-white transition-colors"
            >
              Catalog
            </button>
            <button
              onClick={() => setActiveTab('lab')}
              className="hover:text-white transition-colors"
            >
              AI Lab
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
