import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: '.',
  manifest: {
    name: 'RoleReady',
    description: '从一批职位里挑出值得准备的，再针对选定职位做差距诊断、简历改写和面试准备',
    /**
     * Storage + scripting + sidePanel + contextMenus are required. Hosts and
     * `tabs` stay optional and are requested only when the user clicks
     * "从当前页提取" or tests a model endpoint (PRD 6.1 / 7.3).
     *
     * `contextMenus` is required (not optional): the "add selection as JD" item
     * must already exist on first right-click. That path uses Chrome's
     * `selectionText` and does not need a host permission.
     */
    permissions: ['storage', 'sidePanel', 'scripting', 'contextMenus'],
    /**
     * Hosts are requested at runtime, one origin at a time: the BYOK model endpoint
     * and, separately, the job board the user asked to read. `tabs` is also optional
     * and only requested when they click "从当前页提取", so we can see that tab's URL.
     */
    optional_permissions: ['tabs'],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    action: {},
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
