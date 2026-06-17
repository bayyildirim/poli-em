import React from 'react';
import { toast } from 'sonner';
import { Copy, Search } from 'lucide-react';

function getSearchChunk(text) {
  const clean = text.replace(/^[-•●]\s*/, '').trim();
  // Send the full text for phrase-based matching in PDF.js
  // Limit to ~80 chars to avoid overly long queries that fail to match due to line breaks in PDF
  if (clean.length <= 80) return clean;
  // Take enough words to form a unique phrase (~80 chars)
  const words = clean.split(/\s+/);
  let result = '';
  for (const w of words) {
    if (result.length + w.length + 1 > 80) break;
    result += (result ? ' ' : '') + w;
  }
  return result || clean.slice(0, 80);
}

// Aynı maddeye kaç kez tıklandığını izle — sırayla farklı eşleşmelere git
const clickCounts = new Map();

function getNthSearchChunk(text, n) {
  const clean = String(text || '').replace(/^[-•●]\s*/, '').trim();
  if (!clean) return '';
  const words = clean.split(/\s+/).filter(Boolean);
  // n=0: tam metin (ilk eşleşme)
  // n=1,2,3...: metnin daha sonraki bir parçasından başla → farklı eşleşme bulur
  if (n === 0) return getSearchChunk(clean);
  // Her tıklamada ~3 kelime kaydır
  const skipWords = Math.min(n * 3, Math.max(0, words.length - 3));
  const sliced = words.slice(skipWords).join(' ');
  return getSearchChunk(sliced || clean);
}

function handleItemClick(text, onSearchInPdf) {
  const key = String(text || '');
  const prev = clickCounts.get(key) || 0;
  // Diğer maddelere tıklanmışsa bu maddenin sayacı sıfırlanmaz; ama aynı sayfada
  // birden fazla madde var — sadece bu maddenin sayacını artır.
  const next = prev + 1;
  clickCounts.set(key, next);
  // Bir başka maddeye tıklanırsa sayaç bu madde için kalır; yeni maddenin kendi sayacı 1'den başlar
  const matchIndex = next - 1; // 0,1,2,...
  const searchText = getNthSearchChunk(text, matchIndex);

  if (onSearchInPdf) {
    onSearchInPdf(searchText);
    if (matchIndex > 0) {
      toast.info(`${matchIndex + 1}. eşleşme aranıyor`, { duration: 1500 });
    }
  } else {
    navigator.clipboard.writeText(searchText).then(() => {
      toast.success('Panoya kopyalandı — PDF\'te Ctrl+F ile arayın', { duration: 2500 });
    }).catch(() => {});
  }
}

const EXCEPTION_KEYWORDS = [
  'istisna', 'hariç', 'haricinde', 'kapsam dışı', 'kapsam dışıdır',
  'teminat dışı', 'teminat dışıdır', 'teminat harici', 'teminat haricinde',
  'teminat haricidır', 'teminat haricidir', 'sigorta dışı',
  'kapsamamaktadır', 'karşılanmaz', 'ödenmez',
  'muaf', 'muafiyet',
];

function isExceptionText(text) {
  if (!text) return false;
  const lower = text.toLocaleLowerCase('tr-TR');
  return EXCEPTION_KEYWORDS.some(kw => lower.includes(kw));
}

/**
 * Parse a value (string / array / object) into structured lines and render
 * with list bullets, table support, bold headers, and exception highlighting.
 *
 * @param {any} value - extracted field value
 * @param {string} color - 'amber' | 'blue' | 'emerald' (base palette for normal text)
 */
