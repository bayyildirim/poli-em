import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function ProductionShareTable({
  records,
  branches,
  companies,
  loading,
  getDashboardTypeName,
  getPrimTRY,
  formatPrim,
}) {
  const formatMainTypeLabel = (value = '') => String(value).toLocaleUpperCase('tr-TR');
  const [basis, setBasis] = useState('type');
  const [branchFilter, setBranchFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [mainTypeFilter, setMainTypeFilter] = useState('all');
  const [expandedTypes, setExpandedTypes] = useState({});
  const [expandedBranches, setExpandedBranches] = useState({});

  const hasFilter = branchFilter !== 'all' || companyFilter !== 'all' || mainTypeFilter !== 'all';
  const isTypeExpanded = (key) => hasFilter || !!expandedTypes[key];
  const isBranchExpanded = (key) => hasFilter || !!expandedBranches[key];

  const branchLabel = useMemo(() => {
    if (branchFilter === 'all') return 'Tüm Şubeler';
    return branches.find((b) => b.id === branchFilter)?.name || 'Tüm Şubeler';
  }, [branches, branchFilter]);

  const companyLabel = useMemo(() => {
    if (companyFilter === 'all') return 'Tüm Şirketler';
    return companies.find((c) => c.id === companyFilter)?.name || 'Tüm Şirketler';
  }, [companies, companyFilter]);

  const mainTypeOptions = useMemo(() => {
    const typeMap = new Map();
    records.forEach((r) => {
      const t = getDashboardTypeName(r.policy_type_name);
      if (t) typeMap.set(t, t);
    });
    return Array.from(typeMap.values()).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [records, getDashboardTypeName]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      if (mainTypeFilter !== 'all' && getDashboardTypeName(r.policy_type_name) !== mainTypeFilter) return false;
      return true;
    });
  }, [records, branchFilter, companyFilter, mainTypeFilter, getDashboardTypeName]);

  const totalPrim = useMemo(() => {
    return filteredRecords.reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [filteredRecords, getPrimTRY]);

  // Base total: branch + company filters applied but WITHOUT type filter — for type share calculation
  const baseTotalPrim = useMemo(() => {
    return records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      return true;
    }).reduce((sum, r) => sum + getPrimTRY(r), 0);
  }, [records, branchFilter, companyFilter, getPrimTRY]);

  // Build three-level data: Type → Branch → Company
  const typeRows = useMemo(() => {
    // type → branch → company
    const typeMap = {};

    filteredRecords.forEach((r) => {
      const typeName = getDashboardTypeName(r.policy_type_name);
      if (!typeName) return;
      const prim = getPrimTRY(r);
      const branchId = r.branch_id || 'unknown';
      const branchName = r.branch_name || 'Tanımsız Şube';
      const companyId = r.company_id || 'unknown';
      const companyName = r.company_name || 'Tanımsız Şirket';

      if (!typeMap[typeName]) {
        typeMap[typeName] = { label: typeName, count: 0, prim: 0, branches: {} };
      }
      typeMap[typeName].count += 1;
      typeMap[typeName].prim += prim;

      if (!typeMap[typeName].branches[branchId]) {
        typeMap[typeName].branches[branchId] = { id: branchId, label: branchName, count: 0, prim: 0, companies: {} };
      }
      typeMap[typeName].branches[branchId].count += 1;
      typeMap[typeName].branches[branchId].prim += prim;

      if (!typeMap[typeName].branches[branchId].companies[companyId]) {
        typeMap[typeName].branches[branchId].companies[companyId] = { id: companyId, label: companyName, count: 0, prim: 0 };
      }
      typeMap[typeName].branches[branchId].companies[companyId].count += 1;
      typeMap[typeName].branches[branchId].companies[companyId].prim += prim;
    });

    // Compute company totals (across all types) per branch — type filter excluded
    const companyBranchTotals = {};
    records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      return true;
    }).forEach((r) => {
      const companyId = r.company_id || 'unknown';
      const branchId = r.branch_id || 'unknown';
      const key = `${companyId}__${branchId}`;
      if (!companyBranchTotals[key]) companyBranchTotals[key] = 0;
      companyBranchTotals[key] += getPrimTRY(r);
    });

    // Compute branch totals (across all types, respecting branch+company filters only) for branch share
    const branchTotals = {};
    records.filter((r) => {
      if (r.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && r.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && r.company_id !== companyFilter) return false;
      return true;
    }).forEach((r) => {
      const branchId = r.branch_id || 'unknown';
      if (!branchTotals[branchId]) branchTotals[branchId] = 0;
      branchTotals[branchId] += getPrimTRY(r);
    });

    return Object.values(typeMap)
      .map((type) => {
        const branchRows = Object.values(type.branches)
          .map((branch) => {
            const companyRows = Object.values(branch.companies)
              .map((company) => {
                const companyTotalInBranch = companyBranchTotals[`${company.id}__${branch.id}`] || 0;
                return {
                  ...company,
                  share: companyTotalInBranch > 0 ? (company.prim / companyTotalInBranch) * 100 : 0,
                };
              })
              .filter((c) => c.count > 0)
              .sort((a, b) => b.share - a.share);

            const branchTotal = branchTotals[branch.id] || 0;
            return {
              ...branch,
              share: branchTotal > 0 ? (branch.prim / branchTotal) * 100 : 0,
              companies: companyRows,
            };
          })
          .filter((b) => b.count > 0)
          .sort((a, b) => b.share - a.share);

        return {
          ...type,
          share: baseTotalPrim > 0 ? (type.prim / baseTotalPrim) * 100 : 0,
          branches: branchRows,
        };
      })
      .sort((a, b) => b.share - a.share);
  }, [filteredRecords, getDashboardTypeName, getPrimTRY, baseTotalPrim]);

  const toggleType = (key) => setExpandedTypes((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleBranch = (key) => setExpandedBranches((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-3">
          <CardTitle className="text-base font-semibold">Toplam Üretim Payı Tablosu</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Brüt prime göre pay</Badge>
            <Badge variant="outline">{branchLabel}</Badge>
            <Badge variant="outline">{companyLabel}</Badge>
            <Badge variant="outline">{mainTypeFilter === 'all' ? 'TÜM ANA TÜRLER' : formatMainTypeLabel(mainTypeFilter)}</Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 md:w-auto">
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Şube seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Şirket seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={mainTypeFilter} onValueChange={setMainTypeFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Ana tür seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TÜM ANA TÜRLER</SelectItem>
              {mainTypeOptions.map((t) => (
                <SelectItem key={t} value={t}>{formatMainTypeLabel(t)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border">
                <th className="py-3 px-3 text-left font-medium text-muted-foreground">Tür / Şube / Şirket</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Adet</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Brüt Prim</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Pay</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
                  </td>
                </tr>
              ) : typeRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Gösterilecek üretim verisi yok</td>
                </tr>
              ) : (
                typeRows.map((type) => (
                  <React.Fragment key={type.label}>
                    {/* Level 1: Type */}
                    <tr className="border-b border-border/60">
                      <td className="py-3 px-3">
                        <button type="button" onClick={() => toggleType(type.label)} className="flex items-center gap-2 font-medium text-foreground">
                          {isTypeExpanded(type.label) ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          <span>{type.label.toLocaleUpperCase('tr-TR')}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-medium">{type.count}</td>
                      <td className="py-3 px-3 text-right font-medium">{formatPrim(type.prim)}</td>
                      <td className="py-3 px-3 text-right font-semibold">%{type.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                    </tr>

                    {/* Level 2: Branches under type */}
                    {isTypeExpanded(type.label) && type.branches.map((branch) => {
                      const branchKey = `${type.label}__${branch.id}`;
                      return (
                        <React.Fragment key={branchKey}>
                          <tr className="border-b border-border/40 bg-muted/20">
                            <td className="py-2 px-3 pl-10">
                              <button type="button" onClick={() => toggleBranch(branchKey)} className="flex items-center gap-2">
                                {isBranchExpanded(branchKey) ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                                <Badge variant="secondary" className="border-transparent bg-sky-100 text-sky-700">
                                  {branch.label.toLocaleUpperCase('tr-TR')}
                                </Badge>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right">{branch.count}</td>
                            <td className="py-2 px-3 text-right">{formatPrim(branch.prim)}</td>
                            <td className="py-2 px-3 text-right font-medium">%{branch.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                          </tr>

                          {/* Level 3: Companies under branch */}
                          {isBranchExpanded(branchKey) && branch.companies.map((company) => (
                            <tr key={`${branchKey}__${company.id}`} className="border-b border-border/30 bg-muted/10">
                              <td className="py-1.5 px-3 pl-20">
                                <Badge variant="outline" className="text-xs">
                                  {company.label.toLocaleUpperCase('tr-TR')}
                                </Badge>
                              </td>
                              <td className="py-1.5 px-3 text-right text-muted-foreground">{company.count}</td>
                              <td className="py-1.5 px-3 text-right text-muted-foreground">{formatPrim(company.prim)}</td>
                              <td className="py-1.5 px-3 text-right font-medium">%{company.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                ))
              )}

              {!loading && typeRows.length > 0 && (
                <tr className="bg-muted/35">
                  <td className="py-3 px-3 font-semibold">Genel Toplam</td>
                  <td className="py-3 px-3 text-right font-semibold">{filteredRecords.length}</td>
                  <td className="py-3 px-3 text-right font-semibold">{formatPrim(totalPrim)}</td>
                  <td className="py-3 px-3 text-right font-semibold">%100,0</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}