'use client';

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useDeferredValue,
  useSyncExternalStore,
} from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Play,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Folder,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
  Sparkles,
  Atom,
  Presentation,
  Loader2,
  Globe,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { type CourseVisibility } from '@/components/dashboard/dashboard-sidebar';
import { createLogger } from '@/lib/logger';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import dynamic from 'next/dynamic';

// Fetched the first time Settings opens, so Home does not pay for its panels and charts.
const SettingsDialog = dynamic(
  () => import('@/components/settings').then((m) => m.SettingsDialog),
  {
    ssr: false,
  },
);
import { GenerationToolbar } from '@/components/generation/generation-toolbar';
import { AgentBar } from '@/components/agent/agent-bar';
import {
  courseGenerationUsable,
  requireModelCapabilities,
} from '@/lib/model-settings/capabilities';
import {
  RunApiError,
  discardGenerationRun,
  runApiErrorText,
} from '@/lib/generation-run-client/api';
import {
  RunStartRefusedError,
  startClassicRun,
  startDefinitelyRefused,
} from '@/lib/generation-run-client/start';
import {
  useCourseMaterials,
  type CourseMaterialMessage,
} from '@/lib/generation-run-client/use-course-materials';
import { useOwnerRuns } from '@/lib/generation-run-client/use-owner-runs';
import {
  courseRunHref,
  courseRunStatus,
  pendingCourseName,
  pendingCourseRuns,
  runsByCourse,
  type CourseRunStatus,
} from '@/lib/generation-run-client/course-card';
import type { RunSnapshot } from '@/lib/generation-run-client/types';
import { CourseRunStatusLabel } from '@/components/generation/course-run-status-label';
import { useModelCapabilities } from '@/lib/model-settings/use-model-settings';
import { XpChip } from '@/components/play/xp-chip';
import { LibrarySidebar } from '@/components/library/library-sidebar';
import { useUserProfileStore } from '@/lib/store/user-profile';
import {
  StageListItem,
  listStages,
  deleteStageData,
  renameStage,
  listFolders,
  createFolder,
  renameFolder,
  deleteFolder,
  setStageFolder,
  FolderNameError,
  LIBRARY_CHANGED_EVENT,
  listMyPublicStageIds,
  setStagePublic,
  type DeleteFolderMode,
} from '@/lib/utils/stage-storage';
import type { FolderRecord } from '@/lib/types/folder';
import { displayNameWidth, FOLDER_NAME_MAX_WIDTH } from '@/lib/utils/folder-name-validation';
import { FolderCard } from '@/components/discovery/folder-card';
import { NewFolderDialog } from '@/components/discovery/folder-dialogs';
import { MoveToFolderMenu } from '@/components/discovery/move-to-folder-menu';
import { LibrarySkeleton } from '@/components/discovery/library-skeleton';
import { SlideThumbnail } from '@/components/slide-renderer/SlideThumbnail';
import type { Slide } from '@openmaic/dsl';
import { useMediaGenerationStore } from '@/lib/store/media-generation';
import { toast } from 'sonner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCourseThumbnails } from '@/lib/hooks/use-course-thumbnails';
import { ThumbnailSkeleton } from '@/components/discovery/thumbnail-skeleton';
import { useNearViewport } from '@/lib/hooks/use-near-viewport';
import { SpeechButton } from '@/components/audio/speech-button';
import { useImportClassroom } from '@/lib/import/use-import-classroom';
import {
  isProWorkbenchEnabled,
  isPptxImportEnabled,
  shouldShowVocationalTestUi,
} from '@/lib/config/feature-flags';
import { useImportPptx } from '@/lib/import/use-import-pptx';
import { InteractiveModeButton } from '@/components/generation/interactive-mode-button';
import { ProBadge } from '@/components/workbench/ProBadge';
import { startProSwap } from '@/lib/workbench/pro-swap';
import {
  readLastWorkspaceSessionId,
  workspaceResumeHref,
} from '@/lib/workbench/workspace-session-memory';

const log = createLogger('Home');
const noopSubscribe = () => () => {};

const RECENT_OPEN_STORAGE_KEY = 'recentClassroomsOpen';
const INTERACTIVE_MODE_STORAGE_KEY = 'interactiveModeEnabled';

// PPTX import is still scaffolding: `useImportPptx` has no `onImported` consumer
// yet, so the flow only logs the parsed slides. Hide the entry point behind a
// flag until it's wired end-to-end, so the UI doesn't expose a no-op button.
const PPTX_IMPORT_ENABLED = isPptxImportEnabled();

/** The configured runtime probe result, retained across client navigations. */
let workbenchRuntimeCache: boolean | null = null;

interface FormState {
  requirement: string;
  interactiveMode: boolean;
  vocationalTestMode: boolean;
}

const initialFormState: FormState = {
  requirement: '',
  interactiveMode: false,
  vocationalTestMode: false,
};

