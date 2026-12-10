import AdminJS from 'adminjs';
import { baseAdminOptions } from './options';

// Build step (pnpm build): writes the custom components' bundle to $ADMIN_JS_TMP_DIR/bundle.js, so the
// pod serves a prebuilt file with ADMIN_JS_SKIP_BUNDLE=true instead of running rollup at startup.
// AdminJS only bundles when NODE_ENV is production, which the package script sets.
const admin = new AdminJS(baseAdminOptions);
await admin.initialize();
console.log(
  `AdminJS components bundled into ${process.env.ADMIN_JS_TMP_DIR ?? '.adminjs'}/bundle.js`,
);
