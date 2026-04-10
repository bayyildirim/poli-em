import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { BrainCircuit, AlertTriangle, Info, CheckCircle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AiInsightsPanel({ record, onRecordUpdate }) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const extractedData = record?.extracted_data || {};
  const hasData = Object.keys(extractedData).some(k => !k.startsWith('_') && extractedData[k] != null && extractedData[k] !== '');

  // Kayıtlı analiz varsa yükle
  useEffect(() => {
    const saved = record?.extracted_data?._ai_insights;
    if (saved) {
      setInsights(saved);
    } else {
      setInsights(null);
    }
  }, [record?.id, record?.extracted_data?._ai_insights]);

  const analyze = async () => {
    if (!hasData) return;
    setLoading(true);
    setError(null);
    try {
      const dataStr = JSON.stringify(extractedData, null, 2);
      const prompt = `Sen bir sigorta poliçe analiz uzmanısın. Aşağıdaki poliçe verilerini incele ve TEK SEFERDE tüm bulguları çıkar.

Poliçe Bilgileri:
- Şirket: ${record.company_name || 'Belirtilmemiş'}
- Tür: ${record.policy_type_name || 'Belirtilmemiş'}
- Belge Türü: ${record.document_type || 'Belirtilmemiş'}
${record.zeyil_type ? `- Zeyil Türü: ${record.zeyil_type}` : ''}

Çıkarılan Veriler:
${dataStr}

Aşağıdaki 3 kategoriyi analiz et:
1. "warnings" - Uyarılar: muafiyet detayları, özel şartlar, kısıtlamalar, eksik/tutarsız bilgiler, yüksek/düşük prim, dikkat gerektiren maddeler
2. "info" - Bilgilendirme: genel değerlendirme, öne çıkan bilgiler, poliçe kapsamı özeti
3. "ok" - Olumlu bulgular: eksiksiz ve tutarlı veriler, iyi kapsam

Her madde kısa ve öz olsun (1-2 cümle). En az 1 warning ve 1 info olmalı. Türkçe yanıt ver.`;

      const result = await base44.integrations.Core.InvokeLLM({
        prompt,
        response_json_schema: {
          type: "object",
          properties: {
            warnings: { type: "array", items: { type: "string" } },
            info: { type: "array", items: { type: "string" } },
            ok: { type: "array", items: { type: "string" } }
          }
        }
      });

      setInsights(result);

      // Sonucu entity'ye kaydet
      if (record?.id) {
        const newData = { ...record.extracted_data, _ai_insights: result };
        await base44.entities.PolicyRecord.update(record.id, { extracted_data: newData });
        if (onRecordUpdate) onRecordUpdate({ ...record, extracted_data: newData });
      }
    } catch (e) {
      setError(e.message || 'Analiz yapılamadı');
    } finally {
      setLoading(false);
    }
  };

  if (!hasData) return null;

  return (
    <div className="border-2 border-purple-200 bg-purple-50/60 rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-purple-800">
          <BrainCircuit className="w-4 h-4" />
          <span className="text-sm font-bold">Yapay Zeka Analizi</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 text-[10px] text-purple-600 hover:bg-purple-100 gap-1"
          onClick={analyze}
          disabled={loading}
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          {insights ? 'Yenile' : 'Analiz Et'}
        </Button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 py-4 justify-center text-purple-600">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-xs">Poliçe analiz ediliyor...</span>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-600 bg-red-50 p-2 rounded">{error}</p>
      )}

      {!insights && !loading && !error && (
        <p className="text-xs text-purple-600/70 text-center py-2">Analiz başlatmak için butona tıklayın</p>
      )}

      {insights && !loading && (
        <div className="space-y-2">
          {insights.warnings?.length > 0 && insights.warnings.map((w, i) => (
            <div key={`w-${i}`} className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md p-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-900">{w}</p>
            </div>
          ))}
          {insights.info?.length > 0 && insights.info.map((item, i) => (
            <div key={`i-${i}`} className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-md p-2">
              <Info className="w-3.5 h-3.5 text-blue-600 mt-0.5 shrink-0" />
              <p className="text-xs text-blue-900">{item}</p>
            </div>
          ))}
          {insights.ok?.length > 0 && insights.ok.map((item, i) => (
            <div key={`o-${i}`} className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-md p-2">
              <CheckCircle className="w-3.5 h-3.5 text-green-600 mt-0.5 shrink-0" />
              <p className="text-xs text-green-900">{item}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}