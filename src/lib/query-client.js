import { QueryClient } from '@tanstack/react-query';


export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
			staleTime: 1000 * 60 * 5, // 5 dk boyunca önbellek taze sayılır, sayfalar anında açılır
			gcTime: 1000 * 60 * 30, // 30 dk önbellekte tut
		},
	},
});