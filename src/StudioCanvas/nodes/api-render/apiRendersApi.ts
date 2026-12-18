import {
  API_RENDER_DESTINATIONS_ROUTE,
  API_RENDER_DRAFT_SOURCES_STATUS_ROUTE,
  API_RENDER_DRIVE_SNAPSHOT_ROUTE,
  API_RENDER_ENVIRONMENTS_ROUTE,
  API_RENDER_IMPORT_MAPPING_ROUTE,
  API_RENDER_IMPORT_MEDIA_ROUTE,
  API_RENDER_INPUT_SETS_ROUTE,
  API_RENDER_MOTION_PROOF_FORMATS_ROUTE,
  API_RENDER_MOTION_PROOFS_ROUTE,
  API_RENDER_PREVIEW_LIVE_ROUTE,
  API_RENDER_PREVIEW_PICTURES_ROUTE,
  API_RENDER_PREVIEW_ROUTE,
  API_RENDER_PREVIEW_SKETCH_ROUTE,
  API_RENDER_SETS_ROUTE,
  API_RENDER_SLACK_CHANNELS_ROUTE,
  API_RENDER_SUGGEST_ROWS_ROUTE,
  API_RENDER_TEMPLATES_ROUTE,
  type ApiRenderBatchShareResponse,
  type ApiRenderCreateDeliveryDestinationRequest,
  type ApiRenderCreateInputSetRequest,
  type ApiRenderDeliveryDestination,
  type ApiRenderDeliveryDestinationsResponse,
  type ApiRenderDraftSourcesStatusRequest,
  type ApiRenderDraftSourcesStatusResponse,
  type ApiRenderEnvironmentListResponse,
  type ApiRenderFileSpecs,
  type ApiRenderInputSet,
  type ApiRenderInputSetListResponse,
  type ApiRenderSlackChannelListResponse,
  type ApiRenderSuggestRowsRequest,
  type ApiRenderSuggestRowsResponse,
  type ApiRenderTemplateContract,
  type ApiRenderTemplateListResponse,
  type ApiRenderUpdateInputSetRequest,
  apiRenderBatchShareResponseSchema,
  apiRenderDeliveryDestinationSchema,
  apiRenderDeliveryDestinationsResponseSchema,
  apiRenderDestinationRoute,
  apiRenderDraftSourcesStatusResponseSchema,
  apiRenderEnvironmentListResponseSchema,
  apiRenderFileSpecsRoute,
  apiRenderFileSpecsSchema,
  apiRenderInputSetListResponseSchema,
  apiRenderInputSetSchema,
  apiRenderSetZipShareRoute,
  apiRenderSlackChannelListResponseSchema,
  apiRenderSuggestRowsResponseSchema,
  apiRenderTemplateContractSchema,
  apiRenderTemplateListResponseSchema,
  type ChangeRenderSetTemplateRevisionRequest,
  type CreateForgeRenderSetRequest,
  DELIVERY_CAPABILITIES_ROUTE,
  type DeliveryCapabilities,
  type DeliverySpec,
  deliveryCapabilitiesSchema,
  EXPORTS_ROUTE,
  type ExportAnswer,
  type ExportListResponse,
  type ExportReadResponse,
  exportAnswerSchema,
  exportListResponseSchema,
  exportReadResponseSchema,
  FILES_BY_SHA256_ROUTE,
  type FileBySha256Response,
  FORGE_LIBRARY_STATE_ROUTE,
  FORGE_PROVENANCE_ROUTE,
  type ForgeImportMapping,
  type ForgeImportMappingQuery,
  type ForgeLibraryStateResponse,
  type ForgeMotionProof,
  type ForgeMotionProofFormat,
  type ForgeMotionProofRequest,
  type ForgeProvenanceResponse,
  type ForgeRenderDriveSnapshot,
  type ForgeRenderDriveSnapshotRequest,
  type ForgeRenderImportMediaRequest,
  type ForgeRenderImportMediaResponse,
  type ForgeRenderLive,
  type ForgeRenderLiveRequest,
  type ForgeRenderPictures,
  type ForgeRenderPicturesRequest,
  type ForgeRenderPreview,
  type ForgeRenderPreviewRequest,
  type ForgeRenderSet,
  type ForgeRenderSetShareResponse,
  type ForgeRenderSketch,
  type ForgeRenderSketchRequest,
  fileBySha256ResponseSchema,
  forgeImportMappingResponseSchema,
  forgeLibraryStateResponseSchema,
  forgeMotionProofFormatsSchema,
  forgeMotionProofSchema,
  forgeProvenanceResponseSchema,
  forgeRenderDriveSnapshotSchema,
  forgeRenderImportMediaResponseSchema,
  forgeRenderLiveSchema,
  forgeRenderPicturesSchema,
  forgeRenderPreviewSchema,
  forgeRenderSetSchema,
  forgeRenderSetShareResponseSchema,
  forgeRenderSetShareRoute,
  forgeRenderSketchSchema,
  isLayerSwitch,
  jobExportsRoute,
  type ProvenanceSidecar,
  provenanceSidecarSchema,
  type UpdateForgeRenderSetRequest,
  versionExportsRoute,
} from '@continuum/contracts';
import { http } from '@/lib/api/http';
import { query, renderCallsThrough } from './renderRetry';

