import './config';

import { Module } from '@nestjs/common';

import { DocStorageModule } from '../doc';
import { PermissionModule } from '../permission';
import { DocApiController } from './api-controller';
import { DocRpcController } from './controller';
import { DocServiceCronJob } from './job';

@Module({
  imports: [DocStorageModule, PermissionModule],
  providers: [DocServiceCronJob],
  controllers: [DocRpcController, DocApiController],
})
export class DocServiceModule {}
