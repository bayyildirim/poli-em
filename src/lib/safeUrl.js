// Kullanıcı/veri kaynaklı adreslerin yalnızca http(s) olduğunda kullanılmasını sağlar.
// javascript:, data:, vb. şemalar boş dizeye düşer; böylece iframe/href/src
// üzerinden betik çalıştırılamaz.
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, window.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.href;
  } catch {
    return '';
  }
}