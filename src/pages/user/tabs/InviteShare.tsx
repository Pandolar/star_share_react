import { useState } from 'react';
import { ArrowLeft, Clipboard, Copy, Download, Link as LinkIcon, QrCode, Share2 } from 'lucide-react';
import QRCodeGenerator from 'qrcode-generator';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../../admin/ui';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
import i18n from '../../../i18n';
import { siteBrand } from '../../../utils/siteBrand';
import { toast } from '../../../utils/toast';

type InviteShareProps = {
  link: string;
  code: string;
  copyText: (text: string, success: string) => Promise<void>;
};

type Preview = { kind: 'qr' | 'image'; src: string };

function createInviteQr(link: string) {
  const qr = QRCodeGenerator(0, 'M');
  // Byte mode reads each character as a byte. Encode Unicode without changing the URL or the shared factory.
  const data = /[^\u0020-\u007E]/.test(link)
    ? Array.from(new TextEncoder().encode(link), (byte) => String.fromCharCode(byte)).join('')
    : link;
  qr.addData(data);
  qr.make();
  return qr;
}

function createInviteImage(link: string, brand: string, code: string) {
  const qr = createInviteQr(link);
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 656;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');

  const center = canvas.width / 2;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#111827';
  context.textAlign = 'center';
  context.font = 'bold 34px sans-serif';
  context.fillText(brand || i18n.t('user-invite:share.posterTitle'), center, 68, canvas.width - 64);
  context.font = '22px sans-serif';
  context.fillText(i18n.t('user-invite:share.posterScan'), center, 108);

  const modules = qr.getModuleCount();
  // Leave four white modules around the QR code and draw at an integer scale.
  const cell = Math.floor(432 / (modules + 8));
  const size = modules * cell;
  const left = Math.floor((canvas.width - size) / 2);
  const top = Math.floor((432 - size) / 2) + 126;
  context.fillStyle = '#000';
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) context.fillRect(left + col * cell, top + row * cell, cell, cell);
    }
  }

  if (code) {
    context.fillStyle = '#111827';
    context.font = 'bold 26px sans-serif';
    context.fillText(i18n.t('user-invite:share.posterCode', { code }), center, 606, canvas.width - 64);
  }
  return canvas.toDataURL('image/png');
}

