import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExternalProductsService } from './external-products.service';

@ApiTags('External Products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('external-products')
export class ExternalProductsController {
  constructor(private readonly products: ExternalProductsService) {}

  @Get()
  @ApiOperation({
    summary: 'List external products visible to the signed-in user',
    description:
      'Filters by the current membership plan and variant. Admins see every published product.',
  })
  list(@Req() req: any) {
    return this.products.listVisible(req.user.userId, req.user.role);
  }
}
