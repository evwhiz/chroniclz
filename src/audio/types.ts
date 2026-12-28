export type MusicMood =
  | 'menu'
  | 'adventure_castle'
  | 'adventure_necropolis'
  | 'adventure_rampart'
  | 'adventure_tower'
  | 'adventure_inferno'
  | 'town_castle'
  | 'town_necropolis'
  | 'town_rampart'
  | 'town_tower'
  | 'town_inferno'
  | 'combat_castle'
  | 'combat_necropolis'
  | 'victory'
  | 'defeat';

export type MusicTheme = MusicMood;
export type MusicTrackId = MusicMood;

export type SfxName =
  | 'click'
  | 'hover'
  | 'path_plot'
  | 'horse_step'
  | 'boat_sail'
  | 'pickup_resource'
  | 'pickup_treasure'
  | 'build_structure'
  | 'recruit_unit'
  | 'new_day'
  | 'new_week'
  | 'level_up'
  | 'spell_cast'
  | 'spell_buff'
  | 'spell_damage'
  | 'sword_hit'
  | 'arrow_shoot'
  | 'undead_hit'
  | 'dragon_breath'
  | 'unit_die'
  | 'morale_good'
  | 'morale_bad'
  | 'luck_good'
  | 'siege_catapult'
  | 'combat_start'
  | 'combat_win'
  | 'combat_lose'
  | 'portal'
  | 'dig_grail'
  | 'error';

export type SfxId = SfxName;

export type AudioCue =
  | { type: 'music'; theme: MusicTheme }
  | { type: 'sfx'; sfx: SfxId };

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface AudioController {
  unlock(): Promise<boolean>;
  setMood(mood: MusicMood | null): void;
  getCurrentMood(): MusicMood | null;
  playSfx(name: SfxName): void;
  updateSettings(partial: Partial<AudioSettings>): AudioSettings;
  getSettings(): AudioSettings;
  isUnlocked(): boolean;
  dispose(): void;
}

export const DEFAULT_AUDIO_SETTINGS: Readonly<AudioSettings> = {
  masterVolume: 0.75,
  musicVolume: 0.55,
  sfxVolume: 0.85,
  muted: false,
};

export const ALL_MUSIC_MOODS: readonly MusicMood[] = [
  'menu',
  'adventure_castle',
  'adventure_necropolis',
  'adventure_rampart',
  'adventure_tower',
  'adventure_inferno',
  'town_castle',
  'town_necropolis',
  'town_rampart',
  'town_tower',
  'town_inferno',
  'combat_castle',
  'combat_necropolis',
  'victory',
  'defeat',
] as const;

export const ALL_SFX_NAMES: readonly SfxName[] = [
  'click',
  'hover',
  'path_plot',
  'horse_step',
  'boat_sail',
  'pickup_resource',
  'pickup_treasure',
  'build_structure',
  'recruit_unit',
  'new_day',
  'new_week',
  'level_up',
  'spell_cast',
  'spell_buff',
  'spell_damage',
  'sword_hit',
  'arrow_shoot',
  'undead_hit',
  'dragon_breath',
  'unit_die',
  'morale_good',
  'morale_bad',
  'luck_good',
  'siege_catapult',
  'combat_start',
  'combat_win',
  'combat_lose',
  'portal',
  'dig_grail',
  'error',
] as const;
