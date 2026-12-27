import type { ReactNode } from 'react';
import { Database, PackageOpen } from 'lucide-react';
import type { AdminProductStatus } from '../../lib/admin/store';
import { useAdmin } from '../admin-provider';

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="dx-admin-page-header">
      <div>
        {eyebrow && <p className="dx-admin-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="dx-admin-page-actions">{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status, available }: { status: AdminProductStatus; available?: boolean }) {
  if (status === 'draft') return <span className="dx-admin-badge is-draft">草稿</span>;
  if (status === 'archived') return <span className="dx-admin-badge is-archived">已归档</span>;
  if (available === false) return <span className="dx-admin-badge is-unavailable">缺货</span>;
  return <span className="dx-admin-badge is-active">活跃</span>;
}

export function LocalModeNotice() {
  const { dataSource, storageError } = useAdmin();
  const connected = dataSource === 'supabase';
  return (
    <aside className="dx-admin-local-notice">
      <Database size={19} />
      <div><strong>{connected ? 'Supabase 云端数据模式' : '本地数据回退模式'}</strong><p>{connected ? '店铺设置与商品覆盖数据已连接 Supabase，并同步缓存到当前浏览器。' : '当前使用浏览器本地缓存；Supabase 未配置或暂不可用时不会把修改误报为云端保存。'}{storageError ? ` ${storageError}` : ''}</p></div>
    </aside>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="dx-admin-empty">
      <div className="dx-admin-empty__icon">{icon ?? <PackageOpen size={32} />}</div>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
