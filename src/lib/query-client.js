import { QueryClient } from '@tanstack/react-query';
import { indexedQueryPersister } from '@/components/data/indexedQueryPersister';
import { isReadVolumeError, stripHeavyFields, hasPolicyRecordsSynced } from '@/components/data/policyCacheData';

// Kod düzenlemeleri (HMR) sırasında bellekteki 18 bin kaydın sıfırlanmasını önlemek için tekil örnek korunur
export const queryClientInstance =
	globalThis.__POLICEM_QUERY_CLIENT__ ||
	(globalThis.__POLICEM_QUERY_CLIENT__ = new QueryClient({
		defaultOptions: {
			queries: {
				refetchOnWindowFocus: false,
				retry: (count, error) => !isReadVolumeError(error) && count < 1,
				staleTime: 1000 * 60 * 60 * 12,
				gcTime: 1000 * 60 * 60 * 12,
			},
		},
	}));

// Kapalıyken kaçırılan olayları oturum başına yalnızca ilk ekran açılışında yakala;
// sonraki sayfa geçişlerinde canlı abonelik (usePolicyRecordsSync) veriyi güncel tutar.
queryClientInstance.setQueryDefaults(['policyRecords'], {
  refetchOnMount: () => (hasPolicyRecordsSynced() ? false : 'always'),
});

if (globalThis.__POLICEM_SYNC_REV__ !== '2026-12-13-insured-fix') {
  globalThis.__POLICEM_SYNC_REV__ = '2026-12-13-insured-fix';
  if (queryClientInstance.getQueryData(['policyRecords'])) {
    queryClientInstance.invalidateQueries({ queryKey: ['policyRecords'] });
  }
}

// localStorage kapasitesini büyütmek tarayıcı kotasını değiştirmez.
// Büyük poliçe önbelleğini IndexedDB'de tut; geri yüklemeyi Provider yönetir.
export const queryPersistenceOptions = {
  persister: indexedQueryPersister,
  maxAge: 1000 * 60 * 60 * 24,
  dehydrateOptions: {
    shouldDehydrateQuery: query => {
      const key = query.queryKey?.[0];
      if (key === 'commissionRecords' || key === 'bankTransactions' || key === 'reconciliationFiles') {
        return false;
      }
      return query.state.data !== undefined;
    },
    shouldDehydrateMutation: () => false,
    serializeData: data => Array.isArray(data) ? data.map(stripHeavyFields) : data,
  },
};