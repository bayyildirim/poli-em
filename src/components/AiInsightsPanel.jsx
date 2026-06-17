import { useState, useEffect, useRef } from 'react';
import { BrainCircuit, AlertTriangle, Info, CheckCircle, Shield, FileText, Search, Loader2, RefreshCw } from 'lucide-react';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

// PDF.js metni satır bazlı eşleştirir — satır kırmasına takılmamak için
// arama metnini 2-4 kelimelik kısa, ayırt edici bir ifadeye indirgiyoruz.
const STOP_WORDS = new Set([
  've', 'veya', 'ile', 'için', 'bir', 'bu', 'şu', 'o', 'da', 'de', 'ki', 'mi',
  'her', 'bazı', 'gibi', 'kadar', 'göre', 'üzere', 'olarak', 'ise', 'ancak',
  'fakat', 'çünkü', 'ya', 'hem', 'yani', 'ama', 'olan', 'olup', 'olduğu'
]);

function shortenForPdfSearch(text) {
  const clean = String(text || '').replace(/^[-•●]\s*/, '').trim();
  if (!clean) return '';
  const words = clean.split(/\s+/).filter(Boolean);
  // Stop word olmayan ardışık 2-4 kelimelik bir grup bul
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/[.,;:!?()'""]/g, '');
    if (w.length < 4) continue;
    if (STOP_WORDS.has(w.toLocaleLowerCase('tr-TR'))) continue;
    // Bu kelimeden başlayarak 2-3 anlamlı kelime al
    const chunk = words.slice(i, i + 3).join(' ');
    if (chunk.length >= 6 && chunk.length <= 50) return chunk;
  }
  // Fallback: ilk 3 kelime
  return words.slice(0, 3).join(' ');
}

function getSearchChunk(text) {
  const clean = String(text || '').replace(/^[-•●]\s*/, '').trim();

  // 1) Tırnak içindeki ifadeleri tercih et — onu da kısalt
  const quoted = clean.match(/[""''"']([^""''"']{4,200})[""''"']/);
  if (quoted) return shortenForPdfSearch(quoted[1]);

  // 2) Yüzde / tutar gibi sayısal ifadeleri çevreleyen 2-3 kelimeyle al
  const pctMatch = clean.match(/([%‰]\s*\d+([.,]\d+)?|\d+([.,]\d+)?\s*[%‰])/);
  if (pctMatch) {
    const idx = clean.indexOf(pctMatch[0]);
    const before = clean.slice(0, idx).split(/\s+/).slice(-2).join(' ');
    const after = clean.slice(idx + pctMatch[0].length).split(/\s+/).filter(Boolean).slice(0, 1).join(' ');
    const result = `${before} ${pctMatch[0]} ${after}`.replace(/\s+/g, ' ').trim();
    if (result.length >= 4 && result.length <= 50) return result;
    return pctMatch[0];
  }

  // 3) Genel: 2-4 kelimelik kısa anahtar ifade
  return shortenForPdfSearch(clean);
}

// Insight bir string olabilir (eski format) veya {text, quote} olabilir (yeni format)
function getInsightText(item) {
  if (typeof item === 'string') return item;
  return item?.text || '';
}
function getInsightQuote(item) {
  if (typeof item === 'object' && item?.quote && String(item.quote).trim().length > 0) {
    return String(item.quote).trim();
  }
  return null;
}

function handleInsightClick(item, onSearchInPdf) {
  const quote = getInsightQuote(item);
  // quote varsa onu da kısalt (uzun alıntı PDF satır kırmasına takılır)
  const searchText = quote ? shortenForPdfSearch(quote) : getSearchChunk(getInsightText(item));
  if (onSearchInPdf) {
    onSearchInPdf(searchText);
  } else {
    navigator.clipboard.writeText(searchText).then(() => {
      toast.success('Panoya kopyalandı: "' + searchText + '"', { duration: 2500 });
    }).catch(() => {});
  }
}

