// Yetki yardımcıları

// Genel (tüm şubeler) toplam/özet görebilir mi?
// Admin veya tek şubeye atanmış kullanıcılar evet; ek şube yetkisi olanlar hayır.
export function canSeeTotals(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const extra = user.extra_branch_ids || user.data?.extra_branch_ids || [];
  return !(Array.isArray(extra) && extra.length > 0);
}

// Toplamlar yalnızca bu kullanıcının kendi (birincil) şubesine filtrelenmeli mi?
// Ek şubeli kullanıcı, genel toplam göremez ama kendi şube toplamını görebilir.
export function getTotalsBranchScopeId(user) {
  if (!user) return null;
  if (canSeeTotals(user)) return null; // sınırsız
  const branchId = user.branch_id || user.data?.branch_id || null;
  const branchName = user.branch_name || user.data?.branch_name || '';
  if (branchName === 'MERKEZ') return null;
  return branchId;
}