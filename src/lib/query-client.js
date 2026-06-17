import { QueryClient } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
			staleTime: 1000 * 60 * 5, // 5 dk boyunca önbellek taze sayılır, sayfalar anında açılır
			gcTime: 1000 * 60 * 60 * 24, // 24 saat — kalıcı önbellekle uyumlu olması için uzun tutuldu
		},
	},
});

// Önbelleği localStorage'a yazar — kod düzenlemesi / yeniden başlatma sonrası
// veri RAM'den uçsa bile diskten anında geri yüklenir, uzun bekleme olmaz.
const queryPersister = createSyncStoragePersister({
	storage: window.localStorage,
	key: 'POLICEVERI_QUERY_CACHE',
	throttleTime: 1000,
});

persistQueryClient({
	queryClient: queryClientInstance,
	persister: queryPersister,
	maxAge: 1000 * 60 * 60 * 24,
});