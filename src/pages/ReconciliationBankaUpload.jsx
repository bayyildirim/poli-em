import { Landmark } from 'lucide-react';
import SingleSourceUploadPage from '@/components/reconciliation/SingleSourceUploadPage';

export default function ReconciliationBankaUpload() {
  return (
    <SingleSourceUploadPage
      source="banka"
      title="Banka Hesap Hareketleri"
      description="Aylık banka hesap hareketlerini yükleyin ve kontrol edin"
      icon={Landmark}
    />
  );
}