const SPECIAL_KEYWORDS = [
  'özel', 'istisna', 'hariç', 'haricinde', 'kapsam dışı', 'teminat dışı',
  'teminat harici', 'muaf', 'muafiyet', 'ödenmez', 'karşılanmaz',
  'kapsamamaktadır', 'sigorta dışı', 'ek teminat', 'ek şart',
  'limitle', 'limit', 'bedel', 'tutar', 'tl', 'usd', 'eur',
  '%', 'oran', 'indirim', 'artırım', 'prim',
];

function filterOzelSartlar(value) {
  if (!value) return null;
  let lines = [];
  if (typeof value === 'string') {
    lines = value.split(/\\n|\n/).map(l => l.trim()).filter(Boolean);
  } else if (Array.isArray(value)) {
    lines = value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).filter(Boolean);
  } else {
    return value;
  }
  const filtered = lines.filter(line => {
    const lower = line.toLocaleLowerCase('tr-TR');
    // Keep headers (### or **...**)
    if (/^###?\s/.test(line) || /^\*\*.+\*\*/.test(line)) return true;
    // Keep lines with special keywords
    return SPECIAL_KEYWORDS.some(kw => lower.includes(kw));
  });
  if (filtered.length === 0) return null;
  return filtered.join('\n');
}

export default function AiInsightsPanel({ record, isTemplateMode = false, onRecordUpdate, onSearchInPdf }) {
  const extractedData = record?.extracted_data || {};
  const insights = extractedData._ai_insights || null;
  const [isAutoAnalyzing, setIsAutoAnalyzing] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const autoTriggeredRef = useRef(false);

  const handleReanalyze = async () => {
    if (!record?.id || isReanalyzing) return;
    setIsReanalyzing(true);
    try {
      const res = await base44.functions.invoke('extractAllSpecialFields', { policy_record_id: record.id, force: true });
      if (res.data?.error) {
        toast.error('YZ analizi başarısız: ' + res.data.error);
        return;
      }
      const updated = await base44.entities.PolicyRecord.filter({ id: record.id }, null, 1);
      if (updated?.[0] && onRecordUpdate) onRecordUpdate(updated[0]);
      toast.success('YZ analizi yenilendi');
    } catch (err) {
      toast.error('YZ analizi hatası: ' + (err?.response?.data?.error || err.message));
    } finally {
      setIsReanalyzing(false);
    }
  };

  // Otomatik analiz: detay açılınca veri yoksa bir kez tetikle (cache mantığı)
  useEffect(() => {
    if (isTemplateMode) return;
    if (!record?.id) return;
    if (autoTriggeredRef.current) return;

    const hasInsights = !!extractedData._ai_insights;
    const hasSpecialData = !!(extractedData.muafiyet || extractedData.ozel_sartlar || extractedData['özel_şartlar'] || extractedData.teminatlar);
    if (hasInsights || hasSpecialData) return;

    autoTriggeredRef.current = true;
    setIsAutoAnalyzing(true);
    base44.functions.invoke('extractAllSpecialFields', { policy_record_id: record.id })
      .then(async (res) => {
        if (res.data?.error) {
          toast.error('YZ analizi başarısız: ' + res.data.error);
          return;
        }
        const updated = await base44.entities.PolicyRecord.filter({ id: record.id }, null, 1);
        if (updated?.[0] && onRecordUpdate) onRecordUpdate(updated[0]);
      })
      .catch((err) => {
        toast.error('YZ analizi hatası: ' + (err?.response?.data?.error || err.message));
      })
      .finally(() => setIsAutoAnalyzing(false));
  }, [record?.id]);

  // Özel alanlar: önce _ai_insights'tan, yoksa extracted_data'dan fallback
  const getSpecialValue = (id) => {
    if (insights?.[id]) return insights[id];
    const keyMap = {
      muafiyet: ['muafiyet', 'muafi̇yet', 'muafiyetler'],
      ozel_sartlar: ['ozel_sartlar', 'özel_şartlar', 'özel_sartlar'],
      teminatlar: ['teminatlar', 'teminat', 'teminat_bilgileri'],
    };
    const keys = keyMap[id] || [];
    for (const k of keys) {
      if (extractedData[k]) return extractedData[k];
    }
    return null;
  };

  const hasWarnings = insights?.warnings?.length > 0;
  const hasInfo = insights?.info?.length > 0;
  const hasOk = insights?.ok?.length > 0;
  const hasAnyInsight = hasWarnings || hasInfo || hasOk;

  const SPECIAL_SECTIONS = [
    { id: 'muafiyet', label: 'Muafiyet', icon: AlertTriangle, color: 'amber' },
    { id: 'ozel_sartlar', label: 'Özel Şartlar', icon: FileText, color: 'blue' },
    { id: 'teminatlar', label: 'Teminatlar', icon: Shield, color: 'emerald' },
  ];

  const colorMap = {
    amber: { border: 'border-amber-400/40', bg: 'bg-amber-500/10', icon: 'text-amber-600 dark:text-amber-400', title: 'text-amber-700 dark:text-amber-300' },
    blue: { border: 'border-blue-400/40', bg: 'bg-blue-500/10', icon: 'text-blue-600 dark:text-blue-400', title: 'text-blue-700 dark:text-blue-300' },
    emerald: { border: 'border-emerald-400/40', bg: 'bg-emerald-500/10', icon: 'text-emerald-600 dark:text-emerald-400', title: 'text-emerald-700 dark:text-emerald-300' },
  };

  const hasAnySpecial = SPECIAL_SECTIONS.some(s => getSpecialValue(s.id));

  // Build available tabs
  const availableTabs = [];
  SPECIAL_SECTIONS.forEach(section => {
    let value = getSpecialValue(section.id);
    if (section.id === 'ozel_sartlar') value = filterOzelSartlar(value);
    if (value) availableTabs.push({ ...section, value });
  });
  if (hasAnyInsight) availableTabs.push({ id: 'ai', label: 'YZ Analizi', icon: BrainCircuit, color: 'purple' });

  const [activeTab, setActiveTab] = useState(availableTabs[0]?.id || 'ai');
  const currentTab = availableTabs.find(t => t.id === activeTab) || availableTabs[0];

  if (availableTabs.length === 0) {
    return (
      <div className="border border-dashed border-purple-200 bg-purple-50/30 rounded-lg p-4 text-center">
        <div className="flex items-center justify-center gap-2 text-purple-500 mb-1">
          {isAutoAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <BrainCircuit className="w-4 h-4" />}
          <span className="text-sm font-medium">Yapay Zeka Analizi</span>
        </div>
        <p className="text-xs text-purple-400">
          {isAutoAnalyzing ? 'PDF analiz ediliyor, lütfen bekleyin...' : 'PDF analizi yapıldığında otomatik olarak burada görünecek'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {/* Tab Buttons + Reanalyze */}
      <div className="flex items-center border-b border-border overflow-x-auto -mx-1 px-1 scrollbar-thin">
        <div className="flex flex-1 min-w-0 overflow-x-auto">
        {availableTabs.map(tab => {
          const Icon = tab.icon;
          const isActive = (currentTab?.id || activeTab) === tab.id;
          const tabColorMap = {
            purple: 'text-purple-700 border-purple-500',
            amber: 'text-amber-700 border-amber-500',
            blue: 'text-blue-700 border-blue-500',
            emerald: 'text-emerald-700 border-emerald-500',
          };
          const activeClass = tabColorMap[tab.color] || 'text-primary border-primary';
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1 px-2 py-2 text-[11px] md:text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                isActive ? activeClass : 'text-muted-foreground border-transparent hover:text-foreground hover:border-border'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
        </div>
        {!isTemplateMode && record?.id && (
          <button
            type="button"
            onClick={handleReanalyze}
            disabled={isReanalyzing}
            className="ml-2 flex items-center gap-1 px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors shrink-0 disabled:opacity-50"
            title="YZ analizini yeniden yap (cache bypass)"
          >
            {isReanalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">Yenile</span>
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="pt-3 min-w-0">
        {/* YZ Analizi Tab — numaralı sade liste */}
        {currentTab?.id === 'ai' && hasAnyInsight && (() => {
          const allItems = [
            ...(insights.warnings || []),
            ...(insights.info || []),
            ...(insights.ok || []),
          ];
          return (
            <ol className="space-y-2">
              {allItems.map((item, i) => (
                <li
                  key={i}
                  onClick={() => handleInsightClick(item, onSearchInPdf)}
                  className="flex items-start gap-3 cursor-pointer hover:bg-slate-50 rounded-md px-2 py-1 transition-colors group"
                >
                  <span className="text-sm md:text-base text-slate-600 shrink-0 tabular-nums">{i + 1}.</span>
                  <p className="text-sm md:text-base text-slate-800 flex-1 leading-relaxed">{getInsightText(item)}</p>
                  <Search className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-80 mt-1.5 shrink-0 transition-opacity" />
                </li>
              ))}
            </ol>
          );
        })()}

        {/* Special Section Tabs — numaralı sade liste */}
        {SPECIAL_SECTIONS.map(section => {
          if (currentTab?.id !== section.id) return null;
          let value = getSpecialValue(section.id);
          if (section.id === 'ozel_sartlar') value = filterOzelSartlar(value);
          if (!value) return null;

          // Değeri ayrı maddelere böl: satır + cümle bazında parçala
          const splitIntoSentences = (text) => {
            // Önce satır/madde ayırıcılarını normalize et
            const normalized = String(text)
              .replace(/\s*###\s*/g, '\n')
              .replace(/\s+-\s+/g, '\n')
              .replace(/\*\*/g, '');
            // Satırlara böl
            const rawLines = normalized.split(/\\n|\n/).map(l => l.replace(/^[-•●*]\s*/, '').trim()).filter(Boolean);
            // Her satırı cümlelere böl (nokta/ünlem/soru işareti sonrası boşluk + büyük harf veya satır sonu)
            const result = [];
            for (const line of rawLines) {
              // Sayı/kısaltma noktalarını korumak için: ". " sonrası büyük harf veya satır başı ile böl
              const sentences = line.split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ])/g)
                .map(s => s.trim())
                .filter(Boolean);
              if (sentences.length > 0) {
                result.push(...sentences);
              } else {
                result.push(line);
              }
            }
            return result;
          };

          let lines = [];
          if (typeof value === 'string') {
            lines = splitIntoSentences(value);
          } else if (Array.isArray(value)) {
            lines = value.flatMap(item => {
              const text = typeof item === 'object' ? JSON.stringify(item) : String(item);
              return splitIntoSentences(text);
            }).filter(Boolean);
          } else if (typeof value === 'object') {
            lines = splitIntoSentences(JSON.stringify(value));
          } else {
            lines = splitIntoSentences(String(value));
          }

          if (lines.length === 0) return null;

          return (
            <ol key={section.id} className="space-y-2">
              {lines.map((item, i) => (
                <li
                  key={i}
                  onClick={() => handleInsightClick(item, onSearchInPdf)}
                  className="flex items-start gap-3 cursor-pointer hover:bg-slate-50 rounded-md px-2 py-1 transition-colors group"
                >
                  <span className="text-sm md:text-base text-slate-600 shrink-0 tabular-nums">{i + 1}.</span>
                  <p className="text-sm md:text-base text-slate-800 flex-1 leading-relaxed">{item}</p>
                  <Search className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-80 mt-1.5 shrink-0 transition-opacity" />
                </li>
              ))}
            </ol>
          );
        })}
      </div>
    </div>
  );
}