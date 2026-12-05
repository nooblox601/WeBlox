export type AppTab = 'discover' | 'avatar' | 'create' | 'catalog' | 'lab';

export type ExperienceGenre = 'All' | 'Obby' | 'Survival' | 'Sandbox' | 'Racing' | 'Tycoon';

export interface Experience {
  id: string;
  title: string;
  creator: string;
  genre: Exclude<ExperienceGenre, 'All'>;
  description: string;
  activePlayers: number;
  likePercent: number;
  visits: string;
  thumbnail: string;
  objective: string;
  controlsHint: string;
  featured?: boolean;
}

export type FaceStyle = 'smile' | 'cool' | 'cheeky' | 'determined' | 'robot';
export type ShirtStyle = 'classic' | 'tuxedo' | 'hoodie' | 'cyber' | 'builder' | 'astro';
export type HatId = 'none' | 'cap' | 'tophat' | 'crown' | 'helmet' | 'visor';
export type BackId = 'none' | 'jetpack' | 'cape' | 'swords';

export interface AvatarConfig {
  displayName: string;
  skinColor: string;
  torsoColor: string;
  pantsColor: string;
  shirtStyle: ShirtStyle;
  faceStyle: FaceStyle;
  hatId: HatId;
  backId: BackId;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: 'Hat' | 'Back' | 'Outfit' | 'Face';
  price: number;
  creator: string;
  description: string;
  previewHex: string;
  accentHex: string;
  applyPatch: Partial<AvatarConfig>;
}

export type StudioBlockType =
  | 'brick'
  | 'platform'
  | 'pillar'
  | 'hazard'
  | 'bounce'
  | 'checkpoint'
  | 'coin'
  | 'tree'
  | 'spawn';

export type StudioMaterialFinish = 'studs' | 'smooth' | 'neon' | 'metal';

export interface StudioBlock {
  id: string;
  type: StudioBlockType;
  x: number;
  y: number;
  z: number;
  color: string;
  material: StudioMaterialFinish;
  rotationY: number;
}
