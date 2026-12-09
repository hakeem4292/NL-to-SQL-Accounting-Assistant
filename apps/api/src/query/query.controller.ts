import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { QueryService } from './query.service';
import { QueryRequestSchema, type QueryResponse } from './query.types';

@Controller('query')
@UseGuards(ThrottlerGuard)
export class QueryController {
  constructor(private readonly queryService: QueryService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async query(@Body() body: unknown): Promise<QueryResponse> {
    const parsed = QueryRequestSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid question input.';
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: firstIssue,
      });
    }

    return this.queryService.executeQuestion(parsed.data.question);
  }
}
