// Yetki yardımcıları

// Ek şube yetkisi olan (admin olmayan) kullanıcılar toplam/özet rakamları göremez.
// Bu kullanıcılar ek şubelerin verilerini görüp ekleyebilir ama genel toplamlar gizlenir.
export function canSeeTotals(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const extra = user.extra_branch_ids || user.data?.extra_branch_ids || [];
  return !(Array.isArray(extra) && extra.length > 0);
}