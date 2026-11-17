import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

// Poliçe PDF yüklemeleri de sayfa bileşeninin dışında çalışır:
// kullanıcı başka sayfaya geçse de yükleme ve veri çıkarma devam eder.

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// pushPdf (watcher) ile aynı format: dosya adı büyük harfle saklanır
export const toUpperName = (name) => String(name || '').trim().toUpperCase();
// Harf duyarsız + Türkçe İ/I/ı eşitlemeli + uzantısız karşılaştırma anahtarı
export const normNameKey = (name) => String(name || '').trim()
  .replace(/\.pdf$/i, '')
  .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
  .toLocaleLowerCase('tr-TR');

export const isRateLimitError = (error) => {
  const errStr = String(error?.response?.data?.error || error?.response?.data?.message || error?.response?.data?.detail || error?.message || '').toLowerCase();
  return errStr.includes('rate limit') || error?.response?.status === 429;
};

export const withRateLimitRetry = async (operation) => {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRateLimitError(error) || attempt === 7) throw error;
      await wait(2000 * (attempt + 1));
    }
  }
  throw lastError;
};

const listeners = new Set();
let state = { uploading: false, progress: 0, result: null };

const emit = () => listeners.forEach((cb) => cb());

export const subscribePolicyUpload = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const getPolicyUploadState = () => state;

const patch = (next) => {
  state = { ...state, ...next };
  emit();
};

export const clearPolicyUploadResult = () => patch({ result: null });

const CREATOR_EMAILS = { Y: 'yagiz@tsy.com.tr', A: 'ahmet@tsy.com.tr', E: 'erkan@tsy.com.tr', Z: 'azra@tsy.com.tr' };

export const startPolicyUpload = async ({
  files,
  branchId,
  branchName,
  documentType,
  zeyilType,
  sigortali,
  plaka,
  userEmail,
}) => {
  const uploadList = Array.from(files || []);
  if (!branchId || uploadList.length === 0) {
    toast.error('Lütfen şube seçin ve en az bir PDF seçin');
    return;
  }
  if (state.uploading) {
    toast.info('Devam eden bir yükleme var, lütfen bitmesini bekleyin');
    return;
  }

  patch({ uploading: true, progress: 0, result: null });

  let done = 0;
  let skipped = 0;
  const errors = [];
  const createdIds = [];
  const addedNames = [];
  const skippedNames = [];
  const CONCURRENCY_LIMIT = 2;

  try {
    for (let i = 0; i < uploadList.length; i += CONCURRENCY_LIMIT) {
      const batch = uploadList.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(batch.map(async (file) => {
        try {
          // Harf duyarsız mükerrer kontrolü (uzantı .pdf/.PDF farkı dahil)
          const branchRecords = await withRateLimitRetry(() => base44.entities.PolicyRecord.filter({ branch_id: branchId }, null, 5000).catch(() => []));
          const fileKey = normNameKey(file.name);
          const existing = (branchRecords || []).filter((r) => normNameKey(r.file_name) === fileKey);
          if (existing && existing.length > 0) {
            skipped++;
            skippedNames.push(file.name);
            return;
          }
          const { file_url } = await withRateLimitRetry(() => base44.integrations.Core.UploadFile({ file }));
          const manualExtracted = {};
          if (sigortali?.trim()) manualExtracted.adi_soyadi = sigortali.trim();
          if (plaka?.trim()) manualExtracted.plaka = plaka.trim().toLocaleUpperCase('tr-TR');
          // Dosya adının başındaki 3 haneli sayıdan sonra gelen harfe göre ekleyeni belirle (örn: 029Y -> Yağız)
          let fileUploadedBy = userEmail;
          const creatorMatch = String(file.name).match(/^\d{3}([YAEZ])/i);
          if (creatorMatch) {
            fileUploadedBy = CREATOR_EMAILS[creatorMatch[1].toUpperCase()] || userEmail;
          }
          const created = await withRateLimitRetry(() => base44.entities.PolicyRecord.create({
            branch_id: branchId,
            branch_name: branchName,
            file_name: toUpperName(file.name),
            file_url,
            extraction_status: 'pending',
            uploaded_by: fileUploadedBy,
            ...(Object.keys(manualExtracted).length > 0 ? { extracted_data: manualExtracted } : {}),
            ...(documentType ? { document_type: documentType } : {}),
            ...(documentType === 'Zeyil' && zeyilType ? { zeyil_type: zeyilType } : {}),
          }));
          if (created?.id) {
            createdIds.push(created.id);
            addedNames.push(toUpperName(file.name));
          }
        } catch (e) {
          errors.push(`${file.name}: ${e.message}`);
        } finally {
          done++;
          patch({ progress: Math.round((done / uploadList.length) * 100) });
        }
      }));
      if (i + CONCURRENCY_LIMIT < uploadList.length) await wait(1500);
    }

    if (errors.length > 0) toast.error(`${errors.length} dosya yüklenirken hata oluştu`);
    const success = done - errors.length - skipped;
    if (success > 0) toast.success(`${success} dosya başarıyla yüklendi ve işleme alındı`);
    if (skipped > 0) toast.info(`${skipped} dosya zaten sistemde bulunduğu için atlandı`);

    // Kalıcı sonuç özeti (kullanıcı kapatana kadar ekranda kalır)
    patch({
      result: {
        total: done,
        success,
        skipped,
        errors,
        branchName,
        addedNames,
        skippedNames,
        createdIds: [...createdIds],
      },
    });

    // Yeni kayıtların veri çıkarma işlemini hemen arka planda (2'şerli) çalıştır
    if (createdIds.length > 0) {
      (async () => {
        for (let i = 0; i < createdIds.length; i += 2) {
          const pair = createdIds.slice(i, i + 2);
          await Promise.allSettled(
            pair.map((id) =>
              base44.functions.invoke('extractPdfData', {
                record_id: id,
                use_llm: false,
                force_extract: true,
              })
            )
          );
          queryClientInstance.invalidateQueries();
        }
      })();
    }
  } finally {
    patch({ uploading: false, progress: 0 });
    queryClientInstance.invalidateQueries();
  }
};