import React, { useMemo, useState } from 'react';
import { Check, Crown, Glasses, Shield, Shirt, Sparkles } from 'lucide-react';
import { CATALOG_ITEMS } from '../data/experiences';
import { AvatarConfig, CatalogItem } from '../types/roblox';
import { sfx } from '../audio/sfx';

interface CatalogViewProps {
  robux: number;
  ownedIds: string[];
  avatar: AvatarConfig;
  onBuyItem: (item: CatalogItem) => void;
  onEquipItem: (item: CatalogItem) => void;
}

type CatFilter = 'All' | 'Hat' | 'Back' | 'Outfit' | 'Face';
const FILTERS: CatFilter[] = ['All', 'Hat', 'Back', 'Outfit', 'Face'];

export const CatalogView: React.FC<CatalogViewProps> = ({
  robux,
  ownedIds,
  avatar,
  onBuyItem,
  onEquipItem,
}) => {
  const [filter, setFilter] = useState<CatFilter>('All');

  const items = useMemo(
    () => CATALOG_ITEMS.filter((i) => filter === 'All' || i.category === filter),
    [filter]
  );

  const isEquipped = (item: CatalogItem) => {
    return Object.entries(item.applyPatch).every(
      ([k, v]) => avatar[k as keyof AvatarConfig] === v
    );
  };

  const renderItemArt = (item: CatalogItem) => {
    const iconProps = { className: 'w-12 h-12', style: { color: item.accentHex } };
    return (
      <div
        className="aspect-[4/3] flex items-center justify-center relative overflow-hidden"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${item.previewHex}44, #16181E 78%)`,
        }}
      >
        <div
          className="w-24 h-24 rounded-2xl flex items-center justify-center border border-white/10 shadow-inner"
          style={{ backgroundColor: item.previewHex }}
        >
          {item.category === 'Hat' && <Crown {...iconProps} />}
          {item.category === 'Back' && <Shield {...iconProps} />}
          {item.category === 'Outfit' && <Shirt {...iconProps} />}
          {item.category === 'Face' && <Glasses {...iconProps} />}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#2E3138]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Avatar Catalog
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Unlock hats, back gear, outfits, and faces using Robux earned in games.
          </p>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1B1D22] border border-[#2E3138]">
          <Sparkles className="w-4 h-4 text-[#F2B705]" />
          <span className="font-mono-num text-sm font-bold text-[#F2B705]">
            R$ {robux.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#1B1D22] border border-[#2E3138] rounded-lg w-fit">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filter === f
                ? 'bg-[#0074E0] text-white'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {items.map((item) => {
          const owned = ownedIds.includes(item.id) || item.price === 0;
          const equipped = isEquipped(item);
          const canAfford = robux >= item.price;

          return (
            <article
              key={item.id}
              className="rounded-xl bg-[#1B1D22] border border-[#2E3138] overflow-hidden flex flex-col"
            >
              {renderItemArt(item)}

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-white truncate">{item.name}</h3>
                  <div className="mt-1 text-xs text-[#9CA3AF] font-mono-num">
                    {item.category} · by {item.creator} ·{' '}
                    <span className="text-[#F2B705]">
                      {item.price === 0 ? 'Free' : `R$ ${item.price}`}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#CBD5E1]">
                    {item.description}
                  </p>
                </div>

                {owned ? (
                  <button
                    onClick={() => {
                      sfx.playClick();
                      onEquipItem(item);
                    }}
                    disabled={equipped}
                    className={`w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      equipped
                        ? 'bg-[#23252B] text-[#00B06F] cursor-default'
                        : 'bg-[#0074E0] hover:bg-[#0063C2] text-white'
                    }`}
                  >
                    {equipped && <Check className="w-3.5 h-3.5" />}
                    <span>{equipped ? 'Equipped' : 'Equip Item'}</span>
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      if (canAfford) {
                        sfx.playPurchase();
                        onBuyItem(item);
                      }
                    }}
                    disabled={!canAfford}
                    className={`w-full px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      canAfford
                        ? 'bg-[#00B06F] hover:bg-[#009A61] text-white'
                        : 'bg-[#23252B] text-[#6B7280] cursor-not-allowed'
                    }`}
                  >
                    {canAfford ? `Buy · R$ ${item.price}` : `Need R$ ${item.price}`}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
