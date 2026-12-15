import ReactDOM from 'react-dom/client';
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@heroui/react';
import type { ImpactPreview } from '../types/site';

export async function confirmPriceImpact({ impacts }: ImpactPreview): Promise<boolean> {
  if (!Array.isArray(impacts)) throw new Error('未获取到调价预览，请刷新重试');
  if (!impacts.length) return true;
  const sites = new Set(impacts.map(row => row.site_id)).size;
  const changed = impacts.filter(row => Number(row.old_price) !== Number(row.new_price)).length;
  const paused = impacts.filter(row => row.reason.includes('暂停')).length;
  return new Promise(resolve => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = ReactDOM.createRoot(host);
    const finish = (accepted: boolean) => {
      root.unmount();
      host.remove();
      resolve(accepted);
    };
    root.render(<Modal isOpen size="3xl" scrollBehavior="inside" onClose={() => finish(false)}>
      <ModalContent>
        <ModalHeader>确认售价与收益变更</ModalHeader>
        <ModalBody>
          <p>影响 {sites} 个站点、{impacts.length} 个商品，其中 {changed} 个售价变化。</p>
          {paused > 0 && <p className="text-danger">有 {paused} 个商品无法满足售价限制，确认后将暂停新售。可返回调整限制。</p>}
          <ul className="divide-y divide-default-200 text-sm">
            {impacts.map(row => <li key={`${row.site_id}-${row.package_id}`} className="space-y-1 py-3">
              <div className="flex flex-wrap justify-between gap-1"><strong>{row.site_name} · {row.name}</strong><span className="text-default-500">{row.reason}</span></div>
              <div className="flex flex-wrap gap-x-6 tabular-nums"><span>售价 ¥{row.old_price} → ¥{row.new_price}</span><span>分销收益 ¥{row.old_profit} → ¥{row.new_profit}</span></div>
            </li>)}
          </ul>
        </ModalBody>
        <ModalFooter><Button variant="light" onPress={() => finish(false)}>返回修改</Button><Button color="primary" onPress={() => finish(true)}>确认修改并同步</Button></ModalFooter>
      </ModalContent>
    </Modal>);
  });
}
