import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PostcodeService } from './postcode.service';

@ApiTags('Geography')
@Controller('geography')
export class GeographyController {
  constructor(private readonly postcodeService: PostcodeService) {}

  @Post('validate-postcode')
  @ApiOperation({
    summary: 'Validate a UK postcode and resolve its geographic hierarchy',
  })
  async validatePostcode(@Body('postcode') postcode: string) {
    const resolved = await this.postcodeService.resolve(postcode || '');
    return { success: true, data: resolved };
  }

  @Get('postcode-autocomplete')
  @ApiOperation({
    summary: 'Autocomplete partial UK postcodes with area details (UK only)',
  })
  @ApiQuery({ name: 'q', required: true, description: 'Partial UK postcode (at least 2 characters)' })
  async autocompletePostcode(@Query('q') q: string) {
    const suggestions = await this.postcodeService.autocomplete(q || '');
    return { success: true, data: suggestions };
  }
}
