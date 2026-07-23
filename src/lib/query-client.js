import { QueryClient } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
			staleTime: 1000 * 60 * 5, // 5 dk boyunca önbellek taze sayılır, sayfalar anında açılır
			gcTime: 1000 * 60 * 15, // 15 dk — kullanılmayan sorgular RAM'den temizlensin (bellek tasarrufu)
		},
	},
});

// Eski/bozuk (ör. eski sürümde ağır kayıtlarla şişmiş) önbelleği temizle —
// aksi halde restore sırasında uygulama sonsuz "yükleniyor" durumunda kalabiliyor.
try {
	const cached = window.localStorage.getItem('POLICEVERI_QUERY_CACHE');
	if (cached && cached.length > 2_500_000) {
		window.localStorage.removeItem('POLICEVERI_QUERY_CACHE');
	}
} catch {
	try { window.localStorage.removeItem('POLICEVERI_QUERY_CACHE'); } catch { /* ignore */ }
}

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
	dehydrateOptions: {
		// Ağır 'policyRecords' sorgusunu localStorage'a YAZMA — kota (quota) aşımı
		// localStorage'ı bozup uygulamanın sonsuz "yükleniyor" durumunda kalmasına yol açıyordu.
		shouldDehydrateQuery: (query) => {
			const key = query.queryKey?.[0];
			return key !== 'policyRecords';
		},
	},
});