/**
 * Admin user directory — `/admin/users`
 *
 * Layout:
 *   1. Toolbar  → search input (debounced, name + email), role chip filters
 *                 (All / Student / Instructor / Admin), active-state filter,
 *                 placeholder "Export CSV" button.
 *   2. Table    → avatar · name · email · role · active toggle · joined date
 *                 · actions dropdown (View · Change role · Disable/Enable ·
 *                 Delete).
 *   3. Pagination footer → current/total + windowed page numbers.
 *
 * Optimistic UI:
 *  - The active-state toggle flips immediately and rolls back on error so
 *    common moderation actions feel instant.
 *  - Role changes and deletions confirm via `ConfirmModal` (with the user's
 *    name baked into the description) and use the same optimistic-then-
 *    rollback pattern.
 *
 * Self-protection:
 *  - The current admin's row has the active toggle disabled and the action
 *    dropdown grayed out with a tooltip — the server enforces the same
 *    rule, but blocking it client-side avoids the round-trip + flash.
 *
 * Data:
 *  - Single endpoint: `admin.listUsers({ search, role, isActive, page })`.
 *    Search debounces 300ms before firing. Role + active filters reset page
 *    to 1 so the user never lands on an empty page from a filter change.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  Avatar,
  Badge,
  Button,
  ConfirmModal,
  Dropdown,
  EmptyState,
  Icon,
  IconButton,
  Input,
  Modal,
  Pagination,
  RoleBadge,
  Select,
  Skeleton,
  Toggle,
  Tooltip,
  toast,
} from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  deleteUser,
  listUsers,
  toggleUserActive,
  updateUserRole,
} from '../../services/admin.service.js';
import { ROLES, ROUTES } from '../../utils/constants.js';
import { formatDate } from '../../utils/formatDate.js';
import { cn } from '../../utils/cn.js';

const PAGE_LIMIT = 20;

const ROLE_FILTERS = Object.freeze([
  { id: 'all', label: '全部角色' },
  { id: ROLES.student, label: '学员' },
  { id: ROLES.instructor, label: '讲师' },
  { id: ROLES.admin, label: '管理员' },
]);

const ACTIVE_OPTIONS = Object.freeze([
  { value: 'all', label: '任意状态' },
  { value: 'true', label: '启用' },
  { value: 'false', label: '已禁用' },
]);

const ROLE_OPTIONS = Object.freeze([
  { value: ROLES.student, label: '学员' },
  { value: ROLES.instructor, label: '讲师' },
  { value: ROLES.admin, label: '管理员' },
]);

/* -------------------------------------------------------------------------- */
/*  Sub-components                                                            */
/* -------------------------------------------------------------------------- */

function RoleFilterChips({ value, onChange }) {
  return (
    <div role="tablist" aria-label="按角色筛选" className="flex flex-wrap gap-2">
      {ROLE_FILTERS.map((filter) => {
        const active = value === filter.id;
        return (
          <button
            key={filter.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(filter.id)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              active
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-bg text-text-muted hover:border-border-strong hover:text-text',
            )}
          >
            {filter.label}
          </button>
        );
      })}
    </div>
  );
}

function UsersTableSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-bg shadow-xs p-4">
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-2">
            <Skeleton variant="circle" className="h-10 w-10" />
            <Skeleton variant="text" className="flex-1" />
            <Skeleton variant="text" className="w-24" />
            <Skeleton variant="text" className="w-16" />
            <Skeleton variant="text" className="w-24" />
            <Skeleton className="h-8 w-8 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