function HomePage() {
  const { t } = useI18n();
  const nickname = useUserProfileStore((s) => s.nickname);
  const router = useRouter();
  const showVocationalTestUi = shouldShowVocationalTestUi();
  const workbenchBuildEnabled = isProWorkbenchEnabled();
  const [workbenchRuntimeEnabled, setWorkbenchRuntimeEnabled] = useState(
    workbenchRuntimeCache === true,
  );
  useEffect(() => {
    if (!workbenchBuildEnabled || workbenchRuntimeCache !== null) return;
    let cancelled = false;
    fetch('/api/agent/runtime')
      .then((response) => {
        // Not cached: a 401 before the access code is accepted is not an answer.
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((body) => {
        workbenchRuntimeCache = body?.enabled === true;
        if (!cancelled) setWorkbenchRuntimeEnabled(workbenchRuntimeCache);
      })
      .catch(() => {
        // A failed probe keeps the entry hidden and allows a later visit to retry.
      });
    return () => {
      cancelled = true;
    };
  }, [workbenchBuildEnabled]);
  const workbenchEntryEnabled = workbenchBuildEnabled && workbenchRuntimeEnabled;
  const enterWorkbench = () => {
    const href = workspaceResumeHref(readLastWorkspaceSessionId());
    startProSwap(href, (next) => router.push(next));
  };
  useEffect(() => {
    if (workbenchEntryEnabled) router.prefetch('/workspace');
  }, [router, workbenchEntryEnabled]);
  const [form, setForm] = useState<FormState>(initialFormState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  if (settingsOpen && !settingsLoaded) setSettingsLoaded(true);
  // Library filter chosen in the sidebar: all courses, or only private/public ones.
  const [visibility, setVisibility] = useState<CourseVisibility>('all');
  const [settingsSection, setSettingsSection] = useState<
    import('@/lib/types/settings').SettingsSection | undefined
  >(undefined);

  // Generation needs the course slots it resolves (outline, content, actions)
  // to name a model, whether or not the llm root does (the server's view;
  // while it cannot be read the server has the last word).
  const hasUsableProvider = courseGenerationUsable(useModelCapabilities());
  const [recentOpen, setRecentOpen] = useState(true);
  const persistRecentOpen = (next: boolean) => {
    setRecentOpen(next);
    try {
      localStorage.setItem(RECENT_OPEN_STORAGE_KEY, String(next));
    } catch {
      /* ignore */
    }
  };

  // Hydrate client-only state after mount (avoids SSR mismatch)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_OPEN_STORAGE_KEY);
      if (saved !== null) setRecentOpen(saved !== 'false');
    } catch {
      /* localStorage unavailable */
    }
    try {
      const savedInteractiveMode = localStorage.getItem(INTERACTIVE_MODE_STORAGE_KEY);
      if (savedInteractiveMode === 'true') {
        setForm((prev) => ({ ...prev, interactiveMode: true }));
      }
    } catch {
      /* localStorage unavailable */
    }
    // "Next course on this topic" (/learner) arrives with the topic prefilled.
    const prefill = new URLSearchParams(window.location.search).get('requirement');
    if (prefill) setForm((prev) => ({ ...prev, requirement: prefill.slice(0, 2000) }));
  }, []);

  const [error, setError] = useState<string | null>(null);
  // True while the Generate click starts the run. Doubles as the guard flag
  // that freezes the course material set for the duration of the start and as
  // the switch that disables the toolbar's add/remove/Retry affordances, so
  // the run is always started from a set that cannot change under it.
  const [preparingGenerate, setPreparingGenerate] = useState(false);
  const [classrooms, setClassrooms] = useState<StageListItem[]>([]);
  // The caller's own courses that are published (drives each card's toggle).
  const [myPublicIds, setMyPublicIds] = useState<Set<string>>(() => new Set());
  // First-slide thumbnails load lazily, per card near the viewport: the list
  // renders as soon as /api/stages answers, never behind every course's
  // document and media.
  const { thumbnails, requestThumbnail, retainThumbnails } = useCourseThumbnails();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Course folders — device-local grouping. `currentFolderId === undefined`
  // is the root view (folders + unfiled courses); a folder id navigates into
  // that folder's course list. Searching flattens every course regardless of
  // folder and annotates each with its folder name.
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  // True once the initial classroom + folder loads resolve. Guards layout
  // selection so the hero does not flip between full-screen and compact as the
  // two async reads land (avoids a visible layout shift on first paint).
  const [hydrated, setHydrated] = useState(false);
  const [currentFolderId, setCurrentFolderId] = useState<string | undefined>(undefined);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  // When set, the new-folder dialog is creating a folder AND moving this course
  // into it (entered via the move-menu's "new folder" entry).
  const [createAndMoveTarget, setCreateAndMoveTarget] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // The titlebar search (and Ctrl+K) asks Home to focus its course search.
  useEffect(() => {
    const focus = () => searchRef.current?.focus();
    window.addEventListener('ll:focus-search', focus);
    try {
      if (sessionStorage.getItem('ll-focus-search')) {
        sessionStorage.removeItem('ll-focus-search');
        setTimeout(focus, 400);
      }
    } catch {
      /* storage unavailable */
    }
    return () => window.removeEventListener('ll:focus-search', focus);
  }, []);

  const loadClassrooms = async () => {
    try {
      const [list, publicIds] = await Promise.all([
        listStages(),
        listMyPublicStageIds().catch(() => new Set<string>()),
      ]);
      setClassrooms(list);
      setMyPublicIds(publicIds);
      retainThumbnails(new Set(list.map((c) => c.id)));
    } catch (err) {
      log.error('Failed to load classrooms:', err);
      toast.error('Persistence is unavailable. Saved classrooms could not be loaded.');
    }
  };

  // Courses being generated on the server: a card from the moment the run
  // starts, live through the owner's run stream.
  const { runs, forget: forgetRun } = useOwnerRuns({
    onCourseChanged: () => void loadClassrooms(),
  });

  const loadFolders = async () => {
    try {
      setFolders(await listFolders());
    } catch (err) {
      log.error('Failed to load folders:', err);
    }
  };

  // Capture the active folder when an import starts so the imported course
  // lands in that folder, not whichever folder is active when the async import
  // resolves (the user may have navigated away in the meantime).
  const importFolderRef = useRef<string | undefined>(undefined);
  const handleImportSuccess = async (importedStageId: string) => {
    const folderId = importFolderRef.current;
    importFolderRef.current = undefined;
    // File the imported course into the folder that was active when the
    // import began, before refreshing the list so the card appears in place.
    if (folderId) {
      try {
        await setStageFolder(importedStageId, folderId);
      } catch (err) {
        log.error('Failed to assign imported course to folder:', err);
        toast.error(t('classroom.moveFailed'));
      }
    }
    await loadClassrooms();
  };
  const { importing, fileInputRef, triggerFileSelect, handleFileChange } =
    useImportClassroom(handleImportSuccess);
  const triggerImport = () => {
    importFolderRef.current = currentFolderId;
    triggerFileSelect();
  };

  const {
    importing: pptxImporting,
    fileInputRef: pptxFileInputRef,
    triggerFileSelect: triggerPptxFileSelect,
    handleFileChange: handlePptxFileChange,
  } = useImportPptx();

  useEffect(() => {
    // Clear stale media store to prevent cross-course thumbnail contamination.
    // The store may hold tasks from a previously visited classroom whose elementIds
    // (gen_img_1, etc.) collide with other courses' placeholders.
    useMediaGenerationStore.getState().revokeObjectUrls();
    useMediaGenerationStore.setState({ tasks: {} });

    // Read sessionStorage on the client only (avoids SSR hydration mismatch).
    // Both reads resolve before flipping `hydrated`, so the hero layout does
    // not thrash as each lands independently.
    void Promise.all([loadClassrooms(), loadFolders()]).finally(() => setHydrated(true));

    // Courses can arrive in the background (the one-way import of what this
    // browser stored before persistence moved to the server).
    const onLibraryChanged = () => {
      void Promise.all([loadClassrooms(), loadFolders()]);
    };
    window.addEventListener(LIBRARY_CHANGED_EVENT, onLibraryChanged);

    return () => {
      window.removeEventListener(LIBRARY_CHANGED_EVENT, onLibraryChanged);
    };
  }, []);

  const handleTogglePublic = async (id: string) => {
    const makePublic = !myPublicIds.has(id);
    // Optimistic: flip the badge now, roll back if the server refuses.
    setMyPublicIds((prev) => {
      const next = new Set(prev);
      if (makePublic) next.add(id);
      else next.delete(id);
      return next;
    });
    try {
      await setStagePublic(id, makePublic);
      toast.success(t(makePublic ? 'classroom.published' : 'classroom.unpublished'));
    } catch (err) {
      log.error('Failed to change course visibility:', err);
      setMyPublicIds((prev) => {
        const next = new Set(prev);
        if (makePublic) next.delete(id);
        else next.add(id);
        return next;
      });
      toast.error(t('classroom.publishFailed'));
    }
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPendingDeleteId(id);
  };

  const confirmDelete = async (id: string) => {
    setPendingDeleteId(null);
    try {
      // A card whose course does not exist yet is its run: discarding the run
      // deletes it. Deleting a course ends its run.
      const pendingRun = runs.find((run) => run.id === id);
      if (pendingRun) {
        await discardGenerationRun(id);
        forgetRun(id);
        return;
      }
      await deleteStageData(id);
      await loadClassrooms();
    } catch (err) {
      log.error('Failed to delete classroom:', err);
      toast.error('Failed to delete classroom');
    }
  };

  const handleRename = async (id: string, newName: string) => {
    try {
      await renameStage(id, newName);
      setClassrooms((prev) => prev.map((c) => (c.id === id ? { ...c, name: newName } : c)));
    } catch (err) {
      log.error('Failed to rename classroom:', err);
      toast.error(t('classroom.renameFailed'));
    }
  };

  // ─── Folder handlers ────────────────────────────────────────────────
  const handleCreateFolder = async (name: string) => {
    const folder = await createFolder(name);
    setFolders((prev) => [...prev, folder]);
    // If this create came from the move-menu's "new folder" entry, move the
    // requesting course into the freshly created folder.
    if (createAndMoveTarget) {
      await handleMoveCourse(createAndMoveTarget, folder.id);
      setCreateAndMoveTarget(null);
    }
  };

  const handleRenameFolder =
    (folder: FolderRecord) =>
    async (newName: string): Promise<string | null> => {
      // Empty or unchanged input just exits editing without an error.
      const trimmed = newName.trim();
      if (!trimmed || trimmed === folder.name) return null;
      try {
        await renameFolder(folder.id, newName);
        setFolders((prev) => prev.map((f) => (f.id === folder.id ? { ...f, name: trimmed } : f)));
        return null;
      } catch (err) {
        if (err instanceof FolderNameError) {
          if (err.kind === 'duplicate') return t('classroom.folderNameExists');
          if (err.kind === 'tooLong')
            return t('classroom.folderWidth', {
              width: displayNameWidth(trimmed),
              max: FOLDER_NAME_MAX_WIDTH,
            });
          return t('classroom.folderNameHint');
        }
        log.error('Failed to rename folder:', err);
        return t('classroom.folderRenameFailed');
      }
    };

  const confirmDeleteFolder = async (folder: FolderRecord, mode: DeleteFolderMode) => {
    try {
      await deleteFolder(folder.id, mode);
      if (currentFolderId === folder.id) setCurrentFolderId(undefined);
    } catch (err) {
      log.error('Failed to delete folder:', err);
      toast.error(t('classroom.folderDeleteFailed'));
    } finally {
      // Always refresh authoritative state: in 'remove' mode a partial failure
      // may have durably deleted some courses before throwing, and the UI must
      // reflect that rather than leaving stale cards/counts behind.
      await Promise.all([loadFolders(), loadClassrooms()]);
    }
  };

  const handleMoveCourse = async (stageId: string, folderId: string | undefined) => {
    // Optimistic update for snappy UI; the persistence call follows.
    setClassrooms((prev) => prev.map((c) => (c.id === stageId ? { ...c, folderId } : c)));
    try {
      await setStageFolder(stageId, folderId);
    } catch (err) {
      log.error('Failed to move course:', err);
      toast.error(t('classroom.moveFailed'));
      // Revert on failure.
      await loadClassrooms();
    }
  };

  // From the move-menu's "new folder" entry: remember the course, then open the
  // folder dialog. The actual create+move happens in handleCreateFolder once the
  // name is confirmed. (A Radix DropdownMenu is modal, so the name input cannot
  // live inside it; the dialog is the focus surface.)
  const handleCreateAndMove = (stageId: string) => () => {
    setCreateAndMoveTarget(stageId);
    setNewFolderOpen(true);
  };

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredClassrooms = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return classrooms.filter((c) => {
      if (visibility === 'public' && !myPublicIds.has(c.id)) return false;
      if (visibility === 'private' && myPublicIds.has(c.id)) return false;
      if (!q) return true;
      const name = c.name?.toLowerCase() ?? '';
      const desc = c.description?.toLowerCase() ?? '';
      return name.includes(q) || desc.includes(q);
    });
  }, [classrooms, deferredSearchQuery, visibility, myPublicIds]);

  // Folder-aware view model. Searching collapses the hierarchy: every matching
  // course is shown flat, annotated with its folder name. Otherwise the root
  // view shows folder tiles + unfiled courses, and a folder view shows only
  // that folder's members.
  const folderNameById = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  const isSearching = deferredSearchQuery.trim().length > 0;
  // A visibility filter flattens the hierarchy the same way a search does:
  // folders are hidden and every matching course is shown with its folder badge.
  const isFiltering = isSearching || visibility !== 'all';
  // The course tiles rendered in the active view: search flattens everything;
  // a folder shows only its members; the root shows unfiled courses (folder
  // tiles are rendered separately above them).
  const visibleClassrooms = useMemo(() => {
    if (isFiltering) return filteredClassrooms;
    if (currentFolderId) return filteredClassrooms.filter((c) => c.folderId === currentFolderId);
    return filteredClassrooms.filter(
      (c) => c.folderId === undefined || !folderNameById.has(c.folderId),
    );
  }, [filteredClassrooms, isFiltering, currentFolderId, folderNameById]);
  const currentFolderClassrooms = useMemo(
    () => (currentFolderId ? classrooms.filter((c) => c.folderId === currentFolderId) : []),
    [classrooms, currentFolderId],
  );
  const courseCountByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of classrooms) {
      if (c.folderId) counts.set(c.folderId, (counts.get(c.folderId) ?? 0) + 1);
    }
    return counts;
  }, [classrooms]);
  // Up to 3 member course covers (first-slide thumbnails) per folder, for the
  // folder tile's cover stack. Members are ordered by updatedAt desc so the
  // frontmost cover is the most recently touched course. The members that
  // fill (or, not loaded yet, may fill) those 3 slots are the tile's cover
  // candidates: it loads their thumbnails while it is near the viewport, and a
  // member without a slide gives its slot to the next one.
  const folderCovers = useMemo(() => {
    const byFolder = new Map<string, { slides: Slide[]; candidates: StageListItem[] }>();
    for (const c of [...classrooms].sort((a, b) => b.updatedAt - a.updatedAt)) {
      if (!c.folderId) continue;
      const covers = byFolder.get(c.folderId) ?? { slides: [], candidates: [] };
      byFolder.set(c.folderId, covers);
      if (covers.candidates.length >= 3) continue;
      const slide = thumbnails[c.id];
      if (slide === null) continue;
      covers.candidates.push(c);
      if (slide) covers.slides.push(slide);
    }
    return byFolder;
  }, [classrooms, thumbnails]);
  const currentFolder = folders.find((f) => f.id === currentFolderId);

  const listedStageIds = useMemo(() => new Set(classrooms.map((c) => c.id)), [classrooms]);
  const runByStageId = useMemo(() => runsByCourse(runs), [runs]);
  // Runs whose course is not in the library yet are cards of their own.
  const pendingRuns = useMemo(
    () => pendingCourseRuns(runs, listedStageIds),
    [runs, listedStageIds],
  );
  const showPendingRuns = !isFiltering && currentFolderId === undefined;

  const updateForm = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    try {
      if (field === 'interactiveMode')
        localStorage.setItem(INTERACTIVE_MODE_STORAGE_KEY, String(value));
    } catch {
      /* ignore */
    }
  };

  // Attached materials upload and extract at once; Generate waits for them.
  const courseMaterials = useCourseMaterials();
  const materialMessage = (message: CourseMaterialMessage) =>
    message.text ?? (message.key ? t(message.key, message.values) : '');

  const addCourseMaterials = async (files: File[]) => {
    // The set is frozen while a run is being started.
    if (preparingGenerate) return;
    const refusal = await courseMaterials.add(files);
    setError(refusal ? materialMessage(refusal) : null);
  };

  const removeCourseMaterial = (id: string) => {
    if (preparingGenerate) return;
    courseMaterials.remove(id);
  };

  const handleGenerate = async () => {
    // No model/provider guard here: generation is gated by `canGenerate`
    // (requires a usable provider), and under the #580 invariant a usable
    // provider always has a concrete model. State A (no usable provider)
    // surfaces through the toolbar's single Configure-Provider affordance.
    if (preparingGenerate) return;
    if (!form.requirement.trim()) {
      setError(t('upload.requirementRequired'));
      return;
    }

    setError(null);

    // The set is frozen while the run starts (`preparingGenerate` makes add,
    // remove and Retry inert), from the ready materials in their order.
    setPreparingGenerate(true);
    // The run releases the materials it is started from once it is over.
    // Handed off before anything is awaited: a navigation in between must not
    // delete them under the run.
    const materialIds = courseMaterials.handOff();
    try {
      // Nothing is started from settings that could not be read.
      const capabilities = await requireModelCapabilities();
      if (!capabilities) throw new Error(t('generation.modelSettingsUnavailable'));
      // Nor from a material that went meanwhile: its chip shows it removed.
      if (materialIds.length > 0 && !(await courseMaterials.verify())) {
        throw new Error(t('toolbar.materialUnavailable'));
      }
      const run = await startClassicRun({
        requirement: form.requirement,
        materialIds,
        interactive: form.vocationalTestMode ? true : form.interactiveMode,
        taskEngine: form.vocationalTestMode,
        capabilities,
      });
      router.push(`/generation-preview?run=${encodeURIComponent(run.id)}`);
    } catch (err) {
      log.error('Error starting generation:', err);
      // Only a definitive refusal says no run holds them: they stay attached.
      // A lost answer may hide a run that releases them when it is over.
      if (!(err instanceof RunApiError) || startDefinitelyRefused(err)) {
        courseMaterials.takeBack(materialIds);
      }
      if (err instanceof RunStartRefusedError) {
        setError(t(err.reason, err.values));
      } else if (err instanceof RunApiError) {
        setError(runApiErrorText(err, t));
      } else {
        setError(err instanceof Error ? err.message : t('upload.generateFailed'));
      }
    } finally {
      // Unfreeze the set once prep settles (navigation unmounts this page, so
      // this is normally a no-op on the way out).
      setPreparingGenerate(false);
    }
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return t('classroom.today');
    if (diffDays === 1) return t('classroom.yesterday');
    if (diffDays < 7) return `${diffDays} ${t('classroom.daysAgo')}`;
    return date.toLocaleDateString();
  };

  // Generate waits for every attached material to be uploaded and extracted.
  const canGenerate = !!form.requirement.trim() && hasUsableProvider && courseMaterials.allReady;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (canGenerate && !preparingGenerate) handleGenerate();
    }
  };

  // The page is prerendered at build time, so the hour must be read in the window after hydration (server snapshot -1).
  const hour = useSyncExternalStore(
    noopSubscribe,
    () => new Date().getHours(),
    () => -1,
  );
  const greeting =
    hour < 0
      ? t('library.welcome')
      : hour < 12
        ? t('library.goodMorning')
        : hour < 18
          ? t('library.goodAfternoon')
          : t('library.goodEvening');
  const lastCourse = classrooms[0];

  return (
    <div className="flex h-full min-h-0">
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip"
        onChange={handleFileChange}
        className="hidden"
      />
      {PPTX_IMPORT_ENABLED && (
        <input
          ref={pptxFileInputRef}
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          onChange={handlePptxFileChange}
          className="hidden"
        />
      )}

      <LibrarySidebar
        total={classrooms.length}
        folders={folders}
        courseCountByFolder={courseCountByFolder}
        currentFolderId={currentFolderId}
        onSelectFolder={(id) => {
          setCurrentFolderId(id);
          setSearchQuery('');
          if (!recentOpen) persistRecentOpen(true);
        }}
        onNewFolder={() => {
          if (!recentOpen) persistRecentOpen(true);
          setNewFolderOpen(true);
        }}
      />
      {settingsLoaded && (
        <SettingsDialog
          open={settingsOpen}
          onOpenChange={(open) => {
            setSettingsOpen(open);
            if (!open) setSettingsSection(undefined);
          }}
          initialSection={settingsSection}
        />
      )}

      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-8 pb-10 pt-7">
          <div className="flex items-end justify-between gap-6">
            <div className="min-w-0 flex-1">
              <h1 className="m-0 text-[30px] font-bold leading-[1.15] tracking-tight">
                {greeting}
                {nickname ? `, ${nickname}` : ''}
              </h1>
              <p className="mt-1.5 text-[15px]" style={{ color: 'var(--ll-ink-2)' }}>
                {t('library.subtitle')}
              </p>
            </div>
            <XpChip />
            {workbenchEntryEnabled ? (
              <div data-pro-morph="badge">
                <ProBadge active={false} onToggle={enterWorkbench} />
              </div>
            ) : null}
          </div>

          {/* ═══ New course + continue ═══ */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
            <div
              data-pro-morph="composer"
              className="relative flex flex-col"
              style={{
                background: 'var(--ll-raised)',
                border: '1.5px solid var(--ll-accent)',
                borderRadius: 'var(--ll-r-xl)',
                boxShadow: '0 0 0 4px var(--ll-accent-tint)',
              }}
            >
              <div
                className="flex items-center gap-2 px-5 pt-4 pr-28 text-[13px] font-bold"
                style={{ color: 'var(--ll-accent-ink)' }}
              >
                <Sparkles className="size-3.5" />
                {t('library.newKicker')}
              </div>
              <textarea
                ref={textareaRef}
                placeholder={t('upload.requirementPlaceholder')}
                className="scrollbar-hide min-h-[96px] w-full flex-1 resize-none border-0 bg-transparent px-5 pb-3 pr-28 pt-1.5 text-[17px] font-medium leading-[1.4] placeholder:opacity-60 focus:outline-none"
                style={{ color: 'var(--ll-ink)' }}
                value={form.requirement}
                onChange={(e) => updateForm('requirement', e.target.value)}
                onKeyDown={handleKeyDown}
                rows={3}
              />
              <div className="flex flex-wrap items-center gap-2 px-3.5 pb-3">
                <AgentBar />
                <GenerationToolbar
                  courseMaterials={courseMaterials.materials}
                  onCourseMaterialsAdd={(files) => void addCourseMaterials(files)}
                  onCourseMaterialRemove={removeCourseMaterial}
                  onCourseMaterialRetry={(id) => {
                    if (!preparingGenerate) courseMaterials.retry(id);
                  }}
                  onPdfError={setError}
                  materialsLocked={preparingGenerate}
                  onSettingsOpen={(section) => {
                    setSettingsSection(section);
                    setSettingsOpen(true);
                  }}
                />
                <div className="flex-1" />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <InteractiveModeButton
                      pressed={form.interactiveMode}
                      label={t('toolbar.interactiveModeLabel')}
                      onPressedChange={(pressed) => updateForm('interactiveMode', pressed)}
                    />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    {t('toolbar.interactiveModeHint')}
                  </TooltipContent>
                </Tooltip>
                <SpeechButton
                  size="md"
                  onTranscription={(text) => {
                    setForm((prev) => {
                      const next = prev.requirement + (prev.requirement ? ' ' : '') + text;
                      return { ...prev, requirement: next };
                    });
                  }}
                />
                <button
                  onClick={handleGenerate}
                  disabled={!canGenerate || preparingGenerate}
                  className="ml-auto flex h-[38px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border-0 pl-4 pr-3.5 text-sm font-bold transition-colors disabled:cursor-not-allowed"
                  style={
                    canGenerate && !preparingGenerate
                      ? { background: 'var(--ll-accent-fill)', color: 'var(--ll-on-accent)' }
                      : { background: 'var(--ll-surface)', color: 'var(--ll-ink-3)' }
                  }
                >
                  {preparingGenerate ? t('stage.generating') : t('library.planCourse')}
                  {preparingGenerate ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowRight className="size-4" />
                  )}
                </button>
              </div>
              <div
                className="pointer-events-none absolute right-[18px] top-3.5 flex size-[84px] justify-center overflow-hidden rounded-full"
                style={{ background: 'var(--ll-surface)' }}
              >
                {}
                <img className="neo mt-2 h-24 w-auto" src="/mascot/explain/0.png" alt="" />
              </div>
              {showVocationalTestUi && (
                <div className="px-5 pb-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.vocationalTestMode}
                    onClick={() => updateForm('vocationalTestMode', !form.vocationalTestMode)}
                    className="inline-flex h-7 items-center gap-2 rounded-full border px-2.5 text-[11px] font-medium"
                    style={{ borderColor: 'var(--ll-rule)' }}
                  >
                    <Sparkles className="size-3.5" />
                    职教任务
                  </button>
                </div>
              )}
            </div>

            <div
              className="flex flex-col p-[18px] pb-4"
              style={{ background: 'var(--ll-surface)', borderRadius: 'var(--ll-r-xl)' }}
            >
              <div className="text-[13px] font-semibold" style={{ color: 'var(--ll-ink-2)' }}>
                {t('library.continue')}
              </div>
              {lastCourse ? (
                <>
                  <div className="pt-1 text-xl font-bold leading-tight">{lastCourse.name}</div>
                  <div className="pt-1 text-[13px]" style={{ color: 'var(--ll-ink-2)' }}>
                    {lastCourse.sceneCount} {t('library.scenes')} ·{' '}
                    {formatDate(lastCourse.updatedAt)}
                  </div>
                  <div className="flex-1" />
                  <button
                    onClick={() => {
                      const run = runByStageId.get(lastCourse.id);
                      router.push(run ? courseRunHref(run) : `/course/${lastCourse.id}`);
                    }}
                    className="mt-4 flex h-[38px] items-center gap-2 whitespace-nowrap rounded-full border-0 px-4 text-sm font-bold hover:opacity-90"
                    style={{ background: 'var(--ll-ink)', color: 'var(--ll-bg)' }}
                  >
                    <Play className="size-3.5" />
                    {t('library.resume')}
                  </button>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-start justify-center gap-2">
                  {}
                  <img className="neo h-16 w-auto" src="/mascot/idle/0.png" alt="" />
                  <p className="text-[13px]" style={{ color: 'var(--ll-ink-2)' }}>
                    {t('library.noCourseYet')}
                  </p>
                </div>
              )}
            </div>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="rounded-lg border p-3"
                style={{ background: 'var(--ll-err-tint)', borderColor: 'var(--ll-err)' }}
              >
                <p className="text-sm" style={{ color: 'var(--ll-err)' }}>
                  {error}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Course search ── */}
          <div className="relative max-w-[420px]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2"
              style={{ color: 'var(--ll-ink-3)' }}
            />
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value && !recentOpen) persistRecentOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchQuery('');
              }}
              placeholder={t('classroom.searchPlaceholder')}
              aria-label={t('classroom.searchAriaLabel')}
              className="h-9 w-full rounded-full border pl-10 pr-9 text-[14px] outline-none [&::-webkit-search-cancel-button]:hidden"
              style={{ background: 'var(--ll-raised)', borderColor: 'var(--ll-rule)' }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('classroom.clearSearch')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5"
                style={{ color: 'var(--ll-ink-2)' }}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* ═══ Recent classrooms — collapsible ═══ */}
          {/* The library action bar is always present: it carries the New-folder /
          import / search actions, so a brand-new user with zero courses and
          zero folders can still create the first folder or import. One stable
          action surface across root, folder, and empty. Until the library and
          folder reads resolve, the section shows a skeleton of its own layout
          (server-rendered, so it is on screen before the page's scripts run). */}
          <div className="flex w-full flex-col items-center">
            {/* Trigger — divider-line with centered text. Fixed height keeps the
              bar geometrically stable when the New-folder action or the folder
              path appears/disappears (entering vs leaving a folder). */}
            <div className="group w-full flex items-center gap-4 h-9">
              <div className="flex-1 h-px bg-border/40 group-hover:bg-border/70 transition-colors" />
              <div className="shrink-0 flex items-center gap-3 text-[13px] text-muted-foreground/60 select-none">
                <button
                  onClick={() => {
                    if (currentFolderId) setCurrentFolderId(undefined);
                    else persistRecentOpen(!recentOpen);
                  }}
                  className="flex items-center gap-2 hover:text-foreground/70 transition-colors cursor-pointer"
                >
                  <Clock className="size-3.5" />
                  {t('classroom.recentClassrooms')}
                  {currentFolder && (
                    <>
                      <ChevronRight className="size-3 opacity-40" />
                      <span className="text-foreground/80 truncate max-w-[160px]">
                        {currentFolder.name}
                      </span>
                    </>
                  )}
                  {hydrated ? (
                    <span className="text-[11px] tabular-nums opacity-60">
                      {currentFolder ? currentFolderClassrooms.length : classrooms.length}
                    </span>
                  ) : (
                    <span
                      aria-hidden
                      className="h-3 w-4 rounded-sm bg-slate-200/70 dark:bg-slate-700/50 animate-pulse"
                    />
                  )}
                  <motion.div
                    animate={{ rotate: recentOpen ? 180 : 0 }}
                    transition={{ duration: 0.3, ease: 'easeInOut' }}
                  >
                    <ChevronDown className="size-3.5" />
                  </motion.div>
                </button>

                <button
                  onClick={triggerImport}
                  disabled={importing}
                  className="group/import grid grid-cols-[auto_0fr] hover:grid-cols-[auto_1fr] items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] text-muted-foreground/35 hover:text-muted-foreground/70 hover:bg-muted/50 transition-all duration-200 cursor-pointer"
                >
                  <Upload className="size-3" />
                  <span className="overflow-hidden opacity-0 group-hover/import:opacity-100 transition-opacity duration-200 whitespace-nowrap">
                    {t('import.classroom')}
                  </span>
                </button>
                {PPTX_IMPORT_ENABLED && (
                  <button
                    onClick={triggerPptxFileSelect}
                    disabled={pptxImporting}
                    className="group/import-pptx grid grid-cols-[auto_0fr] hover:grid-cols-[auto_1fr] items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] text-muted-foreground/35 hover:text-muted-foreground/70 hover:bg-muted/50 transition-all duration-200 cursor-pointer"
                  >
                    <Presentation className="size-3" />
                    <span className="overflow-hidden opacity-0 group-hover/import-pptx:opacity-100 transition-opacity duration-200 whitespace-nowrap">
                      {t('import.pptx')}
                    </span>
                  </button>
                )}
                {/* New folder — round icon button, matches the import/upload affordances. */}
                {!currentFolderId && !isFiltering && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!recentOpen) persistRecentOpen(true);
                      setNewFolderOpen(true);
                    }}
                    aria-label={t('classroom.newFolderTitle')}
                    title={t('classroom.newFolderTitle')}
                    className="inline-flex items-center justify-center size-7 rounded-full bg-muted/40 text-muted-foreground ring-1 ring-border/50 hover:bg-muted hover:text-foreground hover:ring-border transition-[background-color,color,box-shadow] cursor-pointer"
                  >
                    <FolderPlus className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="flex-1 h-px bg-border/40 group-hover:bg-border/70 transition-colors" />
            </div>

            {/* Expandable content. Present from the first render, so it does not
              play its expand animation then: the server-rendered skeleton must
              be visible without the page's scripts. */}
            <AnimatePresence initial={false}>
              {recentOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
                  className="w-full overflow-hidden"
                >
                  {!hydrated ? (
                    <LibrarySkeleton />
                  ) : folders.length === 0 &&
                    classrooms.length === 0 &&
                    pendingRuns.length === 0 ? (
                    <div className="pt-8 pb-2 text-center text-[13px] text-muted-foreground/60">
                      {t('classroom.emptyLibraryHint')}
                    </div>
                  ) : !isFiltering && currentFolderId && currentFolderClassrooms.length === 0 ? (
                    // Empty folder: hint directly below the centered path bar.
                    <div className="pt-8 text-center">
                      <p className="text-[14px] text-muted-foreground">
                        {t('classroom.emptyFolderHint')}
                      </p>
                    </div>
                  ) : isFiltering && filteredClassrooms.length === 0 ? (
                    <div className="pt-8 pb-2 text-center text-[13px] text-muted-foreground/60">
                      {isSearching
                        ? t('classroom.searchEmpty')
                        : visibility === 'public'
                          ? t('sidebar.noPublic')
                          : t('sidebar.noPrivate')}
                    </div>
                  ) : (
                    <div className="pt-8">
                      {/* Breadcrumb — shown only while searching or filtering by
                        visibility (the folder path already lives in the
                        centered header above). */}
                      {isFiltering && (
                        <div className="mb-4 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentFolderId(undefined);
                              setSearchQuery('');
                              setVisibility('all');
                            }}
                            className="hover:text-foreground transition-colors"
                          >
                            {t('classroom.recentClassrooms')}
                          </button>
                          {visibility !== 'all' && (
                            <>
                              <ChevronRight className="size-3.5" />
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1',
                                  isSearching ? '' : 'text-foreground font-medium',
                                )}
                              >
                                {visibility === 'public' ? (
                                  <Globe className="size-3.5" />
                                ) : (
                                  <Lock className="size-3.5" />
                                )}
                                {visibility === 'public'
                                  ? t('sidebar.public')
                                  : t('sidebar.private')}
                              </span>
                            </>
                          )}
                          {isSearching && (
                            <>
                              <ChevronRight className="size-3.5" />
                              <span className="text-foreground font-medium">
                                {t('classroom.searchResults')}
                              </span>
                            </>
                          )}
                          <span className="ml-1.5 text-[12px] text-muted-foreground tabular-nums">
                            ({filteredClassrooms.length})
                          </span>
                        </div>
                      )}

                      {/* No entrance when the grid first appears: it takes the
                      skeleton's place, and fading or staggering it in would
                      flash an empty section in between. Switching views (and
                      cards added later) still animate. */}
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={
                            isFiltering
                              ? `filter-${visibility}`
                              : currentFolderId
                                ? `folder-${currentFolderId}`
                                : 'root'
                          }
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-8"
                        >
                          {/* Root + non-search: render folder tiles first. */}
                          {!isFiltering &&
                            currentFolderId === undefined &&
                            folders.map((folder, i) => (
                              <motion.div
                                key={folder.id}
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: i * 0.04, duration: 0.35, ease: 'easeOut' }}
                              >
                                <FolderCard
                                  folder={folder}
                                  courseCount={courseCountByFolder.get(folder.id) ?? 0}
                                  coverSlides={folderCovers.get(folder.id)?.slides ?? []}
                                  coverCandidates={folderCovers.get(folder.id)?.candidates ?? []}
                                  requestThumbnail={requestThumbnail}
                                  onOpen={() => setCurrentFolderId(folder.id)}
                                  onRename={handleRenameFolder(folder)}
                                  onDelete={(mode) => confirmDeleteFolder(folder, mode)}
                                  onDropCourse={(stageId) => handleMoveCourse(stageId, folder.id)}
                                />
                              </motion.div>
                            ))}

                          {/* Courses still being generated, before their course exists. */}
                          {showPendingRuns &&
                            pendingRuns.map((run) => (
                              <motion.div
                                key={run.id}
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.35, ease: 'easeOut' }}
                              >
                                <ClassroomCard
                                  classroom={pendingRunListItem(run)}
                                  formatDate={formatDate}
                                  runStatus={courseRunStatus(run)}
                                  pendingCourse
                                  onDelete={handleDelete}
                                  onRename={handleRename}
                                  confirmingDelete={pendingDeleteId === run.id}
                                  onConfirmDelete={() => confirmDelete(run.id)}
                                  onCancelDelete={() => setPendingDeleteId(null)}
                                  onClick={() => router.push(courseRunHref(run))}
                                />
                              </motion.div>
                            ))}

                          {/* Course tiles for the active view. */}
                          {visibleClassrooms.map((classroom, i) => (
                            <motion.div
                              key={classroom.id}
                              initial={{ opacity: 0, y: 16 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: i * 0.04, duration: 0.35, ease: 'easeOut' }}
                            >
                              <ClassroomCard
                                classroom={classroom}
                                slide={thumbnails[classroom.id]}
                                requestThumbnail={requestThumbnail}
                                formatDate={formatDate}
                                runStatus={(() => {
                                  const run = runByStageId.get(classroom.id);
                                  return run ? courseRunStatus(run) : null;
                                })()}
                                onDelete={handleDelete}
                                onRename={handleRename}
                                confirmingDelete={pendingDeleteId === classroom.id}
                                onConfirmDelete={() => confirmDelete(classroom.id)}
                                onCancelDelete={() => setPendingDeleteId(null)}
                                onClick={() => {
                                  const run = runByStageId.get(classroom.id);
                                  router.push(run ? courseRunHref(run) : `/course/${classroom.id}`);
                                }}
                                overlay={
                                  <>
                                    <PublishToggle
                                      isPublic={myPublicIds.has(classroom.id)}
                                      disabled={runByStageId.has(classroom.id)}
                                      onToggle={() => void handleTogglePublic(classroom.id)}
                                    />
                                    <MoveToFolderMenu
                                      folders={folders}
                                      currentFolderId={classroom.folderId}
                                      onMove={(folderId) =>
                                        handleMoveCourse(classroom.id, folderId)
                                      }
                                      onCreateAndMove={handleCreateAndMove(classroom.id)}
                                    />
                                    {/* Search view: show the owning folder as a badge. */}
                                    {isFiltering && classroom.folderId && (
                                      <span className="absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-md bg-violet-500/80 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm pointer-events-none">
                                        <Folder className="size-2.5" />
                                        {folderNameById.get(classroom.folderId) ?? ''}
                                      </span>
                                    )}
                                  </>
                                }
                              />
                            </motion.div>
                          ))}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <NewFolderDialog
            open={newFolderOpen}
            onOpenChange={(open) => {
              setNewFolderOpen(open);
              if (!open) setCreateAndMoveTarget(null);
            }}
            folders={folders}
            onCreate={handleCreateFolder}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Classroom Card — clean, minimal style ──────────────────────
