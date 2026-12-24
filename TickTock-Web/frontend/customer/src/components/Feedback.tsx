import { useState } from 'react';
import community from './community.json';
import './feedback.css';

export const repository = 'https://github.com/Dayao359/TickTock';
const issues = repository + '/issues';
const links = [
  ['功能建议', issues + '/new?template=feature.yml'],
  ['Bug 反馈', issues + '/new?template=bug.yml'],
  ['查看已有议题', issues],
];

type Props = {
  tr?: (text: string) => string;
  group?: typeof community;
  compact?: boolean;
};

export function Feedback({ tr = text => text, group = community, compact }: Props) {
  const [message, setMessage] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const number = group.number.trim();
  async function copy() {
    try {
      await navigator.clipboard.writeText(number);
      setMessage(tr('已复制群号'));
    } catch {
      setMessage(tr('请手动选择群号复制'));
    }
  }

  return <section className={compact ? 'tt-feedback' : 'tt-feedback tt-feedback-card'} aria-label={tr('意见反馈')}>
    {!compact && <h2>{tr('意见反馈')}</h2>}
    <p>{tr('以下链接会打开 GitHub。议题公开，请勿附上个人信息、密钥或备份。')}</p>
    <div className="tt-feedback-links">
      {links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">
        {tr(label)} <span aria-hidden="true">↗</span>
      </a>)}
    </div>
    {/^[1-9]\d{4,11}$/.test(number) && <details>
      <summary>{tr('QQ 用户交流群')}</summary>
      <div className="tt-feedback-number">
        <strong>{number}</strong><button type="button" onClick={copy}>{tr('复制群号')}</button>
        <span role="status">{message}</span>
      </div>
      <p>{tr('在 QQ 里搜索群号即可加群。')}</p>
      {!imageFailed && group.qr.startsWith('data:image/png;base64,') &&
        <img src={group.qr} alt={tr('QQ 群二维码')} onError={() => setImageFailed(true)} />}
    </details>}
  </section>;
}
