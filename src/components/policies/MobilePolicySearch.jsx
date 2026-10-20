import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

// Mobil görünümde sayfanın üstünde sabit duran poliçe arama alanı
export default function MobilePolicySearch({ search, onSearchChange, resultCount }) {
  return (
    <div className="md:hidden sticky top-0 z-20 -mx-1 px-1 py-1 bg-background/95 backdrop-blur">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Poliçe no, sigortalı, plaka, dosya ara..."
          className="pl-9 pr-9 h-10 text-sm bg-card"
          value={search}
          onChange={e => onSearchChange(e.target.value)}
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-muted-foreground"
            title="Aramayı temizle"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {search.trim() && (
        <p className="mt-1 px-1 text-[11px] text-muted-foreground">
          "{search.trim()}" için {resultCount} sonuç
        </p>
      )}
    </div>
  );
}