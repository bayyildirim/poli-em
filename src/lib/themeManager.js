import { base44 } from '@/api/base44Client';

// Hazır tema setleri — her biri ana vurgu rengi (primary/accent) + arka plan tonu içerir.
// Değerler HSL "H S% L%" formatında (Tailwind token uyumlu).
export const THEME_PRESETS = {
  purple: {
    label: 'Mor Glassmorphism',
    swatch: '#a855f7',
    vars: {
      '--background': '250 45% 8%',
      '--card': '255 40% 16%',
      '--popover': '255 42% 13%',
      '--primary': '270 91% 65%',
      '--secondary': '255 35% 22%',
      '--muted': '255 32% 22%',
      '--accent': '280 60% 30%',
      '--accent-foreground': '280 90% 85%',
      '--border': '265 40% 32%',
      '--input': '255 35% 24%',
      '--ring': '270 91% 65%',
      '--sidebar-background': '252 48% 10%',
      '--sidebar-primary': '270 91% 65%',
      '--sidebar-accent': '280 50% 26%',
      '--sidebar-ring': '270 91% 65%',
    },
    body: {
      color: '#0f0a1f',
      glow1: 'rgba(168, 85, 247, 0.28)',
      glow2: 'rgba(236, 72, 153, 0.18)',
      glow3: 'rgba(99, 102, 241, 0.12)',
      cardBg: 'rgba(40, 28, 72, 0.5)',
      cardBorder: 'rgba(168, 85, 247, 0.22)',
      cardShadow: 'rgba(124, 58, 237, 0.22)',
      sidebarBg: 'rgba(20, 14, 40, 0.72)',
      sidebarBorder: 'rgba(168, 85, 247, 0.18)',
    },
  },
  navy: {
    label: 'Lacivert',
    swatch: '#3b82f6',
    vars: {
      '--background': '222 47% 11%',
      '--card': '220 42% 18%',
      '--popover': '220 44% 15%',
      '--primary': '217 91% 64%',
      '--secondary': '220 38% 24%',
      '--muted': '220 36% 24%',
      '--accent': '217 55% 30%',
      '--accent-foreground': '217 91% 82%',
      '--border': '217 35% 28%',
      '--input': '220 38% 26%',
      '--ring': '217 91% 64%',
      '--sidebar-background': '222 50% 9%',
      '--sidebar-primary': '217 91% 64%',
      '--sidebar-accent': '217 48% 26%',
      '--sidebar-ring': '217 91% 64%',
    },
    body: {
      color: '#0b1430',
      glow1: 'rgba(96, 165, 250, 0.24)',
      glow2: 'rgba(59, 130, 246, 0.16)',
      glow3: 'rgba(37, 99, 235, 0.10)',
      cardBg: 'rgba(28, 42, 84, 0.5)',
      cardBorder: 'rgba(96, 165, 250, 0.18)',
      cardShadow: 'rgba(37, 99, 235, 0.22)',
      sidebarBg: 'rgba(12, 22, 52, 0.72)',
      sidebarBorder: 'rgba(96, 165, 250, 0.16)',
    },
  },
  emerald: {
    label: 'Zümrüt Yeşili',
    swatch: '#10b981',
    vars: {
      '--background': '170 40% 7%',
      '--card': '168 35% 15%',
      '--popover': '168 38% 12%',
      '--primary': '160 84% 45%',
      '--secondary': '168 30% 20%',
      '--muted': '168 28% 20%',
      '--accent': '160 50% 26%',
      '--accent-foreground': '155 80% 82%',
      '--border': '165 35% 28%',
      '--input': '168 30% 22%',
      '--ring': '160 84% 45%',
      '--sidebar-background': '170 44% 8%',
      '--sidebar-primary': '160 84% 45%',
      '--sidebar-accent': '160 45% 22%',
      '--sidebar-ring': '160 84% 45%',
    },
    body: {
      color: '#06160f',
      glow1: 'rgba(16, 185, 129, 0.24)',
      glow2: 'rgba(5, 150, 105, 0.16)',
      glow3: 'rgba(45, 212, 191, 0.10)',
      cardBg: 'rgba(20, 56, 44, 0.5)',
      cardBorder: 'rgba(16, 185, 129, 0.2)',
      cardShadow: 'rgba(5, 150, 105, 0.22)',
      sidebarBg: 'rgba(8, 32, 24, 0.72)',
      sidebarBorder: 'rgba(16, 185, 129, 0.16)',
    },
  },
  rose: {
    label: 'Gül Pembe',
    swatch: '#f43f5e',
    vars: {
      '--background': '340 40% 8%',
      '--card': '340 35% 16%',
      '--popover': '340 38% 13%',
      '--primary': '345 85% 60%',
      '--secondary': '340 32% 22%',
      '--muted': '340 30% 22%',
      '--accent': '345 55% 28%',
      '--accent-foreground': '345 90% 85%',
      '--border': '342 38% 30%',
      '--input': '340 32% 24%',
      '--ring': '345 85% 60%',
      '--sidebar-background': '342 44% 9%',
      '--sidebar-primary': '345 85% 60%',
      '--sidebar-accent': '345 50% 24%',
      '--sidebar-ring': '345 85% 60%',
    },
    body: {
      color: '#1a0710',
      glow1: 'rgba(244, 63, 94, 0.26)',
      glow2: 'rgba(236, 72, 153, 0.16)',
      glow3: 'rgba(251, 113, 133, 0.10)',
      cardBg: 'rgba(64, 24, 40, 0.5)',
      cardBorder: 'rgba(244, 63, 94, 0.2)',
      cardShadow: 'rgba(244, 63, 94, 0.2)',
      sidebarBg: 'rgba(36, 12, 22, 0.72)',
      sidebarBorder: 'rgba(244, 63, 94, 0.16)',
    },
  },
  amber: {
    label: 'Altın / Amber',
    swatch: '#f59e0b',
    vars: {
      '--background': '30 35% 8%',
      '--card': '28 30% 16%',
      '--popover': '28 33% 13%',
      '--primary': '38 92% 55%',
      '--secondary': '28 28% 22%',
      '--muted': '28 26% 22%',
      '--accent': '35 55% 28%',
      '--accent-foreground': '40 90% 82%',
      '--border': '30 33% 30%',
      '--input': '28 28% 24%',
      '--ring': '38 92% 55%',
      '--sidebar-background': '30 40% 9%',
      '--sidebar-primary': '38 92% 55%',
      '--sidebar-accent': '35 50% 24%',
      '--sidebar-ring': '38 92% 55%',
    },
    body: {
      color: '#16100494',
      glow1: 'rgba(245, 158, 11, 0.24)',
      glow2: 'rgba(217, 119, 6, 0.16)',
      glow3: 'rgba(251, 191, 36, 0.10)',
      cardBg: 'rgba(60, 44, 20, 0.5)',
      cardBorder: 'rgba(245, 158, 11, 0.2)',
      cardShadow: 'rgba(217, 119, 6, 0.2)',
      sidebarBg: 'rgba(34, 24, 8, 0.72)',
      sidebarBorder: 'rgba(245, 158, 11, 0.16)',
    },
  },

  // ——— Varsayılan: dashboard tasarım dili ———
  coral: {
    label: 'Mercan Krem (Varsayılan)',
    light: true,
    swatch: '#FF7A59',
    vars: {
      '--background': '18 100% 97%',
      '--foreground': '219 33% 25%',
      '--card': '0 0% 100%',
      '--card-foreground': '219 33% 25%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '219 33% 25%',
      '--primary': '12 100% 67%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '18 100% 95%',
      '--secondary-foreground': '219 33% 25%',
      '--muted': '18 70% 95%',
      '--muted-foreground': '218 16% 50%',
      '--accent': '17 100% 94%',
      '--accent-foreground': '13 69% 48%',
      '--border': '18 43% 91%',
      '--input': '17 60% 88%',
      '--ring': '12 100% 67%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '219 22% 40%',
      '--sidebar-primary': '12 100% 67%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '17 100% 95%',
      '--sidebar-accent-foreground': '13 69% 45%',
      '--sidebar-border': '18 43% 91%',
      '--sidebar-ring': '12 100% 67%',
    },
    body: { color: '#FFF6F2', glow1: 'transparent', glow2: 'transparent', glow3: 'transparent', cardBg: '#ffffff' },
  },

  // ——— Açık (Light) temalar ———
  lightBlue: {
    label: 'Açık Mavi',
    light: true,
    swatch: '#3b82f6',
    vars: {
      '--background': '215 30% 96%',
      '--foreground': '222 33% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '222 33% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '222 33% 20%',
      '--primary': '217 91% 55%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '215 25% 92%',
      '--secondary-foreground': '222 33% 22%',
      '--muted': '215 25% 92%',
      '--muted-foreground': '215 16% 47%',
      '--accent': '217 90% 95%',
      '--accent-foreground': '217 80% 38%',
      '--border': '215 20% 86%',
      '--input': '215 20% 86%',
      '--ring': '217 91% 55%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '222 20% 40%',
      '--sidebar-primary': '217 91% 55%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '217 90% 95%',
      '--sidebar-accent-foreground': '217 80% 38%',
      '--sidebar-border': '215 20% 88%',
      '--sidebar-ring': '217 91% 55%',
    },
    body: { color: '#eef2f7', glow1: 'rgba(59, 130, 246, 0.10)', glow2: 'rgba(99, 102, 241, 0.06)', glow3: 'rgba(37, 99, 235, 0.05)' },
  },
  lightWarm: {
    label: 'Açık Krem',
    light: true,
    swatch: '#f59e0b',
    vars: {
      '--background': '40 40% 96%',
      '--foreground': '30 25% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '30 25% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '30 25% 20%',
      '--primary': '38 92% 50%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '40 35% 91%',
      '--secondary-foreground': '30 25% 22%',
      '--muted': '40 35% 91%',
      '--muted-foreground': '35 16% 47%',
      '--accent': '38 90% 92%',
      '--accent-foreground': '32 80% 36%',
      '--border': '40 25% 85%',
      '--input': '40 25% 85%',
      '--ring': '38 92% 50%',
      '--sidebar-background': '40 50% 99%',
      '--sidebar-foreground': '30 20% 40%',
      '--sidebar-primary': '38 92% 50%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '38 90% 92%',
      '--sidebar-accent-foreground': '32 80% 36%',
      '--sidebar-border': '40 25% 87%',
      '--sidebar-ring': '38 92% 50%',
    },
    body: { color: '#f7f3ea', glow1: 'rgba(245, 158, 11, 0.10)', glow2: 'rgba(217, 119, 6, 0.06)', glow3: 'rgba(251, 191, 36, 0.05)' },
  },
  lightMint: {
    label: 'Açık Yeşil',
    light: true,
    swatch: '#10b981',
    vars: {
      '--background': '160 30% 96%',
      '--foreground': '170 30% 18%',
      '--card': '0 0% 100%',
      '--card-foreground': '170 30% 18%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '170 30% 18%',
      '--primary': '160 84% 39%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '160 25% 91%',
      '--secondary-foreground': '170 30% 22%',
      '--muted': '160 25% 91%',
      '--muted-foreground': '165 14% 45%',
      '--accent': '160 60% 92%',
      '--accent-foreground': '160 80% 28%',
      '--border': '160 20% 84%',
      '--input': '160 20% 84%',
      '--ring': '160 84% 39%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '170 18% 38%',
      '--sidebar-primary': '160 84% 39%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '160 60% 92%',
      '--sidebar-accent-foreground': '160 80% 28%',
      '--sidebar-border': '160 20% 87%',
      '--sidebar-ring': '160 84% 39%',
    },
    body: { color: '#eef6f2', glow1: 'rgba(16, 185, 129, 0.10)', glow2: 'rgba(5, 150, 105, 0.06)', glow3: 'rgba(45, 212, 191, 0.05)' },
  },
  lightRose: {
    label: 'Açık Pembe',
    light: true,
    swatch: '#f43f5e',
    vars: {
      '--background': '345 40% 97%',
      '--foreground': '340 30% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '340 30% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '340 30% 20%',
      '--primary': '345 82% 55%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '345 30% 93%',
      '--secondary-foreground': '340 30% 22%',
      '--muted': '345 30% 93%',
      '--muted-foreground': '340 14% 47%',
      '--accent': '345 75% 95%',
      '--accent-foreground': '345 75% 38%',
      '--border': '345 24% 88%',
      '--input': '345 24% 88%',
      '--ring': '345 82% 55%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '340 18% 40%',
      '--sidebar-primary': '345 82% 55%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '345 75% 95%',
      '--sidebar-accent-foreground': '345 75% 38%',
      '--sidebar-border': '345 24% 90%',
      '--sidebar-ring': '345 82% 55%',
    },
    body: { color: '#fbeef2', glow1: 'rgba(244, 63, 94, 0.10)', glow2: 'rgba(236, 72, 153, 0.06)', glow3: 'rgba(251, 113, 133, 0.05)' },
  },
  lightLavender: {
    label: 'Açık Mor',
    light: true,
    swatch: '#a855f7',
    vars: {
      '--background': '270 40% 97%',
      '--foreground': '270 30% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '270 30% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '270 30% 20%',
      '--primary': '270 80% 58%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '270 30% 94%',
      '--secondary-foreground': '270 30% 22%',
      '--muted': '270 30% 94%',
      '--muted-foreground': '270 14% 47%',
      '--accent': '270 70% 95%',
      '--accent-foreground': '270 75% 40%',
      '--border': '270 24% 88%',
      '--input': '270 24% 88%',
      '--ring': '270 80% 58%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '270 18% 40%',
      '--sidebar-primary': '270 80% 58%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '270 70% 95%',
      '--sidebar-accent-foreground': '270 75% 40%',
      '--sidebar-border': '270 24% 90%',
      '--sidebar-ring': '270 80% 58%',
    },
    body: { color: '#f4eefb', glow1: 'rgba(168, 85, 247, 0.10)', glow2: 'rgba(139, 92, 246, 0.06)', glow3: 'rgba(192, 132, 252, 0.05)' },
  },
  lightSlate: {
    label: 'Açık Gri',
    light: true,
    swatch: '#64748b',
    vars: {
      '--background': '215 20% 96%',
      '--foreground': '222 33% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '222 33% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '222 33% 20%',
      '--primary': '215 25% 35%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '215 20% 92%',
      '--secondary-foreground': '222 33% 22%',
      '--muted': '215 20% 92%',
      '--muted-foreground': '215 16% 47%',
      '--accent': '215 30% 93%',
      '--accent-foreground': '215 30% 30%',
      '--border': '215 18% 86%',
      '--input': '215 18% 86%',
      '--ring': '215 25% 35%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '222 20% 40%',
      '--sidebar-primary': '215 25% 35%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '215 30% 93%',
      '--sidebar-accent-foreground': '215 30% 30%',
      '--sidebar-border': '215 18% 88%',
      '--sidebar-ring': '215 25% 35%',
    },
    body: { color: '#eef1f5', glow1: 'rgba(100, 116, 139, 0.10)', glow2: 'rgba(71, 85, 105, 0.06)', glow3: 'rgba(148, 163, 184, 0.05)' },
  },
  lightSky: {
    label: 'Açık Gök Mavisi',
    light: true,
    swatch: '#0ea5e9',
    vars: {
      '--background': '200 50% 97%',
      '--foreground': '205 35% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '205 35% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '205 35% 20%',
      '--primary': '199 89% 48%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '200 40% 93%',
      '--secondary-foreground': '205 35% 22%',
      '--muted': '200 40% 93%',
      '--muted-foreground': '200 16% 47%',
      '--accent': '199 80% 94%',
      '--accent-foreground': '199 85% 35%',
      '--border': '200 28% 87%',
      '--input': '200 28% 87%',
      '--ring': '199 89% 48%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '205 18% 40%',
      '--sidebar-primary': '199 89% 48%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '199 80% 94%',
      '--sidebar-accent-foreground': '199 85% 35%',
      '--sidebar-border': '200 28% 89%',
      '--sidebar-ring': '199 89% 48%',
    },
    body: { color: '#e9f4fb', glow1: 'rgba(14, 165, 233, 0.10)', glow2: 'rgba(2, 132, 199, 0.06)', glow3: 'rgba(56, 189, 248, 0.05)' },
  },
  lightOrange: {
    label: 'Açık Turuncu',
    light: true,
    swatch: '#f97316',
    vars: {
      '--background': '25 50% 97%',
      '--foreground': '20 30% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '20 30% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '20 30% 20%',
      '--primary': '24 95% 53%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '25 40% 93%',
      '--secondary-foreground': '20 30% 22%',
      '--muted': '25 40% 93%',
      '--muted-foreground': '22 16% 47%',
      '--accent': '24 90% 94%',
      '--accent-foreground': '20 85% 38%',
      '--border': '25 28% 87%',
      '--input': '25 28% 87%',
      '--ring': '24 95% 53%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '20 18% 40%',
      '--sidebar-primary': '24 95% 53%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '24 90% 94%',
      '--sidebar-accent-foreground': '20 85% 38%',
      '--sidebar-border': '25 28% 89%',
      '--sidebar-ring': '24 95% 53%',
    },
    body: { color: '#fbf0e8', glow1: 'rgba(249, 115, 22, 0.10)', glow2: 'rgba(234, 88, 12, 0.06)', glow3: 'rgba(251, 146, 60, 0.05)' },
  },
  lightTeal: {
    label: 'Açık Turkuaz',
    light: true,
    swatch: '#14b8a6',
    vars: {
      '--background': '180 40% 96%',
      '--foreground': '185 30% 18%',
      '--card': '0 0% 100%',
      '--card-foreground': '185 30% 18%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '185 30% 18%',
      '--primary': '174 80% 38%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '180 30% 91%',
      '--secondary-foreground': '185 30% 22%',
      '--muted': '180 30% 91%',
      '--muted-foreground': '182 14% 45%',
      '--accent': '174 60% 92%',
      '--accent-foreground': '174 80% 28%',
      '--border': '180 22% 85%',
      '--input': '180 22% 85%',
      '--ring': '174 80% 38%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '185 18% 38%',
      '--sidebar-primary': '174 80% 38%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '174 60% 92%',
      '--sidebar-accent-foreground': '174 80% 28%',
      '--sidebar-border': '180 22% 87%',
      '--sidebar-ring': '174 80% 38%',
    },
    body: { color: '#e9f5f3', glow1: 'rgba(20, 184, 166, 0.10)', glow2: 'rgba(13, 148, 136, 0.06)', glow3: 'rgba(45, 212, 191, 0.05)' },
  },
  lightIndigo: {
    label: 'Açık İndigo',
    light: true,
    swatch: '#6366f1',
    vars: {
      '--background': '235 45% 97%',
      '--foreground': '235 30% 20%',
      '--card': '0 0% 100%',
      '--card-foreground': '235 30% 20%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '235 30% 20%',
      '--primary': '239 84% 60%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '235 35% 93%',
      '--secondary-foreground': '235 30% 22%',
      '--muted': '235 35% 93%',
      '--muted-foreground': '235 14% 47%',
      '--accent': '239 75% 95%',
      '--accent-foreground': '239 75% 42%',
      '--border': '235 26% 88%',
      '--input': '235 26% 88%',
      '--ring': '239 84% 60%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '235 18% 40%',
      '--sidebar-primary': '239 84% 60%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '239 75% 95%',
      '--sidebar-accent-foreground': '239 75% 42%',
      '--sidebar-border': '235 26% 90%',
      '--sidebar-ring': '239 84% 60%',
    },
    body: { color: '#eeeffb', glow1: 'rgba(99, 102, 241, 0.10)', glow2: 'rgba(79, 70, 229, 0.06)', glow3: 'rgba(129, 140, 248, 0.05)' },
  },
  lightSand: {
    label: 'Açık Bej',
    light: true,
    swatch: '#a8a29e',
    vars: {
      '--background': '40 25% 95%',
      '--foreground': '30 15% 22%',
      '--card': '0 0% 100%',
      '--card-foreground': '30 15% 22%',
      '--popover': '0 0% 100%',
      '--popover-foreground': '30 15% 22%',
      '--primary': '28 25% 42%',
      '--primary-foreground': '0 0% 100%',
      '--secondary': '40 20% 91%',
      '--secondary-foreground': '30 15% 24%',
      '--muted': '40 20% 91%',
      '--muted-foreground': '35 12% 47%',
      '--accent': '40 30% 92%',
      '--accent-foreground': '30 25% 32%',
      '--border': '40 18% 85%',
      '--input': '40 18% 85%',
      '--ring': '28 25% 42%',
      '--sidebar-background': '0 0% 100%',
      '--sidebar-foreground': '30 14% 40%',
      '--sidebar-primary': '28 25% 42%',
      '--sidebar-primary-foreground': '0 0% 100%',
      '--sidebar-accent': '40 30% 92%',
      '--sidebar-accent-foreground': '30 25% 32%',
      '--sidebar-border': '40 18% 88%',
      '--sidebar-ring': '28 25% 42%',
    },
    body: { color: '#f3efe8', glow1: 'rgba(168, 162, 158, 0.10)', glow2: 'rgba(120, 113, 108, 0.06)', glow3: 'rgba(214, 211, 209, 0.05)' },
  },
};

