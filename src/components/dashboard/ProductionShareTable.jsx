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
  const [expandedRows, setExpandedRows] = useState({});

  const branchLabel = useMemo(() => {
    if (branchFilter === 'all') return 'Tüm Şubeler';
    return branches.find((branch) => branch.id === branchFilter)?.name || 'Tüm Şubeler';
  }, [branches, branchFilter]);

  const companyLabel = useMemo(() => {
    if (companyFilter === 'all') return 'Tüm Şirketler';
    return companies.find((company) => company.id === companyFilter)?.name || 'Tüm Şirketler';
  }, [companies, companyFilter]);

  const mainTypeOptions = useMemo(() => {
    const typeMap = new Map();

    records.forEach((record) => {
      const typeName = getDashboardTypeName(record.policy_type_name);
      if (typeName) {
        typeMap.set(typeName, typeName);
      }
    });

    return Array.from(typeMap.values()).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [records, getDashboardTypeName]);

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      if (record.extraction_status !== 'completed') return false;
      if (branchFilter !== 'all' && record.branch_id !== branchFilter) return false;
      if (companyFilter !== 'all' && record.company_id !== companyFilter) return false;
      if (mainTypeFilter !== 'all' && getDashboardTypeName(record.policy_type_name) !== mainTypeFilter) return false;
      return true;
    });
  }, [records, branchFilter, companyFilter, mainTypeFilter, getDashboardTypeName]);

  const totalPrim = useMemo(() => {
    return filteredRecords.reduce((sum, record) => sum + getPrimTRY(record), 0);
  }, [filteredRecords, getPrimTRY]);

  const shareDenominator = totalPrim;

  const rows = useMemo(() => {
    const grouped = {};
    const showBranchesUnderTypes = basis === 'type' && companyFilter !== 'all';
    const showCompaniesUnderTypesWithBranch = basis === 'type' && branchFilter !== 'all' && companyFilter === 'all';
    const branchTotals = {};
    const companyTotals = {};

    filteredRecords.forEach((record) => {
      const typeName = getDashboardTypeName(record.policy_type_name);
      if (!typeName) return;

      const prim = getPrimTRY(record);
      const branchKey = record.branch_id || 'unknown';
      const branchLabel = record.branch_name || 'Tanımsız Şube';
      const companyKey = record.company_id || record.company_name || 'unknown';
      const companyLabel = record.company_name || 'Tanımsız Şirket';

      if (showBranchesUnderTypes) {
        if (!branchTotals[branchKey]) {
          branchTotals[branchKey] = {
            key: branchKey,
            label: branchLabel,
            prim: 0,
          };
        }
        branchTotals[branchKey].prim += prim;
      }

      if (showCompaniesUnderTypesWithBranch) {
        if (!companyTotals[companyKey]) {
          companyTotals[companyKey] = {
            key: companyKey,
            label: companyLabel,
            prim: 0,
          };
        }
        companyTotals[companyKey].prim += prim;
      }

      const parentKey = basis === 'type' ? typeName : companyKey;
      const parentLabel = basis === 'type' ? typeName : companyLabel;
      const childKey = basis === 'type'
        ? (showBranchesUnderTypes ? branchKey : companyKey)
        : typeName;
      const childLabel = basis === 'type'
        ? (showBranchesUnderTypes ? branchLabel : companyLabel)
        : typeName;

      if (!grouped[parentKey]) {
        grouped[parentKey] = {
          key: parentKey,
          label: parentLabel,
          count: 0,
          prim: 0,
          children: {},
        };
      }

      if (!grouped[parentKey].children[childKey]) {
        grouped[parentKey].children[childKey] = {
          key: childKey,
          label: childLabel,
          count: 0,
          prim: 0,
        };
      }

      grouped[parentKey].count += 1;
      grouped[parentKey].prim += prim;
      grouped[parentKey].children[childKey].count += 1;
      grouped[parentKey].children[childKey].prim += prim;
    });

    return Object.values(grouped)
      .map((row) => {
        const children = showBranchesUnderTypes
          ? [
              ...(branchFilter === 'all'
                ? branches.map((branch) => ({ key: branch.id, label: branch.name }))
                : branches
                    .filter((branch) => branch.id === branchFilter)
                    .map((branch) => ({ key: branch.id, label: branch.name }))),
              ...Object.values(branchTotals)
                .filter((branch) => !branches.some((item) => item.id === branch.key))
                .map((branch) => ({ key: branch.key, label: branch.label })),
            ]
              .map((branch) => {
                const current = row.children[branch.key] || { count: 0, prim: 0 };

                // Branch's total prim across ALL types for the selected company
                const branchTotalForCompany = filteredRecords
                  .filter((r) => r.branch_id === branch.key)
                  .reduce((sum, r) => sum + getPrimTRY(r), 0);

                return {
                  key: branch.key,
                  label: branch.label,
                  count: current.count,
                  prim: current.prim,
                  share: branchTotalForCompany > 0 ? (current.prim / branchTotalForCompany) * 100 : 0,
                };
              })
          : showCompaniesUnderTypesWithBranch
          ? (() => {
              // Calculate each company's total prim across ALL types in filtered records
              const companyTotalPrimMap = {};
              filteredRecords.forEach((r) => {
                const cId = r.company_id;
                if (!cId) return;
                if (!companyTotalPrimMap[cId]) companyTotalPrimMap[cId] = 0;
                companyTotalPrimMap[cId] += getPrimTRY(r);
              });

              const companiesInType = new Set();
              filteredRecords.forEach((r) => {
                const typeName = getDashboardTypeName(r.policy_type_name);
                if (typeName === row.label) {
                  companiesInType.add(r.company_id);
                }
              });
              return companies
                .filter((c) => companiesInType.has(c.id))
                .map((company) => {
                  const current = row.children[company.id] || { count: 0, prim: 0 };
                  const companyTotal = companyTotalPrimMap[company.id] || 0;
                  return {
                    key: company.id,
                    label: company.name,
                    count: current.count,
                    prim: current.prim,
                    share: companyTotal > 0 ? (current.prim / companyTotal) * 100 : 0,
                  };
                });
            })()
          : (() => {
              // Calculate each company's total prim across ALL types in filtered records
              const companyTotalMap = {};
              filteredRecords.forEach((r) => {
                const cId = r.company_id || r.company_name || 'unknown';
                if (!companyTotalMap[cId]) companyTotalMap[cId] = 0;
                companyTotalMap[cId] += getPrimTRY(r);
              });
              return Object.values(row.children).map((child) => ({
                ...child,
                share: (companyTotalMap[child.key] || 0) > 0 ? (child.prim / companyTotalMap[child.key]) * 100 : 0,
              }));
            })();

        return {
          ...row,
          share: shareDenominator > 0 ? (row.prim / shareDenominator) * 100 : 0,
          children: children.filter((c) => c.count > 0).sort((a, b) => b.share - a.share),
        };
      })
      .sort((a, b) => b.share - a.share);
  }, [basis, branchFilter, branches, companyFilter, filteredRecords, getDashboardTypeName, getPrimTRY, shareDenominator]);

  const toggleRow = (key) => {
    setExpandedRows((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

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

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 md:w-auto">
          <Select value={basis} onValueChange={setBasis}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Görünüm" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="type">Tür bazında</SelectItem>
              <SelectItem value="company">Şirket bazında</SelectItem>
            </SelectContent>
          </Select>

          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Şube seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şubeler</SelectItem>
              {branches.map((branch) => (
                <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Şirket seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm Şirketler</SelectItem>
              {companies.map((company) => (
                <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={mainTypeFilter} onValueChange={setMainTypeFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Ana tür seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TÜM ANA TÜRLER</SelectItem>
              {mainTypeOptions.map((typeName) => (
                <SelectItem key={typeName} value={typeName}>{formatMainTypeLabel(typeName)}</SelectItem>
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
                <th className="py-3 px-3 text-left font-medium text-muted-foreground">{basis === 'type' ? 'Tür' : 'Şirket'}</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Adet</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Brüt Prim</th>
                <th className="py-3 px-3 text-right font-medium text-muted-foreground">Şirket İçindeki Pay</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Gösterilecek üretim verisi yok</td>
                </tr>
              ) : (
                rows.map((row) => (
                  <React.Fragment key={row.key}>
                    <tr className="border-b border-border/60">
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => toggleRow(row.key)}
                          className="flex items-center gap-2 font-medium text-foreground"
                        >
                          {expandedRows[row.key] ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          <span>{row.label.toLocaleUpperCase('tr-TR')}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-medium">{row.count}</td>
                      <td className="py-3 px-3 text-right font-medium">{formatPrim(row.prim)}</td>
                      <td className="py-3 px-3 text-right font-semibold">%{row.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                    </tr>

                    {expandedRows[row.key] && row.children.map((child) => (
                      <tr key={`${row.key}-${child.key}`} className="border-b border-border/40 bg-muted/20">
                        <td className="py-2 px-3 pl-10">
                          <Badge variant="secondary" className="border-transparent bg-sky-100 text-sky-700">
                            {child.label.toLocaleUpperCase('tr-TR')}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-right">{child.count}</td>
                        <td className="py-2 px-3 text-right">{formatPrim(child.prim)}</td>
                        <td className="py-2 px-3 text-right font-medium">%{child.share.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))
              )}

              {!loading && rows.length > 0 && (
                <tr className="bg-muted/35">
                  <td className="py-3 px-3 font-semibold">Genel Toplam</td>
                  <td className="py-3 px-3 text-right font-semibold">{filteredRecords.length}</td>
                  <td className="py-3 px-3 text-right font-semibold">{formatPrim(totalPrim)}</td>
                  <td className="py-3 px-3 text-right font-semibold">%{(shareDenominator > 0 ? (totalPrim / shareDenominator) * 100 : 0).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}