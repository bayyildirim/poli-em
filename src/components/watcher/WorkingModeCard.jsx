import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Cpu, Hand, Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';

const MODES = [
  {
    value: 'automatic',
    label: 'Otomatik + El ile (Hibrit)',
    desc: 'Hem Watcher klasörleri tarayıp poliçe çeker hem de personeller el ile yükleyebilir.',
    icon: Cpu,
  },
  {
    value: 'manual',
    label: 'Sadece El ile Yükleme',
    desc: 'Watcher otomatik gönderimleri reddedilir. Poliçeler yalnızca personellerce el ile yüklenir.',
    icon: Hand,
  },
];

export default function WorkingModeCard() {
  const [mode, setMode] = useState('automatic');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    base44.entities.AppSettings.filter({ key: 'working_mode' })
      .then(s => { if (mounted) setMode(s?.[0]?.value || 'automatic'); })
      .catch(() => {})
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const handleSelect = async (value) => {
    if (value === mode || saving) return;
    setSaving(true);
    try {
      const existing = await base44.entities.AppSettings.filter({ key: 'working_mode' });
      if (existing?.[0]) {
        await base44.entities.AppSettings.update(existing[0].id, { value });
      } else {
        await base44.entities.AppSettings.create({ key: 'working_mode', value });
      }
      setMode(value);
      toast.success('Çalışma modu güncellendi');
    } catch (e) {
      toast.error('Mod güncellenemedi: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Sistem Çalışma Modu</CardTitle>
        <p className="text-xs text-muted-foreground mt-1">
          Poliçelerin sisteme nasıl ekleneceğini buradan seçebilirsiniz.
        </p>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor...
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {MODES.map(m => {
              const Icon = m.icon;
              const active = mode === m.value;
              return (
                <button
                  key={m.value}
                  onClick={() => handleSelect(m.value)}
                  disabled={saving}
                  className={`text-left p-4 border rounded-xl transition-all disabled:opacity-60 ${
                    active
                      ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                      : 'border-border hover:border-primary/40 hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <Icon className={`w-5 h-5 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                    {active && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                        <Check className="w-3.5 h-3.5" /> Aktif
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-sm">{m.label}</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{m.desc}</p>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}