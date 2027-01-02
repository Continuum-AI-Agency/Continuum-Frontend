'use client';

import {
  callLibraryHref,
  canNestCollection,
  type LibraryBrowseDestination,
  type LibraryBrowseQuery,
  type LibraryMediaType,
  type LibrarySavedView,
  type LibrarySort,
  type MediaCollection,
  type MediaReviewStatus,
  orderCollectionsTree,
} from '@continuum/contracts';
import { useLocale, useTranslations as useUiTranslations } from 'next-intl';
import {
  type DragEvent,
  type HTMLAttributes,
  useCallback,
  useState,
  useMemo as useUiConfigMemo,
} from 'react';
import {
  BadgeCheck,
  Bookmark,
  BookmarkPlus,
  Eye,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  type IconComponent,
  Image,
  Layers2,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  Lock,
  PackageOpen,
  Pencil,
  ShieldAlert,
  Sparkles,
  Trash2,
  Type,
  UserCheck,
  UserLock,
  UsersRound,
  Workflow,
} from '@/components/icons';
import { useHasLive } from '@/components/navigation/LiveNavProvider';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/components/ui/toast-imperative';
import { useRouter } from '@/i18n/navigation';
import {
  createLibraryCollectionOperation,
  createLibrarySavedViewOperation,
  deleteLibraryCollectionOperation,
  deleteLibrarySavedViewOperation,
  updateLibraryCollectionOperation,
} from '@/lib/library/creativeOperations';
import { createShareLink } from '@/lib/library/share';
import { canEditLibrary, useBrandRole } from '@/lib/library/useBrandRole';
import type { LibrarySection } from '@/lib/media/sections';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { useCallLibrary } from './calls/api';
import { CallsSidebarGroup, callsSectionVisible } from './calls/CallsSidebarGroup';
import { CollectionMembersDialog } from './fields/CollectionMembersDialog';
import { RequestCollectionReviewDialog } from './review/RequestCollectionReviewDialog';
import { ShareBoxDialog } from './ShareBoxDialog';
import { StorageQuotaMeter } from './StorageQuotaMeter';
import { useLibraryLiveRefresh } from './useLibraryLiveRefresh';

// The seeded system views (media.ensure_library_system_views), in the order a
// person reaches for them. Their system_key prefix is what separates them from the
// product boards (canvas_outputs, forge_renders) that stay out of the sidebar.
const SYSTEM_VIEW_PREFIX = 'view_';
const COLLECTION_DRAG_TYPE = 'application/x-continuum-collection';
const SYSTEM_VIEW_ICONS: Record<string, IconComponent> = {
  view_needs_my_review: Eye,
  view_assigned_to_me: UserCheck,
  view_approved: BadgeCheck,
  view_forge_renders: Workflow,
};
const SYSTEM_VIEW_ORDER = Object.keys(SYSTEM_VIEW_ICONS);

export type { LibraryBrowseDestination };

type Props = {
  brandId: string;
  collections: MediaCollection[];
  savedViews: LibrarySavedView[];
  currentQuery: LibraryBrowseQuery;
  onSelectSavedView: (view: LibrarySavedView) => void;
  selectedCollectionId: string | null;
  onSelectCollection: (id: string | null) => void;
  selectedMediaType: LibraryMediaType;
  selectedSort: LibrarySort;
  selectedReviewStatuses: readonly MediaReviewStatus[];
  selectedTemplateOnly: boolean;
  section: LibrarySection;
  onSelectDestination: (destination: LibraryBrowseDestination) => void;
};

