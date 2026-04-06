import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Shield, FileText, AlertTriangle, X, Lightbulb, RefreshCw, Wand2, Percent } from 'lucide-react';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';

const skipFields = new Set(['_auto_assigned_document_type', 'police_zeyil_adi', '_suggestions', 'zeyil_no', 'para_birimi', 'kur', 'tanzim_tarihi']);

// Duplicate field groups — only the first found key is shown
const duplicateGroups = [
  ['adi_soyadi', 'sigortali_adi', 'ad_soyad'],
  ['plaka', 'arac_plaka'],
  ['brüt_prim', 'prim', 'prim_tutarı'],
  ['police_no', 'policeno', 'poli̇çe_no'],
  ['baslangic_tarihi', 'başlangıç_tarihi', 'baslangıç_tarihi', 'başlangic_tarihi'],
  ['bitis_tarihi', 'bitiş_tarihi'],
  ['muafiyet', 'muafi̇yet', 'muafiyetler'],
  ['ozel_sartlar', 'özel_şartlar', 'özel_sartlar'],
  ['teminatlar', 'teminat', 'teminat_bilgileri'],
  ['indirimler'],
];

const knownLabels = {
  police_no: 'Poliçe No',
  adi_soyadi: 'Sigortalı',
  sigortali_adi: 'Sigortalı Adı',
  ad_soyad: 'Ad Soyad',
  baslangic_tarihi: 'Başlangıç Tarihi',
  bitis_tarihi: 'Bitiş Tarihi',
  'bitiş_tarihi': 'Bitiş Tarihi',
  tanzim_tarihi: 'Tanzim Tarihi',
  plaka: 'Plaka',
  arac_plaka: 'Araç Plaka',
  'brüt_prim': 'Brüt Prim',
  prim: 'Prim',
  'prim_tutarı': 'Prim Tutarı',
  para_birimi: 'Para Birimi',
  kur: 'Kur',
  description: 'Açıklama',
  muafiyet: 'Muafiyet',
  'muafi̇yet': 'Muafiyet',
  muafiyetler: 'Muafiyetler',
  ozel_sartlar: 'Özel Şartlar',
  'özel_şartlar': 'Özel Şartlar',
  'özel_sartlar': 'Özel Şartlar',
  teminatlar: 'Teminatlar',
  teminat: 'Teminat',
  teminat_bilgileri: 'Teminat Bilgileri',
  indirimler: 'İndirimler / Süprimler',
  zeyil_no: 'Zeyil No',
  zeyil_konusu: 'Zeyil Konusu',
  policeno: 'Poliçe No',
  'poli̇çe_no': 'Poliçe No',
};

const highlightFields = new Set(['muafiyet', 'muafi̇yet', 'muafiyetler', 'ozel_sartlar', 'özel_şartlar', 'özel_sartlar', 'teminatlar', 'teminat', 'teminat_bilgileri', 'indirimler']);

const specialGroups = [
  { id: 'muafiyet', label: 'Muafiyet', icon: AlertTriangle, keys: new Set(['muafiyet', 'muafi̇yet', 'muafiyetler']), color: 'amber' },
  { id: 'ozel_sartlar', label: 'Özel Şartlar', icon: FileText, keys: new Set(['ozel_sartlar', 'özel_şartlar', 'özel_sartlar']), color: 'blue' },
  { id: 'teminatlar', label: 'Teminatlar', icon: Shield, keys: new Set(['teminatlar', 'teminat', 'teminat_bilgileri']), color: 'emerald' },
  { id: 'indirimler', label: 'İndirimler / Süprimler', icon: Percent, keys: new Set(['indirimler']), color: 'blue' },
];

