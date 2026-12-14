import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ExternalProductsAdminController } from './external-products-admin.controller';
import { ExternalProductsController } from './external-products.controller';
import { ExternalProductsService } from './external-products.service';

@Module({
  imports: [PrismaModule],
  controllers: [ExternalProductsController, ExternalProductsAdminController],
  providers: [ExternalProductsService],
})
export class ExternalProductsModule {}
