import { fileURLToPath } from 'node:url';
import { ComponentLoader } from 'adminjs';

// Resolves to src/admin/components under tsx and to dist/components in the bundle, where tsdown
// copies the folder: AdminJS checks that each component file exists, even when its bundle is prebuilt.
const componentsFolder = fileURLToPath(new URL('./components', import.meta.url));

export const componentLoader = new ComponentLoader();

export const Components = {
  Dashboard: componentLoader.add('Dashboard', `${componentsFolder}/Dashboard`),
  LiveRooms: componentLoader.add('LiveRooms', `${componentsFolder}/LiveRooms`),
  CardStats: componentLoader.add('CardStats', `${componentsFolder}/CardStats`),
  PackImport: componentLoader.add('PackImport', `${componentsFolder}/PackImport`),
  PackExport: componentLoader.add('PackExport', `${componentsFolder}/PackExport`),
  ReviewCardRequest: componentLoader.add(
    'ReviewCardRequest',
    `${componentsFolder}/ReviewCardRequest`,
  ),
};
