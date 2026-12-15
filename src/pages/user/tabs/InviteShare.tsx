import { useState } from 'react';
import { Button, Modal, ModalBody, ModalContent, ModalHeader } from '@heroui/react';
import { ArrowLeft, Clipboard, Copy, Download, Link as LinkIcon, QrCode, Share2 } from 'lucide-react';
import QRCodeGenerator from 'qrcode-generator';
import { useWhiteLabel } from '../../../contexts/WhiteLabelContext';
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
  context.fillText(brand || '好友邀请', center, 68, canvas.width - 64);
  context.font = '22px sans-serif';
  context.fillText('扫码打开邀请链接', center, 108);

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
    context.fillText(`邀请码 ${code}`, center, 606, canvas.width - 64);
  }
  return canvas.toDataURL('image/png');
}

function downloadInviteImage(src: string) {
  const anchor = document.createElement('a');
  anchor.href = src;
  anchor.download = '好友邀请.png';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function ShareSheet({ link, code, copyText, brand, onClose }: InviteShareProps & { brand: string; onClose: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState('');
  const invitation = brand ? `我在用${brand}，邀请你一起来试试。` : '邀请你一起来试试这个平台。';
  const invitationDetails = code ? `${invitation}\n邀请码：${code}` : invitation;
  const shareData = { title: brand ? `${brand}好友邀请` : '好友邀请', text: invitationDetails, url: link };
  const canShare = typeof navigator.share === 'function' && (navigator.canShare?.(shareData) ?? true);

  const share = async () => {
    setSharing(true);
    setShareError('');
    try {
      await navigator.share(shareData);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setShareError('系统分享不可用，可以复制分享文案或保存邀请图片。');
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
      toast.error('生成邀请图片失败，可以复制邀请链接分享');
    }
  };

  const actionClass = 'h-11 w-full justify-start';
  return (
    <Modal
      isOpen
      onClose={onClose}
      placement="bottom"
      hideCloseButton
      scrollBehavior="inside"
      classNames={{ base: 'mx-0 my-0 max-h-[85dvh] rounded-b-none rounded-t-2xl' }}
    >
      <ModalContent>
        <ModalHeader className="items-center justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {preview && (
              <Button isIconOnly variant="light" className="h-11 w-11" aria-label="返回分享选项" onPress={() => setPreview(null)}>
                <ArrowLeft size={18} />
              </Button>
            )}
            <h2 className="text-lg font-semibold">{preview?.kind === 'qr' ? '邀请二维码' : preview ? '邀请图片' : '更多分享'}</h2>
          </div>
          <Button variant="light" className="h-11 shrink-0" onPress={onClose}>关闭</Button>
        </ModalHeader>
        <ModalBody className="gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {preview ? (
            <>
              <img
                src={preview.src}
                alt={preview.kind === 'qr' ? '扫码打开邀请链接' : `带二维码的邀请图片${code ? `，邀请码 ${code}` : ''}`}
                className={`mx-auto block h-auto max-w-full rounded-xl ${preview.kind === 'qr' ? 'w-56' : 'w-64 border border-default-200'}`}
              />
              {preview.kind === 'image' && (
                <>
                  <Button color="primary" className="h-11" startContent={<Download size={16} />} onPress={() => downloadInviteImage(preview.src)}>
                    下载图片
                  </Button>
                  <p className="text-center text-sm text-default-600">浏览器未下载时，可长按图片保存。</p>
                </>
              )}
            </>
          ) : (
            <>
              {canShare && (
                <Button variant="flat" className={actionClass} startContent={<Share2 size={18} />} isLoading={sharing} onPress={share}>
                  系统分享
                </Button>
              )}
              {shareError && <p role="status" className="text-sm text-danger">{shareError}</p>}
              <Button variant="flat" className={actionClass} startContent={<Clipboard size={18} />} onPress={() => copyText(`${invitationDetails}\n${link}`, '分享文案已复制')}>
                复制分享文案
              </Button>
              <Button variant="flat" className={actionClass} startContent={<QrCode size={18} />} onPress={() => showPreview('qr')}>
                展示邀请二维码
              </Button>
              <Button variant="flat" className={actionClass} startContent={<Download size={18} />} onPress={() => showPreview('image')}>
                保存邀请图片
              </Button>
            </>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

export default function InviteShare({ link, code, copyText }: InviteShareProps) {
  const [open, setOpen] = useState(false);
  const brand = siteBrand(useWhiteLabel());
  const copy = async (text: string, success: string) => {
    try {
      await copyText(text, success);
    } catch {
      toast.error('复制失败，请使用更多分享中的其他方式');
    }
  };

  return (
    <div className="grid min-w-0 gap-3">
      {code && (
        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-default-200 bg-content1 py-1 pl-3 pr-1">
          <span className="shrink-0 text-sm text-default-600">邀请码</span>
          <span className="min-w-0 flex-1 select-all break-all font-semibold text-foreground">{code}</span>
          <Button
            variant="light"
            color="primary"
            className="h-11 shrink-0"
            aria-label="复制邀请码"
            startContent={<Copy size={16} />}
            onPress={() => copy(code, '邀请码已复制')}
          >
            复制
          </Button>
        </div>
      )}
      <Button color="primary" className="h-12 w-full" startContent={<LinkIcon size={18} />} onPress={() => copy(link, '邀请链接已复制')}>
        复制邀请链接
      </Button>
      <Button variant="flat" className="h-11 w-full" startContent={<Share2 size={18} />} onPress={() => setOpen(true)}>
        更多分享
      </Button>
      {open && <ShareSheet key={link} link={link} code={code} copyText={copy} brand={brand} onClose={() => setOpen(false)} />}
    </div>
  );
}