export default function EmailDetailModal({ log, open, onClose }) {
  const [policyRecord, setPolicyRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(null); // which group is being extracted
  const [suggestions, setSuggestions] = useState(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [runningAll, setRunningAll] = useState(false);

  useEffect(() => {
    if (!open || !log?.policy_record_id) {
      setPolicyRecord(null);
      setSuggestions(null);
      return;
    }
    setLoading(true);
    base44.entities.PolicyRecord.filter({ id: log.policy_record_id }, null, 1)
      .then(records => {
        const rec = records[0] || null;
        setPolicyRecord(rec);
        // Load cached suggestions or auto-fetch
        if (rec?.extracted_data?._suggestions) {
          setSuggestions(rec.extracted_data._suggestions);
        } else if (rec) {
          // Auto-fetch suggestions
          setLoadingSuggestions(true);
          fetchSuggestionsForRecord(rec).finally(() => setLoadingSuggestions(false));
        }
      })
      .catch(() => setPolicyRecord(null))
      .finally(() => setLoading(false));
  }, [open, log?.policy_record_id]);

  const ed = policyRecord?.extracted_data || {};

  const fetchSuggestionsForRecord = async (rec) => {
    const recEd = rec?.extracted_data || {};
    try {
      const res = await base44.integrations.Core.InvokeLLM({
        prompt: `Sen bir sigorta uzmanısın. Aşağıdaki sigorta poliçesi verilerini analiz et ve sigortalı/acente için dikkat edilmesi gereken önemli konuları, riskleri ve önerileri Türkçe olarak listele.

Her öneri için:
- Başlık (kısa, kalın)
- Açıklama (neden önemli, ne yapılmalı)
- Öncelik seviyesi: yüksek / orta / düşük

Özellikle şunlara dikkat et:
- Teminat kapsamında eksiklikler veya kısıtlamalar (teminat limitleri, tutarlar, yüzdeler)
- Muafiyet koşullarının riskleri (muafiyet tutarları, oranları)
- Özel şartlardaki dikkat edilecek hükümler
- Genel iyileştirme önerileri

ÖNEMLİ KURALLAR:
- Prim ve fiyat değerlendirmesi YAPMA. Prim tutarı hakkında yorum veya öneri üretme.
- Önerilerinde mümkün olduğunca RAKAMSAL VERİ kullan. Poliçedeki tutarları, limitleri, muafiyet yüzdelerini, teminat bedellerini doğrudan belirt. Örneğin "Manevi tazminat limiti 125.000 TL, bu sektör ortalamasının altında kalabilir" gibi somut ifadeler kullan.

Poliçe Verileri:
${JSON.stringify(recEd, null, 2)}

JSON formatında döndür.`,
        response_json_schema: {
          type: 'object',
          properties: {
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  priority: { type: 'string', enum: ['yüksek', 'orta', 'düşük'] }
                }
              }
            }
          }
        }
      });
      const newSuggestions = res?.suggestions || [];
      // Save to DB FIRST so it persists even if modal closes
      if (rec?.id && newSuggestions.length > 0) {
        const updatedData = { ...rec.extracted_data, _suggestions: newSuggestions };
        await base44.entities.PolicyRecord.update(rec.id, { extracted_data: updatedData });
        setPolicyRecord(prev => prev ? { ...prev, extracted_data: updatedData } : prev);
      }
      setSuggestions(newSuggestions);
    } catch (err) {
      console.error('Suggestion error:', err);
      setSuggestions([]);
    }
  };

  const fetchSuggestions = async () => {
    setLoadingSuggestions(true);
    await fetchSuggestionsForRecord(policyRecord);
    setLoadingSuggestions(false);
  };

  const handleRunAll = async () => {
    if (!policyRecord?.file_url) return;
    setRunningAll(true);
    setLoadingSuggestions(true);

    // Run all 3 special field extractions + suggestions in parallel
    const extractField = async (fieldType) => {
      try {
        const res = await base44.functions.invoke('extractSpecialField', {
          policy_record_id: policyRecord.id,
          field_type: fieldType,
        });
        if (res.data?.found && res.data?.data) {
          const fieldKey = fieldType === 'ozel_sartlar' ? 'özel_şartlar' : fieldType;
          setPolicyRecord(prev => ({
            ...prev,
            extracted_data: { ...(prev.extracted_data || {}), [fieldKey]: res.data.data }
          }));
        }
      } catch (err) {
        console.error(`Extract ${fieldType} error:`, err);
      }
    };

    await Promise.all([
      extractField('teminatlar'),
      extractField('muafiyet'),
      extractField('ozel_sartlar'),
      extractField('indirimler'),
      fetchSuggestionsForRecord(policyRecord),
    ]);

    setLoadingSuggestions(false);
    setRunningAll(false);
  };
  const entries = (() => {
    const shown = new Set();
    return Object.entries(ed).filter(([key, val]) => {
      if (skipFields.has(key)) return false;
      if (val === null || val === undefined || val === 'null' || val === 'undefined' || val === '') return false;
      // Check if another key from the same duplicate group was already shown
      const group = duplicateGroups.find(g => g.includes(key));
      if (group) {
        if (group.some(k => shown.has(k))) return false;
      }
      shown.add(key);
      return true;
    });
  })();

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl max-h-[95vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            {log?.company_name || '-'} — {log?.policy_type_name || '-'}
          </DialogTitle>
          <div className="flex items-center justify-between mt-1">
            <p className="text-xs text-muted-foreground">
              {log?.sigortali || '-'} • {log?.branch_name || '-'}
            </p>
            {policyRecord?.file_url && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10 h-7"
                disabled={runningAll}
                onClick={handleRunAll}
              >
                {runningAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {runningAll ? 'Analiz ediliyor...' : 'Tümünü Analiz Et'}
              </Button>
            )}
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </div>
        ) : !policyRecord ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            {log?.policy_record_id ? 'Poliçe kaydı bulunamadı' : 'Bu kayıtta poliçe referansı yok'}
          </div>
        ) : (
          <div className="space-y-3 mt-2">
            {/* Regular fields first — panel style matching special groups */}
            <div className="border-2 border-slate-300 bg-slate-50 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <FileText className="w-4 h-4 text-slate-700" />
                <span className="text-sm font-bold text-slate-800">Poliçe Bilgileri</span>
                <Badge variant="secondary" className="text-[10px] ml-auto">
                  {entries.filter(([key]) => !highlightFields.has(key)).length} alan
                </Badge>
              </div>
              {entries.filter(([key]) => !highlightFields.has(key)).length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-current/10">
                  <table className="w-full text-xs">
                    <tbody>
                      {entries
                        .filter(([key]) => !highlightFields.has(key))
                        .sort((a, b) => {
                          const priority = ['adi_soyadi', 'sigortali_adi', 'ad_soyad', 'baslangic_tarihi', 'başlangıç_tarihi', 'bitis_tarihi', 'bitiş_tarihi'];
                          const aIdx = priority.indexOf(a[0]);
                          const bIdx = priority.indexOf(b[0]);
                          if (aIdx !== -1 && bIdx === -1) return -1;
                          if (aIdx === -1 && bIdx !== -1) return 1;
                          return 0;
                        })
                        .map(([key, val], idx) => {
                          const label = knownLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                          const displayVal = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
                          return (
                            <tr key={key} className={idx % 2 === 0 ? 'bg-white/50' : 'bg-black/[0.02]'}>
                              <td className="px-3 py-1.5 text-slate-600 font-medium break-words whitespace-nowrap w-0">{label}</td>
                              <td className="px-3 py-1.5 font-medium text-slate-900 break-words">{displayVal.length > 300 ? displayVal.slice(0, 300) + '...' : displayVal}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">Çıkarılmış veri yok</p>
              )}
            </div>

            {/* Special groups in order: Teminatlar, Muafiyet, Özel Şartlar */}
            {[specialGroups.find(g => g.id === 'indirimler'), specialGroups.find(g => g.id === 'teminatlar'), specialGroups.find(g => g.id === 'muafiyet'), specialGroups.find(g => g.id === 'ozel_sartlar')].filter(Boolean).map(group => {
              const groupEntries = entries.filter(([key]) => group.keys.has(key));
              const Icon = group.icon;
              const isExtracting = extracting === group.id;

              if (groupEntries.length === 0) {
                return (
                  <div key={group.id} className="border-2 border-red-200 bg-red-50 rounded-lg p-4">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-red-500" />
                      <span className="text-sm font-bold text-red-700">{group.label}</span>
                      <span className="text-[10px] opacity-70">(yok)</span>
                    </div>
                    <p className="text-sm text-red-600 mt-2 italic">Bu poliçede {group.label.toLowerCase()} verisi bulunamadı.</p>
                    {policyRecord?.file_url && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-3 gap-1.5 text-xs border-red-300 text-red-700 hover:bg-red-100"
                        disabled={isExtracting}
                        onClick={async () => {
                          setExtracting(group.id);
                          try {
                            const res = await base44.functions.invoke('extractSpecialField', {
                              policy_record_id: policyRecord.id,
                              field_type: group.id,
                            });
                            if (res.data?.found && res.data?.data) {
                              const fieldKey = group.id === 'ozel_sartlar' ? 'özel_şartlar' : group.id;
                              setPolicyRecord(prev => ({
                                ...prev,
                                extracted_data: { ...(prev.extracted_data || {}), [fieldKey]: res.data.data }
                              }));
                            }
                          } catch (err) {
                            console.error('Extract error:', err);
                          } finally {
                            setExtracting(null);
                          }
                        }}
                      >
                        {isExtracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                        {isExtracting ? 'PDF analiz ediliyor...' : 'PDF\'den Çek'}
                      </Button>
                    )}
                  </div>
                );
              }
              const colorMap = {
                muafiyet: { border: 'border-amber-300', bg: 'bg-amber-50', title: 'text-amber-800', icon: 'text-amber-700' },
                ozel_sartlar: { border: 'border-blue-300', bg: 'bg-blue-50', title: 'text-blue-800', icon: 'text-blue-700' },
                teminatlar: { border: 'border-emerald-300', bg: 'bg-emerald-50', title: 'text-emerald-800', icon: 'text-emerald-700' },
              };
              const colors = colorMap[group.id] || colorMap.muafiyet;

              return (
                <div key={group.id} className={`border-2 ${colors.border} ${colors.bg} rounded-lg p-4 space-y-3`}>
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className={`w-4 h-4 ${colors.icon}`} />
                    <span className={`text-sm font-bold ${colors.title}`}>{group.label}</span>
                    <Badge variant="secondary" className="text-[10px] ml-auto">{groupEntries.length} alan</Badge>
                  </div>
                  {groupEntries.map(([key, val]) => (
                    <div key={key}>
                      {formatSpecialContent(val, group.color)}
                    </div>
                  ))}
                </div>
              );
            })}

            {/* Suggestions panel — last */}
            <div className="border-2 border-purple-300 bg-purple-50 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <Lightbulb className="w-4 h-4 text-purple-700" />
                <span className="text-sm font-bold text-purple-800">Öneriler ve Dikkat Edilecek Konular</span>
                {suggestions && suggestions.length > 0 && !loadingSuggestions && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto gap-1 text-[11px] text-purple-600 hover:text-purple-800 hover:bg-purple-100 h-6 px-2"
                    onClick={fetchSuggestions}
                  >
                    <RefreshCw className="w-3 h-3" />
                    Yeniden Öner
                  </Button>
                )}
              </div>
              {loadingSuggestions ? (
                <div className="flex items-center gap-2 py-4 justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
                  <span className="text-sm text-purple-600">Poliçe analiz ediliyor...</span>
                </div>
              ) : suggestions && suggestions.length > 0 ? (
                <ul className="space-y-2.5">
                  {suggestions.map((s, i) => {
                    const priorityStyle = {
                      'yüksek': 'bg-red-100 text-red-700 border-red-200',
                      'orta': 'bg-amber-100 text-amber-700 border-amber-200',
                      'düşük': 'bg-green-100 text-green-700 border-green-200',
                    }[s.priority] || 'bg-gray-100 text-gray-700 border-gray-200';
                    return (
                      <li key={i} className="bg-white/70 rounded-md p-3 border border-purple-200">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-sm text-purple-900">{s.title}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${priorityStyle}`}>
                            {s.priority}
                          </span>
                        </div>
                        <p className="text-xs text-purple-800 leading-relaxed">{s.description}</p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-purple-600 italic py-2">Öneri üretilemedi veya veri yetersiz.</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}