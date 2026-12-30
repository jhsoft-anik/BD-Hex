/**
 * Single UI language map (pack rule §4: one consistent language,
 * configurable here). Default: Bengali. Add a locale by adding a key
 * set and flipping DEFAULT_LOCALE — no other file changes.
 */
export type Locale = 'bn' | 'en';
export const DEFAULT_LOCALE: Locale = 'bn';

const STRINGS: Record<Locale, Record<string, string>> = {
  bn: {
    title: 'BD Hex — বাংলাদেশ',
    mission: 'মিশন',
    money: 'টাকা',
    speed: 'গতি',
    district: 'জেলা',
    vehicleHint: 'নামো / ওঠো',
    horn: 'হর্ন',
    jump: 'লাফ',
    sprint: 'দৌড়',
    camera: 'ক্যামেরা',
    dayLabel: 'দিন',
    loading: 'লোড হচ্ছে…',
    webgl2Missing: 'এই ডিভাইসে WebGL2 নেই — গেম চলবে না।',
    quality: 'গ্রাফিক্স',
    muted: 'শব্দ বন্ধ',
    soundOn: 'শব্দ চালু',
    timeOfDay: 'সময়',
    minimapTitle: 'মিনিম্যাপ',
    districtJump: 'জেলায় যাও',
    chooseDistrict: 'জেলা বাছুন',
    monsoon: 'বৃষ্টি (Monsoon)',
    fog: 'কুয়াশা',
    exposure: 'এক্সপোজার',
  },
  en: {
    title: 'BD Hex — Bangladesh',
    mission: 'Mission',
    money: 'Money',
    speed: 'Speed',
    district: 'District',
    vehicleHint: 'Exit / Enter',
    horn: 'Horn',
    jump: 'Jump',
    sprint: 'Sprint',
    camera: 'Camera',
    dayLabel: 'Day',
    loading: 'Loading…',
    webgl2Missing: 'WebGL2 is not available on this device — the game cannot run.',
    quality: 'Graphics',
    muted: 'Muted',
    soundOn: 'Sound on',
    timeOfDay: 'Time',
    minimapTitle: 'Minimap',
    districtJump: 'Go to District',
    chooseDistrict: 'Choose district',
    monsoon: 'Monsoon rain',
    fog: 'Fog',
    exposure: 'Exposure',
  },
};

export function t(key: string, locale: Locale = DEFAULT_LOCALE): string {
  return STRINGS[locale][key] ?? STRINGS[DEFAULT_LOCALE][key] ?? key;
}