export function formatSpecialContent(value, color = 'amber', onSearchInPdf = null) {
  if (value === null || value === undefined) return null;

  const colorMap = {
    amber: { text: 'text-amber-900', bullet: 'bg-amber-400', exBg: 'bg-muted/40', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
    blue: { text: 'text-blue-900', bullet: 'bg-blue-400', exBg: 'bg-muted/40', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
    emerald: { text: 'text-emerald-900', bullet: 'bg-emerald-400', exBg: 'bg-muted/40', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
  };
  const c = colorMap[color] || colorMap.amber;

  // Normalize value to string
  let raw = '';
  if (typeof value === 'string') {
    raw = value;
  } else if (Array.isArray(value)) {
    raw = value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join('\n');
  } else if (typeof value === 'object') {
    raw = JSON.stringify(value, null, 2);
  } else {
    raw = String(value);
  }

  // Pre-process: split inline ### sections and " - " delimited items into real lines
  // Also split comma-separated "KEY: VALUE" patterns (e.g. teminat lists)
  let processed = raw
    .replace(/\s*###\s*/g, '\n###')           // ### before becomes newline + header
    .replace(/\s+-\s+/g, '\n- ');             // " - " separators become newline items

  // Detect comma-separated "KEY: value, KEY: value" pattern on a single line
  // Split them into separate lines for proper list rendering
  const lines = processed.split(/\\n|\n/).map(l => l.trim()).filter(Boolean);
  const expandedLines = [];
  for (const line of lines) {
    // Check if line has multiple "KEY: value" pairs separated by commas
    // Split by comma but NOT when comma is between digits (e.g. 1.000,00)
    const kvSegments = line.split(/,(?!\d)\s*/).filter(Boolean);
    const kvPattern = /^[A-ZÇĞİÖŞÜa-zçğıöşü0-9\s\-_.()\/]+:\s*.+/;
    const kvCount = kvSegments.filter(s => kvPattern.test(s.trim())).length;
    if (kvSegments.length >= 3 && kvCount >= kvSegments.length * 0.5) {
      // This is a comma-separated KV list — expand each segment to its own line
      for (const seg of kvSegments) {
        const trimmed = seg.trim();
        if (trimmed) expandedLines.push(trimmed);
      }
    } else {
      expandedLines.push(line);
    }
  }
  const preprocessed = expandedLines;

  if (preprocessed.length === 0) return null;

  // Check if any line looks like a table (pipe-separated)
  const isTable = preprocessed.some(l => l.includes('|') && l.split('|').length >= 3);

  if (isTable) {
    return renderTable(preprocessed, c);
  }

  // Detect if we have "key: value" pattern lines (e.g. "İMM ... : 3.000.000 TL")
  // which are better rendered as a table
  const kvLines = preprocessed.filter(l => !l.startsWith('###'));
  const kvPattern = /^(.+?):\s*(.+)$/;
  const kvMatches = kvLines.filter(l => {
    const clean = l.replace(/^[-•●]\s*/, '');
    return kvPattern.test(clean) && /\d/.test(clean);
  });
  const hasKeyValueStructure = kvMatches.length >= 3 && kvMatches.length >= kvLines.length * 0.4;

  // Build structured sections: [{header?, items[]}]
  const sections = [];
  let currentSection = { header: null, items: [] };

  for (const line of preprocessed) {
    const headerMatch = line.match(/^###?\s*(.+)/) || line.match(/^\*\*(.+?)\*\*:?$/);
    if (headerMatch) {
      if (currentSection.header || currentSection.items.length > 0) {
        sections.push(currentSection);
      }
      currentSection = { header: headerMatch[1].replace(/\*\*/g, ''), items: [] };
    } else {
      const cleanLine = line.replace(/^[-•●]\s*/, '');
      if (cleanLine) currentSection.items.push(cleanLine);
    }
  }
  if (currentSection.header || currentSection.items.length > 0) {
    sections.push(currentSection);
  }

  // Render sections
  return (
    <div className="space-y-3 min-w-0">
      {sections.map((section, si) => (
        <div key={si} className="min-w-0">
          {section.header && (
            <div className={`font-semibold text-sm mb-2 ${isExceptionText(section.header) ? c.exText : 'text-black'}`}>
              {section.header}
            </div>
          )}
          {hasKeyValueStructure ? (
            renderKVTable(section.items, c, onSearchInPdf)
          ) : (
            <div className="space-y-1.5">
              {section.items.map((item, idx) => {
                const exception = isExceptionText(item);
                return (
                  <div key={idx} onClick={() => handleItemClick(item, onSearchInPdf)} className={`flex items-start gap-2 rounded-md border p-2 md:p-3 cursor-pointer hover:opacity-80 active:scale-[0.99] transition-all group min-w-0 ${
                    exception
                      ? `${c.exBg} ${c.exBorder}`
                      : `bg-muted/40 border-current/10`
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${exception ? c.exBullet : c.bullet} mt-1.5 shrink-0`} />
                    <p className={`text-xs md:text-sm leading-relaxed flex-1 min-w-0 break-words ${exception ? `${c.exText} font-medium` : c.text}`}>{item}</p>
                    {onSearchInPdf
                      ? <Search className="w-3.5 h-3.5 text-primary opacity-0 group-hover:opacity-80 mt-0.5 shrink-0 transition-opacity" />
                      : <Copy className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-60 mt-0.5 shrink-0 transition-opacity" />
                    }
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function renderKVTable(items, c, onSearchInPdf) {
  const kvPattern = /^(.+?):\s*(.+)$/;
  const rows = [];
  const plainItems = [];

  for (const item of items) {
    const match = item.match(kvPattern);
    if (match && /\d/.test(item)) {
      rows.push({ label: match[1].trim(), value: match[2].trim() });
    } else {
      plainItems.push(item);
    }
  }

  return (
    <div className="space-y-2">
      {plainItems.length > 0 && (
        <ul className="space-y-1">
          {plainItems.map((item, i) => (
            <li key={i} onClick={() => handleItemClick(item, onSearchInPdf)} className="flex gap-2 items-start cursor-pointer hover:opacity-80 transition-opacity group min-w-0">
              <span className={`w-2 h-2 rounded-full ${c.bullet} mt-1.5 shrink-0`} />
              <span className={`text-xs md:text-sm leading-relaxed flex-1 min-w-0 break-words ${c.text}`}>{item}</span>
              {onSearchInPdf
                ? <Search className="w-3 h-3 text-primary opacity-0 group-hover:opacity-80 mt-0.5 shrink-0 transition-opacity" />
                : <Copy className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-60 mt-0.5 shrink-0 transition-opacity" />
              }
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <div className="space-y-1.5">
          {rows.map((row, ri) => {
            const rowText = `${row.label} ${row.value}`;
            const exception = isExceptionText(rowText);
            return (
              <div key={ri} onClick={() => handleItemClick(row.label, onSearchInPdf)} className={`rounded-md border px-2.5 py-2 cursor-pointer hover:opacity-80 active:scale-[0.99] transition-all group min-w-0 ${exception ? `${c.exBg} ${c.exBorder}` : 'bg-card border-current/10'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] md:text-xs font-bold uppercase tracking-wide mb-0.5 text-foreground break-words min-w-0 flex-1">{row.label}</div>
                  {onSearchInPdf
                    ? <Search className="w-3 h-3 text-primary opacity-0 group-hover:opacity-80 shrink-0 transition-opacity" />
                    : <Copy className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-60 shrink-0 transition-opacity" />
                  }
                </div>
                <div className={`text-xs md:text-sm leading-relaxed break-words ${exception ? c.exText + ' font-medium' : c.text}`}>{row.value}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function renderTable(lines, c) {
  const rows = lines
    .filter(l => l.includes('|'))
    .map(l => l.split('|').map(cell => cell.trim()).filter(Boolean));

  if (rows.length === 0) return null;

  const headerRow = rows[0];
  const isSeparator = (row) => row.every(cell => /^[-:]+$/.test(cell));
  const dataRows = rows.slice(1).filter(row => !isSeparator(row));

  return (
    <div className="rounded-md border border-current/10 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/40">
            {headerRow.map((cell, i) => (
              <th key={i} className={`px-2 py-1.5 text-left font-semibold ${c.text}`}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataRows.map((row, ri) => {
            const rowText = row.join(' ');
            const exception = isExceptionText(rowText);
            return (
              <tr key={ri} className={exception ? `${c.exBg}` : (ri % 2 === 0 ? 'bg-card' : '')}>
                {row.map((cell, ci) => (
                  <td key={ci} className={`px-2 py-1.5 break-words ${exception ? c.exText + ' font-medium' : c.text}`}>{cell}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default formatSpecialContent;