/** What an export is made from: one render output (its Library version), or a Library version. */
export type ExportTarget =
  | { kind: 'job'; brandId: string; jobId: string; outputId: string }
  | { kind: 'version'; brandId: string; assetId: string; versionId: string };

export const apiRendersApi = {
  // The calls a deploy cut retries: built in renderRetry.ts, where their wiring is tested.
  ...renderCallsThrough(http),
  importMedia(input: ForgeRenderImportMediaRequest) {
    return http.request<ForgeRenderImportMediaResponse>({
      path: API_RENDER_IMPORT_MEDIA_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderImportMediaResponseSchema,
    });
  },
  /** The column mapping this brand last confirmed for one template; null until one is saved. */
  async getImportMapping(input: ForgeImportMappingQuery): Promise<ForgeImportMapping | null> {
    const answer = await http.request<{ mapping: ForgeImportMapping | null }>({
      path: `${API_RENDER_IMPORT_MAPPING_ROUTE}?${query(input)}`,
      schema: forgeImportMappingResponseSchema,
    });
    return answer.mapping;
  },
  saveImportMapping(input: ForgeImportMappingQuery & { mapping: ForgeImportMapping | null }) {
    return http.request<{ mapping: ForgeImportMapping | null }>({
      path: API_RENDER_IMPORT_MAPPING_ROUTE,
      method: 'PUT',
      body: input,
      schema: forgeImportMappingResponseSchema,
    });
  },
  snapshotDriveFolder(input: ForgeRenderDriveSnapshotRequest) {
    return http.request<ForgeRenderDriveSnapshot>({
      path: API_RENDER_DRIVE_SNAPSHOT_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderDriveSnapshotSchema,
    });
  },
  // Which workspaces this brand can render into. Most brands answer with one — the picker
  // collapses to a label then — but a brand with several could previously reach only its
  // default and had no way to see that the others existed.
  listEnvironments(brandId: string) {
    return http.request<ApiRenderEnvironmentListResponse>({
      path: `${API_RENDER_ENVIRONMENTS_ROUTE}?${query({ brandId })}`,
      schema: apiRenderEnvironmentListResponseSchema,
    });
  },
  // `bindingId` is omitted, not sent empty, when the node is on the brand's default: an absent
  // param means "the default" on the server, and sending a blank one would be a 400.
  listTemplates(brandId: string, bindingId?: string | null) {
    return http.request<ApiRenderTemplateListResponse>({
      path: `${API_RENDER_TEMPLATES_ROUTE}?${query(bindingId ? { brandId, bindingId } : { brandId })}`,
      schema: apiRenderTemplateListResponseSchema,
    });
  },
  // A switched-off field (a design import's layer nobody turned on) is not the caller's to fill:
  // the server renders what the file says. Dropped here, so no grid, node or import asks for it.
  async getContract(brandId: string, templateKey: string, bindingId?: string | null) {
    const contract = await http.request<ApiRenderTemplateContract>({
      path: `${API_RENDER_TEMPLATES_ROUTE}/${encodeURIComponent(templateKey)}/contract?${query(
        bindingId ? { brandId, bindingId } : { brandId },
      )}`,
      schema: apiRenderTemplateContractSchema,
    });
    return {
      ...contract,
      variables: contract.variables.filter((variable) => variable.exposed !== false),
      // Kept aside rather than dropped: a layer's Show switch nobody asked for yet, which the
      // Render tab offers as a column (UTEC's career logo was one of these, found by SQL).
      layerSwitchesNotAsked: contract.variables.filter(
        (variable) => variable.exposed === false && isLayerSwitch(variable.sourceSlotKey),
      ),
      // Filled by the server from another field (a fill's outline copy, a headline's second line):
      // the grid needs them only to take the source's lines and name a split that does not fit.
      linkedFields: contract.variables.filter((variable) => variable.derivedFrom !== null),
    };
  },
  /** One row composed over the closest real render (or drawn whole from the template) on the server. */
  composePreview(input: ForgeRenderPreviewRequest, signal?: AbortSignal) {
    return http.request<ForgeRenderPreview>({
      path: API_RENDER_PREVIEW_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderPreviewSchema,
      signal,
    });
  },
  livePreview(input: ForgeRenderLiveRequest, signal?: AbortSignal) {
    return http.request<ForgeRenderLive>({
      path: API_RENDER_PREVIEW_LIVE_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderLiveSchema,
      signal,
    });
  },
  previewPictures(input: ForgeRenderPicturesRequest, signal?: AbortSignal) {
    return http.request<ForgeRenderPictures>({
      path: API_RENDER_PREVIEW_PICTURES_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderPicturesSchema,
      signal,
    });
  },
  sketchPreview(input: ForgeRenderSketchRequest) {
    return http.request<ForgeRenderSketch>({
      path: API_RENDER_PREVIEW_SKETCH_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderSketchSchema,
    });
  },
  startMotionProof(input: ForgeMotionProofRequest) {
    return http.request<ForgeMotionProof>({
      path: API_RENDER_MOTION_PROOFS_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeMotionProofSchema,
    });
  },
  listMotionProofFormats(brandId: string, bindingId: string, templateKey: string) {
    return http.request<ForgeMotionProofFormat[]>({
      path: `${API_RENDER_MOTION_PROOF_FORMATS_ROUTE}?${query({ brandId, bindingId, templateKey })}`,
      schema: forgeMotionProofFormatsSchema,
    });
  },
  getMotionProof(brandId: string, proofId: string) {
    return http.request<ForgeMotionProof>({
      path: `${API_RENDER_MOTION_PROOFS_ROUTE}/${encodeURIComponent(proofId)}?${query({ brandId })}`,
      schema: forgeMotionProofSchema,
    });
  },
  getFileSpecs(brandId: string, jobId: string, outputId: string) {
    return http.request<ApiRenderFileSpecs>({
      path: `${apiRenderFileSpecsRoute(jobId, outputId)}?${query({ brandId })}`,
      schema: apiRenderFileSpecsSchema,
    });
  },

  // Delivery exports (template-forge docs/design/delivery-export-contract.md §2): any render
  // output or Library version in any delivery spec, and what made a file.
  deliveryCapabilities() {
    return http.request<DeliveryCapabilities>({
      path: DELIVERY_CAPABILITIES_ROUTE,
      schema: deliveryCapabilitiesSchema,
    });
  },
  /** 202 with a new or in-progress export, or 200 with a ready one (a dedupe hit). */
  requestExport(
    target: ExportTarget,
    choice: { presetId: string } | { spec: DeliverySpec },
  ): Promise<ExportAnswer> {
    return http.request<ExportAnswer>(
      target.kind === 'job'
        ? {
            path: jobExportsRoute(encodeURIComponent(target.jobId)),
            method: 'POST',
            body: { brandId: target.brandId, outputId: target.outputId, ...choice },
            schema: exportAnswerSchema,
          }
        : {
            path: versionExportsRoute(
              encodeURIComponent(target.assetId),
              encodeURIComponent(target.versionId),
            ),
            method: 'POST',
            body: { brandId: target.brandId, ...choice },
            schema: exportAnswerSchema,
          },
    );
  },
  /** The export and, once it is ready, a 60 s download link. */
  readExport(brandId: string, exportId: string) {
    return http.request<ExportReadResponse>({
      path: `${EXPORTS_ROUTE}/${encodeURIComponent(exportId)}?${query({ brandId })}`,
      schema: exportReadResponseSchema,
    });
  },
  /** The exports already made of one job output's Library version. */
  listJobExports(brandId: string, jobId: string, outputId: string) {
    return http.request<ExportListResponse>({
      path: `${jobExportsRoute(encodeURIComponent(jobId))}?${query({ brandId, outputId })}`,
      schema: exportListResponseSchema,
    });
  },
  exportProvenance(brandId: string, exportId: string) {
    return http.request<ProvenanceSidecar>({
      path: `${EXPORTS_ROUTE}/${encodeURIComponent(exportId)}/provenance.json?${query({ brandId })}`,
      schema: provenanceSidecarSchema,
    });
  },
  /** What a file is, by the sha256 of its bytes: an export, a Library version, or nothing. */
  fileBySha256(brandId: string, sha256: string) {
    return http.request<FileBySha256Response>({
      path: `${FILES_BY_SHA256_ROUTE}/${sha256}?${query({ brandId })}`,
      schema: fileBySha256ResponseSchema,
    });
  },

  // Saved input sets. Brand-scoped everywhere; `templateKey` is the server's optional
  // filter, and the node always passes it — a set authored against one template's
  // contract is meaningless against another.
  listInputSets(brandId: string, templateKey?: string) {
    const params = templateKey ? query({ brandId, templateKey }) : query({ brandId });
    return http.request<ApiRenderInputSetListResponse>({
      path: `${API_RENDER_INPUT_SETS_ROUTE}?${params}`,
      schema: apiRenderInputSetListResponseSchema,
    });
  },
  createInputSet(input: ApiRenderCreateInputSetRequest) {
    return http.request<ApiRenderInputSet>({
      path: API_RENDER_INPUT_SETS_ROUTE,
      method: 'POST',
      body: input,
      schema: apiRenderInputSetSchema,
    });
  },
  // The one asymmetry in this surface: PATCH reads brandId from the BODY, not the
  // query string. Mirrored here rather than "fixed", because the server is the server.
  updateInputSet(inputSetId: string, input: ApiRenderUpdateInputSetRequest) {
    return http.request<ApiRenderInputSet>({
      path: `${API_RENDER_INPUT_SETS_ROUTE}/${encodeURIComponent(inputSetId)}`,
      method: 'PATCH',
      body: input,
      schema: apiRenderInputSetSchema,
    });
  },
  deleteInputSet(brandId: string, inputSetId: string) {
    return http.request<void>({
      path: `${API_RENDER_INPUT_SETS_ROUTE}/${encodeURIComponent(inputSetId)}?${query({ brandId })}`,
      method: 'DELETE',
    });
  },

  createRenderSet(input: CreateForgeRenderSetRequest) {
    return http.request<ForgeRenderSet>({
      path: API_RENDER_SETS_ROUTE,
      method: 'POST',
      body: input,
      schema: forgeRenderSetSchema,
    });
  },
  updateRenderSet(setId: string, input: UpdateForgeRenderSetRequest) {
    return http.request<ForgeRenderSet>({
      path: `${API_RENDER_SETS_ROUTE}/${encodeURIComponent(setId)}`,
      method: 'PUT',
      body: input,
      schema: forgeRenderSetSchema,
    });
  },
  changeRenderSetTemplateRevision(setId: string, input: ChangeRenderSetTemplateRevisionRequest) {
    return http.request<ForgeRenderSet>({
      path: `${API_RENDER_SETS_ROUTE}/${encodeURIComponent(setId)}/template-revision`,
      method: 'POST',
      body: input,
      schema: forgeRenderSetSchema,
    });
  },
  deleteRenderSet(brandId: string, setId: string) {
    return http.request<void>({
      path: `${API_RENDER_SETS_ROUTE}/${encodeURIComponent(setId)}?${query({ brandId })}`,
      method: 'DELETE',
    });
  },

  // The Library side of Forge. Review status, version and comment count of up to 200 of the
  // brand's Library assets (outputs or not), and where one output came from in Forge.
  libraryState(brandId: string, assetIds: string[]) {
    return http.request<ForgeLibraryStateResponse>({
      path: `${FORGE_LIBRARY_STATE_ROUTE}?${query({ brandId, assetIds: assetIds.join(',') })}`,
      schema: forgeLibraryStateResponseSchema,
    });
  },
  getProvenance(brandId: string, assetId: string) {
    return http.request<ForgeProvenanceResponse>({
      path: `${FORGE_PROVENANCE_ROUTE}?${query({ brandId, assetId })}`,
      schema: forgeProvenanceResponseSchema,
    });
  },
  /**
   * A link to the whole set as one zip: each row's newest finished render plus manifest.csv, so
   * a batch that retried failed rows is folded into the one it retried.
   */
  shareRenderSetZip(brandId: string, setId: string) {
    return http.request<ApiRenderBatchShareResponse>({
      path: apiRenderSetZipShareRoute(setId),
      method: 'POST',
      body: { brandId },
      schema: apiRenderBatchShareResponseSchema,
    });
  },
  /**
   * The set's Library collection as a revocable share link. Refused 409
   * `render_set_not_in_library` while nothing in the set has rendered into the Library.
   */
  shareRenderSet(brandId: string, setId: string) {
    return http.request<ForgeRenderSetShareResponse>({
      path: forgeRenderSetShareRoute(setId),
      method: 'POST',
      body: { brandId },
      schema: forgeRenderSetShareResponseSchema,
    });
  },

  // AI fill for the requests grid. Proposals only — nothing is rendered or saved.
  suggestRows(input: ApiRenderSuggestRowsRequest) {
    return http.request<ApiRenderSuggestRowsResponse>({
      path: API_RENDER_SUGGEST_ROWS_ROUTE,
      method: 'POST',
      body: input,
      schema: apiRenderSuggestRowsResponseSchema,
    });
  },
  draftSourcesStatus(input: ApiRenderDraftSourcesStatusRequest) {
    return http.request<ApiRenderDraftSourcesStatusResponse>({
      path: API_RENDER_DRAFT_SOURCES_STATUS_ROUTE,
      method: 'POST',
      body: input,
      schema: apiRenderDraftSourcesStatusResponseSchema,
    });
  },
  // Delivery destinations: where a render can go besides the Library. The Slack channel list is
  // the requesting user's own workspace, so it is safe to show in a brand-scoped picker.
  listDeliveryDestinations(brandId: string) {
    return http.request<ApiRenderDeliveryDestinationsResponse>({
      path: `${API_RENDER_DESTINATIONS_ROUTE}?${query({ brandId })}`,
      schema: apiRenderDeliveryDestinationsResponseSchema,
    });
  },
  listSlackChannels(brandId: string) {
    return http.request<ApiRenderSlackChannelListResponse>({
      path: `${API_RENDER_SLACK_CHANNELS_ROUTE}?${query({ brandId })}`,
      schema: apiRenderSlackChannelListResponseSchema,
    });
  },
  createDeliveryDestination(input: ApiRenderCreateDeliveryDestinationRequest) {
    return http.request<ApiRenderDeliveryDestination>({
      path: API_RENDER_DESTINATIONS_ROUTE,
      method: 'POST',
      body: input,
      schema: apiRenderDeliveryDestinationSchema,
    });
  },
  /**
   * Switches a room off (`active = false`) — nothing is deleted, so the rows already delivered
   * there keep reading. Refused 409 `chat_destination_has_pending_approvals` when it is the last
   * active room on a package whose approvals are still pending: retiring it would strand them.
   */
  retireDeliveryDestination(destinationId: string) {
    return http.request<void>({
      path: apiRenderDestinationRoute(destinationId),
      method: 'DELETE',
    });
  },
};
