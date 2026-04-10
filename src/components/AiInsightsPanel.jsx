import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { BrainCircuit, AlertTriangle, Info, CheckCircle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AiInsightsPanel({ record }) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const extractedData = record?.extracted_data || {};
  const hasData = Object.keys(extractedData).some(k => !k.startsWith('_') && extractedData[k] != null && extractedData[k] !== '');

  const analyze = async () => {
    if (!hasData) return;
    setLoading(true);
    setError(null);
    try {
      const dataStr = JSON.stringify(extractedData, null, 2);
      const prompt = `Sen bir sigorta poliçe analiz uzmanısın. Aşağıdaki poliçe verilerini incele ve önemli bulguları, uyarıları ve dikkat edilmesi gereken noktaları belirle.

Poliçe Verileri:
- Şirket: ${record.company_name || 'Belirtilmemiş'}
- Tür: ${record.policy_type_name || 'Belirtilmemiş'}
- Belge Türü: ${record.document_type || 'Belirtilmemiş'}
${record.zeyil_type ? `- Zeyil Türü: ${record.zeyil_type}` : ''}

Çıkarılan Veriler:
${dataStr}

Lütfen şu kategorilerde analiz yap:
1. "warnings" - Dikkat edilmesi gereken uyarılar (muafiyet, özel şartlar, kısıtlamalar, yüksek/düşük prim, eksik bilgiler)
2. "info" - Bilgilendirme notları (genel değerlendirme, öne çıkan bilgiler)
3. "ok" - Olumlu bulgular (tam ve tutarlı veriler)

Her madde kısa ve öz olsun (1-2 cümle). Türkçe yanıt ver.`;

      const result = await base44.integrations.Core.InvokeLLM({
        prompt,
        response_json_schema: {
          type: "object",
          properties: {
            warnings: {
              type: "array",
              items: { type: "string" },
              description: "Uyarılar ve dikkat edilmesi gereken noktalar"
            },
            info: {
              type: "array",
              items: { type: "string" },
              description: "Bilgilendirme notları"
            },
            ok: {
              type: "array",
              items: { type: "string" },
              description: "Olumlu bulgular"
            }
          }
        }
      });

      setInsights(result);
    } catch (e) {
      setError(e.message || 'Analiz yapılamadı');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (hasData && !insights && !loading) {
      analyze();
    }
  }, [record?.id]);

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
          Yenile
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