// The permanent sidebar answers "what is it?" only. Creation methods such as
// Reel, Clip, HyperFrame, and Canvas live in the filter popover so the browse
// tree stays short even as Continuum adds new generators.
function useLocalBrowseFoldersMessages() {
  const translateConfig = useUiTranslations('library');
  return useUiConfigMemo(() => {
    const value: {
      value: LibraryBrowseDestination;
      label: string;
      icon: IconComponent;
    }[] = [
      { value: 'home', label: translateConfig('home_3a786953'), icon: LayoutGrid },
      { value: 'images', label: translateConfig('images_be7e2f20'), icon: Image },
      { value: 'videos', label: translateConfig('videos_c9a96394'), icon: Film },
      { value: 'canvas', label: translateConfig('canvas_3824a9f4'), icon: Sparkles },
      { value: 'elements', label: translateConfig('elements_e1ff7a90'), icon: Layers2 },
      { value: 'sources', label: translateConfig('source_files_fa125556'), icon: PackageOpen },
      { value: 'templates', label: translateConfig('templates_56b564b7'), icon: LayoutTemplate },
      { value: 'review', label: translateConfig('needs_review_07297fa9'), icon: ShieldAlert },
      { value: 'everything', label: translateConfig('everything_75304cf7'), icon: HardDrive },
      { value: 'typography', label: translateConfig('typography_cab94aba'), icon: Type },
      { value: 'pipelines', label: translateConfig('pipelines_d1a8fffe'), icon: Workflow },
    ];
    return value;
  }, [translateConfig]);
}

function activeDestination(
  mediaType: LibraryMediaType,
  sort: LibrarySort,
  reviewStatuses: readonly MediaReviewStatus[],
  templateOnly: boolean,
  section: LibrarySection,
  destination: LibraryBrowseDestination | undefined,
  createdWith: readonly string[],
): LibraryBrowseDestination | null {
  if (section === 'typography') return 'typography';
  if (section === 'pipelines') return 'pipelines';
  if (section === 'calls') return null;
  if (destination) return destination;
  if (reviewStatuses.includes('in_review') || reviewStatuses.includes('needs_changes')) {
    return 'review';
  }
  if (templateOnly) return 'templates';
  if (createdWith.length === 1 && createdWith[0] === 'canvas') return 'canvas';
  if (mediaType === 'image') return 'images';
  if (mediaType === 'video') return 'videos';
  if (mediaType === 'project_file') return 'sources';
  if (mediaType === 'all' && sort === 'updated_desc') return 'home';
  if (mediaType === 'all') return 'everything';
  return null;
}

function withoutCursor(query: LibraryBrowseQuery): Omit<LibraryBrowseQuery, 'cursor'> {
  const copy = { ...query };
  delete copy.cursor;
  return copy;
}

