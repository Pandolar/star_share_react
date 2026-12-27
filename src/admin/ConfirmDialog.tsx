import React from 'react';
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@heroui/react';
import { AlertTriangle } from 'lucide-react';
export interface ConfirmRequest { title:string; description:string; confirmLabel?:string; danger?:boolean; onConfirm:()=>void|Promise<void>; }
/** Shared admin confirmation; prevents window.confirm and supports async busy/error closure. */
export default function AdminConfirmDialog({ request, onClose }: { request:ConfirmRequest|null; onClose:()=>void }) {
  const [busy,setBusy]=React.useState(false);
  const close=()=>{ if(!busy) onClose(); };
  const confirm=async()=>{ if(!request||busy)return; setBusy(true); try{await request.onConfirm(); onClose();}finally{setBusy(false);} };
  return <Modal isOpen={Boolean(request)} onOpenChange={(o)=>{if(!o)close();}} isDismissable={!busy} size="md">
    <ModalContent>
      <ModalHeader className="flex items-center gap-2"><AlertTriangle className={request?.danger?'h-5 w-5 text-danger':'h-5 w-5 text-warning'}/>{request?.title||'确认操作'}</ModalHeader>
      <ModalBody><p className="whitespace-pre-wrap text-sm leading-6 text-default-600">{request?.description}</p></ModalBody>
      <ModalFooter><Button variant="light" isDisabled={busy} onPress={close}>取消</Button><Button color={request?.danger?'danger':'primary'} isLoading={busy} onPress={()=>void confirm()}>{request?.confirmLabel||'确认'}</Button></ModalFooter>
    </ModalContent>
  </Modal>;
}