const THEME_KEY = 'app_theme_preset_v2';
const DEFAULT_THEME = 'coral';
let styleEl = null;

// Seçilen temayı DOM'a (CSS değişkenleri + body/cam stilleri) anlık uygular.
export function applyTheme(presetKey) {
  const preset = THEME_PRESETS[presetKey] || THEME_PRESETS[DEFAULT_THEME];
  const root = document.documentElement;
  const b = preset.body;
  root.classList.toggle('theme-coral', preset === THEME_PRESETS.coral);

  Object.entries(preset.vars).forEach(([k, v]) => root.style.setProperty(k, v));

  // Tema vurgu çubukları (kart üst şeritleri, tablo başlıkları) primary renge göre değişsin
  const primary = preset.vars['--primary'];
  if (primary) {
    root.style.setProperty('--theme-gradient', `linear-gradient(90deg, hsl(${primary}), hsl(${primary} / 0.6))`);
  }

  let css;
  if (preset.light) {
    // Açık tema: dark sınıfını kaldır, cam efektsiz açık arka plan + beyaz kartlar
    root.classList.remove('dark');
    css = `
      body {
        background-color: ${b.color} !important;
        background-image:
          radial-gradient(1200px 600px at 80% -10%, ${b.glow1}, transparent 60%),
          radial-gradient(900px 500px at 5% 110%, ${b.glow2}, transparent 55%),
          radial-gradient(800px 500px at 50% 50%, ${b.glow3}, transparent 60%) !important;
        background-attachment: fixed !important;
      }
      /* Kart yüzeyi saf beyaz değil — temanın primary rengiyle hafif tonlanır ki
         arka planla uyumlu, hafif renkli dursun. */
      :root:not(.dark) .bg-card {
        background-color: ${b.cardBg || `color-mix(in srgb, hsl(${primary}) 7%, #ffffff)`} !important;
      }
      /* Açık temada koyu-tema için yazılmış soluk gri yazıları okunur koyu tonlara çevir.
         Sidebar koyu kaldığı için onun içindeki yazılara dokunma. */
      :root:not(.dark) :not(.bg-sidebar):not([class*="sidebar"]) > .text-white,
      :root:not(.dark) .text-slate-100,
      :root:not(.dark) .text-slate-200,
      :root:not(.dark) .text-slate-300 {
        color: #1e293b !important;
      }
      :root:not(.dark) .text-slate-400,
      :root:not(.dark) .text-slate-500 {
        color: #64748b !important;
      }
      /* Açık zeminde beyaz üstü açık çizgiler görünmez — koyulaştır */
      :root:not(.dark) .border-white\\/10,
      :root:not(.dark) .border-white\\/5 {
        border-color: rgba(15, 23, 42, 0.10) !important;
      }
      :root:not(.dark) .bg-white\\/5 {
        background-color: rgba(15, 23, 42, 0.04) !important;
      }
      :root:not(.dark) .bg-sidebar {
        border-right: 1px solid hsl(var(--sidebar-border)) !important;
      }
    `;
  } else {
    // Koyu cam tema
    root.classList.add('dark');
    css = `
      .dark body {
        background-color: ${b.color} !important;
        background-image:
          radial-gradient(1200px 600px at 80% -10%, ${b.glow1}, transparent 60%),
          radial-gradient(900px 500px at 5% 110%, ${b.glow2}, transparent 55%),
          radial-gradient(800px 500px at 50% 50%, ${b.glow3}, transparent 60%) !important;
        background-size: cover, cover, cover !important;
        background-position: center, center, center !important;
        background-attachment: fixed !important;
      }
      .dark .bg-card {
        background-color: ${b.cardBg} !important;
        border: 1px solid ${b.cardBorder} !important;
        box-shadow: 0 8px 32px ${b.cardShadow} !important;
      }
      .dark .bg-sidebar {
        background-color: ${b.sidebarBg} !important;
        border-right: 1px solid ${b.sidebarBorder} !important;
      }
    `;
  }
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-theme';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
}

// Açılışta kayıtlı temayı yükle (önce localStorage, sonra DB).
export async function loadSavedTheme() {
  const local = localStorage.getItem(THEME_KEY);
  applyTheme(local && THEME_PRESETS[local] ? local : DEFAULT_THEME);
  try {
    const rows = await base44.entities.AppSettings.filter({ key: THEME_KEY });
    const saved = rows?.[0]?.value;
    if (saved && THEME_PRESETS[saved]) {
      localStorage.setItem(THEME_KEY, saved);
      applyTheme(saved);
      return saved;
    }
  } catch (_) {}
  return local && THEME_PRESETS[local] ? local : DEFAULT_THEME;
}

// Temayı hem DB'ye hem localStorage'a kaydet ve anında uygula.
export async function saveTheme(presetKey) {
  applyTheme(presetKey);
  localStorage.setItem(THEME_KEY, presetKey);
  try {
    const rows = await base44.entities.AppSettings.filter({ key: THEME_KEY });
    if (rows?.[0]) {
      await base44.entities.AppSettings.update(rows[0].id, { value: presetKey });
    } else {
      await base44.entities.AppSettings.create({ key: THEME_KEY, value: presetKey });
    }
  } catch (_) {}
}

export function getCurrentTheme() {
  return localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
}