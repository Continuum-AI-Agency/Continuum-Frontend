export type LayerDraftState = {
  dirty: boolean;
  busy: boolean;
  saveLabel: string;
  save: () => Promise<boolean>;
  discard: () => void;
};

export type LayerDraftChange = (draft: LayerDraftState | null) => void;
