import { Module } from '@nestjs/common';
import { LLM_CLIENT } from './llm/llm-client.interface';
import { OpenAiLlmClient } from './llm/openai-llm.client';
import { QueryController } from './query.controller';
import { QueryService } from './query.service';

@Module({
  controllers: [QueryController],
  providers: [
    QueryService,
    OpenAiLlmClient,
    {
      provide: LLM_CLIENT,
      useExisting: OpenAiLlmClient,
    },
  ],
})
export class QueryModule {}
