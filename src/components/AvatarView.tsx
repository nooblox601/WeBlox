import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  COLOR_SWATCHES,
  DEFAULT_AVATAR,
  SKIN_TONE_SWATCHES,
} from '../data/experiences';
import { AvatarConfig, BackId, FaceStyle, HatId, ShirtStyle } from '../types/roblox';
import { AvatarViewport3D } from './AvatarViewport3D';
import { sfx } from '../audio/sfx';

interface AvatarViewProps {
  avatar: AvatarConfig;
  ownedIds: string[];
  onChangeAvatar: (patch: Partial<AvatarConfig>) => void;
  onResetAvatar: () => void;
}

const SHIRT_STYLES: { id: ShirtStyle; label: string }[] = [
  { id: 'classic', label: 'Classic Logo' },
  { id: 'tuxedo', label: 'Noir Tuxedo' },
  { id: 'hoodie', label: 'Street Hoodie' },
  { id: 'cyber', label: 'Velocity Jacket' },
  { id: 'builder', label: 'Builder Vest' },
  { id: 'astro', label: 'Orbital Suit' },
];

const FACE_STYLES: { id: FaceStyle; label: string }[] = [
  { id: 'smile', label: 'Classic Smile' },
  { id: 'cool', label: 'Chill Shades' },
  { id: 'cheeky', label: 'Cheeky' },
  { id: 'determined', label: 'Determined' },
  { id: 'robot', label: 'Cyber Visor' },
];

const HAT_OPTIONS: { id: HatId; label: string; catalogId?: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Red Cap' },
  { id: 'tophat', label: 'Top Hat', catalogId: 'hat-tophat' },
  { id: 'crown', label: 'Gold Crown', catalogId: 'hat-crown' },
  { id: 'helmet', label: 'Hard Hat', catalogId: 'hat-helmet' },
  { id: 'visor', label: 'Orbit Visor', catalogId: 'hat-visor' },
];

const BACK_OPTIONS: { id: BackId; label: string; catalogId?: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'jetpack', label: 'Jetpack', catalogId: 'back-jetpack' },
  { id: 'cape', label: 'Crimson Cape', catalogId: 'back-cape' },
  { id: 'swords', label: 'Crossed Swords', catalogId: 'back-swords' },
];

