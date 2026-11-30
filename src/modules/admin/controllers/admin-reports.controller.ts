import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AdminReportsService } from '../services/admin-reports.service';
import { AdminQueryDto } from '../dto/admin-query.dto';
import { FirebaseAuthGuard } from '../../../common/guards/auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequirePermission } from '../../../common/decorators/permissions.decorator';
import { Role } from '../../../common/enums/role.enum';

@Controller('api/v1/admin/reports')
@UseGuards(FirebaseAuthGuard, RolesGuard, PermissionsGuard)
@Roles(Role.ADMIN)
export class AdminReportsController {
  constructor(private readonly reportsService: AdminReportsService) {}

  @Get()
  @RequirePermission('reports', 'view')
  async generateReportByQuery(@Query() query: AdminQueryDto & { category?: string }) {
    return this.reportsService.generateReport(query.category || 'ORDERS', query);
  }

  @Get(':category/export')
  @RequirePermission('reports', 'export')
  async exportReportCsv(
    @Param('category') category: string,
    @Query() query: AdminQueryDto,
    @Res() res: Response,
  ) {
    const { csv, filename } = await this.reportsService.exportReportCsv(category, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get(':category')
  @RequirePermission('reports', 'view')
  async generateReport(
    @Param('category') category: string,
    @Query() query: AdminQueryDto,
  ) {
    return this.reportsService.generateReport(category, query);
  }
}
