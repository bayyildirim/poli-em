import { useState } from 'react';
import { THEME_PRESETS, saveTheme, getCurrentTheme } from '@/lib/themeManager';
import { Check, Palette } from 'lucide-react';
import { toast } from 'sonner';

export default function ThemeSettings() {
  const [current, setCurrent] = useState(getCurrentTheme());

  const handleSelect = async (key) => {
    setCurrent(key);
    await saveTheme(key);
    toast.success(`${THEME_PRESETS[key].label} teması uygulandı`);
  };

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
          <Palette className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Tema Ayarları</h1>
          <p className="text-sm text-muted-foreground">Uygulamanın renk tonunu seç — anında uygulanır ve kaydedilir.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-8">
        {Object.entries(THEME_PRESETS).map(([key, preset]) => {
          const isActive = current === key;
          return (
            <button
              key={key}
              onClick={() => handleSelect(key)}
              className={`relative text-left rounded-2xl p-5 bg-card transition-all hover:scale-[1.02] ${
                isActive ? 'ring-2 ring-primary' : 'ring-1 ring-white/10'
              }`}
            >
              {isActive && (
                <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-primary flex items-center justify-center">
                  <Check className="w-4 h-4 text-primary-foreground" />
                </div>
              )}
              <div
                className="w-full h-20 rounded-xl mb-4 flex items-center justify-center"
                style={{
                  background: `linear-gradient(135deg, ${preset.swatch}, ${preset.body.color})`,
                }}
              >
                <span
                  className="w-10 h-10 rounded-full border-2 border-white/30"
                  style={{ backgroundColor: preset.swatch }}
                />
              </div>
              <p className="font-semibold text-foreground">{preset.label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{preset.swatch}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}