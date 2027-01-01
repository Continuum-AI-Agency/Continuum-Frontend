// The project routes' response schemas, as a chunk of their own. contracts' live/projects.ts reads
// a proposal with the whole creative-workspace graph (~160 KB of schemas), which a Live page with
// no project tab never needs: projects.ts loads this module alongside its first project read.

export {
  liveProjectCampaignSchema,
  liveProjectDecideResponseSchema,
  liveProjectProposalResponseSchema,
  liveProjectResponseSchema,
  liveProjectsResponseSchema,
} from '@continuum/contracts';
