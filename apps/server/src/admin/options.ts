import type { AdminJSOptions } from 'adminjs';
import { componentLoader } from './component-loader';

export const ADMIN_ROOT_PATH = '/admin';

/** What both the running admin and the build-time bundler need: paths, branding and components. */
export const baseAdminOptions = {
  rootPath: ADMIN_ROOT_PATH,
  loginPath: `${ADMIN_ROOT_PATH}/login`,
  logoutPath: `${ADMIN_ROOT_PATH}/logout`,
  componentLoader,
  branding: {
    companyName: 'Българщина · админ',
    logo: false,
    withMadeWithLove: false,
  },
} satisfies AdminJSOptions;
