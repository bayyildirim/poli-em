import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Shield, FileText, AlertTriangle, X } from 'lucide-react';

const skipFields = new Set(['_auto_assigned_document_type', 'police_zeyil_adi']);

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

  useEffect(() => {
    if (!open || !log?.policy_record_id) {
      setPolicyRecord(null);
      setExpandedGroup(null);
      return;
    }
    setLoading(true);
    base44.entities.PolicyRecord.filter({ id: log.policy_record_id }, null, 1)
      .then(records => setPolicyRecord(records[0] || null))
      .catch(() => setPolicyRecord(null))
      .finally(() => setLoading(false));
  }, [open, log?.policy_record_id]);

  const ed = policyRecord?.extracted_data || {};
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
                    onClick={() => setExpandedGroup(isActive ? null : group.id)}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {group.label}
                    {!hasData && <span className="text-[10px] opacity-70">(yok)</span>}
                    {isActive && <X className="w-3 h-3 ml-1" />}
                  </Button>
                );
              })}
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

              const formatContent = (val) => {
                const raw = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);

                // Try to detect markdown-style table (pipes)
                const tableMatch = raw.match(/\|[^\n]+\|/g);
                const hasTable = tableMatch && tableMatch.length >= 2;

                // Try to detect sections with ### headers or **bold** headers
                const sections = raw.split(/(?=###\s)|(?=\*\*[^*]+\*\*\s*:?)/).filter(s => s.trim());
                const hasMarkdownSections = sections.length > 1;

                // Parse table rows
                const renderTable = (text) => {
                  const rows = text.split(/\\n|\n/).filter(r => r.includes('|'));
                  if (rows.length < 2) return null;
                  const parseRow = (r) => r.split('|').map(c => c.trim()).filter(c => c && !c.match(/^[-:]+$/));
                  const header = parseRow(rows[0]);
                  const isSeparator = (r) => r.replace(/[\s|:-]/g, '').length === 0;
                  const dataRows = rows.slice(1).filter(r => !isSeparator(r)).map(parseRow);
                  if (header.length === 0 || dataRows.length === 0) return null;
                  return (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-100">
                            {header.map((h, i) => (
                              <th key={i} className="px-3 py-2 text-left font-semibold text-slate-700 border-b border-slate-200">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {dataRows.map((row, i) => (
                            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                              {header.map((_, j) => (
                                <td key={j} className="px-3 py-2 text-slate-700 border-b border-slate-100">{row[j] || '-'}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                };

                // Parse into sections
                if (hasMarkdownSections) {
                  return (
                    <div className="space-y-4">
                      {sections.map((section, si) => {
                        const headerMatch = section.match(/^###\s*(.+)/) || section.match(/^\*\*([^*]+)\*\*\s*:?\s*/);
                        const title = headerMatch ? headerMatch[1].trim() : null;
                        const body = headerMatch ? section.slice(headerMatch[0].length).trim() : section.trim();

                        const tableInSection = body.match(/\|[^\n]+\|/g);
                        const sectionHasTable = tableInSection && tableInSection.length >= 2;

                        const bulletLines = body.split(/\\n|\n|\*\s+/)
                          .map(l => l.replace(/^\*+\s*/, '').trim())
                          .filter(l => l.length > 0 && !l.match(/^\|/) && !l.match(/^[-:]+$/));

                        const isException = title && /istisna|hariç|dışı|kapsam dışı|teminat dışı/i.test(title);
                        const sectionTextColor = isException ? 'text-red-700' : colors.text;
                        const sectionTitleColor = isException ? 'text-red-700' : colors.title;
                        const sectionBulletColor = isException ? 'bg-red-400' : colors.bullet;

                        return (
                          <div key={si} className={isException ? 'bg-red-50 border border-red-200 rounded-lg p-3' : ''}>
                            {title && <h4 className={`text-xs font-bold ${sectionTitleColor} uppercase tracking-wide mb-2`}>{title.replace(/\*+/g, '')}</h4>}
                            {sectionHasTable && renderTable(body)}
                            {bulletLines.length > 0 && (
                              <ul className="space-y-1.5 mt-2">
                                {bulletLines.map((line, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className={`w-1.5 h-1.5 rounded-full ${sectionBulletColor} mt-1.5 shrink-0`} />
                                    <span className={`text-sm ${sectionTextColor} leading-relaxed`}>{line.replace(/\*+/g, '')}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                // Simple table without sections
                if (hasTable) {
                  const tableEl = renderTable(raw);
                  const nonTableLines = raw.split(/\\n|\n/)
                    .filter(l => !l.includes('|') && !l.match(/^[-:]+$/) && l.trim())
                    .map(l => l.replace(/^\*+\s*/, '').trim())
                    .filter(l => l.length > 0);
                  return (
                    <div className="space-y-3">
                      {tableEl}
                      {nonTableLines.length > 0 && (
                        <ul className="space-y-1.5">
                          {nonTableLines.map((line, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className={`w-1.5 h-1.5 rounded-full ${colors.bullet} mt-1.5 shrink-0`} />
                              <span className={`text-sm ${colors.text} leading-relaxed`}>{line.replace(/\*+/g, '')}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                }

                // Plain text — split into bullets
                let lines = raw.split(/\\n|\n|\*\s+|(?:^|\n)\s*[-•]\s*|(?:^|\n)\s*\d+[.)]\s*/g)
                  .map(l => l.trim())
                  .filter(l => l.length > 0);
                // If still a single long line, try splitting by semicolons or numbered patterns
                if (lines.length <= 1 && raw.length > 80) {
                  const semiSplit = raw.split(/;\s*|\s*\d+[.)]\s+/).map(l => l.trim()).filter(l => l.length > 0);
                  if (semiSplit.length > 1) lines = semiSplit;
                }
                if (lines.length <= 1) return <p className={`text-sm ${colors.text} leading-relaxed`}>{raw}</p>;
                return (
                  <ul className="space-y-1.5">
                    {lines.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${colors.bullet} mt-1.5 shrink-0`} />
                        <span className={`text-sm ${colors.text} leading-relaxed`}>{line.replace(/\*+/g, '')}</span>
                      </li>
                    ))}
                  </ul>
                );
              };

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