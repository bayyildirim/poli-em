const LEGACY_KEY = 'POLICEVERI_QUERY_CACHE';
let database;
function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('policeveri-query-cache', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('cache');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Yerel önbellek başka sekmede kilitli.'));
  });
  return database;
}
async function access(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('cache', mode);
    const request = operation(tx.objectStore('cache'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
let timer;
export const indexedQueryPersister = {
  persistClient(client) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      access('readwrite', store => store.put(client, 'queries'))
        .then(() => window.localStorage.removeItem(LEGACY_KEY))
        .catch(error => console.warn('Yerel önbellek kaydedilemedi:', error));
    }, 1000);
  },
  async restoreClient() {
    const timeout = new Promise(resolve => setTimeout(() => resolve(undefined), 1500));
    const saved = await Promise.race([
      access('readonly', store => store.get('queries'))
        .catch(error => { console.warn('Yerel önbellek açılamadı:', error); return undefined; }),
      timeout,
    ]);
    if (saved) return saved;
    try {
      const legacy = window.localStorage.getItem(LEGACY_KEY);
      return legacy ? JSON.parse(legacy) : undefined;
    } catch {
      return undefined;
    }
  },
  async removeClient() {
    clearTimeout(timer);
    window.localStorage.removeItem(LEGACY_KEY);
    await access('readwrite', store => store.delete('queries'))
      .catch(error => console.warn('Yerel önbellek temizlenemedi:', error));
  }
};