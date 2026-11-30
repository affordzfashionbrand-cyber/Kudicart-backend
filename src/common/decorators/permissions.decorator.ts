import { SetMetadata } from '@nestjs/common';
import { PermissionActionKey } from '../../modules/admin/constants/rbac.constants';

export const PERMISSIONS_KEY = 'required_permission';

export interface RequiredPermissionMeta {
  moduleId: string;
  action: PermissionActionKey;
}

export const RequirePermission = (moduleId: string, action: PermissionActionKey = 'view') =>
  SetMetadata(PERMISSIONS_KEY, { moduleId, action } as RequiredPermissionMeta);
