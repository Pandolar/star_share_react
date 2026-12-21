import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { models, tasks } from '../../config/homeContent';
import { prompts } from './prompts';

function copySelectedPrompt(prompt: HTMLParagraphElement): boolean {
  const selection = window.getSelection();
  if (!selection) return false;

  // Select the visible text for HTTP/mobile fallback and leave it selected on failure.
  selection.selectAllChildren(prompt);
  try {
    if (!document.execCommand('copy')) return false;
  } catch {
    return false;
  }
  selection.removeAllRanges();
  return true;
}

function ModelCard({ model, task, prompt, speedTest }: {
  model: (typeof models)[number];
  task: string;
  prompt: string;
  speedTest: boolean;
}) {
  const promptRef = useRef<HTMLParagraphElement>(null);
  const resetTimer = useRef<number | undefined>(undefined);
  const copyAttempt = useRef(0);
  const [copyLabel, setCopyLabel] = useState('复制提问');

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function copyPrompt() {
    const paragraph = promptRef.current;
    if (!paragraph) return;

    const attempt = ++copyAttempt.current;
    let copied = false;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(prompt);
        copied = true;
      }
    } catch {
      // A browser can expose the Clipboard API but deny the write.
    }

    if (attempt !== copyAttempt.current || promptRef.current !== paragraph) return;
    if (!copied) copied = copySelectedPrompt(paragraph);

    window.clearTimeout(resetTimer.current);
    setCopyLabel(copied ? '已复制' : '请手动复制');
    resetTimer.current = window.setTimeout(() => setCopyLabel('复制提问'), 2000);
  }

  return (
    <article className="model">
      <div className="model-head">
        <img src={model.icon} alt="" />
        <div><h3>{model.name}</h3><span>{model.company}</span></div>
        <small>{model.version}</small>
      </div>
      <p className="model-description">{model.description}</p>
      <div className="sample">
        <strong>{task} · 提问示例</strong>
        <p ref={promptRef}>{prompt}</p>
      </div>
      <div className="model-foot">
        <button className="copy" type="button" onClick={copyPrompt}>
          <svg aria-hidden="true"><use href="#copy" /></svg>
          <span aria-live="polite">{copyLabel}</span>
        </button>
        {speedTest && (
          <Link to="/sharespeedtest">进入对话 <svg aria-hidden="true"><use href="#external" /></svg></Link>
        )}
      </div>
    </article>
  );
}

export default function ModelCatalog({ speedTest }: { speedTest: boolean }) {
  const [search, setSearch] = useState('');
  const [selectedTask, setSelectedTask] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const matchedTask = query ? tasks.findIndex(({ name }, index) => (
    (selectedTask === null || selectedTask === index) && name.toLowerCase().includes(query)
  )) : -1;

  const cards = models.map((model, index) => {
    if (query && matchedTask < 0 && !`${model.name} ${model.company} ${model.version}`.toLowerCase().includes(query)) {
      return null;
    }

    const example = selectedTask ?? (matchedTask >= 0 ? matchedTask : index);
    return (
      <ModelCard
        key={`${model.name}:${example}`}
        model={model}
        task={tasks[example].name}
        prompt={prompts[index][example]}
        speedTest={speedTest}
      />
    );
  });

  function clearFilters() {
    setSearch('');
    setSelectedTask(null);
    searchRef.current?.focus();
  }

  return (
    <section className="wrap section" id="models">
      <div className="section-head">
        <h2>模型广场</h2><p>选一个日常任务，看看可以怎么问。</p>
      </div>
      <div className="toolbar">
        <div className="filters" role="group" aria-label="选择场景">
          <button type="button" aria-pressed={selectedTask === null} onClick={() => setSelectedTask(null)}>全部</button>
          {tasks.map(({ name, icon }, index) => (
            <button key={icon} type="button" aria-pressed={selectedTask === index} onClick={() => setSelectedTask(index)}>
              {name}
            </button>
          ))}
        </div>
        <label className="search">
          <svg aria-hidden="true"><use href="#search" /></svg>
          <input
            ref={searchRef}
            type="search"
            aria-label="搜索模型或任务"
            placeholder="搜索模型或任务"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
      </div>
      <div id="catalog">{cards}</div>
      <div id="empty" hidden={cards.some(Boolean)}>
        没有匹配的模型或任务。<button type="button" onClick={clearFilters}>清空筛选</button>
      </div>
      <p className="hint">示例仅供参考。具体可用版本和额度以会员中心与对话页为准。</p>
    </section>
  );
}