/** A card for a run whose course does not exist yet. */
function pendingRunListItem(run: RunSnapshot): StageListItem {
  return {
    id: run.id,
    name: pendingCourseName(run),
    sceneCount: run.progress.scenesCompleted,
    createdAt: Date.parse(run.createdAt),
    updatedAt: Date.parse(run.updatedAt),
    interactiveMode: run.input.interactive,
    taskEngineMode: run.input.taskEngine,
  };
}

/**
 * Publish / unpublish a course from its card: a hover icon in the same row as
 * delete, rename and move-to-folder, plus a persistent "Public" pill on the
 * thumbnail while the course is published.
 */
function PublishToggle({
  isPublic,
  disabled,
  onToggle,
}: {
  isPublic: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const label = disabled
    ? t('classroom.publishAfterGeneration')
    : t(isPublic ? 'classroom.unpublish' : 'classroom.publish');
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* aria-disabled, not disabled: a disabled button gets no pointer
              events, so its tooltip could never explain why. */}
          <button
            type="button"
            aria-label={label}
            aria-disabled={disabled || undefined}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) onToggle();
            }}
            className={cn(
              'absolute top-2 right-[7.25rem] size-7 inline-flex items-center justify-center rounded-full backdrop-blur-sm opacity-0 transition-opacity z-10 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 pointer-coarse:opacity-100 group-hover:opacity-100',
              disabled
                ? 'bg-black/20 text-white/50 cursor-not-allowed'
                : isPublic
                  ? 'bg-violet-600/80 hover:bg-violet-600 text-white'
                  : 'bg-black/30 hover:bg-black/50 text-white hover:text-white',
            )}
          >
            {isPublic ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          {label}
        </TooltipContent>
      </Tooltip>
      {isPublic && (
        <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-md bg-violet-500/80 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm pointer-events-none">
          <Globe className="size-2.5" />
          {t('classroom.publicBadge')}
        </span>
      )}
    </>
  );
}

