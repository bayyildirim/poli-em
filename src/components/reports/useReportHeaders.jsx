import { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';

export const DEFAULT_HEADERS = {
  company: 'Şirket',
  policyCount: 'Adet',
  cancelCount: 'İptal Adet',
  cancelPremium: 'İptal Prim',
  netPremium: 'Net Prim',
};

const SETTINGS_KEY = 'monthly_report_headers';

export function useReportHeaders() {
  const [headers, setHeaders] = useState(DEFAULT_HEADERS);
  const [settingId, setSettingId] = useState(null);

  useEffect(() => {
    (async () => {
      const rows = await base44.entities.AppSettings.filter({ key: SETTINGS_KEY });
      if (rows.length > 0) {
        setSettingId(rows[0].id);
        try {
          setHeaders({ ...DEFAULT_HEADERS, ...JSON.parse(rows[0].value) });
        } catch {
          // ignore
        }
      }
    })();
  }, []);

  const saveHeaders = useCallback(async (newHeaders) => {
    const value = JSON.stringify(newHeaders);
    if (settingId) {
      await base44.entities.AppSettings.update(settingId, { value });
    } else {
      const created = await base44.entities.AppSettings.create({ key: SETTINGS_KEY, value });
      setSettingId(created.id);
    }
    setHeaders(newHeaders);
  }, [settingId]);

  return { headers, saveHeaders };
}