function UsersTable({
  users,
  currentUserId,
  togglingId,
  onToggleActive,
  onChangeRole,
  onDelete,
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-bg shadow-xs">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead className="bg-bg-subtle">
          <tr>
            <th
              scope="col"
              className="px-4 py-3 pl-5 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle"
            >
              用户
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle"
            >
              角色
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle"
            >
              状态
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-text-subtle whitespace-nowrap"
            >
              加入时间
            </th>
            <th scope="col" className="px-4 py-3 pr-5 text-right">
              <span className="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {users.map((user) => {
            const isSelf = currentUserId && user._id === currentUserId;
            const isToggling = togglingId === user._id;
            const actionItems = [
              {
                id: 'view',
                label: '查看资料',
                icon: 'ExternalLink',
                onSelect: () => {
                  window.location.assign(ROUTES.profile(user._id));
                },
              },
              {
                id: 'role',
                label: '更改角色',
                icon: 'UserCog',
                disabled: isSelf,
                onSelect: () => onChangeRole(user),
              },
              {
                id: 'toggle',
                label: user.isActive ? '禁用账户' : '启用账户',
                icon: user.isActive ? 'UserX' : 'UserCheck',
                disabled: isSelf,
                onSelect: () => onToggleActive(user, !user.isActive),
              },
              { id: 'sep', separator: true },
              {
                id: 'delete',
                label: '删除用户',
                icon: 'Trash2',
                danger: true,
                disabled: isSelf,
                onSelect: () => onDelete(user),
              },
            ];

            return (
              <tr
                key={user._id}
                className={cn(
                  'transition-colors hover:bg-bg-subtle',
                  !user.isActive && 'opacity-70',
                )}
              >
                <td className="px-4 py-3 pl-5">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar size="md" src={user.avatar} name={user.name} />
                    <div className="min-w-0">
                      <Link
                        to={ROUTES.profile(user._id)}
                        className="block truncate font-medium text-text hover:text-primary max-w-[28ch]"
                      >
                        {user.name}
                        {isSelf && (
                          <Badge variant="info" size="sm" className="ml-2">
                            你
                          </Badge>
                        )}
                      </Link>
                      <p className="text-xs text-text-muted truncate max-w-[36ch]">
                        {user.email}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <RoleBadge role={user.role} />
                </td>
                <td className="px-4 py-3">
                  {isSelf ? (
                    <Tooltip
                      content="不能在此操作自己的账户"
                      side="top"
                    >
                      <span className="inline-flex">
                        <Toggle
                          checked={user.isActive}
                          disabled
                          aria-label={`${user.name} 启用状态`}
                        />
                      </span>
                    </Tooltip>
                  ) : (
                    <Toggle
                      checked={user.isActive}
                      disabled={isToggling}
                      onChange={(next) => onToggleActive(user, next)}
                      aria-label={`切换 ${user.name} 的账户启用状态`}
                    />
                  )}
                </td>
                <td className="px-4 py-3 text-text-muted whitespace-nowrap">
                  {formatDate(user.createdAt)}
                </td>
                <td className="px-4 py-3 pr-5">
                  <div className="flex items-center justify-end">
                    {isSelf ? (
                      <Tooltip
                        content="不能在此操作自己的账户"
                        side="left"
                      >
                        <span>
                          <IconButton
                            variant="ghost"
                            disabled
                            aria-label="无法操作自己的账户"
                          >
                            <Icon name="MoreHorizontal" size={16} />
                          </IconButton>
                        </span>
                      </Tooltip>
                    ) : (
                      <Dropdown
                        align="end"
                        trigger={
                          <IconButton
                            variant="ghost"
                            aria-label={`${user.name} 的操作`}
                          >
                            <Icon name="MoreHorizontal" size={16} />
                          </IconButton>
                        }
                        items={actionItems}
                      />
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page shell                                                                */
/* -------------------------------------------------------------------------- */

export default function UsersPage() {
  useDocumentTitle('用户 · 管理');

  const { user: currentUser } = useAuth();
  const currentUserId = currentUser?._id ?? currentUser?.id;

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [role, setRole] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState([]);
  const [pageInfo, setPageInfo] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const [roleModal, setRoleModal] = useState({
    open: false,
    user: null,
    nextRole: ROLES.student,
    loading: false,
  });
  const [deleteModal, setDeleteModal] = useState({
    open: false,
    user: null,
    loading: false,
  });

  const fetchUsers = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const result = await listUsers({
        search: debouncedSearch.trim() || undefined,
        role: role === 'all' ? undefined : role,
        isActive: activeFilter === 'all' ? undefined : activeFilter,
        sort: 'newest',
        page,
        limit: PAGE_LIMIT,
      });
      const payload = result?.data ?? {};
      setUsers(payload.items ?? []);
      setPageInfo({
        page: payload.page ?? 1,
        limit: payload.limit ?? PAGE_LIMIT,
        total: payload.total ?? 0,
        totalPages: payload.totalPages ?? 1,
      });
      setStatus('ready');
    } catch (err) {
      setStatus('error');
      setError(
        err?.response?.data?.message ??
          err?.message ??
          '无法加载用户。',
      );
    }
  }, [debouncedSearch, role, activeFilter, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Filter changes should reset to page 1 so the user never lands on an
  // empty page after a filter narrows the result set.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, role, activeFilter]);

  /* --------------------------- patch helpers ------------------------------ */

  const patchUser = useCallback((id, patch) => {
    setUsers((prev) =>
      prev.map((u) => (u._id === id ? { ...u, ...patch } : u)),
    );
  }, []);

  const removeUser = useCallback((id) => {
    setUsers((prev) => prev.filter((u) => u._id !== id));
    setPageInfo((prev) => ({
      ...prev,
      total: Math.max(0, prev.total - 1),
    }));
  }, []);

  /* ------------------------------- actions -------------------------------- */

  const handleToggleActive = useCallback(
    async (user, nextValue) => {
      if (!user || togglingId) return;
      const previous = user.isActive;
      patchUser(user._id, { isActive: nextValue });
      setTogglingId(user._id);
      try {
        await toggleUserActive(user._id, nextValue);
        toast.success(
          nextValue
            ? `已重新启用 ${user.name}。`
            : `已禁用 ${user.name}。`,
        );
      } catch (err) {
        patchUser(user._id, { isActive: previous });
        toast.error(
          err?.response?.data?.message ??
            '无法更新账户状态。',
        );
      } finally {
        setTogglingId(null);
      }
    },
    [patchUser, togglingId],
  );

  const handleOpenRole = useCallback((user) => {
    setRoleModal({
      open: true,
      user,
      nextRole: user.role,
      loading: false,
    });
  }, []);

  const handleConfirmRole = useCallback(async () => {
    const { user, nextRole } = roleModal;
    if (!user) return;
    if (user.role === nextRole) {
      setRoleModal((prev) => ({ ...prev, open: false }));
      return;
    }
    setRoleModal((prev) => ({ ...prev, loading: true }));
    try {
      const result = await updateUserRole(user._id, nextRole);
      const updated = result?.user ?? { ...user, role: nextRole };
      patchUser(user._id, updated);
      const roleLabel =
        ROLE_OPTIONS.find((opt) => opt.value === nextRole)?.label ?? nextRole;
      toast.success(`${user.name} 现为${roleLabel}。`);
      setRoleModal({ open: false, user: null, nextRole: ROLES.student, loading: false });
    } catch (err) {
      toast.error(
        err?.response?.data?.message ?? '无法更改角色。',
      );
      setRoleModal((prev) => ({ ...prev, loading: false }));
    }
  }, [patchUser, roleModal]);

  const handleConfirmDelete = useCallback(async () => {
    const { user } = deleteModal;
    if (!user) return;
    setDeleteModal((prev) => ({ ...prev, loading: true }));
    try {
      await deleteUser(user._id);
      removeUser(user._id);
      toast.success(`已删除 ${user.name}。`);
      setDeleteModal({ open: false, user: null, loading: false });
    } catch (err) {
      toast.error(
        err?.response?.data?.message ?? '无法删除用户。',
      );
      setDeleteModal((prev) => ({ ...prev, loading: false }));
    }
  }, [deleteModal, removeUser]);

  const handleExportCsv = useCallback(() => {
    toast('CSV 导出即将推出 — 将在 v2 接入服务端接口。', {
      icon: 'ℹ️',
    });
  }, []);

  /* -------------------------------- render -------------------------------- */

  const isInitialLoading = status === 'loading' && users.length === 0;
  const headerCount = useMemo(() => {
    if (status === 'loading') return null;
    return pageInfo.total;
  }, [pageInfo.total, status]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text">
            用户
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            {headerCount === null
              ? '正在加载目录…'
              : `共 ${headerCount} 个账户`}
          </p>
        </div>
        <Button
          variant="outline"
          leftIcon={<Icon name="Download" size={16} />}
          onClick={handleExportCsv}
        >
          导出 CSV
        </Button>
      </header>

      {/* Toolbar ------------------------------------------------------------ */}
      <div className="rounded-2xl border border-border bg-bg-subtle p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <Input
              placeholder="按姓名或邮箱搜索…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leadingIcon={<Icon name="Search" size={16} />}
              trailingIcon={
                search ? (
                  <button
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => setSearch('')}
                    className="text-text-subtle hover:text-text"
                  >
                    <Icon name="X" size={14} />
                  </button>
                ) : null
              }
            />
          </div>
          <Select
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
            aria-label="按账户状态筛选"
            className="w-40"
          >
            {ACTIVE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
        <RoleFilterChips value={role} onChange={setRole} />
      </div>

      {/* Table -------------------------------------------------------------- */}
      {status === 'error' ? (
        <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
          <div className="flex items-start gap-3">
            <Icon name="AlertTriangle" size={18} className="mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">无法加载用户目录。</p>
              <p className="mt-1 text-text-muted">{error}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchUsers}
              leftIcon={<Icon name="RefreshCcw" size={14} />}
            >
              重试
            </Button>
          </div>
        </div>
      ) : isInitialLoading ? (
        <UsersTableSkeleton />
      ) : users.length === 0 ? (
        <div className="rounded-2xl border border-border bg-bg shadow-xs">
          <EmptyState
            icon="UsersRound"
            title="没有符合条件的用户"
            description="尝试清除搜索或切换角色筛选。"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setRole('all');
                  setActiveFilter('all');
                }}
              >
                重置筛选
              </Button>
            }
          />
        </div>
      ) : (
        <UsersTable
          users={users}
          currentUserId={currentUserId}
          togglingId={togglingId}
          onToggleActive={handleToggleActive}
          onChangeRole={handleOpenRole}
          onDelete={(user) =>
            setDeleteModal({ open: true, user, loading: false })
          }
        />
      )}

      {/* Pagination -------------------------------------------------------- */}
      {pageInfo.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-muted">
            第 {pageInfo.page} / {pageInfo.totalPages} 页
          </p>
          <Pagination
            page={pageInfo.page}
            pageCount={pageInfo.totalPages}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Change role modal ------------------------------------------------- */}
      <Modal
        open={roleModal.open}
        onClose={
          roleModal.loading
            ? () => {}
            : () => setRoleModal((prev) => ({ ...prev, open: false }))
        }
        title={roleModal.user ? `更改 ${roleModal.user.name} 的角色` : '更改角色'}
        description="角色决定该用户可访问应用的哪些区域。"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={roleModal.loading}
              onClick={() =>
                setRoleModal((prev) => ({ ...prev, open: false }))
              }
            >
              取消
            </Button>
            <Button
              onClick={handleConfirmRole}
              loading={roleModal.loading}
              disabled={roleModal.user?.role === roleModal.nextRole}
            >
              保存角色
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            value={roleModal.nextRole}
            onChange={(e) =>
              setRoleModal((prev) => ({ ...prev, nextRole: e.target.value }))
            }
            aria-label="选择新角色"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
          {roleModal.user?.role === ROLES.admin &&
            roleModal.nextRole !== ROLES.admin && (
              <p className="text-xs text-warning">
                降级管理员将移除其对审核控制台的访问权限。平台会拒绝降级最后一名管理员。
              </p>
            )}
        </div>
      </Modal>

      {/* Delete user modal ------------------------------------------------- */}
      <ConfirmModal
        open={deleteModal.open}
        loading={deleteModal.loading}
        onClose={() =>
          deleteModal.loading
            ? null
            : setDeleteModal({ open: false, user: null, loading: false })
        }
        onConfirm={handleConfirmDelete}
        title={
          deleteModal.user
            ? `删除 ${deleteModal.user.name}？`
            : '删除用户？'
        }
        description={
          deleteModal.user
            ? `将永久删除 ${deleteModal.user.name}（${deleteModal.user.email}）、其报名记录、测验作答，以及其拥有的课程。此操作不可撤销。`
            : ''
        }
        confirmLabel="删除用户"
        danger
      />
    </div>
  );
}
