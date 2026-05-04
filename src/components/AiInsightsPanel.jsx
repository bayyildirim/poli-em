import { useState } from 'react';
import { BrainCircuit, AlertTriangle, Info, CheckCircle, Shield, FileText, Search } from 'lucide-react';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';
import { toast } from 'sonner';

// AI yorumlarından PDF'te aranabilir anahtar bir ifade çıkar
function getSearchChunk(text) {
  const clean = String(text || '').replace(/^[-•●]\s*/, '').trim();

  // 1) Tırnak içindeki ifadeleri tercih et (genellikle PDF'ten alıntı)
  const quoted = clean.match(/[""''"']([^""''"']{4,80})[""''"']/);
  if (quoted) return quoted[1].trim();

  // 2) Yüzde / tutar gibi sayısal ifadeleri çevreleyen kelimelerle al
  const pctMatch = clean.match(/([%‰]\s*\d+([.,]\d+)?|\d+([.,]\d+)?\s*[%‰])/);
  if (pctMatch) {
    const idx = clean.indexOf(pctMatch[0]);
    // Sayının etrafındaki ~50 karakteri al
    const start = Math.max(0, idx - 25);
    const end = Math.min(clean.length, idx + pctMatch[0].length + 25);
    return clean.slice(start, end).trim();
  }

  // 3) "Klozu", "Teminatı", "Muafiyet" gibi anahtar terimlerin etrafını al
  const keywordMatch = clean.match(/([A-ZÇĞİÖŞÜ][a-zçğıöşü]+\s+(Klozu|Teminat[ıi]|Muafiyet[i]?|Şart[ıı]?|İndirim[i]?))/);
  if (keywordMatch) return keywordMatch[1].trim();

  // 4) Çok uzunsa ilk anlamlı 6-8 kelimeyi al (yorumun başı genelde konuyu içerir)
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 8) return clean.slice(0, 80);
  return words.slice(0, 6).join(' ');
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
  const searchText = quote || getSearchChunk(getInsightText(item));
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

export default function AiInsightsPanel({ record, onSearchInPdf }) {
  const extractedData = record?.extracted_data || {};
  const insights = extractedData._ai_insights || null;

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
    amber: { border: 'border-amber-300', bg: 'bg-amber-50', icon: 'text-amber-700', title: 'text-amber-800' },
    blue: { border: 'border-blue-300', bg: 'bg-blue-50', icon: 'text-blue-700', title: 'text-blue-800' },
    emerald: { border: 'border-emerald-300', bg: 'bg-emerald-50', icon: 'text-emerald-700', title: 'text-emerald-800' },
  };

  const hasAnySpecial = SPECIAL_SECTIONS.some(s => getSpecialValue(s.id));

  // Build available tabs
  const availableTabs = [];
  if (hasAnyInsight) availableTabs.push({ id: 'ai', label: 'YZ Analizi', icon: BrainCircuit, color: 'purple' });
  SPECIAL_SECTIONS.forEach(section => {
    let value = getSpecialValue(section.id);
    if (section.id === 'ozel_sartlar') value = filterOzelSartlar(value);
    if (value) availableTabs.push({ ...section, value });
  });

  const [activeTab, setActiveTab] = useState(availableTabs[0]?.id || 'ai');
  const currentTab = availableTabs.find(t => t.id === activeTab) || availableTabs[0];

  if (availableTabs.length === 0) {
    return (
      <div className="border border-dashed border-purple-200 bg-purple-50/30 rounded-lg p-4 text-center">
        <div className="flex items-center justify-center gap-2 text-purple-400 mb-1">
          <BrainCircuit className="w-4 h-4" />
          <span className="text-sm font-medium">Yapay Zeka Analizi</span>
        </div>
        <p className="text-xs text-purple-400">PDF analizi yapıldığında otomatik olarak burada görünecek</p>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {/* Tab Buttons */}
      <div className="flex border-b border-border overflow-x-auto -mx-1 px-1 scrollbar-thin">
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

      {/* Tab Content */}
      <div className="pt-3 min-w-0">
        {/* YZ Analizi Tab */}
        {currentTab?.id === 'ai' && hasAnyInsight && (
          <div className="border-2 border-purple-200 bg-purple-50/60 rounded-lg p-4 space-y-2">
            {insights.warnings?.map((w, i) => (
              <div key={`w-${i}`} onClick={() => handleInsightClick(w, onSearchInPdf)} className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md p-3 cursor-pointer hover:bg-amber-100 active:scale-[0.99] transition-all group">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-900 flex-1">{getInsightText(w)}</p>
                <Search className="w-3.5 h-3.5 text-amber-600 opacity-0 group-hover:opacity-80 mt-0.5 shrink-0 transition-opacity" />
              </div>
            ))}
            {insights.info?.map((item, i) => (
              <div key={`i-${i}`} onClick={() => handleInsightClick(item, onSearchInPdf)} className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-md p-3 cursor-pointer hover:bg-blue-100 active:scale-[0.99] transition-all group">
                <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <p className="text-sm text-blue-900 flex-1">{getInsightText(item)}</p>
                <Search className="w-3.5 h-3.5 text-blue-600 opacity-0 group-hover:opacity-80 mt-0.5 shrink-0 transition-opacity" />
              </div>
            ))}
            {insights.ok?.map((item, i) => (
              <div key={`o-${i}`} onClick={() => handleInsightClick(item, onSearchInPdf)} className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-md p-3 cursor-pointer hover:bg-green-100 active:scale-[0.99] transition-all group">
                <CheckCircle className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                <p className="text-sm text-green-900 flex-1">{getInsightText(item)}</p>
                <Search className="w-3.5 h-3.5 text-green-600 opacity-0 group-hover:opacity-80 mt-0.5 shrink-0 transition-opacity" />
              </div>
            ))}
          </div>
        )}

        {/* Special Section Tabs */}
        {SPECIAL_SECTIONS.map(section => {
          if (currentTab?.id !== section.id) return null;
          let value = getSpecialValue(section.id);
          if (section.id === 'ozel_sartlar') value = filterOzelSartlar(value);
          if (!value) return null;
          const c = colorMap[section.color];
          return (
            <div key={section.id} className={`border ${c.border} ${c.bg} rounded-lg overflow-hidden min-w-0`}>
              <div className="p-2 text-xs md:text-sm leading-relaxed break-words">
                {formatSpecialContent(value, section.color, onSearchInPdf)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}