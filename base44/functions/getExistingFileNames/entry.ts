import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Şube kayıtlarını fonksiyon "sıcak" kaldığı sürece bellek içinde tutar.
// Watcher aynı şube için ardışık onlarca batch çağırdığında her seferinde
// tüm veritabanını yeniden çekmek 502'ye yol açıyordu — bu cache onu önler.
const BRANCH_CACHE = new Map(); // branchId -> { normSet, ts }
// Toplu import sırasında aynı şube için onlarca çağrı geliyor; her seferinde tüm
// şubeyi yeniden okumak hesabın okuma hacmi kotasını tüketiyor. 15 dk cache güvenli:
// yeni yüklenen dosyalar için createPolicyRecord zaten mükerrer kontrolü yapıyor.
const BRANCH_CACHE_TTL_MS = 15 * 60 * 1000;

// reportDiskFiles içindeki normName ile BİREBİR aynı agresif normalizasyon:
// - Türkçe İ/I/ı → i, küçük harf
// - .PDF/.pdf ve fazla noktalar (tss..pdf) temizlenir
// - Baştaki TÜM sıra numarası blokları (008E-, 007Z- , 282-24-05N--- gibi) tekrar tekrar atılır
// - Kalan tüm tire ve boşluk grupları tek boşluğa indirilir
const normName = (s) => {
  let v = String(s || '')
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/\.+pdf$/i, '');
  let prev;
  do { prev = v; v = v.replace(/^\s*\d{1,4}[a-zçğıöşü]?\s*[-–—]+\s*/i, ''); } while (v !== prev);
  return v.replace(/[-–—\s]+/g, ' ').trim();
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const withRetry = async (operation, maxAttempts = 4) => {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const isRetryable = status === 429 || status === 500 || status === 502 || status === 503;
      if (!isRetryable || attempt === maxAttempts - 1) throw error;
      const delay = 1500 * (attempt + 1);
      console.warn(`Attempt ${attempt + 1} failed (${status}), retrying in ${delay}ms...`);
      await wait(delay);
    }
  }
  throw lastError;
};

// Bir şubenin TÜM kayıtlarını sayfalama ile çeker (şube 5000'i aşsa bile eksiksiz).
const fetchAllForBranch = async (base44, branchId) => {
  const PAGE = 5000;
  const all = [];
  let skip = 0;
  while (true) {
    const batch = await withRetry(() =>
      base44.asServiceRole.entities.PolicyRecord.filter(
        { branch_id: branchId }, '-created_date', PAGE, skip
      )
    );
    all.push(...batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
    await wait(150);
  }
  return all;
};

Deno.serve(async (req) => {
  const secretToken = Deno.env.get('AGENT_SECRET_TOKEN');
  const incomingToken = req.headers.get('x-watcher-token');

  if (!secretToken || incomingToken !== secretToken) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const base44 = createClientFromRequest(req);

  try {
    const body = await req.json();
    const fileNames = body.file_names || [];
    const branchId = body.branch_id || null;

    if (!Array.isArray(fileNames) || fileNames.length === 0) {
      return Response.json({ existing_file_names: [] });
    }

    // Sunucudaki kayıtları çek. branch_id verilmişse sadece o şube, yoksa tüm şubeler.
    // Tam string $in sorgusu prefix/boşluk farkları yüzünden 0 eşleşme veriyordu;
    // bunun yerine kayıtları çekip agresif normName ile eşleştiriyoruz.
    const serverNormSet = new Set(); // normName -> var
    const normToOriginal = new Map(); // normName -> orijinal (upper) ad

    const addRecords = (records) => {
      for (const record of (records || [])) {
        if (!record.file_name) continue;
        const norm = normName(record.file_name);
        if (!norm) continue;
        serverNormSet.add(norm);
        if (!normToOriginal.has(norm)) {
          normToOriginal.set(norm, record.file_name.trim().toUpperCase());
        }
      }
    };

    if (branchId) {
      // Önce cache'e bak — taze ise tüm DB'yi yeniden çekme
      const cached = BRANCH_CACHE.get(branchId);
      if (cached && (Date.now() - cached.ts) < BRANCH_CACHE_TTL_MS) {
        for (const norm of cached.normSet) serverNormSet.add(norm);
        console.log(`[CACHE] Şube ${branchId} cache'ten yüklendi (${cached.normSet.size} isim)`);
      } else {
        addRecords(await fetchAllForBranch(base44, branchId));
        BRANCH_CACHE.set(branchId, { normSet: new Set(serverNormSet), ts: Date.now() });
      }
    } else {
      const branches = await withRetry(() =>
        base44.asServiceRole.entities.Branch.list(null, 1000)
      );
      for (const b of branches) {
        addRecords(await fetchAllForBranch(base44, b.id));
        await wait(150);
      }
      const noBranch = await withRetry(() =>
        base44.asServiceRole.entities.PolicyRecord.filter({ branch_id: '' }, '-created_date', 5000)
      ).catch(() => []);
      addRecords(noBranch);
    }

    console.log(`[INFO] Sunucuda ${serverNormSet.size} benzersiz normalize edilmiş isim var (şube bazlı)`);

    // İstenen dosyaları normalize edip eşleştir; bulunanların ORİJİNAL talebini geri dön
    const resultNames = [];
    const notFound = [];
    for (const name of fileNames) {
      if (serverNormSet.has(normName(name))) {
        resultNames.push(name);
      } else {
        notFound.push(name);
      }
    }

    // FALLBACK: Şubede bulunamayan dosyalar sunucuda BAŞKA bir şube altında kayıtlı olabilir
    // (dosya taşınmış ya da geçmişte farklı klasör eşlemesiyle yüklenmiş). Tüm DB'yi
    // yüklemeden, sadece bu isimleri file_name alanında upper-case $in ile hedefli sorgula.
    if (branchId && notFound.length > 0) {
      const upperNames = [...new Set(notFound.map(n => String(n).trim().toUpperCase()))];
      const CHUNK = 200;
      for (let i = 0; i < upperNames.length; i += CHUNK) {
        const chunk = upperNames.slice(i, i + CHUNK);
        const matches = await withRetry(() =>
          base44.asServiceRole.entities.PolicyRecord.filter(
            { file_name: { $in: chunk } }, '-created_date', 2000
          )
        ).catch(() => []);
        for (const r of matches) {
          if (r.file_name) serverNormSet.add(normName(r.file_name));
        }
        await wait(100);
      }
      // Fallback sonrası tekrar eşleştir
      for (const name of notFound) {
        if (serverNormSet.has(normName(name))) {
          resultNames.push(name);
        }
      }
    }

    console.log(`[INFO] İstenen: ${fileNames.length}, Bulunan: ${resultNames.length}`);

    return Response.json({ existing_file_names: resultNames });
  } catch (error) {
    console.error('getExistingFileNames error:', error?.message || error);
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
});