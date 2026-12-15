import React, { useState } from 'react';
import { Button } from '@heroui/react';
import { ChevronDown } from 'lucide-react';

const beforeBuying = [
  ['和自己买套餐有什么区别？', '创建者负责付款和续费，其他人接受邀请即可使用，不用再付一份钱。选好套餐和人数，就能看到人均费用与总价。'],
  ['需要把账号密码给别人吗？', '不用。每个人用自己的邮箱注册、登录，创建者只需知道对方的注册邮箱。'],
  ['别人把额度用完了，我还能用吗？', '能。使用次数按账号计算。比如套餐规定每人 3 小时可用 30 次，就是每个人各有 30 次，不是全队分 30 次。'],
  ['创建者能看到我的聊天记录吗？', '团队管理页只展示成员和套餐信息，不提供查看其他成员聊天记录的功能。'],
  ['创建者也算一个人吗？', '算。总人数包含创建者。不用一次邀满，后来加入的成员也在团队统一的到期日到期。'],
  ['怎么邀请别人？', '付款后，在「邀请成员」填写对方已注册的邮箱。对方到「组织团队」接受邀请即可。每个账号同一时间只能加入一个团队。'],
  ['有人不用了，可以换人吗？', '可以。创建者移除原成员后，就能用空出的名额邀请新人，不必重新购买。'],
  ['中途想加人，还要买一整期吗？', '不用。套餐允许加人时，点「增加席位」，只付新增人数在本期剩余时间的费用，到期日不变。'],
  ['个人套餐还没到期，能加入吗？', '暂时不能。请先用完个人套餐，包括排队等待生效的时长，再创建或加入团队。留在团队期间不能购买或兑换个人套餐。'],
  ['团队到期或退出后怎么办？', '到期后由创建者统一续费。普通成员可以退出，创建者可在到期后解散团队。离开后可购买个人套餐或加入其他团队。'],
];

const managing = [
  ['怎么邀请和更换成员？', '填写对方的注册邮箱发送邀请。想换人时，先移除原成员再邀请新人。新人使用到团队本期到期日。'],
  ['暂停和移除有什么区别？', '暂停会保留名额，恢复后对方就能继续用。移除会释放名额，对方需要重新接受邀请才能回来。'],
  ['为什么还有空位却不能邀请？', '待接受的邀请会预留名额，暂停的成员也占名额。如果下期已减少人数，邀请时会按较少的人数计算。可以撤销不再需要的邀请。'],
  ['怎么增加或减少人数？', '选择「增加席位」只需补本期剩余时间的费用。减少人数请选「更换套餐或减席」，下期生效，人数不能少于现有成员和预留名额之和。'],
  ['到期后怎么继续用？', '点「续费团队」统一付款，成员不用单独买。提前续费从当前到期日顺延，过期后续费从付款时重新开始。'],
];

export default function TeamQuestions({ owner = false }: { owner?: boolean }) {
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState('');
  const questions = owner ? managing : beforeBuying;
  return <details className="group/guide rounded-xl border border-default-200 bg-content1 px-4">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      {owner ? '团队管理小贴士' : '购买前常见问题'}
      <ChevronDown size={17} className="group-open/guide:rotate-180" />
    </summary>
    {questions.slice(0, more ? questions.length : 5).map(([question, answer]) => (
      <div key={question} className="border-t border-default-100 text-sm">
        <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left" aria-expanded={selected === question} onClick={() => setSelected(selected === question ? '' : question)}>
          {question}<ChevronDown size={15} className={`shrink-0 ${selected === question ? 'rotate-180' : ''}`} />
        </button>
        {selected === question && <p className="pb-4 leading-6 text-default-600">{answer}</p>}
      </div>
    ))}
    {!owner && <Button variant="light" color="primary" className="mb-2 min-h-11 w-full" onPress={() => { setSelected(''); setMore(!more); }}>{more ? '收起更多问题' : '查看更多问题'}</Button>}
  </details>;
}
