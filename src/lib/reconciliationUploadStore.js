import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { parseFolderMetadata } from '@/lib/reconciliationUtils';

// Toplu komisyon belgesi yüklemesi sayfa bileşeninin dışında yaşar:
// kullanıcı başka sayfaya geçse de yükleme ve okuma devam eder.

const listeners = new Set();
let batches = [];
let results = {};
let readQueue = Promise.resolve();
const timers = [];
let seq = 0;

const emit = () => listeners.forEach((cb) => cb());

export const subscribeUploads = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const getBatches = () => batches;

export const getResult = (source) => results[source] || '';

export const isBusy = (source) =>
  batches.some((b) => (source ? b.source === source : true) && b.status !== 'done');

const updateBatch = (id, patch) => {
  batches = batches.map((b) => (b.id === id ? { ...b, ...patch } : b));
  emit();
};

const setResult = (source, text) => {
  results = { ...results, [source]: text };
  emit();
};

const addBatch = (batch) => {
  batches = [...batches, batch];
  emit();
};

const removeBatch = (id) => {
  batches = batches.filter((b) => b.id !== id);
  emit();
};

const snapshotAndHashFile = async (file) => {
  const folderPath = file.webkitRelativePath || file.relativePath || '';
  try {
    const buffer = await file.arrayBuffer();
    let contentHash = null;
    if (window.crypto?.subtle) {
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
      contentHash = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    const memoryFile = new File([buffer], file.name, {
      type: file.type || 'application/pdf',
      lastModified: file.lastModified || Date.now(),
    });
    return { file: memoryFile, fileName: file.name, folderPath, contentHash };
  } catch {
    return { file, fileName: file.name, folderPath, contentHash: null };
  }
};

const runCompanyBatch = async ({ batchId, batchTitle, rawFiles, fallbackPeriod, source, companies }) => {
  const totalFiles = rawFiles.length;

  try {
    // 1. Dosyaları hemen belleğe al (sonradan başka klasör seçilse bile etkilenmesin)
    const preparedFiles = await Promise.all(rawFiles.map(snapshotAndHashFile));

    const cachedFiles = queryClientInstance.getQueryData(['reconciliationFiles']);
    const existingArchiveFiles = Array.isArray(cachedFiles)
      ? cachedFiles.filter((f) => f.source === source)
      : await base44.entities.ReconciliationFile.filter({ source }, '-created_date', 1000);

    const existingHashes = new Set(
      existingArchiveFiles
        .filter((f) => f.status !== 'failed' && f.extracted_table?.content_hash)
        .map((f) => `${f.period || ''}:${f.extracted_table.content_hash}`)
    );

    // 2. Dosyaları depolamaya yükle (ilerleme çubuğu %5 -> %50 arası ilerler)
    const uploaded = [];
    let skippedCount = 0;
    let firstDetectedPeriod = null;

    for (let i = 0; i < totalFiles; i++) {
      const item = preparedFiles[i];
      const meta = parseFolderMetadata(item.folderPath, item.fileName, companies, fallbackPeriod);
      if (meta.period && !firstDetectedPeriod) {
        firstDetectedPeriod = meta.period;
      }
      const itemPeriodKey = `${meta.period || fallbackPeriod}:${item.contentHash || ''}`;

      if (source === 'belge' && item.contentHash && existingHashes.has(itemPeriodKey)) {
        skippedCount += 1;
        updateBatch(batchId, {
          done: skippedCount,
          percent: Math.round(((i + 1) / (totalFiles * 2)) * 100),
          label: `Atlandı (${i + 1}/${totalFiles}): ${item.fileName}`,
          subtext: `${skippedCount} mükerrer belge atlandı`,
        });
        continue;
      }
      if (item.contentHash) existingHashes.add(itemPeriodKey);

      updateBatch(batchId, {
        percent: Math.max(4, Math.round(((i + 0.3) / (totalFiles * 2)) * 100)),
        label: `Yükleniyor (${i + 1}/${totalFiles}): ${meta.company_name ? `${meta.company_name} · ` : ''}${item.fileName}`,
      });

      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: item.file });
      uploaded.push({
        file_uri,
        file_name: item.fileName,
        folder_path: item.folderPath,
        folder_period: meta.period || null,
        folder_company_name: meta.company_name || null,
        content_hash: item.contentHash,
      });

      updateBatch(batchId, {
        percent: Math.round(((i + 1) / (totalFiles * 2)) * 100),
        label: `${uploaded.length}/${totalFiles - skippedCount} dosya yüklendi`,
        subtext: 'Dosyalar hazırlandı, okuma aşamasına geçiliyor...',
      });
    }

    if (uploaded.length === 0 && skippedCount > 0) {
      const msg = `Seçilen ${skippedCount} belge zaten yüklü olduğu için atlandı.`;
      updateBatch(batchId, {
        done: totalFiles,
        percent: 100,
        label: 'Tamamlandı (Zaten yüklü)',
        subtext: msg,
        status: 'done',
      });
      setResult(source, `${batchTitle}: ${msg}`);
      toast.info(`${batchTitle}: ${msg}`);
      return;
    }

    const effectivePeriod = firstDetectedPeriod || fallbackPeriod;

    // 3. Belgeleri sırayla oku
    updateBatch(batchId, {
      percent: 50,
      label: `Okuma sırası bekleniyor (0/${uploaded.length})...`,
      subtext: `${uploaded.length} dosya yüklendi, tablolar çıkarılacak`,
    });

    await new Promise((resolve) => {
      readQueue = readQueue.then(async () => {
        try {
          let processedFiles = 0;
          let totalInserted = 0;
          const allErrors = [];
          const uploadCount = uploaded.length;

          for (let i = 0; i < uploadCount; i++) {
            const currentFile = uploaded[i];
            updateBatch(batchId, {
              done: processedFiles + skippedCount,
              percent: Math.round(((uploadCount + processedFiles + 0.25) / (uploadCount * 2)) * 100),
              label: `Belge okunuyor (${i + 1}/${uploadCount}): ${currentFile.folder_company_name ? `${currentFile.folder_company_name} · ` : ''}${currentFile.file_name}`,
              subtext: `${processedFiles}/${uploadCount} belge işlendi, ${totalInserted} satır eklendi`,
            });

            try {
              const response = await base44.functions.invoke('importReconciliationFiles', {
                source,
                period: effectivePeriod,
                files: [currentFile],
              });
              const summary = response?.data || {};
              totalInserted += Number(summary.inserted) || 0;
              if (summary.errors?.length) {
                allErrors.push(...summary.errors);
                summary.errors.forEach((err) => toast.error(`${batchTitle} - ${err}`, { duration: 8000 }));
              }
              if (summary.skipped) skippedCount += Number(summary.skipped) || 0;
            } catch (error) {
              const errText = `${currentFile.file_name}: ${error?.message || 'işlem başarısız'}`;
              allErrors.push(errText);
              toast.error(`${batchTitle} - ${errText}`, { duration: 8000 });
            }

            processedFiles += 1;
            const failure = allErrors.length ? ` • ${allErrors.length} hatalı belge` : '';
            const skippedNote = skippedCount > 0 ? ` (${skippedCount} mükerrer atlandı)` : '';
            const subLine = `${processedFiles}/${uploadCount} belge işlendi, ${totalInserted} satır eklendi${skippedNote}${failure}`;
            const isLast = processedFiles === uploadCount;

            updateBatch(batchId, {
              done: processedFiles + skippedCount,
              percent: Math.round(((uploadCount + processedFiles) / (uploadCount * 2)) * 100),
              label: isLast
                ? `Tamamlandı (${uploadCount}/${uploadCount})`
                : `Belge okunuyor (${processedFiles}/${uploadCount}): ${currentFile.folder_company_name ? `${currentFile.folder_company_name} · ` : ''}${currentFile.file_name}`,
              subtext: subLine,
              errors: [...allErrors],
              status: isLast ? 'done' : 'running',
            });
            setResult(source, `${batchTitle}: ${subLine}`);

            queryClientInstance.invalidateQueries({ queryKey: ['bankTransactions'] });
            queryClientInstance.invalidateQueries({ queryKey: ['commissionRecords'] });
            queryClientInstance.invalidateQueries({ queryKey: ['reconciliationFiles'] });
            queryClientInstance.invalidateQueries({ queryKey: ['allCommissionRecordsForArchive'] });
            queryClientInstance.invalidateQueries({ queryKey: ['allBankTransactionsForArchive'] });
            queryClientInstance.invalidateQueries({ queryKey: ['bankTransactionsForMatrix'] });
          }
        } finally {
          resolve();
        }
      });
    });
  } catch (error) {
    const errMsg = error?.message || 'bilinmeyen hata';
    updateBatch(batchId, { status: 'done', label: `Yükleme başarısız: ${errMsg}` });
    setResult(source, `${batchTitle} başarısız: ${errMsg}`);
    toast.error(`${batchTitle} yüklenemedi: ${errMsg}`);
  } finally {
    const timer = setTimeout(() => removeBatch(batchId), 8000);
    timers.push(timer);
  }
};

