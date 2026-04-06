import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Mail, Save, Loader2, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function NotificationEmailSetting() {
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    base44.entities.AppSettings.filter({ key: 'policy_notification_email' })
      .then(settings => {
        if (settings.length > 0 && settings[0].value) {
          setEmail(settings[0].value);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const existing = await base44.entities.AppSettings.filter({ key: 'policy_notification_email' });
      if (existing.length > 0) {
        await base44.entities.AppSettings.update(existing[0].id, { value: email.trim() });
      } else {
        await base44.entities.AppSettings.create({ key: 'policy_notification_email', value: email.trim() });
      }
      setSaved(true);
      toast.success('Email adresi kaydedildi');
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      toast.error('Hata: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-primary" />
          <CardTitle className="text-base font-semibold">Poliçe Bildirim Email Adresi</CardTitle>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Yeni poliçe eklendiğinde özet mail bu adrese gönderilir. (Trafik, DASK ve Zeyil hariç)
        </p>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        ) : (
          <div className="flex items-center gap-3">
            <Input
              type="email"
              placeholder="ornek@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="max-w-sm"
            />
            <Button onClick={handleSave} disabled={saving || !email.trim()} size="sm" className="gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saved ? 'Kaydedildi' : 'Kaydet'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}