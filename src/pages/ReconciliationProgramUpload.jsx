import { Coins } from 'lucide-react';
import SingleSourceUploadPage from '@/components/reconciliation/SingleSourceUploadPage';

export default function ReconciliationProgramUpload() {
  return (
    <SingleSourceUploadPage
      source="program"
      title="Program Üretim & Komisyonu"
      description="Diğer programdan alınan aylık komisyon listesini yükleyin ve kontrol edin"
      icon={Coins}
    />
  );
}