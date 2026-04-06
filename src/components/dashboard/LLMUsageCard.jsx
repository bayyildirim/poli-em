import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
      bg: 'bg-blue-50',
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
      bg: 'bg-amber-50',
    },
  ];

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm md:text-lg font-bold tracking-tight flex items-center gap-2">
          <Zap className="w-4 h-4 md:w-5 md:h-5 text-yellow-500" />
          LLM Kredi Kullanımı
          <span className="text-xs font-normal text-muted-foreground ml-1">(tahmini)</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {/* Total */}
          <div className="bg-gradient-to-br from-yellow-50 to-orange-50 border border-yellow-200 rounded-xl p-3 md:p-4 text-center">
            <p className="text-[10px] md:text-xs font-semibold text-yellow-700 uppercase tracking-wider mb-1">Toplam Çağrı</p>
            <p className="text-xl md:text-3xl font-extrabold text-yellow-600 tabular-nums">
              {loading ? '...' : mask(stats.totalCalls.toLocaleString('tr-TR'))}
            </p>
          </div>

          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className={`${item.bg} rounded-xl p-3 md:p-4`}>
                <div className="flex items-center gap-1.5 mb-1">
                  <Icon className={`w-3.5 h-3.5 ${item.color}`} />
                  <p className={`text-[10px] md:text-xs font-semibold ${item.color} uppercase tracking-wider`}>{item.label}</p>
                </div>
                <p className={`text-lg md:text-2xl font-extrabold ${item.color} tabular-nums`}>
                  {loading ? '...' : mask(item.value.toLocaleString('tr-TR'))}
                </p>
                <p className="text-[9px] md:text-[10px] text-muted-foreground mt-0.5">{item.detail}</p>
              </div>
            );
          })}
        </div>

        {/* LLM Çağrı Haritası — fonksiyon bazlı */}
        <div className="mt-4 space-y-3">
          <h4 className="text-xs md:text-sm font-bold text-foreground">LLM Çağrı Haritası</h4>

          {/* Fonksiyon bazlı detay */}
          <div className="border border-border rounded-lg overflow-hidden">
            <table className="w-full text-[10px] md:text-xs">
              <thead>
                <tr className="bg-muted/50">
                  <th className="text-left py-2 px-3 font-semibold text-muted-foreground">Backend Fonksiyon</th>
                  <th className="text-left py-2 px-3 font-semibold text-muted-foreground">Tetikleyen</th>
                  <th className="text-center py-2 px-3 font-semibold text-muted-foreground">LLM</th>
                  <th className="text-left py-2 px-3 font-semibold text-muted-foreground">Açıklama</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                <tr className="bg-blue-50/50">
                  <td className="py-2 px-3 font-mono font-semibold text-blue-700">extractPdfData</td>
                  <td className="py-2 px-3">Watcher upload / Yeniden Çalıştır</td>
                  <td className="py-2 px-3 text-center font-extrabold text-blue-700">1</td>
                  <td className="py-2 px-3 text-muted-foreground">Şirket/tür tespiti + alan çıkarımı tek çağrıda</td>
                </tr>
                <tr className="bg-purple-50/50">
                  <td className="py-2 px-3 font-mono font-semibold text-purple-700">extractAllSpecialFields</td>
                  <td className="py-2 px-3">"Tümünü Analiz Et" butonu</td>
                  <td className="py-2 px-3 text-center font-extrabold text-purple-700">0~1</td>
                  <td className="py-2 px-3 text-muted-foreground">Özel alanlar extractPdfData'dan geldiyse sadece öneri üretir (PDF göndermez). Eksik alan varsa 1 çağrı yapar.</td>
                </tr>
                <tr className="bg-amber-50/50">
                  <td className="py-2 px-3 font-mono font-semibold text-amber-700">extractSpecialField</td>
                  <td className="py-2 px-3">"PDF'den Çek" butonu</td>
                  <td className="py-2 px-3 text-center font-extrabold text-amber-700">1</td>
                  <td className="py-2 px-3 text-muted-foreground">Tek alan çıkarımı (teminat VEYA muafiyet VEYA özel şart VEYA indirim)</td>
                </tr>
                <tr className="bg-rose-50/50">
                  <td className="py-2 px-3 font-mono font-semibold text-rose-700">EmailDetailModal<br /><span className="text-[9px] text-muted-foreground">(fetchSuggestions)</span></td>
                  <td className="py-2 px-3">"Yeniden Öner" butonu</td>
                  <td className="py-2 px-3 text-center font-extrabold text-rose-700">1</td>
                  <td className="py-2 px-3 text-muted-foreground">Bağımsız öneri üretimi (sadece extractAll yapılmamışsa)</td>
                </tr>
                <tr className="bg-cyan-50/50">
                  <td className="py-2 px-3 font-mono font-semibold text-cyan-700">sendTestSummaryEmail</td>
                  <td className="py-2 px-3">"Test Email" butonu</td>
                  <td className="py-2 px-3 text-center font-extrabold text-cyan-700">1</td>
                  <td className="py-2 px-3 text-muted-foreground">AI dikkat analizi (email içeriği için)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-mono text-muted-foreground">sendDailySummaryEmail</td>
                  <td className="py-2 px-3">Günlük otomasyon</td>
                  <td className="py-2 px-3 text-center font-extrabold text-emerald-600">0</td>
                  <td className="py-2 px-3 text-muted-foreground">LLM çağrısı yok — sadece veri toplar ve email gönderir</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-mono text-muted-foreground">sendPolicyNotification</td>
                  <td className="py-2 px-3">Poliçe tamamlandığında</td>
                  <td className="py-2 px-3 text-center font-extrabold text-emerald-600">0</td>
                  <td className="py-2 px-3 text-muted-foreground">LLM çağrısı yok — sadece email gönderir</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-mono text-muted-foreground">runPendingPolicyExtraction</td>
                  <td className="py-2 px-3">Kuyruk işleyici</td>
                  <td className="py-2 px-3 text-center font-extrabold text-emerald-600">0</td>
                  <td className="py-2 px-3 text-muted-foreground">Kendisi LLM çağırmaz — extractPdfData'yı tetikler</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Kullanıcı akış senaryoları */}
          <div className="border border-border rounded-lg overflow-hidden">
            <div className="bg-muted/50 px-3 py-2">
              <span className="text-[10px] md:text-xs font-bold text-muted-foreground uppercase tracking-wider">Kullanıcı Senaryoları</span>
            </div>
            <table className="w-full text-[10px] md:text-xs">
              <thead>
                <tr className="bg-muted/30">
                  <th className="text-left py-1.5 px-3 font-semibold text-muted-foreground">Senaryo</th>
                  <th className="text-left py-1.5 px-3 font-semibold text-muted-foreground">Çağrılan Fonksiyonlar</th>
                  <th className="text-center py-1.5 px-3 font-semibold text-muted-foreground">Toplam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                <tr>
                  <td className="py-2 px-3 font-medium">Watcher PDF yükleme</td>
                  <td className="py-2 px-3 text-muted-foreground">extractPdfData</td>
                  <td className="py-2 px-3 text-center font-extrabold">1</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Yükleme + "Tümünü Analiz Et"</td>
                  <td className="py-2 px-3 text-muted-foreground">extractPdfData → extractAllSpecialFields (sadece öneri)</td>
                  <td className="py-2 px-3 text-center font-extrabold">1+1</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Yükleme + Tekil "PDF'den Çek" ×3</td>
                  <td className="py-2 px-3 text-muted-foreground">extractPdfData → extractSpecialField ×3</td>
                  <td className="py-2 px-3 text-center font-extrabold">4</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Toplu yeniden çalıştırma (N poliçe)</td>
                  <td className="py-2 px-3 text-muted-foreground">extractPdfData ×N</td>
                  <td className="py-2 px-3 text-center font-extrabold">N</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Test özet emaili</td>
                  <td className="py-2 px-3 text-muted-foreground">sendTestSummaryEmail</td>
                  <td className="py-2 px-3 text-center font-extrabold">1</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium">Günlük otomatik email</td>
                  <td className="py-2 px-3 text-muted-foreground">sendDailySummaryEmail + sendPolicyNotification</td>
                  <td className="py-2 px-3 text-center font-extrabold text-emerald-600">0</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}