function ClassroomCard({
  classroom,
  slide,
  requestThumbnail,
  formatDate,
  runStatus = null,
  pendingCourse = false,
  overlay,
  onDelete,
  onRename,
  confirmingDelete,
  onConfirmDelete,
  onCancelDelete,
  onClick,
}: {
  classroom: StageListItem;
  /** The first slide; null when the course has none, undefined until loaded. */
  slide?: Slide | null;
  /** Loads the thumbnail while the card is near the viewport (absent: nothing to load). */
  requestThumbnail?: (stageId: string, version: number) => () => void;
  formatDate: (ts: number) => string;
  /** The state of the run generating this course, while it runs. */
  runStatus?: CourseRunStatus | null;
  /** The card is a run whose course does not exist yet: it can only be opened or deleted. */
  pendingCourse?: boolean;
  /** Extra absolutely-positioned layers over the thumbnail (move menu, badges). */
  overlay?: React.ReactNode;
  onDelete: (id: string, e: React.MouseEvent) => void;
  onRename: (id: string, newName: string) => void;
  confirmingDelete: boolean;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onClick: () => void;
}) {
  const { t } = useI18n();
  const thumbRef = useRef<HTMLDivElement>(null);
  const [thumbWidth, setThumbWidth] = useState(0);
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const nearViewport = useNearViewport(thumbRef);

  useEffect(() => {
    if (!nearViewport || !requestThumbnail) return;
    return requestThumbnail(classroom.id, classroom.updatedAt);
  }, [nearViewport, requestThumbnail, classroom.id, classroom.updatedAt]);

  useEffect(() => {
    const el = thumbRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setThumbWidth(Math.round(entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (editing) nameInputRef.current?.focus();
  }, [editing]);

  const isTaskEngineMode = classroom.taskEngineMode === true;
  const showModeBadge = classroom.interactiveMode || isTaskEngineMode;
  const ModeBadgeIcon = isTaskEngineMode ? Sparkles : Atom;
  const modeBadgeLabel = isTaskEngineMode ? 'Vocational Mode' : t('toolbar.interactiveModeLabel');

  const startRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setNameDraft(classroom.name);
    setEditing(true);
  };

  const commitRename = () => {
    if (!editing) return;
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== classroom.name) {
      onRename(classroom.id, trimmed);
    }
    setEditing(false);
  };

  return (
    <div
      className="group cursor-pointer"
      onClick={confirmingDelete ? undefined : onClick}
      draggable={!confirmingDelete && !editing && !pendingCourse}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/stage-id', classroom.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => {
        // Notify folder cards to clear any lingering drop highlight (Escape-
        // cancelled drags may not fire dragleave on every target).
        window.dispatchEvent(new CustomEvent('course-drag-end'));
      }}
    >
      {/* Thumbnail — large radius, no border, subtle bg */}
      <div
        ref={thumbRef}
        className="relative w-full aspect-[16/9] rounded-2xl bg-slate-100 dark:bg-slate-800/80 overflow-hidden transition-transform duration-200 group-hover:scale-[1.02]"
      >
        {slide && thumbWidth > 0 ? (
          <SlideThumbnail
            slide={slide}
            size={thumbWidth}
            viewportSize={slide.viewportSize ?? 1000}
            viewportRatio={slide.viewportRatio ?? 0.5625}
          />
        ) : slide || (slide === undefined && requestThumbnail) ? (
          // Still loading, or loaded and waiting for the card's width.
          <ThumbnailSkeleton />
        ) : !slide ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="size-12 rounded-2xl bg-gradient-to-br from-violet-100 to-blue-100 dark:from-violet-900/30 dark:to-blue-900/30 flex items-center justify-center">
              <span className="text-xl opacity-50">📄</span>
            </div>
          </div>
        ) : null}

        {showModeBadge && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                aria-label={modeBadgeLabel}
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  'absolute bottom-2 left-2 inline-flex items-center justify-center size-5 rounded-full bg-white/70 dark:bg-slate-900/60 backdrop-blur-sm shadow-sm z-10',
                  isTaskEngineMode
                    ? 'text-amber-600 dark:text-amber-300 ring-1 ring-amber-500/35'
                    : 'text-cyan-600 dark:text-cyan-300 ring-1 ring-cyan-500/30',
                )}
              >
                <ModeBadgeIcon className="size-3" />
              </span>
            </TooltipTrigger>
            {/* Negative sideOffset compensates for the global Tooltip Arrow's
                rotate-45 bounding box, which Radix reserves as spacing. */}
            <TooltipContent
              side="top"
              align="start"
              sideOffset={-4}
              collisionPadding={0}
              className="text-xs"
            >
              {modeBadgeLabel}
            </TooltipContent>
          </Tooltip>
        )}

        {/* Delete — top-right, only on hover */}
        <AnimatePresence>
          {!confirmingDelete && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <Button
                size="icon"
                variant="ghost"
                className="absolute top-2 right-2 size-7 opacity-0 group-hover:opacity-100 transition-opacity bg-black/30 hover:bg-destructive/80 text-white hover:text-white backdrop-blur-sm rounded-full"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(classroom.id, e);
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
              {!pendingCourse && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 right-11 size-7 opacity-0 group-hover:opacity-100 transition-opacity bg-black/30 hover:bg-black/50 text-white hover:text-white backdrop-blur-sm rounded-full"
                  onClick={startRename}
                >
                  <Pencil className="size-3.5" />
                </Button>
              )}
              {overlay}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline delete confirmation overlay */}
        <AnimatePresence>
          {confirmingDelete && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/50 backdrop-blur-[6px]"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[13px] font-medium text-white/90">
                {t('classroom.deleteConfirmTitle')}?
              </span>
              <div className="flex gap-2">
                <button
                  className="px-3.5 py-1 rounded-lg text-[12px] font-medium bg-white/15 text-white/80 hover:bg-white/25 backdrop-blur-sm transition-colors"
                  onClick={onCancelDelete}
                >
                  {t('common.cancel')}
                </button>
                <button
                  className="px-3.5 py-1 rounded-lg text-[12px] font-medium bg-red-500/90 text-white hover:bg-red-500 transition-colors"
                  onClick={onConfirmDelete}
                >
                  {t('classroom.delete')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Info — outside the thumbnail */}
      <div className="mt-2.5 px-1 flex items-center gap-2">
        {runStatus ? (
          <CourseRunStatusLabel status={runStatus} />
        ) : (
          <span className="shrink-0 inline-flex items-center rounded-full bg-violet-100 dark:bg-violet-900/30 px-2 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-400">
            {classroom.sceneCount} {t('classroom.slides')} · {formatDate(classroom.updatedAt)}
          </span>
        )}
        {editing ? (
          <div className="flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
            <input
              ref={nameInputRef}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setEditing(false);
              }}
              onBlur={commitRename}
              maxLength={100}
              placeholder={t('classroom.renamePlaceholder')}
              className="w-full bg-transparent border-b border-violet-400/60 text-[15px] font-medium text-foreground/90 outline-none placeholder:text-muted-foreground/40"
            />
          </div>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <p
                className="font-medium text-[15px] truncate text-foreground/90 min-w-0 cursor-text"
                onDoubleClick={pendingCourse ? undefined : startRename}
              >
                {classroom.name}
              </p>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              sideOffset={4}
              className="!max-w-[min(90vw,32rem)] break-words whitespace-normal"
            >
              <div className="flex items-center gap-1.5">
                <span className="break-all">{classroom.name}</span>
                <button
                  className="shrink-0 p-0.5 rounded hover:bg-foreground/10 transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard.writeText(classroom.name);
                    toast.success(t('classroom.nameCopied'));
                  }}
                >
                  <Copy className="size-3 opacity-60" />
                </button>
              </div>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export default function Page() {
  return <HomePage />;
}
