import React, { useMemo } from 'react';
import { Zap, FileText, Wand2, Mail } from 'lucide-react';

const CREDIT_PER_EXTRACTION = 1;    // extractPdfData: 1 LLM call per policy
const CREDIT_PER_ANALYSIS = 1;      // extractAllSpecialFields: 1 LLM call
const CREDIT_PER_SPECIAL = 1;       // extractSpecialField: 1 LLM call per field
const CREDIT_PER_SUGGESTION = 1;    // EmailDetailModal suggestions: 1 LLM call
const CREDIT_PER_TEST_EMAIL = 1;    // sendTestSummaryEmail AI analysis: 1 LLM call

export default function LLMUsageCard({ records = [], loading, mask }) {
  const stats = useMemo(() => {
    // Count extraction LLM calls: every record that went through extraction (completed, failed, pending_template)
    const extractedRecords = records.filter(r =>
      ['completed', 'failed', 'pending_template', 'pending_type'].includes(r.extraction_status)
    );
    const extractionCalls = extractedRecords.length * CREDIT_PER_EXTRACTION;

    // Count analysis calls: records with teminatlar/muafiyet/özel_şartlar in extracted_data
    let analysisCalls = 0;
    let suggestionCalls = 0;
    
    records.forEach(r => {
      const ed = r.extracted_data || {};
      const hasTeminat = ed.teminatlar || ed.teminat || ed.teminat_bilgileri;
      const hasMuafiyet = ed.muafiyet || ed['muafi̇yet'] || ed.muafiyetler;
      const hasOzelSart = ed.ozel_sartlar || ed['özel_şartlar'] || ed['özel_sartlar'];
      const hasIndirim = ed.indirimler;
      
      // If all 4 special fields exist, it was likely extractAllSpecialFields (1 call)
      // If only some exist, each was extractSpecialField (1 call each)
      const specialFieldCount = [hasTeminat, hasMuafiyet, hasOzelSart, hasIndirim].filter(Boolean).length;
      
      if (specialFieldCount >= 3) {
        analysisCalls += CREDIT_PER_ANALYSIS; // extractAllSpecialFields
      } else if (specialFieldCount > 0) {
        analysisCalls += specialFieldCount * CREDIT_PER_SPECIAL;
      }

      // Suggestions
      if (ed._suggestions && Array.isArray(ed._suggestions) && ed._suggestions.length > 0) {
        // If extractAllSpecialFields was used, suggestions are included (no extra call)
        // If standalone, it's 1 extra call
        if (specialFieldCount < 3) {
          suggestionCalls += CREDIT_PER_SUGGESTION;
        }
      }
    });

    const totalCalls = extractionCalls + analysisCalls + suggestionCalls;

    return {
      extractionCalls,
      analysisCalls,
      suggestionCalls,
      totalCalls,
      extractedCount: extractedRecords.length,
    };
  }, [records]);

  const items = [
    {
      label: 'PDF Çıkarım',
      value: stats.extractionCalls,
      detail: `${stats.extractedCount} poliçe × 1`,
      icon: FileText,
      color: 'text-blue-600',
      bg: 'bg-muted/40',
    },
    {
      label: 'Detaylı Analiz',
      value: stats.analysisCalls,
      detail: 'Teminat/Muafiyet/Özel Şart',
      icon: Wand2,
      color: 'text-purple-600',
      bg: 'bg-purple-50',
    },
    {
      label: 'Öneri Üretimi',
      value: stats.suggestionCalls,
      detail: 'Bağımsız öneri çağrıları',
      icon: Mail,
      color: 'text-amber-600',
      bg: 'bg-muted/40',
    },
  ];

  return (
    <div className="sv-card">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Zap className="w-4 h-4 md:w-5 md:h-5" style={{ color: '#FF7A59' }} />
        LLM Kredi Kullanımı
        <span className="sv-lbl">(tahmini)</span>
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginTop: 18 }}>
        {/* Total */}
        <div className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '16px 18px', borderRadius: 18 }}>
          <div className="sv-lbl">Toplam Çağrı</div>
          <div className="sv-num" style={{ fontSize: 26, color: '#FF7A59' }}>
            {loading ? '...' : mask(stats.totalCalls.toLocaleString('tr-TR'))}
          </div>
        </div>

        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="sv-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '16px 18px', borderRadius: 18 }}>
              <div className="sv-lbl" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Icon className="w-3.5 h-3.5" style={{ color: '#FF7A59' }} />
                {item.label}
              </div>
              <div className="sv-num" style={{ fontSize: 22 }}>
                {loading ? '...' : mask(item.value.toLocaleString('tr-TR'))}
              </div>
              <div className="sv-lbl" style={{ fontSize: 11 }}>{item.detail}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}