export const AvatarView: React.FC<AvatarViewProps> = ({
  avatar,
  ownedIds,
  onChangeAvatar,
  onResetAvatar,
}) => {
  const update = (patch: Partial<AvatarConfig>) => {
    sfx.playClick();
    onChangeAvatar(patch);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-[#2E3138]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Avatar Editor
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Customize your 3D character. Changes apply immediately in every playable world.
          </p>
        </div>

        <button
          onClick={() => {
            sfx.playClick();
            onResetAvatar();
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-semibold text-[#E5E7EB] transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Default</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Live 3D Turntable Viewport */}
        <div className="lg:col-span-5 rounded-xl bg-[#16181E] border border-[#2E3138] overflow-hidden flex flex-col min-h-[420px] lg:min-h-[540px] relative">
          <div className="flex-1 w-full h-full">
            <AvatarViewport3D avatar={avatar} />
          </div>
          <div className="px-4 py-3 bg-[#1B1D22] border-t border-[#2E3138] flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Drag to rotate · Scroll to zoom</span>
            <span className="font-semibold text-white">{avatar.displayName}</span>
          </div>
        </div>

        {/* Customization Controls */}
        <div className="lg:col-span-7 space-y-6 rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6">
          {/* Display Name */}
          <div>
            <label
              htmlFor="avatar-name-input"
              className="block text-xs font-semibold text-[#9CA3AF] mb-2"
            >
              Display Name
            </label>
            <input
              id="avatar-name-input"
              type="text"
              maxLength={18}
              value={avatar.displayName}
              onChange={(e) =>
                onChangeAvatar({ displayName: e.target.value || DEFAULT_AVATAR.displayName })
              }
              className="w-full sm:w-72 px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm font-medium text-white focus:outline-none focus:border-[#0074E0]"
            />
          </div>

          {/* Skin Tone */}
          <div>
            <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Skin Tone</div>
            <div className="flex flex-wrap gap-2.5">
              {SKIN_TONE_SWATCHES.map((s) => (
                <button
                  key={s.hex}
                  onClick={() => update({ skinColor: s.hex })}
                  title={s.name}
                  aria-label={`Skin tone ${s.name}`}
                  className={`w-9 h-9 rounded-lg border-2 transition-transform ${
                    avatar.skinColor.toLowerCase() === s.hex.toLowerCase()
                      ? 'border-white scale-105'
                      : 'border-[#2E3138] hover:scale-105'
                  }`}
                  style={{ backgroundColor: s.hex }}
                />
              ))}
            </div>
          </div>

          {/* Torso & Pants Colors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Torso Color</div>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c.hex}
                    onClick={() => update({ torsoColor: c.hex })}
                    title={c.name}
                    aria-label={`Torso color ${c.name}`}
                    className={`w-8 h-8 rounded-md border-2 transition-transform ${
                      avatar.torsoColor.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-white scale-105'
                        : 'border-[#2E3138] hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Pants Color</div>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c.hex}
                    onClick={() => update({ pantsColor: c.hex })}
                    title={c.name}
                    aria-label={`Pants color ${c.name}`}
                    className={`w-8 h-8 rounded-md border-2 transition-transform ${
                      avatar.pantsColor.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-white scale-105'
                        : 'border-[#2E3138] hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Shirt Style */}
          <div>
            <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Shirt &amp; Outfit</div>
            <div className="flex flex-wrap gap-2">
              {SHIRT_STYLES.map((st) => (
                <button
                  key={st.id}
                  onClick={() => update({ shirtStyle: st.id })}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    avatar.shirtStyle === st.id
                      ? 'bg-[#0074E0] text-white'
                      : 'bg-[#23252B] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Face Expression */}
          <div>
            <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Face</div>
            <div className="flex flex-wrap gap-2">
              {FACE_STYLES.map((f) => (
                <button
                  key={f.id}
                  onClick={() => update({ faceStyle: f.id })}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    avatar.faceStyle === f.id
                      ? 'bg-[#0074E0] text-white'
                      : 'bg-[#23252B] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Hats & Back Gear */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-[#2E3138]">
            <div>
              <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Headgear</div>
              <div className="flex flex-wrap gap-2">
                {HAT_OPTIONS.map((h) => {
                  const locked = h.catalogId && !ownedIds.includes(h.catalogId);
                  return (
                    <button
                      key={h.id}
                      onClick={() => !locked && update({ hatId: h.id })}
                      disabled={Boolean(locked)}
                      title={locked ? 'Unlock in Catalog' : h.label}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        avatar.hatId === h.id
                          ? 'bg-[#0074E0] text-white'
                          : locked
                          ? 'bg-[#16181E] text-[#6B7280] cursor-not-allowed'
                          : 'bg-[#23252B] text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      {h.label}
                      {locked ? ' (Shop)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#9CA3AF] mb-2.5">Back Accessory</div>
              <div className="flex flex-wrap gap-2">
                {BACK_OPTIONS.map((b) => {
                  const locked = b.catalogId && !ownedIds.includes(b.catalogId);
                  return (
                    <button
                      key={b.id}
                      onClick={() => !locked && update({ backId: b.id })}
                      disabled={Boolean(locked)}
                      title={locked ? 'Unlock in Catalog' : b.label}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        avatar.backId === b.id
                          ? 'bg-[#0074E0] text-white'
                          : locked
                          ? 'bg-[#16181E] text-[#6B7280] cursor-not-allowed'
                          : 'bg-[#23252B] text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      {b.label}
                      {locked ? ' (Shop)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
