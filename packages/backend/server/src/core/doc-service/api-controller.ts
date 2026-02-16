import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Post,
  Put,
} from '@nestjs/common';

import { NotFound } from '../../base';
import { createDocWithMarkdown } from '../../native';
import { Models } from '../../models';
import { CurrentUser } from '../auth';
import {
  DatabaseDocReader,
  DocWriter,
  PgWorkspaceDocStorageAdapter,
} from '../doc';
import { AccessController } from '../permission';

@Controller('/api/docs')
export class DocApiController {
  private readonly logger = new Logger(DocApiController.name);

  constructor(
    private readonly docReader: DatabaseDocReader,
    private readonly docWriter: DocWriter,
    private readonly storage: PgWorkspaceDocStorageAdapter,
    private readonly ac: AccessController,
    private readonly models: Models
  ) {}

  @Get('/workspaces')
  async listWorkspaces(@CurrentUser() user: CurrentUser) {
    const roles = await this.models.workspaceUser.getUserActiveRoles(user.id);

    const map = new Map(
      roles.map(({ workspaceId, type }) => [workspaceId, type])
    );

    const workspaces = await this.models.workspace.findMany(
      roles.map(({ workspaceId }) => workspaceId)
    );

    return workspaces.map(workspace => ({
      id: workspace.id,
      role: map.get(workspace.id),
      createdAt: workspace.createdAt,
    }));
  }

  @Get('/workspaces/:wsId/docs')
  async listDocs(
    @CurrentUser() user: CurrentUser,
    @Param('wsId') wsId: string
  ) {
    await this.ac.user(user.id).workspace(wsId).assert('Workspace.Read');

    const [, rows] = await this.models.doc.paginateDocInfo(wsId, {
      first: 100,
      offset: 0,
    });

    // Filter by doc read permission
    const accessible = await this.ac
      .user(user.id)
      .workspace(wsId)
      .docs(rows, 'Doc.Read');

    // Enrich with content metadata (title/summary)
    const docs = await Promise.all(
      accessible.map(async row => {
        const content = await this.docReader.getDocContent(wsId, row.docId);
        return {
          id: row.docId,
          title: content?.title ?? '',
          summary: content?.summary ?? '',
          mode: row.mode,
          updatedAt: row.updatedAt,
        };
      })
    );

    return docs;
  }

  @Get('/workspaces/:wsId/docs/:docId/markdown')
  async getDocMarkdown(
    @CurrentUser() user: CurrentUser,
    @Param('wsId') wsId: string,
    @Param('docId') docId: string
  ) {
    await this.ac.user(user.id).doc(wsId, docId).assert('Doc.Read');

    const result = await this.docReader.getDocMarkdown(wsId, docId, false);
    if (!result) {
      throw new NotFound('Doc not found');
    }
    return result;
  }

  @Put('/workspaces/:wsId/docs/:docId/markdown')
  async updateDocMarkdown(
    @CurrentUser() user: CurrentUser,
    @Param('wsId') wsId: string,
    @Param('docId') docId: string,
    @Body() body: { markdown: string }
  ) {
    await this.ac.user(user.id).doc(wsId, docId).assert('Doc.Update');

    const result = await this.docWriter.updateDoc(
      wsId,
      docId,
      body.markdown,
      user.id
    );
    return result;
  }

  @Post('/workspaces/:wsId/docs')
  async createDoc(
    @CurrentUser() user: CurrentUser,
    @Param('wsId') wsId: string,
    @Body() body: { title: string; markdown: string }
  ) {
    await this.ac.user(user.id).workspace(wsId).assert('Workspace.CreateDoc');

    // Ensure workspace root doc exists (normally created by client sync)
    await this.ensureRootDoc(wsId);

    const result = await this.docWriter.createDoc(
      wsId,
      body.title,
      body.markdown,
      user.id
    );
    return result;
  }

  /**
   * Creates a minimal workspace root doc if one doesn't exist yet.
   * In normal AFFiNE usage, the Yjs client creates this on first sync.
   * For API-only workflows, we bootstrap it here.
   */
  private async ensureRootDoc(wsId: string): Promise<void> {
    const existing = await this.storage.getDoc(wsId, wsId);
    if (existing?.bin) {
      return;
    }
    this.logger.log(`Initializing root doc for workspace ${wsId}`);
    const rootBin = createDocWithMarkdown('', '', wsId);
    await this.storage.pushDocUpdates(wsId, wsId, [rootBin]);
  }
}