function downloadInviteImage(src: string) {
  const anchor = document.createElement('a');
  anchor.href = src;
  anchor.download = i18n.t('user-invite:share.posterFileName');
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function ShareSheet({ link, code, copyText, brand, onClose }: InviteShareProps & { brand: string; onClose: () => void }) {
  const { t } = useTranslation('user-invite');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState('');
  const invitation = brand ? t('share.invitationWithBrand', { brand }) : t('share.invitationNoBrand');
  const invitationDetails = code ? `${invitation}\n${t('share.inviteCodeLine', { code })}` : invitation;
  const shareData = { title: brand ? t('share.shareTitleWithBrand', { brand }) : t('share.posterTitle'), text: invitationDetails, url: link };
  const canShare = typeof navigator.share === 'function' && (navigator.canShare?.(shareData) ?? true);

  const share = async () => {
    setSharing(true);
    setShareError('');
    try {
      await navigator.share(shareData);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setShareError(t('share.shareUnavailable'));
      }
    } finally {
      setSharing(false);
    }
  };

  const showPreview = (kind: Preview['kind']) => {
    try {
      const src = kind === 'qr' ? createInviteQr(link).createDataURL(5) : createInviteImage(link, brand, code);
      setPreview({ kind, src });
      if (kind === 'image') downloadInviteImage(src);
    } catch {
      toast.error(t('share.generateFailed'));
    }
  };

  const actionClass = 'h-11 w-full justify-start';
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        hideClose
        aria-describedby={undefined}
        className="bottom-0 left-1/2 top-auto max-h-[85dvh] w-full max-w-lg -translate-x-1/2 translate-y-0 rounded-b-none rounded-t-2xl sm:max-h-[85dvh] sm:w-full"
      >
        <DialogHeader className="flex-row items-center justify-between gap-2 px-4 py-2 sm:px-4 sm:py-2">
          <div className="flex min-w-0 items-center gap-2">
            {preview && (
              <Button
                size="icon"
                variant="ghost"
                className="h-11 w-11"
                aria-label={t('share.backToOptions')}
                onClick={() => setPreview(null)}
              >
                <ArrowLeft size={18} />
              </Button>
            )}
            <DialogTitle className="text-lg font-semibold">
              {preview?.kind === 'qr' ? t('share.qrTitle') : preview ? t('share.imageTitle') : t('share.moreTitle')}
            </DialogTitle>
          </div>
          <Button variant="ghost" className="h-11 shrink-0" onClick={onClose}>
            {t('share.close')}
          </Button>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {preview ? (
            <>
              <img
                src={preview.src}
                alt={preview.kind === 'qr' ? t('share.posterScan') : code ? t('share.imageAltWithCode', { code }) : t('share.imageAlt')}
                className={`mx-auto block h-auto max-w-full rounded-xl ${preview.kind === 'qr' ? 'w-56' : 'w-64 border border-[var(--a-border)]'}`}
              />
              {preview.kind === 'image' && (
                <>
                  <Button variant="primary" className="h-11 w-full" onClick={() => downloadInviteImage(preview.src)}>
                    <Download size={16} />
                    {t('share.downloadImage')}
                  </Button>
                  <p className="text-center text-sm text-[var(--a-fg-muted)]">{t('share.longPressHint')}</p>
                </>
              )}
            </>
          ) : (
            <>
              {canShare && (
                <Button variant="secondary" className={actionClass} loading={sharing} onClick={share}>
                  {!sharing && <Share2 size={18} />}
                  {t('share.systemShare')}
                </Button>
              )}
              {shareError && <p role="status" className="text-sm text-[var(--a-danger)]">{shareError}</p>}
              <Button
                variant="secondary"
                className={actionClass}
                onClick={() => copyText(`${invitationDetails}\n${link}`, t('share.shareTextCopied'))}
              >
                <Clipboard size={18} />
                {t('share.copyShareText')}
              </Button>
              <Button variant="secondary" className={actionClass} onClick={() => showPreview('qr')}>
                <QrCode size={18} />
                {t('share.showQr')}
              </Button>
              <Button variant="secondary" className={actionClass} onClick={() => showPreview('image')}>
                <Download size={18} />
                {t('share.saveImage')}
              </Button>
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export default function InviteShare({ link, code, copyText }: InviteShareProps) {
  const { t } = useTranslation('user-invite');
  const [open, setOpen] = useState(false);
  const brand = siteBrand(useWhiteLabel());
  const copy = async (text: string, success: string) => {
    try {
      await copyText(text, success);
    } catch {
      toast.error(t('share.copyFailed'));
    }
  };

  return (
    <div className="grid min-w-0 gap-3">
      {code && (
        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--a-border)] bg-[var(--a-surface)] py-1 pl-3 pr-1">
          <span className="shrink-0 text-sm text-[var(--a-fg-muted)]">{t('share.codeLabel')}</span>
          <span className="min-w-0 flex-1 select-all break-all font-semibold text-[var(--a-fg)]">{code}</span>
          <Button
            variant="ghost"
            className="h-11 shrink-0 text-[var(--a-primary-text)] hover:text-[var(--a-primary-text)]"
            aria-label={t('share.copyCode')}
            onClick={() => copy(code, t('share.codeCopied'))}
          >
            <Copy size={16} />
            {t('share.copy')}
          </Button>
        </div>
      )}
      <Button variant="primary" className="h-12 w-full" onClick={() => copy(link, t('share.linkCopied'))}>
        <LinkIcon size={18} />
        {t('share.copyLink')}
      </Button>
      <Button variant="secondary" className="h-11 w-full" onClick={() => setOpen(true)}>
        <Share2 size={18} />
        {t('share.moreTitle')}
      </Button>
      {open && <ShareSheet key={link} link={link} code={code} copyText={copy} brand={brand} onClose={() => setOpen(false)} />}
    </div>
  );
}
