const MEDALS = ['sv-m1', 'sv-m2', 'sv-m3', 'sv-m4'];

export default function BranchRankBars({ items = [], mask, formatPrim, showRank = false, compactName = false }) {
  const max = Math.max(...items.map(i => Math.abs(i.prim || 0)), 0) || 1;

  return (
    <div>
      {items.map((item, i) => (
        <div key={item.id || item.name} className={showRank ? 'sv-rank' : 'sv-hr'}>
          {showRank && <div className="sv-rn">{i + 1}</div>}
          <div className={`sv-med ${MEDALS[i % MEDALS.length]}`}>
            {String(item.name || '?').charAt(0).toLocaleUpperCase('tr-TR')}
          </div>
          <div className={`sv-rname${compactName ? ' sv-rname-sm' : ''}`}>{item.name}</div>
          <div className="sv-bar">
            <div className="sv-fill" style={{ width: `${Math.max(2, (Math.abs(item.prim || 0) / max) * 100)}%` }} />
          </div>
          <div className="sv-lbl">{mask(formatPrim(item.prim || 0))}</div>
        </div>
      ))}
    </div>
  );
}