import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Shield, FileText, AlertTriangle, X, Lightbulb, RefreshCw } from 'lucide-react';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';

const skipFields = new Set(['_auto_assigned_document_type', 'police_zeyil_adi', '_suggestions']);

// Duplicate field groups — only the first found key is shown
const duplicateGroups = [
  ['adi_soyadi', 'sigortali_adi', 'ad_soyad'],
  ['plaka', 'arac_plaka'],
  ['brüt_prim', 'prim', 'prim_tutarı'],
  ['police_no', 'policeno', 'poli̇çe_no'],
  ['muafiyet', 'muafi̇yet', 'muafiyetler'],
  ['ozel_sartlar', 'özel_şartlar', 'özel_sartlar'],
  ['teminatlar', 'teminat', 'teminat_bilgileri'],
];

const knownLabels = {
  police_no: 'Poliçe No',
  adi_soyadi: 'Sigortalı',
  sigortali_adi: 'Sigortalı Adı',
  ad_soyad: 'Ad Soyad',
  baslangic_tarihi: 'Başlangıç Tarihi',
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
  zeyil_no: 'Zeyil No',
  zeyil_konusu: 'Zeyil Konusu',
  policeno: 'Poliçe No',
  'poli̇çe_no': 'Poliçe No',
};

const highlightFields = new Set(['muafiyet', 'muafi̇yet', 'muafiyetler', 'ozel_sartlar', 'özel_şartlar', 'özel_sartlar', 'teminatlar', 'teminat', 'teminat_bilgileri']);

const specialGroups = [
  { id: 'muafiyet', label: 'Muafiyet', icon: AlertTriangle, keys: new Set(['muafiyet', 'muafi̇yet', 'muafiyetler']), color: 'amber' },
  { id: 'ozel_sartlar', label: 'Özel Şartlar', icon: FileText, keys: new Set(['ozel_sartlar', 'özel_şartlar', 'özel_sartlar']), color: 'blue' },
  { id: 'teminatlar', label: 'Teminatlar', icon: Shield, keys: new Set(['teminatlar', 'teminat', 'teminat_bilgileri']), color: 'emerald' },
];

