import React from 'react';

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
export function formatSpecialContent(value, color = 'amber') {
  if (value === null || value === undefined) return null;

  const colorMap = {
    amber: { text: 'text-amber-900', bullet: 'bg-amber-400', exBg: 'bg-red-50', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
    blue: { text: 'text-blue-900', bullet: 'bg-blue-400', exBg: 'bg-red-50', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
    emerald: { text: 'text-emerald-900', bullet: 'bg-emerald-400', exBg: 'bg-red-50', exBorder: 'border-red-200', exText: 'text-red-800', exBullet: 'bg-red-400' },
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

  // Split into lines — handle literal \n as well as real newlines
  const lines = raw.split(/\\n|\n/).map(l => l.trim()).filter(Boolean);

  if (lines.length === 0) return null;

  // Check if any line looks like a table (pipe-separated)
  const isTable = lines.some(l => l.includes('|') && l.split('|').length >= 3);

  if (isTable) {
    return renderTable(lines, c);
  }

  // Render as list items
  return (
    <ul className="space-y-1.5">
      {lines.map((line, idx) => {
        // Check for bold header (### or **text**)
        const headerMatch = line.match(/^###?\s*(.+)/) || line.match(/^\*\*(.+?)\*\*:?$/);
        const isException = isExceptionText(line);

        if (headerMatch) {
          return (
            <li key={idx} className={`font-bold text-sm mt-2 ${isException ? c.exText : c.text}`}>
              {headerMatch[1].replace(/\*\*/g, '')}
            </li>
          );
        }

        // Clean leading bullet markers
        const cleanLine = line.replace(/^[-•●]\s*/, '');
        const exception = isException;

        if (exception) {
          return (
            <li key={idx} className={`flex gap-2 items-start ${c.exBg} ${c.exBorder} border rounded-md px-2.5 py-1.5`}>
              <span className={`w-1.5 h-1.5 rounded-full ${c.exBullet} mt-1.5 shrink-0`} />
              <span className={`text-xs leading-relaxed ${c.exText} font-medium`}>{cleanLine}</span>
            </li>
          );
        }

        return (
          <li key={idx} className="flex gap-2 items-start">
            <span className={`w-1.5 h-1.5 rounded-full ${c.bullet} mt-1.5 shrink-0`} />
            <span className={`text-xs leading-relaxed ${c.text}`}>{cleanLine}</span>
          </li>
        );
      })}
    </ul>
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
    <div className="overflow-x-auto rounded-md border border-current/10">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-black/5">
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
              <tr key={ri} className={exception ? `${c.exBg}` : (ri % 2 === 0 ? 'bg-white/50' : '')}>
                {row.map((cell, ci) => (
                  <td key={ci} className={`px-2 py-1.5 ${exception ? c.exText + ' font-medium' : c.text}`}>{cell}</td>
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