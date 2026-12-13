import { QueryClient } from '@tanstack/react-query';
import { indexedQueryPersister } from '@/components/data/indexedQueryPersister';
import { isReadVolumeError, stripHeavyFields, hasPolicyRecordsSynced } from '@/components/data/policyCacheData';

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: (count, error) => !isReadVolumeError(error) && count < 1,
			// Poliçe kayıtları canlı abonelik (usePolicyRecordsSync) ile anında güncellendiği
			// için sık yeniden çekmeye gerek yok. Kısa staleTime, 11 bin kaydın gün içinde
			// onlarca kez baştan okunmasına ve hesabın okuma hacmi kotasının dolmasına
			// yol açıyordu — 12 saate çıkarıldı, veri tazeliği abonelikten geliyor.
			staleTime: 1000 * 60 * 60 * 12,
			gcTime: 1000 * 60 * 60 * 12,
		},
	},
});

// Kapalıyken kaçırılan olayları oturum başına yalnızca ilk ekran açılışında yakala;
// sonraki sayfa geçişlerinde canlı abonelik (usePolicyRecordsSync) veriyi güncel tutar.
queryClientInstance.setQueryDefaults(['policyRecords'], {
  refetchOnMount: () => (hasPolicyRecordsSynced() ? false : 'always'),
});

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