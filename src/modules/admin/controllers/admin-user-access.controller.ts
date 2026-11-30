import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AdminAccessService } from '../services/admin-access.service';
import { AdminQueryDto } from '../dto/admin-query.dto';
import {
  CreateAdminRoleDto,
  CreateAdminUserDto,
  UpdateAdminRoleDto,
  UpdateAdminUserRoleDto,
  UpdateRolePermissionsDto,
} from '../dto/admin-domain.dto';
import { FirebaseAuthGuard } from '../../../common/guards/auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermission } from '../../../common/decorators/permissions.decorator';
import { Role } from '../../../common/enums/role.enum';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';

@Controller('api/v1/admin/user-access')
@UseGuards(FirebaseAuthGuard, RolesGuard, PermissionsGuard)
@Roles(Role.ADMIN)
export class AdminUserAccessController {
  constructor(private readonly accessService: AdminAccessService) {}

  @Get('users')
  @RequirePermission('roles_permissions', 'view')
  async listUsers(@Query() query: AdminQueryDto) {
    return this.accessService.listUsers(query);
  }

  @Post('users')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('roles_permissions', 'create')
  async inviteUser(
    @Body() dto: CreateAdminUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.inviteUser(dto, actor?.id, actor?.name, actor?.adminRole);
  }

  @Patch('users/:id/role')
  @RequirePermission('roles_permissions', 'edit')
  async updateUserRole(
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.updateUserRole(
      id,
      dto,
      actor?.id,
      actor?.name,
      actor?.adminRole,
    );
  }

  @Get('roles')
  @RequirePermission('roles_permissions', 'view')
  async listRoles() {
    return this.accessService.listRoles();
  }

  @Post('roles')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('roles_permissions', 'create')
  async createRole(@Body() dto: CreateAdminRoleDto) {
    return this.accessService.createRole(dto);
  }

  @Patch('roles/:id')
  @RequirePermission('roles_permissions', 'edit')
  async updateRole(@Param('id') id: string, @Body() dto: UpdateAdminRoleDto) {
    return this.accessService.updateRole(id, dto);
  }

  @Delete('roles/:id')
  @RequirePermission('roles_permissions', 'delete')
  async deleteRole(@Param('id') id: string) {
    return this.accessService.deleteRole(id);
  }

  @Get('role-permissions')
  @RequirePermission('roles_permissions', 'view')
  async getRolePermissions() {
    return this.accessService.getRolePermissions();
  }

  @Get('permissions')
  @RequirePermission('roles_permissions', 'view')
  async getPermissionsAlias() {
    return this.accessService.getRolePermissions();
  }

  @Put('role-permissions')
  @RequirePermission('roles_permissions', 'edit')
  async updateRolePermissions(
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.updateRolePermissions(dto, actor?.id, actor?.name);
  }

  @Patch('role-permissions')
  @RequirePermission('roles_permissions', 'edit')
  async patchRolePermissionsAlias(
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.updateRolePermissions(dto, actor?.id, actor?.name);
  }

  @Put('permissions')
  @RequirePermission('roles_permissions', 'edit')
  async putPermissionsAlias(
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.updateRolePermissions(dto, actor?.id, actor?.name);
  }

  @Patch('permissions')
  @RequirePermission('roles_permissions', 'edit')
  async patchPermissionsAlias(
    @Body() dto: UpdateRolePermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.accessService.updateRolePermissions(dto, actor?.id, actor?.name);
  }
}