function CollectionRow({
  collectionId,
  selected,
  label,
  kind,
  locked,
  isPrivate,
  isRestricted,
  dropTarget,
  onClick,
  onShare,
  onMembers,
  onRequestReview,
  onRename,
  onDelete,
  dragHandlers,
}: {
  collectionId: string;
  selected: boolean;
  label: string;
  kind: MediaCollection['kind'];
  locked: boolean;
  isPrivate: boolean;
  isRestricted: boolean;
  dropTarget: boolean;
  onClick: () => void;
  onShare: (() => void) | null;
  onMembers: (() => void) | null;
  onRequestReview: (() => void) | null;
  onRename: () => void;
  onDelete: () => void;
  dragHandlers: HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
}) {
  const translateUi = useUiTranslations('library');

  return (
    <div
      {...dragHandlers}
      data-testid="sidebar-collection"
      // The Library's delegated asset drop finds its target collection by this.
      data-collection-id={collectionId}
      data-collection-label={label}
      className={cn(
        'group flex items-center gap-0.5 rounded-lg',
        dropTarget && 'bg-primary/10 ring-1 ring-inset ring-primary/40',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent',
          selected && 'bg-accent font-medium',
        )}
      >
        {kind === 'smart' ? (
          <Sparkles className="size-4 shrink-0 text-violet-500" />
        ) : selected ? (
          <FolderOpen className="size-4 shrink-0 text-primary" />
        ) : (
          <Folder className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate">{label}</span>
        {isPrivate ? (
          <Lock
            aria-label={translateUi('private_only_you_can_see_it_47a7fe94')}
            className="size-3 shrink-0 text-muted-foreground"
          />
        ) : null}
        {isRestricted ? (
          <UserLock
            aria-label={translateUi('only_members_can_see_it_7df9ea75')}
            data-testid="collection-restricted"
            className="size-3 shrink-0 text-muted-foreground"
          />
        ) : null}
      </button>
      {onMembers ? (
        <button
          type="button"
          onClick={onMembers}
          aria-label={translateUi('members_of_value0_68be1e65', { value0: String(label) })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <UserLock className="size-3" />
        </button>
      ) : null}
      {onShare ? (
        <button
          type="button"
          onClick={onShare}
          aria-label={translateUi('share_collection_value0_d7797b68', { value0: String(label) })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <Link2 className="size-3" />
        </button>
      ) : null}
      {onRequestReview ? (
        <button
          type="button"
          onClick={onRequestReview}
          aria-label={translateUi('request_review_of_value0_062367c2', { value0: String(label) })}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent group-focus-within:opacity-100 group-hover:opacity-100"
        >
          <UsersRound className="size-3" />
        </button>
      ) : null}
      {locked ? null : (
        <>
          <button
            type="button"
            onClick={onRename}
            aria-label={translateUi('rename_collection_value0_8301b714', { value0: String(label) })}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent group-focus-within:opacity-100 group-hover:opacity-100"
          >
            <Pencil className="size-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={translateUi('delete_collection_value0_2af36f31', { value0: String(label) })}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-focus-within:opacity-100 group-hover:opacity-100"
          >
            <Trash2 className="size-3" />
          </button>
        </>
      )}
    </div>
  );
}

function BrowseRow({
  selected,
  label,
  icon: Icon,
  onClick,
}: {
  selected: boolean;
  label: string;
  icon: IconComponent;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent',
        selected && 'bg-accent font-medium',
      )}
    >
      <Icon
        className={cn('size-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
      />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function LibrarySidebar({
  brandId,
  collections,
  savedViews,
  currentQuery,
  onSelectSavedView,
  selectedCollectionId,
  onSelectCollection,
  selectedMediaType,
  selectedSort,
  selectedReviewStatuses,
  selectedTemplateOnly,
  section,
  onSelectDestination,
}: Props) {
  const BROWSE_FOLDERS = useLocalBrowseFoldersMessages();

  const translateUi = useUiTranslations('library');

  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [createKind, setCreateKind] = useState<MediaCollection['kind']>('manual');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [creatingSavedView, setCreatingSavedView] = useState(false);
  const [savedViewName, setSavedViewName] = useState('');
  const [savingView, setSavingView] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const selectedCollection =
    collections.find((collection) => collection.id === selectedCollectionId) ?? null;
  useLibraryLiveRefresh(brandId, selectedCollection);
  const brandRole = useBrandRole(brandId);
  const canEdit = canEditLibrary(brandRole);
  // «Llamadas» (agency only): never offered to the client, nor on a brand without Live.
  const showCalls = callsSectionVisible(useHasLive(), brandRole);
  const callLibrary = useCallLibrary(brandId, showCalls);
  const lang = useLocale() === 'en' ? 'en' : 'es';
  const [reviewTarget, setReviewTarget] = useState<MediaCollection | null>(null);
  const [membersTarget, setMembersTarget] = useState<MediaCollection | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const visibleCollections = orderCollectionsTree(
    collections.filter((collection) => !collection.systemKey),
  );
  const systemViews = collections
    .filter((collection) => collection.systemKey?.startsWith(SYSTEM_VIEW_PREFIX))
    .sort(
      (a, b) =>
        SYSTEM_VIEW_ORDER.indexOf(a.systemKey ?? '') - SYSTEM_VIEW_ORDER.indexOf(b.systemKey ?? ''),
    );
  const nestParent =
    selectedCollectionId && createKind === 'manual'
      ? visibleCollections.find((collection) => collection.id === selectedCollectionId)
      : null;
  const nestUnder = nestParent && canNestCollection(nestParent.depth) ? nestParent : null;
  const selectedDestination = activeDestination(
    selectedMediaType,
    selectedSort,
    selectedReviewStatuses,
    selectedTemplateOnly,
    section,
    currentQuery.destination,
    currentQuery.createdWith,
  );

  async function submitCreate() {
    const trimmed = name.trim();
    if (!trimmed) {
      setCreating(false);
      return;
    }
    setSubmitting(true);
    try {
      await createLibraryCollectionOperation(createSupabaseBrowserClient(), {
        brandId,
        name: trimmed,
        kind: createKind,
        ...(nestUnder ? { parentId: nestUnder.id } : {}),
        ...(createKind === 'smart'
          ? { smartQuery: withoutCursor({ ...currentQuery, brandId }) }
          : {}),
      });
      setName('');
      setCreating(false);
      setCreateKind('manual');
      router.refresh();
    } catch (err) {
      console.error('[LibrarySidebar] create collection failed', err);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRename(collectionId: string) {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      await updateLibraryCollectionOperation(createSupabaseBrowserClient(), {
        brandId,
        collectionId,
        name: trimmed,
      });
      setRenamingId(null);
      router.refresh();
    } catch (error) {
      console.error('[LibrarySidebar] rename collection failed', error);
    }
  }

  async function removeCollection(collection: MediaCollection) {
    if (!window.confirm(translateUi('deleteCollectionConfirm', { name: collection.name }))) return;
    try {
      await deleteLibraryCollectionOperation(createSupabaseBrowserClient(), {
        brandId,
        collectionId: collection.id,
      });
      if (selectedCollectionId === collection.id) onSelectCollection(null);
      router.refresh();
    } catch (error) {
      console.error('[LibrarySidebar] delete collection failed', error);
    }
  }

  // Drag a manual collection onto another to nest it, or onto the Collections header to
  // make it a root. The database refuses a cycle or a sixth level (its depth trigger); that
  // refusal is shown, never pre-guessed here.
  async function reparent(collectionId: string, parentId: string | null) {
    const moving = collections.find((collection) => collection.id === collectionId);
    // Only a self-drop is refused here. "Already there" is NOT checked against these props:
    // they are the RSC seed, stale until router.refresh lands, so a second drag right after a
    // first read the old parent and was silently dropped (the round-2 gate failure). The
    // dispatcher's update is idempotent, so re-writing the current parent costs nothing.
    if (!moving || moving.id === parentId) return;
    try {
      await updateLibraryCollectionOperation(createSupabaseBrowserClient(), {
        brandId,
        collectionId,
        parentId,
      });
      router.refresh();
    } catch (error) {
      toast.error(
        translateUi('could_not_move_value0_value1_541ab19e', {
          value0: String(moving.name),
          value1: String((error as Error).message),
        }),
      );
    }
  }

  const dragHandlersFor = (collection: MediaCollection) =>
    canEdit && collection.kind === 'manual' && !collection.systemKey
      ? {
          draggable: true,
          onDragStart: (event: DragEvent) => {
            event.dataTransfer.setData(COLLECTION_DRAG_TYPE, collection.id);
            event.dataTransfer.effectAllowed = 'move';
          },
          onDragEnd: () => setDropId(null),
          // The payload type, not React state: dragover can fire before a state update from
          // the dragstart of the same gesture has re-rendered this handler.
          onDragOver: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes(COLLECTION_DRAG_TYPE)) return;
            event.preventDefault();
            setDropId(collection.id);
          },
          onDragLeave: () => setDropId((current) => (current === collection.id ? null : current)),
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            const moving = event.dataTransfer.getData(COLLECTION_DRAG_TYPE);
            setDropId(null);
            if (moving) void reparent(moving, collection.id);
          },
        }
      : {};

  async function submitSavedView() {
    const trimmed = savedViewName.trim();
    if (!trimmed) {
      setCreatingSavedView(false);
      return;
    }
    setSavingView(true);
    try {
      await createLibrarySavedViewOperation(createSupabaseBrowserClient(), {
        brandId,
        name: trimmed,
        query: { ...currentQuery, cursor: null },
      });
      setSavedViewName('');
      setCreatingSavedView(false);
      router.refresh();
    } catch (error) {
      console.error('[LibrarySidebar] save view failed', error);
    } finally {
      setSavingView(false);
    }
  }

  async function shareCollection(collection: MediaCollection) {
    try {
      const link = await createShareLink({
        brandId,
        scope: 'collection',
        collectionId: collection.id,
        versionMode: 'live',
        allowComments: true,
        allowApproval: false,
        allowDownload: true,
        showMetadata: true,
        showCustomFields: false,
        requireIdentity: false,
      });
      const url = link.url ?? `${window.location.origin}/share/${link.token}`;
      await navigator.clipboard.writeText(url).catch(() => undefined);
      setShareUrl(url);
    } catch (error) {
      console.error('[LibrarySidebar] share collection failed', error);
    }
  }

  async function removeSavedView(savedViewId: string) {
    try {
      await deleteLibrarySavedViewOperation(createSupabaseBrowserClient(), {
        brandId,
        savedViewId,
      });
      router.refresh();
    } catch (error) {
      console.error('[LibrarySidebar] delete view failed', error);
    }
  }

  // Focus the rename field the moment it opens (a11y-clean alternative to
  // autoFocus): a stable callback ref fires once on mount, never on re-render.
  const focusRenameInput = useCallback((el: HTMLInputElement | null) => el?.focus(), []);

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border/50 bg-muted/30">
      {/* Rows carry px-2 of their own, so the rail gives the rest: row text starts on the page gutter line. */}
      <ScrollArea className="min-h-0 flex-1 px-[calc(var(--page-pad-inline)-0.5rem)] pt-2">
        <div className="px-2 pb-1 pt-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {translateUi('browse_3227aa96')}
          </span>
        </div>
        {BROWSE_FOLDERS.map((folder) => (
          <BrowseRow
            key={folder.value}
            selected={selectedCollectionId === null && selectedDestination === folder.value}
            label={folder.label}
            icon={folder.icon}
            onClick={() => onSelectDestination(folder.value)}
          />
        ))}

        {showCalls ? (
          <CallsSidebarGroup
            lang={lang}
            selected={section === 'calls'}
            count={callLibrary.data?.calls.length ?? null}
            onOpen={() => router.push(callLibraryHref())}
          />
        ) : null}

        {systemViews.length > 0 ? (
          <>
            <div className="mt-3 px-2 pb-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {translateUi('views_69c40459')}
              </span>
            </div>
            {systemViews.map((view) => (
              <BrowseRow
                key={view.id}
                selected={selectedCollectionId === view.id}
                label={view.name}
                icon={SYSTEM_VIEW_ICONS[view.systemKey ?? ''] ?? Sparkles}
                onClick={() => onSelectCollection(view.id)}
              />
            ))}
          </>
        ) : null}

        <div className="mt-3 flex items-center justify-between px-2 pb-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {translateUi('saved_views_81184cb5')}
          </span>
          <button
            type="button"
            onClick={() => setCreatingSavedView((value) => !value)}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title={translateUi('save_current_view_add4362f')}
          >
            <BookmarkPlus className="size-4" />
          </button>
        </div>

        {creatingSavedView ? (
          <div className="px-1 pb-2">
            <input
              ref={focusRenameInput}
              value={savedViewName}
              disabled={savingView}
              onChange={(event) => setSavedViewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitSavedView();
                if (event.key === 'Escape') setCreatingSavedView(false);
              }}
              onBlur={() => void submitSavedView()}
              placeholder={translateUi('view_name_b67f1e8c')}
              className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm outline-none focus:border-border"
            />
          </div>
        ) : null}

        {savedViews.length === 0 && !creatingSavedView ? (
          <p className="px-2 py-1 text-xs text-muted-foreground/70">
            {translateUi('no_saved_views_yet_0522378e')}
          </p>
        ) : (
          savedViews.map((view) => (
            <div key={view.id} className="group flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onSelectSavedView(view)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent"
              >
                <Bookmark className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{view.name}</span>
              </button>
              <button
                type="button"
                onClick={() => void removeSavedView(view.id)}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-focus-within:opacity-100 group-hover:opacity-100"
                aria-label={translateUi('delete_saved_view_value0_da751825', {
                  value0: String(view.name),
                })}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))
        )}

        {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer drop zone for drag-to-reparent — it has nothing to activate */}
        <div
          data-testid="sidebar-collections-root"
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(COLLECTION_DRAG_TYPE)) return;
            event.preventDefault();
            setDropId('__root');
          }}
          onDragLeave={() => setDropId((current) => (current === '__root' ? null : current))}
          onDrop={(event) => {
            event.preventDefault();
            const moving = event.dataTransfer.getData(COLLECTION_DRAG_TYPE);
            setDropId(null);
            if (moving) void reparent(moving, null);
          }}
          className={cn(
            'mt-3 flex items-center justify-between rounded-lg px-2 pb-1',
            dropId === '__root' && 'bg-primary/10 ring-1 ring-inset ring-primary/40',
          )}
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {translateUi('collections_9f9feade')}
          </span>
          {canEdit ? (
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-[0.96] [transition-property:scale,color,background-color]"
              title={translateUi('new_collection_cefd66fe')}
            >
              <FolderPlus className="size-4" />
            </button>
          ) : null}
        </div>

        {creating && (
          <div className="px-1 pb-2">
            <div className="mb-1 flex rounded-md border border-border/60 bg-background p-0.5">
              {(['manual', 'smart'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setCreateKind(kind)}
                  className={cn(
                    'flex-1 rounded px-1.5 py-1 text-2xs capitalize text-muted-foreground',
                    createKind === kind && 'bg-muted font-medium text-foreground',
                  )}
                >
                  {kind}
                </button>
              ))}
            </div>
            <input
              ref={focusRenameInput}
              value={name}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitCreate();
                if (e.key === 'Escape') {
                  setName('');
                  setCreating(false);
                }
              }}
              onBlur={() => void submitCreate()}
              placeholder={
                nestUnder
                  ? translateUi('inside_value0_8227e6f5', { value0: String(nestUnder.name) })
                  : translateUi('collection_name_42e2a82b')
              }
              className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm outline-none focus:border-border"
            />
          </div>
        )}

        {visibleCollections.length === 0 && !creating ? (
          <p className="px-2 py-1 text-xs text-muted-foreground/70">
            {translateUi('no_collections_yet_b344adc3')}
          </p>
        ) : (
          visibleCollections.map((col) => (
            <div key={col.id} style={{ paddingLeft: `${(col.depth ?? 0) * 12}px` }}>
              {renamingId === col.id ? (
                <input
                  ref={focusRenameInput}
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void submitRename(col.id);
                    if (event.key === 'Escape') setRenamingId(null);
                  }}
                  onBlur={() => void submitRename(col.id)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm outline-none"
                />
              ) : (
                <CollectionRow
                  collectionId={col.id}
                  selected={selectedCollectionId === col.id}
                  label={col.name}
                  kind={col.kind}
                  locked={Boolean(col.systemKey) || !canEdit}
                  isPrivate={col.visibility === 'private'}
                  isRestricted={col.access === 'restricted'}
                  dropTarget={dropId === col.id}
                  dragHandlers={dragHandlersFor(col)}
                  onClick={() => onSelectCollection(col.id)}
                  onShare={() => void shareCollection(col)}
                  onMembers={col.systemKey ? null : () => setMembersTarget(col)}
                  onRequestReview={
                    canEdit && col.kind === 'manual' ? () => setReviewTarget(col) : null
                  }
                  onRename={() => {
                    setRenamingId(col.id);
                    setRenameValue(col.name);
                  }}
                  onDelete={() => void removeCollection(col)}
                />
              )}
            </div>
          ))
        )}
      </ScrollArea>

      <Separator />

      {/* The one storage number: the billing quota (F's meter), live. */}
      <div className="px-[var(--page-pad-inline)] py-2.5">
        <StorageQuotaMeter brandId={brandId} />
      </div>
      {reviewTarget ? (
        <RequestCollectionReviewDialog
          brandId={brandId}
          collectionId={reviewTarget.id}
          collectionName={reviewTarget.name}
          open
          onOpenChange={(open) => {
            if (!open) setReviewTarget(null);
          }}
        />
      ) : null}
      {membersTarget ? (
        <CollectionMembersDialog
          brandId={brandId}
          collectionId={membersTarget.id}
          collectionName={membersTarget.name}
          open
          onOpenChange={(open) => {
            if (!open) setMembersTarget(null);
          }}
        />
      ) : null}
      <ShareBoxDialog
        open={shareUrl !== null}
        url={shareUrl}
        onOpenChange={(open) => {
          if (!open) setShareUrl(null);
        }}
      />
    </aside>
  );
}
