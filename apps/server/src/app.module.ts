import { Module } from '@nestjs/common';
import { dataProviders } from './db.provider.js';
import { ProjectsController } from './projects/projects.controller.js';
import { ProjectsService } from './projects/projects.service.js';
import { AssetsController } from './assets/assets.controller.js';
import { TimelineController } from './timeline/timeline.controller.js';
import { MediaController } from './media/media.controller.js';
import { JobsController } from './jobs/jobs.controller.js';
import { JobsService } from './jobs/jobs.service.js';
import { JobsGateway } from './jobs/jobs.gateway.js';

@Module({
  controllers: [
    ProjectsController,
    AssetsController,
    TimelineController,
    MediaController,
    JobsController,
  ],
  providers: [...dataProviders, ProjectsService, JobsService, JobsGateway],
})
export class AppModule {}
