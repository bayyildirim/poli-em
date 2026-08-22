// Şube isimlerine deterministik (her seferinde aynı) renk atar.
// Aynı şube her zaman aynı rengi alır — görsel tarama kolaylığı için.
// Tailwind literal class'ları kullanılır (build purge etmesin diye).

const BRANCH_PALETTE = [
  { text: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-100 dark:bg-blue-500/15' },
  { text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-100 dark:bg-emerald-500/15' },
  { text: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-100 dark:bg-purple-500/15' },
  { text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-100 dark:bg-amber-500/15' },
  { text: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-100 dark:bg-rose-500/15' },
  { text: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-100 dark:bg-cyan-500/15' },
  { text: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-100 dark:bg-orange-500/15' },
  { text: 'text-teal-600 dark:text-teal-400', bg: 'bg-teal-100 dark:bg-teal-500/15' },
  { text: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-100 dark:bg-indigo-500/15' },
  { text: 'text-pink-600 dark:text-pink-400', bg: 'bg-pink-100 dark:bg-pink-500/15' },
  { text: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-100 dark:bg-violet-500/15' },
  { text: 'text-lime-600 dark:text-lime-400', bg: 'bg-lime-100 dark:bg-lime-500/15' },
];

// Bilinen şubeler için sabit renk eşlemesi (tutarsız hash'i önlemek için)
const KNOWN_BRANCH_COLORS = {
  'MERKEZ': { text: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-100 dark:bg-violet-500/15' },
  'HEYKEL ŞUBE': { text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-100 dark:bg-emerald-500/15' },
  'KAĞAN ŞUBE': { text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-100 dark:bg-amber-500/15' },
  'TSY EĞİTİM': { text: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-100 dark:bg-cyan-500/15' },
};

const hashString = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h) + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
};

export function getBranchColor(branchName) {
  const key = String(branchName || '').trim().toLocaleUpperCase('tr-TR');
  if (!key) return { text: 'text-muted-foreground', bg: '' };
  if (KNOWN_BRANCH_COLORS[key]) return KNOWN_BRANCH_COLORS[key];
  return BRANCH_PALETTE[hashString(key) % BRANCH_PALETTE.length];
}