export default function EmailDetailModal({ log, open, onClose }) {
  const [policyRecord, setPolicyRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [extracting, setExtracting] = useState(null); // which group is being extracted
  const [suggestions, setSuggestions] = useState(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  useEffect(() => {
    if (!open || !log?.policy_record_id) {
      setPolicyRecord(null);
      setExpandedGroup(null);
      setSuggestions(null);
      return;
    }
    setLoading(true);
    base44.entities.PolicyRecord.filter({ id: log.policy_record_id }, null, 1)
      .then(records => {
        const rec = records[0] || null;
        setPolicyRecord(rec);
        // Load cached suggestions from extracted_data
        if (rec?.extracted_data?._suggestions) {
          setSuggestions(rec.extracted_data._suggestions);
        }
      })
      .catch(() => setPolicyRecord(null))
      .finally(() => setLoading(false));
  }, [open, log?.policy_record_id]);

  const ed = policyRecord?.extracted_data || {};

  const fetchSuggestions = async () => {
    setLoadingSuggestions(true);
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
${JSON.stringify(ed, null, 2)}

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
      setSuggestions(newSuggestions);
      // Save to extracted_data so it persists
      if (policyRecord?.id && newSuggestions.length > 0) {
        const updatedData = { ...policyRecord.extracted_data, _suggestions: newSuggestions };
        await base44.entities.PolicyRecord.update(policyRecord.id, { extracted_data: updatedData });
        setPolicyRecord(prev => prev ? { ...prev, extracted_data: updatedData } : prev);
      }
    } catch (err) {
      console.error('Suggestion error:', err);
      setSuggestions([]);
    } finally {
      setLoadingSuggestions(false);
    }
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
          <p className="text-xs text-muted-foreground mt-1">
            {log?.sigortali || '-'} • {log?.branch_name || '-'}
          </p>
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
            {/* Special group toggle buttons — always visible */}
            <div className="flex flex-wrap gap-2">
              {specialGroups.map(group => {
                const hasData = entries.some(([key]) => group.keys.has(key));
                const Icon = group.icon;
                const isActive = expandedGroup === group.id;
                return (
                  <Button
                    key={group.id}
                    size="sm"
                    variant={isActive ? 'default' : 'outline'}
                    className={`gap-1.5 text-xs ${!hasData ? 'opacity-60 border-dashed' : ''}`}
                    onClick={() => { setExpandedGroup(isActive ? null : group.id); setSuggestions(null); }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {group.label}
                    {!hasData && <span className="text-[10px] opacity-70">(yok)</span>}
                    {isActive && <X className="w-3 h-3 ml-1" />}
                  </Button>
                );
              })}
              <Button
                size="sm"
                variant={expandedGroup === 'suggestions' ? 'default' : 'outline'}
                className="gap-1.5 text-xs border-purple-300 text-purple-700 hover:bg-purple-50"
                disabled={loadingSuggestions}
                onClick={async () => {
                  if (expandedGroup === 'suggestions') {
                    setExpandedGroup(null);
                    return;
                  }
                  setExpandedGroup('suggestions');
                  if (suggestions) return; // already loaded (from cache or previous run)
                  await fetchSuggestions();
                }}
              >
                {loadingSuggestions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lightbulb className="w-3.5 h-3.5" />}
                Öneriler
                {expandedGroup === 'suggestions' && <X className="w-3 h-3 ml-1" />}
              </Button>
            </div>

            {/* Expanded special group panel */}
            {expandedGroup && (() => {
              const group = specialGroups.find(g => g.id === expandedGroup);
              if (!group) return null;
              const groupEntries = entries.filter(([key]) => group.keys.has(key));
              const Icon = group.icon;
              const isExtracting = extracting === group.id;

              if (groupEntries.length === 0) {
                return (
                  <div className="border-2 border-red-200 bg-red-50 rounded-lg p-4">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-red-500" />
                      <span className="text-sm font-bold text-red-700">{group.label}</span>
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
                muafiyet: { border: 'border-amber-300', bg: 'bg-amber-50', title: 'text-amber-800', icon: 'text-amber-700', text: 'text-amber-900', bullet: 'bg-amber-400' },
                ozel_sartlar: { border: 'border-blue-300', bg: 'bg-blue-50', title: 'text-blue-800', icon: 'text-blue-700', text: 'text-blue-900', bullet: 'bg-blue-400' },
                teminatlar: { border: 'border-emerald-300', bg: 'bg-emerald-50', title: 'text-emerald-800', icon: 'text-emerald-700', text: 'text-emerald-900', bullet: 'bg-emerald-400' },
              };
              const colors = colorMap[group.id] || colorMap.muafiyet;

              const formatContent = (val) => formatSpecialContent(val, group.color);

              return (
                <div className={`border-2 ${colors.border} ${colors.bg} rounded-lg p-4 space-y-3`}>
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className={`w-4 h-4 ${colors.icon}`} />
                    <span className={`text-sm font-bold ${colors.title}`}>{group.label}</span>
                    <Badge variant="secondary" className="text-[10px] ml-auto">{groupEntries.length} alan</Badge>
                  </div>
                  {groupEntries.map(([key, val]) => (
                    <div key={key}>
                      {formatContent(val)}
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Suggestions panel */}
            {expandedGroup === 'suggestions' && (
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
            )}

            {/* Regular fields (exclude highlighted when a group is expanded) */}
            <div className="space-y-1">
              {entries
                .filter(([key]) => !highlightFields.has(key))
                .map(([key, val]) => {
                  const label = knownLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                  const displayVal = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
                  return (
                    <div key={key} className="flex gap-3 py-2 px-3 rounded-md hover:bg-muted/40">
                      <span className="text-xs min-w-[120px] shrink-0 pt-0.5 text-muted-foreground font-medium">{label}</span>
                      <span className="text-sm break-all">{displayVal.length > 300 ? displayVal.slice(0, 300) + '...' : displayVal}</span>
                    </div>
                  );
                })}
              {entries.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">Çıkarılmış veri yok</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}