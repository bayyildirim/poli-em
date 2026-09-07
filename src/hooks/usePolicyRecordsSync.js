import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { stripHeavyFields } from '@/components/data/policyCacheData';

/**
 * Uygulama genelinde tek bir PolicyRecord aboneliği kurar ve gelen
 * create/update/delete olaylarını doğrudan react-query 'policyRecords'
 * cache'ine yazar. Böylece tüm sayfalar (Poliçeler, Dashboard, Analiz...)
 * sayfa yenilemeye gerek kalmadan kendiliğinden güncellenir.
 *
 * onLockCheck: opsiyonel — true dönerse o anki olay yok sayılır
 * (örn. Poliçeler sayfasındaki retry sırasında cache'in ezilmesini engellemek için).
 */
export function usePolicyRecordsSync(onLockCheck) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = base44.entities.PolicyRecord.subscribe((event) => {
      if (typeof onLockCheck === 'function' && onLockCheck()) return;
      event = { ...event, data: stripHeavyFields(event.data) };

      queryClient.setQueryData(['policyRecords'], (prev) => {
        if (!Array.isArray(prev)) return prev; // henüz yüklenmediyse dokunma
        if (event.type === 'create') {
          if (prev.some(r => r.id === event.data.id)) return prev;
          return [event.data, ...prev];
        }
        if (event.type === 'update') {
          return prev.map(r => {
            if (r.id !== event.id) return r;
            const d = event.data;
            // processing'e geçen kayıtta extracted_data sıfırlanmışsa mevcut veriyi koru
            const keep = d.extraction_status === 'processing'
              && (!d.extracted_data || !Object.keys(d.extracted_data).length)
              && r.extracted_data && Object.keys(r.extracted_data).length > 0;
            return keep ? { ...r, ...d, extracted_data: r.extracted_data } : { ...r, ...d };
          });
        }
        if (event.type === 'delete') {
          return prev.filter(r => r.id !== event.id);
        }
        return prev;
      });
    });
    return unsubscribe;
  }, [queryClient, onLockCheck]);
}