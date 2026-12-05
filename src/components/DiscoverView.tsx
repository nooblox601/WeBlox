import React, { useMemo, useState } from 'react';
import {
  Blocks,
  Gamepad2,
  LogIn,
  LogOut,
  Play,
  Search,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { EXPERIENCES } from '../data/experiences';
import { AvatarConfig, Experience, ExperienceGenre } from '../types/roblox';
import type { CloudStudioWorld } from '../lib/firebase';

interface DiscoverViewProps {
  avatar: AvatarConfig;
  robux: number;
  likedIds: string[];
  user: User | null;
  authLoading: boolean;
  authSigningIn: boolean;
  authError: string | null;
  onDismissAuthError: () => void;
  communityWorlds: CloudStudioWorld[];
  onSignIn: () => void;
  onSignOut: () => void;
  onPlayCommunityWorld: (world: CloudStudioWorld) => void;
  onToggleLike: (id: string) => void;
  onPlayExperience: (exp: Experience) => void;
  onClaimDaily: () => void;
  dailyClaimed: boolean;
}

const GENRES: ExperienceGenre[] = ['All', 'Obby', 'Survival', 'Sandbox', 'Racing', 'Tycoon'];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  avatar,
  robux,
  likedIds,
  user,
  authLoading,
  authSigningIn,
  authError,
  onDismissAuthError,
  communityWorlds,
  onSignIn,
  onSignOut,
  onPlayCommunityWorld,
  onToggleLike,
  onPlayExperience,
  onClaimDaily,
  dailyClaimed,
}) => {
  const [genre, setGenre] = useState<ExperienceGenre>('All');
  const [query, setQuery] = useState('');
  const [selectedExp, setSelectedExp] = useState<Experience | null>(null);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  const featured = EXPERIENCES[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXPERIENCES.filter((e) => {
      const matchGenre = genre === 'All' || e.genre === genre;
      const matchQuery =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.creator.toLowerCase().includes(q) ||
        e.genre.toLowerCase().includes(q);
      return matchGenre && matchQuery;
    });
  }, [genre, query]);

  const formatPlayers = (count: number) =>
    count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count);

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-10">
      {/* Account Greeting & Robux Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#2E3138]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Welcome to WeBlox, {avatar.displayName}
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            {user
              ? 'Signed in with Google · Cloud avatar, currency, and Studio worlds synced.'
              : 'Jump into any 3D experience below or sign in to sync your avatar & Studio worlds.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-[#9CA3AF]">Balance</div>
            <div className="font-mono-num text-base font-bold text-[#F2B705]">
              R$ {robux.toLocaleString()}
            </div>
          </div>
          <button
            onClick={onClaimDaily}
            disabled={dailyClaimed}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              dailyClaimed
                ? 'bg-[#23252B] text-[#6B7280] cursor-default'
                : 'bg-[#0074E0] text-white hover:bg-[#0063C2]'
            }`}
          >
            {dailyClaimed ? 'Daily Claimed' : 'Claim +100 R$'}
          </button>

          {!authLoading &&
            (user ? (
              <button
                onClick={onSignOut}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-semibold text-[#E5E7EB] transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                onClick={onSignIn}
                disabled={authSigningIn}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] disabled:opacity-60 border border-[#2E3138] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-[#0074E0]" />
                <span>{authSigningIn ? 'Signing In...' : 'Google Sign In'}</span>
              </button>
            ))}
        </div>
      </div>

      {authError && (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-[#D93829]/15 border border-[#D93829]/40 px-4 py-3 text-xs text-[#FCA5A5]">
          <span>{authError}</span>
          <button
            onClick={onDismissAuthError}
            aria-label="Dismiss sign-in notice"
            className="text-[#FCA5A5] hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Featured Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch rounded-xl bg-[#1B1D22] border border-[#2E3138] overflow-hidden">
        <div className="lg:col-span-7 relative min-h-[260px] lg:min-h-[340px] bg-[#16181E]">
          {!imgFailed[featured.id] ? (
            <img
              src={featured.thumbnail}
              alt={featured.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed((prev) => ({ ...prev, [featured.id]: true }))}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1E293B] to-[#0F172A] p-6">
              <Gamepad2 className="w-12 h-12 text-[#0074E0] mb-3" />
              <span className="text-base font-bold text-white">{featured.title}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#111216]/75 via-transparent to-transparent pointer-events-none" />
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-[#9CA3AF] mb-2">
              Featured Experience · {featured.genre} · by {featured.creator}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-3">
              {featured.title}
            </h2>
            <p className="text-sm leading-relaxed text-[#CBD5E1] mb-5">
              {featured.description}
            </p>
            <div className="flex items-center gap-4 text-xs text-[#9CA3AF] font-mono-num">
              <span>{formatPlayers(featured.activePlayers)} playing</span>
              <span aria-hidden="true">·</span>
              <span>{featured.likePercent}% liked</span>
              <span aria-hidden="true">·</span>
              <span>{featured.visits} visits</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onPlayExperience(featured)}
              className="flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play Now</span>
            </button>
            <button
              onClick={() => setSelectedExp(featured)}
              className="px-4 py-3 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] text-[#E5E7EB] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Details
            </button>
          </div>
        </div>
      </section>

      {/* Filter Toolbar & Charts Grid */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#1B1D22] border border-[#2E3138] rounded-lg">
            {GENRES.map((g) => (
              <button
                key={g}
                onClick={() => setGenre(g)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  genre === g
                    ? 'bg-[#0074E0] text-white'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search experiences..."
              aria-label="Search experiences"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#1B1D22] border border-[#2E3138] text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#0074E0]"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-12 text-center">
            <p className="text-sm text-[#9CA3AF]">
              No experiences matched your filter. Try clearing the search box.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((exp) => {
              const liked = likedIds.includes(exp.id);
              const likeDisplay = exp.likePercent + (liked ? 1 : 0);
              return (
                <article
                  key={exp.id}
                  onClick={() => setSelectedExp(exp)}
                  className="group cursor-pointer rounded-xl bg-[#1B1D22] border border-[#2E3138] hover:border-[#4B5563] overflow-hidden transition-colors flex flex-col"
                >
                  <div className="relative aspect-video bg-[#16181E] overflow-hidden">
                    {!imgFailed[exp.id] ? (
                      <img
                        src={exp.thumbnail}
                        alt={exp.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setImgFailed((prev) => ({ ...prev, [exp.id]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1E293B] to-[#0F172A] p-4">
                        <Gamepad2 className="w-9 h-9 text-[#0074E0] mb-2" />
                        <span className="text-sm font-semibold text-white">{exp.title}</span>
                      </div>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-white truncate">
                        {exp.title}
                      </h3>
                      <div className="mt-1 flex items-center gap-2 text-xs text-[#9CA3AF] font-mono-num">
                        <span>{exp.genre}</span>
                        <span aria-hidden="true">·</span>
                        <span>{likeDisplay}% liked</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPlayers(exp.activePlayers)} playing</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#2E3138]">
                      <span className="text-xs text-[#9CA3AF] truncate">
                        by {exp.creator}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayExperience(exp);
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Community Studio Worlds */}
      {communityWorlds.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">Community Studio Worlds</h2>
              <p className="text-xs text-[#9CA3AF]">
                Player-built 3D worlds published from WeBlox Studio
              </p>
            </div>
            <span className="text-xs text-[#9CA3AF] font-mono-num">
              {communityWorlds.length} worlds
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {communityWorlds.map((world) => (
              <article
                key={world.id}
                className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#16181E] border border-[#2E3138] flex items-center justify-center shrink-0">
                    <Blocks className="w-5 h-5 text-[#0074E0]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white truncate">{world.title}</h3>
                    <div className="text-xs text-[#9CA3AF] font-mono-num mt-0.5">
                      {world.genre} · {world.blocks.length} parts · by {world.creatorName}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2 border-t border-[#2E3138]">
                  <button
                    onClick={() => onPlayCommunityWorld(world)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play World</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Experience Detail Modal */}
      {selectedExp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setSelectedExp(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-[#1B1D22] border border-[#2E3138] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-video bg-[#111216]">
              {!imgFailed[selectedExp.id] ? (
                <img
                  src={selectedExp.thumbnail}
                  alt={selectedExp.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#16181E]">
                  <Gamepad2 className="w-12 h-12 text-[#0074E0]" />
                </div>
              )}
              <button
                onClick={() => setSelectedExp(null)}
                aria-label="Close details"
                className="absolute top-3 right-3 p-2 rounded-lg bg-[#111216]/85 text-white hover:bg-[#23252B] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-extrabold text-white">{selectedExp.title}</h3>
                  <p className="text-xs text-[#9CA3AF] mt-1">
                    Created by {selectedExp.creator} · {selectedExp.genre}
                  </p>
                </div>

                <button
                  onClick={() => onToggleLike(selectedExp.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    likedIds.includes(selectedExp.id)
                      ? 'bg-[#0074E0] border-[#0074E0] text-white'
                      : 'bg-[#23252B] border-[#2E3138] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>{likedIds.includes(selectedExp.id) ? 'Liked' : 'Like'}</span>
                </button>
              </div>

              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {selectedExp.description}
              </p>

              <div className="grid grid-cols-3 gap-4 py-3 border-y border-[#2E3138] text-center">
                <div>
                  <div className="text-xs text-[#9CA3AF]">Active</div>
                  <div className="font-mono-num text-sm font-bold text-white flex items-center justify-center gap-1 mt-0.5">
                    <Users className="w-3.5 h-3.5 text-[#00B06F]" />
                    <span>{formatPlayers(selectedExp.activePlayers)}</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#9CA3AF]">Rating</div>
                  <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                    {selectedExp.likePercent + (likedIds.includes(selectedExp.id) ? 1 : 0)}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#9CA3AF]">Visits</div>
                  <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                    {selectedExp.visits}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="text-xs text-[#9CA3AF]">
                  Objective: <span className="text-[#E5E7EB]">{selectedExp.objective}</span>
                </div>
                <button
                  onClick={() => {
                    const exp = selectedExp;
                    setSelectedExp(null);
                    onPlayExperience(exp);
                  }}
                  className="flex items-center gap-2 px-7 py-3 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
