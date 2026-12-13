import { Loader2 } from 'lucide-react';

export default function BranchDetailTableCard({ loading, branchTableStats, allStatusTotals, mask, formatPrim }) {
  const totalPrim = branchTableStats.reduce((s, b) => s + b.prim, 0);

  return (
    <div className="sv-card sv-a sv-d7">
      <h2>Şube Detay Tablosu</h2>
      <div style={{ overflowX: 'auto' }}>
        <table className="sv-tbl">
          <thead>
            <tr>
              <th>Şube</th>
              <th>Top.</th>
              <th>Ok</th>
              <th>Bek.</th>
              <th>Hata</th>
              <th>Brüt Prim</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '32px 0' }}>
                  <Loader2 className="h-6 w-6 animate-spin" style={{ color: '#FF7A59', margin: '0 auto' }} />
                </td>
              </tr>
            ) : branchTableStats.map(branch => (
              <tr key={branch.id}>
                <td>{branch.name}</td>
                <td>{mask(branch.total.toLocaleString('tr-TR'))}</td>
                <td>{mask(branch.completed.toLocaleString('tr-TR'))}</td>
                <td>{mask(branch.pending.toLocaleString('tr-TR'))}</td>
                <td>{mask(branch.failed.toLocaleString('tr-TR'))}</td>
                <td>{mask(formatPrim(branch.prim))}</td>
              </tr>
            ))}
            <tr>
              <td style={{ color: '#FF7A59' }}>Toplam</td>
              <td>{mask(allStatusTotals.total.toLocaleString('tr-TR'))}</td>
              <td>{mask(allStatusTotals.completed.toLocaleString('tr-TR'))}</td>
              <td>{mask(allStatusTotals.pending.toLocaleString('tr-TR'))}</td>
              <td>{mask(allStatusTotals.failed.toLocaleString('tr-TR'))}</td>
              <td>{mask(formatPrim(totalPrim))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}