export const startUploadBatch = ({ source, files, companies = [], fallbackPeriod }) => {
  const incoming = Array.from(files || []);
  if (incoming.length === 0) return;

  const firstFile = incoming[0];
  const firstPath = firstFile.webkitRelativePath || firstFile.relativePath || '';
  const firstMeta = parseFolderMetadata(firstPath, firstFile.name, companies, fallbackPeriod);
  const folderRoot = firstPath ? firstPath.split('/')[0] : '';
  // Toplu seçimde birden fazla şirket klasörü olabilir; başlık tek şirketi göstermesin
  const batchCompanies = [...new Set(
    incoming
      .map((f) => parseFolderMetadata(f.webkitRelativePath || f.relativePath || '', f.name, companies, fallbackPeriod)?.company_name)
      .filter(Boolean)
  )];
  const batchTitle = batchCompanies.length > 1
    ? `${batchCompanies.length} Şirket · ${incoming.length} belge`
    : (batchCompanies[0] || firstMeta.company_name || folderRoot || (incoming.length === 1 ? firstFile.name : `${incoming.length} Belge`));

  seq += 1;
  const batchId = `${Date.now()}-${seq}`;

  addBatch({
    id: batchId,
    source,
    title: batchTitle,
    total: incoming.length,
    done: 0,
    percent: 2,
    label: `0/${incoming.length} dosya yükleniyor...`,
    subtext: `${incoming.length} belge seçildi`,
    status: 'running',
  });

  runCompanyBatch({ batchId, batchTitle, rawFiles: incoming, fallbackPeriod, source, companies });
};