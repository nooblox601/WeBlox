import React, { useState } from 'react';
import { Globe, Hammer, LogIn, Play, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { COLOR_SWATCHES } from '../data/experiences';
import {
  StudioBlock,
  StudioBlockType,
  StudioMaterialFinish,
} from '../types/roblox';
import { StudioViewport3D } from './StudioViewport3D';
import { sfx } from '../audio/sfx';

interface StudioViewProps {
  blocks: StudioBlock[];
  user: User | null;
  authSigningIn: boolean;
  authError: string | null;
  onDismissAuthError: () => void;
  onSignIn: () => void;
  onPublishWorld: (title: string, genre: string) => Promise<void>;
  onAddBlock: (block: StudioBlock) => void;
  onRemoveBlock: (id: string) => void;
  onUndo: () => void;
  onResetTemplate: () => void;
  onPlaytest: () => void;
}

const BLOCK_TYPES: { id: StudioBlockType; label: string }[] = [
  { id: 'brick', label: 'Brick' },
  { id: 'platform', label: 'Platform' },
  { id: 'pillar', label: 'Pillar' },
  { id: 'bounce', label: 'Bounce Pad' },
  { id: 'hazard', label: 'Lava Hazard' },
  { id: 'checkpoint', label: 'Checkpoint' },
  { id: 'coin', label: 'Coin' },
  { id: 'tree', label: 'Tree' },
  { id: 'spawn', label: 'Spawn' },
];

const MATERIALS: { id: StudioMaterialFinish; label: string }[] = [
  { id: 'studs', label: 'Studs' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'neon', label: 'Neon' },
  { id: 'metal', label: 'Metal' },
];

export const StudioView: React.FC<StudioViewProps> = ({
  blocks,
  user,
  authSigningIn,
  authError,
  onDismissAuthError,
  onSignIn,
  onPublishWorld,
  onAddBlock,
  onRemoveBlock,
  onUndo,
  onResetTemplate,
  onPlaytest,
}) => {
  const [selectedType, setSelectedType] = useState<StudioBlockType>('brick');
  const [selectedColor, setSelectedColor] = useState<string>('#0074E0');
  const [selectedMaterial, setSelectedMaterial] = useState<StudioMaterialFinish>('studs');
  const [toolMode, setToolMode] = useState<'place' | 'delete'>('place');
  const [worldTitle, setWorldTitle] = useState('My WeBlox Obby');
  const [worldGenre, setWorldGenre] = useState('Sandbox');
  const [publishing, setPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);

  const handlePublish = async () => {
    if (!user) {
      onSignIn();
      return;
    }
    setPublishing(true);
    setPublishFeedback(null);
    try {
      await onPublishWorld(worldTitle, worldGenre);
      setPublishFeedback('Published to Community Worlds.');
    } catch (err) {
      setPublishFeedback(err instanceof Error ? err.message : 'Failed to publish world.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-col gap-5">
      {/* Studio Workspace Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#2E3138]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">WeBlox Studio</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Click the baseplate or blocks to build your world, publish to Community Worlds, or launch Playtest.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#1B1D22] border border-[#2E3138]">
            <button
              onClick={() => setToolMode('place')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                toolMode === 'place'
                  ? 'bg-[#0074E0] text-white'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>Place</span>
            </button>
            <button
              onClick={() => setToolMode('delete')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                toolMode === 'delete'
                  ? 'bg-[#D93829] text-white'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>

          <button
            onClick={() => {
              sfx.playClick();
              onUndo();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-semibold text-[#E5E7EB] transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>

          <button
            onClick={() => {
              sfx.playClick();
              onResetTemplate();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-semibold text-[#E5E7EB] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Map</span>
          </button>

          <button
            onClick={() => {
              sfx.playClick();
              onPlaytest();
            }}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Playtest</span>
          </button>
        </div>
      </div>

      {/* Cloud Publish Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#1B1D22] border border-[#2E3138] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <input
            type="text"
            value={worldTitle}
            maxLength={60}
            onChange={(e) => setWorldTitle(e.target.value)}
            placeholder="World Title"
            aria-label="World title"
            className="px-3 py-1.5 rounded-lg bg-[#111216] border border-[#2E3138] text-xs text-white focus:outline-none focus:border-[#0074E0] w-52"
          />
          <select
            value={worldGenre}
            onChange={(e) => setWorldGenre(e.target.value)}
            aria-label="World genre"
            className="px-3 py-1.5 rounded-lg bg-[#111216] border border-[#2E3138] text-xs text-white focus:outline-none focus:border-[#0074E0]"
          >
            <option value="Sandbox">Sandbox</option>
            <option value="Obby">Obby</option>
            <option value="Survival">Survival</option>
            <option value="Racing">Racing</option>
            <option value="Tycoon">Tycoon</option>
          </select>
          <span className="text-xs text-[#9CA3AF] font-mono-num">
            {blocks.length}/120 parts
          </span>
          {publishFeedback && (
            <span className="text-xs text-[#00B06F] font-medium">{publishFeedback}</span>
          )}
        </div>

        <button
          onClick={handlePublish}
          disabled={publishing || authSigningIn || blocks.length === 0 || blocks.length > 120}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          {user ? <Globe className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
          <span>
            {publishing
              ? 'Publishing...'
              : authSigningIn
              ? 'Signing In...'
              : user
              ? 'Publish World'
              : 'Sign in to Publish'}
          </span>
        </button>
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

      {/* Studio 3D Canvas + Bottom Inspector Dock */}
      <div className="relative rounded-xl bg-[#16181E] border border-[#2E3138] overflow-hidden h-[560px]">
        <StudioViewport3D
          blocks={blocks}
          selectedType={selectedType}
          selectedColor={selectedColor}
          selectedMaterial={selectedMaterial}
          toolMode={toolMode}
          onAddBlock={onAddBlock}
          onRemoveBlock={onRemoveBlock}
        />

        {/* Compact Top-Left Studio Stats */}
        <div className="absolute top-3 left-3 z-10 px-3.5 py-2 rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] text-xs text-[#CBD5E1] font-mono-num">
          {blocks.length} Parts · Right-drag orbit · Scroll zoom
        </div>

        {/* Bottom Dock Palette (Zero Viewport Center Occlusion) */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[96%] rounded-xl bg-[#1B1D22]/95 border border-[#2E3138] px-4 py-3 flex flex-wrap items-center justify-center gap-4">
          {/* Part Type Picker */}
          <div className="flex flex-wrap items-center gap-1">
            {BLOCK_TYPES.map((bt) => (
              <button
                key={bt.id}
                onClick={() => {
                  setToolMode('place');
                  setSelectedType(bt.id);
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedType === bt.id && toolMode === 'place'
                    ? 'bg-[#0074E0] text-white'
                    : 'bg-[#23252B] text-[#CBD5E1] hover:text-white'
                }`}
              >
                {bt.label}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-[#2E3138] hidden sm:block" />

          {/* Material Finish */}
          <div className="flex items-center gap-1">
            {MATERIALS.map((m) => (
              <button
                key={m.id}
                onClick={() => setSelectedMaterial(m.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedMaterial === m.id
                    ? 'bg-[#374151] text-white'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-[#2E3138] hidden sm:block" />

          {/* Color Swatches */}
          <div className="flex items-center gap-1.5">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c.hex}
                onClick={() => {
                  setToolMode('place');
                  setSelectedColor(c.hex);
                }}
                title={c.name}
                aria-label={`Block color ${c.name}`}
                className={`w-6 h-6 rounded border-2 transition-transform ${
                  selectedColor.toLowerCase() === c.hex.toLowerCase()
                    ? 'border-white scale-110'
                    : 'border-[#2E3138] hover:scale-105'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
