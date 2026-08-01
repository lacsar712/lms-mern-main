/**
 * `CommandPalette` — global ⌘K (Ctrl+K on Windows/Linux) entry point.
 *
 * The actual `<CommandMenu>` (Modal + filtering UI + keyboard list) is
 * pulled in via `React.lazy`, so its bytes only ship when a user
 * actually presses the shortcut for the first time. The lightweight
 * keyboard listener mounted here costs essentially nothing.
 *
 * Items are derived from the current auth state so visitors see "Log
 * in / Sign up" while authenticated users see Dashboard, Settings, and
 * (for admins) the admin console — no item ever points to a route the
 * user wouldn't be allowed to land on.
 *
 * Mounted once inside `MainLayout` (the only chrome that hosts the
 * navbar search) so the palette is reachable from every public and
 * authenticated page.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../context/useAuth.js';
import { usePreferences } from '../../context/usePreferences.js';
import { ROUTES } from '../../utils/constants.js';
import { lazyWithReload } from '../../utils/lazyWithReload.js';

const CommandMenu = lazyWithReload(() =>
  import('../ui/CommandMenu.jsx').then((m) => ({ default: m.CommandMenu })),
);

const isEditableTarget = (target) =>
  target?.tagName === 'INPUT' ||
  target?.tagName === 'TEXTAREA' ||
  target?.tagName === 'SELECT' ||
  target?.isContentEditable;

export function CommandPalette() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isInstructor, isAdmin, logout } = useAuth();
  const { preferences, updatePreference } = usePreferences();
  const [open, setOpen] = useState(false);
  const [hasOpenedOnce, setHasOpenedOnce] = useState(false);

  useEffect(() => {
    const handler = (event) => {
      // ⌘K on macOS, Ctrl+K elsewhere — never hijack typing.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        setHasOpenedOnce(true);
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const close = useCallback(() => setOpen(false), []);

  const cycleTheme = useCallback(() => {
    const cycle = ['light', 'dark', 'system'];
    const current = preferences.theme ?? 'system';
    const next = cycle[(cycle.indexOf(current) + 1) % cycle.length];
    updatePreference('theme', next);
  }, [preferences.theme, updatePreference]);

  const items = useMemo(() => {
    const list = [
      {
        id: 'go-home',
        label: '前往首页',
        icon: 'Home',
        group: '导航',
        keywords: ['landing', 'home', '首页'],
        onSelect: () => navigate(ROUTES.home),
      },
      {
        id: 'go-catalog',
        label: '浏览课程',
        icon: 'BookOpen',
        group: '导航',
        keywords: ['catalog', 'search', '课程', '目录'],
        onSelect: () => navigate(ROUTES.catalog),
      },
      {
        id: 'go-teach',
        label: '讲师入驻',
        icon: 'GraduationCap',
        group: '导航',
        keywords: ['teach', 'become', '讲师'],
        onSelect: () => navigate(ROUTES.teach),
      },
    ];

    if (isAuthenticated) {
      list.push(
        {
          id: 'go-dashboard',
          label: '我的学习',
          icon: 'LayoutDashboard',
          group: '导航',
          keywords: ['dashboard', 'enrollments', '学习'],
          onSelect: () => navigate(ROUTES.dashboard),
        },
        {
          id: 'go-profile',
          label: '我的资料',
          icon: 'User',
          group: '导航',
          onSelect: () => navigate(ROUTES.profile(user?._id ?? user?.id ?? '')),
        },
      );
    }

    if (isInstructor || isAdmin) {
      list.push({
        id: 'go-instructor',
        label: '讲师控制台',
        icon: 'PenSquare',
        group: '导航',
        onSelect: () => navigate(ROUTES.instructor),
      });
    }

    if (isAdmin) {
      list.push({
        id: 'go-admin',
        label: '管理控制台',
        icon: 'ShieldCheck',
        group: '导航',
        onSelect: () => navigate(ROUTES.admin),
      });
    }

    list.push(
      {
        id: 'theme-cycle',
        label: '切换主题',
        icon: 'Palette',
        group: '偏好',
        hint: preferences.theme ?? 'system',
        keywords: ['dark', 'light', 'mode', '主题'],
        onSelect: cycleTheme,
      },
      {
        id: 'go-settings',
        label: '打开设置',
        icon: 'Settings',
        group: '偏好',
        hint: '⌘,',
        onSelect: () =>
          navigate(isAuthenticated ? ROUTES.settings : ROUTES.login),
      },
    );

    if (isAuthenticated) {
      list.push({
        id: 'logout',
        label: '退出登录',
        icon: 'LogOut',
        group: '账户',
        onSelect: logout,
      });
    } else {
      list.push(
        {
          id: 'login',
          label: '登录',
          icon: 'LogIn',
          group: '账户',
          onSelect: () => navigate(ROUTES.login),
        },
        {
          id: 'register',
          label: '创建账户',
          icon: 'UserPlus',
          group: '账户',
          onSelect: () => navigate(ROUTES.register),
        },
      );
    }

    return list;
  }, [
    cycleTheme,
    isAdmin,
    isAuthenticated,
    isInstructor,
    logout,
    navigate,
    preferences.theme,
    user?._id,
    user?.id,
  ]);

  if (!hasOpenedOnce) return null;

  return (
    <Suspense fallback={null}>
      <CommandMenu open={open} onClose={close} items={items} />
    </Suspense>
  );
}

export default CommandPalette;
