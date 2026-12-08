// ABOUTME: 无第三方依赖的轻量 Markdown 渲染：标题、有序/无序列表、粗体、行内代码与换行，满足聊天气泡与讲解卡片的富文本需求。

import { Fragment, type ReactNode } from 'react';

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<code key={`${keyPrefix}-c-${index}`} className="md-inline-code">{token.slice(1, -1)}</code>);
    }
    last = pattern.lastIndex;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function MarkdownLite({ text }: { text: string }): ReactNode {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; content: string }> = [];
  let key = 0;

  const flushList = (): void => {
    if (listItems.length === 0) return;
    const ordered = listItems[0]?.ordered ?? false;
    const ListTag = ordered ? 'ol' : 'ul';
    blocks.push(
      <ListTag key={`md-list-${key}`} className="md-list">
        {listItems.map((item, itemIndex) => (
          <li key={itemIndex}>{renderInline(item.content, `md-li-${key}-${itemIndex}`)}</li>
        ))}
      </ListTag>,
    );
    listItems = [];
    key += 1;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushList();
      blocks.push(<p key={`md-h-${key}`} className="md-heading">{renderInline(heading[2], `md-h-${key}`)}</p>);
      key += 1;
      continue;
    }
    const orderedItem = /^\d+[.、]\s+(.*)$/.exec(trimmed);
    if (orderedItem) {
      listItems.push({ ordered: true, content: orderedItem[1] });
      continue;
    }
    const bulletItem = /^[-•*]\s+(.*)$/.exec(trimmed);
    if (bulletItem) {
      listItems.push({ ordered: false, content: bulletItem[1] });
      continue;
    }
    flushList();
    blocks.push(<p key={`md-p-${key}`} className="md-paragraph">{renderInline(trimmed, `md-p-${key}`)}</p>);
    key += 1;
  }
  flushList();

  return <Fragment>{blocks}</Fragment>;
}
