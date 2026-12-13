import React, { useState } from 'react';
import { AlertTriangle, Eye, ChevronDown, ChevronRight } from 'lucide-react';

/**
 * Poliçe yerine "Teklif" belgesi yüklenen kayıtları dashboard'da uyarı olarak listeler.
 */
export default function TeklifBelgesiAlert({ records, onView }) {
  const [expanded, setExpanded] = useState(true);

  // Poliçe numarası olan kayıtlar gerçek poliçedir; teklif olarak gösterilmez.
  const teklifRecords = (records || []).filter(
    r => r.extracted_data?._is_teklif && !r.extracted_data?.police_no && !r.extracted_data?.dask_police_no
  );

  if (teklifRecords.length === 0) return null;

  return (
    <div className="sv-alert sv-a">
      <div className="sv-alert-head">
        <span className="sv-alert-ico">
          <AlertTriangle className="w-4 h-4" />
        </span>
        <span className="sv-alert-title">Poliçe yerine teklif belgesi yüklenen kayıtlar</span>
        <span className="sv-alert-pill">{teklifRecords.length} kayıt</span>
        <button
          type="button"
          className="sv-alert-toggle"
          onClick={() => setExpanded(e => !e)}
          title={expanded ? 'Gizle' : 'Göster'}
        >
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
      </div>
      <p className="sv-alert-note">
        Aşağıdaki belgeler poliçe yerine teklif olarak yüklenmiş. Poliçenin aslını yüklemeniz önerilir.
      </p>
      {expanded && (
        <div className="sv-alert-list">
          {teklifRecords.map((r) => (
            <div key={r.id} className="sv-alert-item">
              <div className="sv-alert-body">
                <div className="sv-alert-fn" title={r.file_name}>{r.file_name}</div>
                <div className="sv-alert-meta">
                  {r.branch_name} • {r.company_name || '-'}
                  {r.extracted_data?.description && <span> • {r.extracted_data.description}</span>}
                </div>
                <div className="sv-alert-path" title={r.folder_path || 'Klasör bilgisi yok'}>
                  {r.folder_path || 'Klasör bilgisi yok'}
                </div>
              </div>
              <button
                type="button"
                className="sv-alert-eye"
                onClick={() => onView(r)}
                title="Görüntüle"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}