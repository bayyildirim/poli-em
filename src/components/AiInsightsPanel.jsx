import { useState } from 'react';
import { BrainCircuit, AlertTriangle, Info, CheckCircle, Shield, FileText } from 'lucide-react';
import { formatSpecialContent } from '@/components/shared/SpecialFieldContent.jsx';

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

export default function AiInsightsPanel({ record }) {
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
    <div className="space-y-3">
      {/* YZ Analizi */}
      {hasAnyInsight && (
        <div className="border-2 border-purple-200 bg-purple-50/60 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-1.5 mb-1">
            <BrainCircuit className="w-3.5 h-3.5 text-purple-700" />
            <span className="text-xs font-semibold text-purple-800">YZ Analizi</span>
          </div>
          {insights.warnings?.map((w, i) => (
            <div key={`w-${i}`} className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md p-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-900">{w}</p>
            </div>
          ))}
          {insights.info?.map((item, i) => (
            <div key={`i-${i}`} className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-md p-2">
              <Info className="w-3.5 h-3.5 text-blue-600 mt-0.5 shrink-0" />
              <p className="text-xs text-blue-900">{item}</p>
            </div>
          ))}
          {insights.ok?.map((item, i) => (
            <div key={`o-${i}`} className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-md p-2">
              <CheckCircle className="w-3.5 h-3.5 text-green-600 mt-0.5 shrink-0" />
              <p className="text-xs text-green-900">{item}</p>
            </div>
          ))}
        </div>
      )}

      {/* Özel Alanlar - hepsi birden görünür */}
      {SPECIAL_SECTIONS.map(section => {
        let value = getSpecialValue(section.id);
        if (section.id === 'ozel_sartlar') value = filterOzelSartlar(value);
        if (!value) return null;
        const c = colorMap[section.color];
        const Icon = section.icon;
        return (
          <div key={section.id} className={`border ${c.border} ${c.bg} rounded-lg`}>
            <div className={`flex items-center gap-1.5 px-3 pt-3 pb-1 ${c.title}`}>
              <Icon className="w-3.5 h-3.5" />
              <span className="text-xs font-semibold">{section.label}</span>
            </div>
            <div className="px-3 pb-3 text-xs leading-relaxed">
              {formatSpecialContent(value, section.color)}
            </div>
          </div>
        );
      })}
    </div>
  );
}