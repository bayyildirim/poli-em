import { FileSpreadsheet } from 'lucide-react';
import SingleSourceUploadPage from '@/components/reconciliation/SingleSourceUploadPage';

export default function ReconciliationBelgeUpload() {
  return (
    <SingleSourceUploadPage
      source="belge"
      title="Şirket Komisyon Belgeleri"
      description="Şirketlerin aylık komisyon gider belgelerini yükleyin ve kontrol edin"
      icon={FileSpreadsheet}
    />
  );
}