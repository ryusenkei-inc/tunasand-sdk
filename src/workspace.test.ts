import { describe, expect, it } from 'vitest';
import { workspaceApprovalPath, workspaceChannelPath, workspaceDataPath, workspaceRecordPath } from './workspace.ts';

describe('ワークスペースの画面のパス', () => {
  it('データのパスは目録の経路にスラッグを入れること', () => {
    expect(workspaceDataPath({ slug: 'news posts' })).toBe('/collections/news%20posts/records');
    expect(workspaceDataPath({ slug: 'news' }, null)).toBe('/collections/news/records/new');
  });

  it('レコードのパスはコレクションを持つアプリのページを先に使うこと', () => {
    expect(workspaceRecordPath({ id: 'c1', slug: 'news' }, 'r1', [{ app: 'blog', page: 'posts', collection: 'c1' }])).toBe('/blog/posts/r1');
    expect(workspaceRecordPath({ id: 'c2', slug: 'news' }, 'r1', [{ app: 'blog', page: 'posts', collection: 'c1' }])).toBe('/collections/news/records/r1');
  });

  it('チャネルと申請の詳細は目録の一覧の経路の下に置くこと', () => {
    expect(workspaceChannelPath('line', 'ch1')).toBe('/channels/line/ch1');
    expect(workspaceApprovalPath('a1')).toBe('/settings/approvals/a1');
  });
});
