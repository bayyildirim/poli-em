import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';

const skipFields = new Set(['_auto_assigned_document_type', 'police_zeyil_adi']);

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

export default function EmailDetailModal({ log, open, onClose }) {
  const [policyRecord, setPolicyRecord] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !log?.policy_record_id) {
      setPolicyRecord(null);
      return;
    }
    setLoading(true);
    base44.entities.PolicyRecord.filter({ id: log.policy_record_id }, null, 1)
      .then(records => setPolicyRecord(records[0] || null))
      .catch(() => setPolicyRecord(null))
      .finally(() => setLoading(false));
  }, [open, log?.policy_record_id]);

  const ed = policyRecord?.extracted_data || {};
  const entries = Object.entries(ed).filter(([key, val]) => {
    if (skipFields.has(key)) return false;
    if (val === null || val === undefined || val === 'null' || val === 'undefined' || val === '') return false;
    return true;
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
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
          <div className="space-y-1 mt-2">
            {entries.map(([key, val]) => {
              const label = knownLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
              const displayVal = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
              const isHighlight = highlightFields.has(key);

              return (
                <div
                  key={key}
                  className={`flex gap-3 py-2 px-3 rounded-md ${isHighlight ? 'bg-amber-50 border border-amber-200' : 'hover:bg-muted/40'}`}
                >
                  <span className={`text-xs min-w-[120px] shrink-0 pt-0.5 ${isHighlight ? 'font-bold text-amber-700' : 'text-muted-foreground font-medium'}`}>
                    {label}
                  </span>
                  <span className={`text-sm break-all ${isHighlight ? 'text-amber-900 font-medium' : ''}`}>
                    {displayVal.length > 300 ? displayVal.slice(0, 300) + '...' : displayVal}
                  </span>
                </div>
              );
            })}
            {entries.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">Çıkarılmış veri yok</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}