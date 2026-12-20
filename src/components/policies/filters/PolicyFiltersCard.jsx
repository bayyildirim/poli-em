import { Search, RotateCcw, Sparkles, CalendarDays, Building2, FileText } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import CompanyLogo from '@/components/CompanyLogo';
import FilterGroup from './FilterGroup';

const TRIGGER = 'w-full h-8 md:h-9 text-xs md:text-sm';
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const branchRank = (name) => {
  const n = String(name || '').toLocaleUpperCase('tr-TR');
  if (n === 'MERKEZ') return 0;
  if (n.startsWith('TSY')) return 1;
  if (n.includes('ŞUBE')) return 2;
  return 3;
};

function SimpleSelect({ value, onChange, placeholder, children, className = '' }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={`${TRIGGER} ${className}`}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="max-h-[28rem]">{children}</SelectContent>
    </Select>
  );
}

export default function PolicyFiltersCard({ v, set, onDatePreset, onReset, options, user, actions }) {
  const { availableYears, branches, availableFolders, companies, globalMainTypes, policyTypes, availableZeyilNos, availableUploaders } = options;

  const isAdminOrMerkez = user?.role === 'admin' || (user?.branch_name || user?.data?.branch_name) === 'MERKEZ';
  const extraIds = user?.extra_branch_ids || user?.data?.extra_branch_ids || [];
  const allowedIds = new Set([user?.branch_id || user?.data?.branch_id, ...extraIds].filter(Boolean));
  const showAllBranches = isAdminOrMerkez || extraIds.length > 0;
  const visibleBranches = branches
    .filter(b => isAdminOrMerkez || allowedIds.has(b.id))
    .slice()
    .sort((a, b) => (branchRank(a.name) - branchRank(b.name)) || String(a.name || '').localeCompare(String(b.name || ''), 'tr'));

  const activeCount = [
    v.search, v.newOnly,
    ...['year', 'month', 'datePreset', 'branch', 'folder', 'company', 'type', 'documentType', 'zeyil', 'zeyilNo', 'description', 'uploader', 'status']
      .map(k => v[k] !== 'all'),
  ].filter(Boolean).length;

  const uniqueTypes = policyTypes.reduce((acc, pt) => {
    if (!acc.find(p => p.name === pt.name)) acc.push(pt);
    return acc;
  }, []);

  return (
    <Card className="pol-card border border-border">
      <CardContent className="p-2.5 md:p-4 space-y-3">
        <div className="policy-compact-filters flex flex-wrap items-center gap-2">
          <div className="hidden md:block relative flex-1 min-w-64 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Sigortalı, poliçe no, plaka, dosya adı ara..." className="pl-9 h-9 text-sm w-full" value={v.search} onChange={e => set.search(e.target.value)} />
          </div>
          <span className="text-xs text-muted-foreground self-center">
            {activeCount > 0 ? <><b className="text-primary">{activeCount}</b> filtre aktif</> : 'Filtre yok'}
          </span>
          <Button variant="outline" size="sm" onClick={onReset} disabled={activeCount === 0} className="gap-1 text-xs h-8 md:h-9" title="Tüm filtreleri sıfırla">
            <RotateCcw className="w-3.5 h-3.5" /> Sıfırla
          </Button>
          {actions && <div className="col-span-2 grid grid-cols-2 gap-2 md:flex md:ml-auto">{actions}</div>}
        </div>

        <div className="grid gap-2.5 md:gap-3 lg:grid-cols-3">
          <FilterGroup title="Tarih" icon={CalendarDays}>
            <SimpleSelect value={v.year} onChange={set.year} placeholder="Yıl">
              <SelectItem value="all">Tüm Yıllar</SelectItem>
              {availableYears.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.month} onChange={set.month} placeholder="Ay">
              <SelectItem value="all">Tüm Aylar</SelectItem>
              {MONTHS_TR.map((m, i) => <SelectItem key={i} value={String(i)}>{m}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.dateField} onChange={set.dateField}>
              <SelectItem value="created">Eklenme Tarihi</SelectItem>
              <SelectItem value="tanzim">Tanzim Tarihi</SelectItem>
            </SimpleSelect>
            <SimpleSelect value={v.datePreset} onChange={onDatePreset} placeholder="Tarih Aralığı">
              <SelectItem value="all">Tüm Tarihler</SelectItem>
              <SelectItem value="today">Bugün</SelectItem>
              <SelectItem value="week">Son 7 Gün</SelectItem>
              <SelectItem value="month">Bu Ay</SelectItem>
              <SelectItem value="lastMonth">Geçen Ay</SelectItem>
              {v.datePreset === 'custom' && <SelectItem value="custom">Özel Aralık</SelectItem>}
            </SimpleSelect>
            <Button variant={v.newOnly ? 'default' : 'outline'} size="sm" onClick={() => set.newOnly(x => !x)} className="w-full gap-1 text-xs h-8 md:h-9" title="Sadece bugün eklenen kayıtları göster">
              <Sparkles className="w-3.5 h-3.5" /> Yeni Eklenen
            </Button>
          </FilterGroup>

          <FilterGroup title="Kapsam" icon={Building2}>
            <SimpleSelect value={v.branch} onChange={set.branch} placeholder="Şube">
              {showAllBranches && <SelectItem value="all">Tüm Şubeler</SelectItem>}
              {isAdminOrMerkez && <SelectItem value="__empty__">Boş Olanlar</SelectItem>}
              {visibleBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.folder} onChange={set.folder} placeholder="Klasör">
              <SelectItem value="all">Tüm Klasörler</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {availableFolders.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.company} onChange={set.company} placeholder="Şirket">
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {companies.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr')).map(c => (
                <SelectItem key={c.id} value={c.id}>
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-lg bg-primary/5 flex items-center justify-center border border-primary/10 overflow-hidden shrink-0">
                      <CompanyLogo name={c.name} className="w-4 h-4" />
                    </div>
                    <span>{c.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SimpleSelect>
            <SimpleSelect value={v.uploader} onChange={set.uploader} placeholder="Ekleyen Kişi">
              <SelectItem value="all">Tüm Ekleyenler</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {availableUploaders.map(u => <SelectItem key={u.email} value={u.email}>{u.name}</SelectItem>)}
            </SimpleSelect>
          </FilterGroup>

          <FilterGroup title="Belge & Durum" icon={FileText}>
            <SimpleSelect value={v.type} onChange={set.type} placeholder="Ana Tür">
              <SelectItem value="all">Tüm Ana Türler</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {globalMainTypes.map(name => <SelectItem key={`global:${name}`} value={`group:${name}`}>{name}</SelectItem>)}
              {globalMainTypes.length > 0 && <hr className="my-1" />}
              {uniqueTypes.map(pt => <SelectItem key={pt.id} value={`name:${pt.name}`}>{pt.name}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.documentType} onChange={set.documentType} placeholder="Poliçe">
              <SelectItem value="all">Tüm Belgeler</SelectItem>
              <SelectItem value="Poliçe">Poliçe</SelectItem>
              <SelectItem value="Zeyil">Zeyil</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
            </SimpleSelect>
            <SimpleSelect value={v.zeyil} onChange={set.zeyil} placeholder="Zeyil">
              <SelectItem value="all">Tüm Zeyiller</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              <SelectItem value="__undefined__">⚠️ Tanımsız Zeyiller</SelectItem>
              <SelectItem value="plus">Artı Primli</SelectItem>
              <SelectItem value="minus">Eksi Primli</SelectItem>
              <SelectItem value="zero">Pirimsiz</SelectItem>
            </SimpleSelect>
            <SimpleSelect value={v.zeyilNo} onChange={set.zeyilNo} placeholder="Z.No">
              <SelectItem value="all">Tüm Z.No</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
              {availableZeyilNos.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SimpleSelect>
            <SimpleSelect value={v.description} onChange={set.description} placeholder="Açıklama">
              <SelectItem value="all">Tüm Açıklamalar</SelectItem>
              <SelectItem value="__filled__">Dolu Olanlar</SelectItem>
              <SelectItem value="__empty__">Boş Olanlar</SelectItem>
            </SimpleSelect>
            <SimpleSelect value={v.status} onChange={set.status} placeholder="Durum">
              <SelectItem value="all">Tüm Durumlar</SelectItem>
              <SelectItem value="incomplete">Tamamlanmayanlar</SelectItem>
              <SelectItem value="retryable">Yeniden Çalıştırılabilir</SelectItem>
              <SelectItem value="completed">Ok</SelectItem>
              <SelectItem value="pending">Bekliyor</SelectItem>
              <SelectItem value="pending_type">Tür Bek</SelectItem>
              <SelectItem value="pending_save">Kaydedilecek</SelectItem>
              <SelectItem value="incomplete_data">Veri Eksik</SelectItem>
              <SelectItem value="processing">İşleniyor</SelectItem>
              <SelectItem value="failed">Hatalı</SelectItem>
              <SelectItem value="duplicate">Mükerrer</SelectItem>
            </SimpleSelect>
          </FilterGroup>
        </div>
      </CardContent>
    </Card>
  );
}