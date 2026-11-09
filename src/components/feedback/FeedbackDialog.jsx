import React, { useState, useRef, useEffect } from 'react';
import html2canvas from 'html2canvas';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ImagePlus, X, Loader2, Bug, Camera } from 'lucide-react';
import { toast } from 'sonner';
import { safeHttpUrl } from '@/lib/safeUrl';

const TYPE_OPTIONS = [
  { value: 'hata', label: 'Hata / Sorun' },
  { value: 'eksik', label: 'Eksik' },
  { value: 'oneri', label: 'Öneri' },
  { value: 'diger', label: 'Diğer' },
];

export default function FeedbackDialog({ open, onClose, user, capturedBlob, onConsumeCapture }) {
  const [type, setType] = useState('hata');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  const reset = () => {
    setType('hata'); setTitle(''); setDescription(''); setScreenshotUrl('');
  };

  // Dışarıdan (FeedbackButton) yakalanan ekran görüntüsünü otomatik yükle
  useEffect(() => {
    if (open && capturedBlob) {
      const file = new File([capturedBlob], 'ekran-goruntusu.png', { type: 'image/png' });
      handleFile(file);
      onConsumeCapture?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, capturedBlob]);

  const handleFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Lütfen bir görsel seçin');
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setScreenshotUrl(safeHttpUrl(file_url));
    } catch {
      toast.error('Görsel yüklenemedi');
    }
    setUploading(false);
  };

  const captureScreen = async () => {
    setUploading(true);
    try {
      const canvas = await html2canvas(document.body, { useCORS: true, logging: false, scale: window.devicePixelRatio || 1 });
      canvas.toBlob(async (blob) => {
        if (!blob) { setUploading(false); return toast.error('Ekran yakalanamadı'); }
        await handleFile(new File([blob], 'ekran-goruntusu.png', { type: 'image/png' }));
      }, 'image/png');
    } catch {
      toast.error('Ekran yakalanamadı');
      setUploading(false);
    }
  };

  const handlePaste = (e) => {
    const item = Array.from(e.clipboardData?.items || []).find(i => i.type.startsWith('image/'));
    if (item) handleFile(item.getAsFile());
  };

  const handleSubmit = async () => {
    if (!description.trim()) return toast.error('Lütfen açıklama yazın');
    setSaving(true);
    try {
      await base44.entities.Feedback.create({
        type, title: title.trim(), description: description.trim(),
        screenshot_url: screenshotUrl || '',
        page_path: window.location.pathname,
        user_email: user?.email || '',
        user_name: user?.full_name || '',
        branch_name: user?.branch_name || user?.data?.branch_name || '',
        status: 'acik',
      });
      toast.success('Geri bildiriminiz gönderildi, teşekkürler!');
      reset();
      onClose();
    } catch (e) {
      toast.error('Gönderilemedi: ' + e.message);
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" onPaste={handlePaste}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bug className="w-5 h-5 text-primary" /> Geri Bildirim Gönder
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs mb-1.5 block">Tür</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPE_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Başlık (opsiyonel)</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kısa özet" />
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Açıklama <span className="text-red-500">*</span></Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Sorunu veya eksiği detaylıca anlatın..." />
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">Ekran Görüntüsü (opsiyonel)</Label>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
            {screenshotUrl ? (
              <div className="relative inline-block">
                <img src={screenshotUrl} alt="ekran görüntüsü" className="max-h-40 rounded-md border" />
                <button onClick={() => setScreenshotUrl('')} className="absolute -top-2 -right-2 bg-destructive text-white rounded-full p-1">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="gap-2" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
                  Görsel ekle
                </Button>
                <Button type="button" variant="outline" className="gap-2" onClick={captureScreen} disabled={uploading}>
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  Ekranı yakala
                </Button>
              </div>
            )}
            {!screenshotUrl && <p className="text-[11px] text-muted-foreground mt-1">İpucu: Ctrl+V ile pano görselini de yapıştırabilirsiniz.</p>}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>İptal</Button>
          <Button onClick={handleSubmit} disabled={saving || uploading}>{saving ? 'Gönderiliyor...' : 'Gönder'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}