import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ExternalProductStatus, Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  CreateExternalProductDto,
  UpdateExternalProductDto,
} from './dto/external-product.dto';
import { ExternalProductsService } from './external-products.service';

@ApiTags('Admin — External Products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/external-products')
export class ExternalProductsAdminController {
  constructor(private readonly products: ExternalProductsService) {}

  @Get()
  @ApiOperation({ summary: 'List every external product' })
  list() {
    return this.products.listAdmin();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an external product for editing' })
  get(@Param('id') id: string) {
    return this.products.getAdmin(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an external product' })
  create(@Body() dto: CreateExternalProductDto, @Req() req: any) {
    return this.products.create(dto, req.user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an external product' })
  update(@Param('id') id: string, @Body() dto: UpdateExternalProductDto) {
    return this.products.update(id, dto);
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish an external product' })
  publish(@Param('id') id: string) {
    return this.products.setStatus(id, ExternalProductStatus.PUBLISHED);
  }

  @Post(':id/unpublish')
  @ApiOperation({ summary: 'Move an external product back to draft' })
  unpublish(@Param('id') id: string) {
    return this.products.setStatus(id, ExternalProductStatus.DRAFT);
  }

  @Post(':id/archive')
  @ApiOperation({ summary: 'Archive an external product' })
  archive(@Param('id') id: string) {
    return this.products.setStatus(id, ExternalProductStatus.ARCHIVED);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an external product' })
  remove(@Param('id') id: string) {
    return this.products.remove(id);
  }
}
