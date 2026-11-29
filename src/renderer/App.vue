<script setup lang="ts">
import type {
  ApiError,
  ApiResult,
  ModelCatalogItem,
  ProjectApi,
  ProjectCloseImpact,
  ProjectCreateInput,
  ProjectEmbeddingIdentity,
  ProjectGenerateOptions,
  ProjectGenerationActionState,
  ProjectGenerationDraftChange,
  ProjectGenerationResultsSnapshot,
  ProjectHomeCatalog,
  ProjectImportSelection,
  ProjectLoraIdentity,
  ProjectOpenResult,
  ProjectRegionalGuidanceChange,
  ProjectRegionalGuidanceMaskEditRequest,
  ProjectRegionalGuidanceOwner,
  ProjectRegionalGuidancePromptChange,
  ProjectRegionalGuidanceReferenceImageChange,
  ProjectSaveResult,
  ProjectSmartPatchAcceptRequest,
  ProjectSmartPatchCandidateExportRequest,
  ProjectSmartPatchDiscardRequest,
  ProjectSmartPatchGenerateOptions,
  ProjectSmartPatchLayerChange,
  ProjectSmartPatchMaskEditRequest,
  ProjectSmartPatchRasterAcceptRequest,
  ProjectSmartPatchResultsSnapshot,
  ProjectSmartPatchVariantChange,
  ProjectSummary,
  ProjectTab,
  RuntimeStatus,
} from '../shared/api.js'
import type {
  ApplicationUpdateInstallPreview,
  ApplicationUpdateRecoverySnapshot,
  ApplicationUpdateSnapshot,
} from '../shared/application-updates.js'
import {
  applicationUpdateRecoverySaveVersion,
  isApplicationUpdateRecoverySaveResult,
  isApplicationUpdateRecoverySnapshot,
  isApplicationUpdateSnapshot,
} from '../shared/application-updates.js'
import type { PresetApplicationRequest } from '../shared/presets/preset-application.js'
import type { PresetRecord } from '../shared/presets/preset-schema.js'
import type {
  AcceptedResultHistoryCursor,
  AcceptedResultHistoryReference,
} from '../shared/projects/accepted-result-history.js'
import type { GenerationProgressSnapshot } from '../shared/projects/generation-progress.js'
import type { HomeProjectSort, HomeProjectStatus } from '../shared/projects/home-project-browse.js'
import type { ProjectAcceptedResultTarget } from '../shared/projects/project-accepted-results.js'
import {
  generationTargetSignature,
  hashGenerationTargetSignature,
  type ProjectGenerationTargetState,
} from '../shared/projects/project-generation-target-state.js'
import type { ProjectImageExportRegion } from '../shared/projects/project-image-export.js'
import { validateProjectRenameName } from '../shared/projects/project-rename.js'
import type { IgsRectV1, IgsRegionalGuidanceV1 } from '../shared/projects/project-schema.js'
import type { ProjectTrashSummary } from '../shared/projects/project-trash.js'
import {
  DEFAULT_PROJECT_WORKSPACE_ID,
  PROJECT_WORKSPACE_COLORS,
  type ProjectWorkspaceAddInput,
  type ProjectWorkspaceSummary,
} from '../shared/projects/project-workspaces.js'
import type {
  RuntimeSetupProgress,
  RuntimeSetupProgressSnapshot,
} from '../shared/runtime-setup-progress.js'
import type { RuntimeSetupMode, RuntimeSetupReview } from '../shared/runtime-setup.js'
import { WINDOW_CLOSE_CANCELED_MESSAGE } from '../shared/window-close.js'

import { Home as HomeIcon, X as XIcon } from '@vicons/tabler'
import {
  darkTheme,
  NAlert,
  NButton,
  NCard,
  NConfigProvider,
  NEmpty,
  NFormItem,
  NIcon,
  NModal,
  NRadio,
  NRadioGroup,
  NSelect,
} from 'naive-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue'

import type { CandidateExportFeedback } from './components/candidate-export-feedback.js'
import type { GenerationComparisonModelsRequest } from './components/generation-comparison-source.js'
import type {
  GenerationResultFocusRequest,
  QueueResultOpenReference,
  QueueResultReference,
} from './components/generation-queue-result.js'
import type { ModelManagerFocus } from './components/model-manager-focus.js'
import type { PresetCreateIntent } from './components/preset-create-intent.js'

import { AppLayer } from '../../docs/prototype-app/src/theme/app-layers.js'
import {
  type AcceptedHistoryFocusRequest,
  acceptedHistoryLayerAvailable,
  resolveAcceptedHistoryTarget,
} from './components/accepted-history-navigation.js'
import AcceptedResultsBrowser from './components/AcceptedResultsBrowser.vue'
import AddWorkspaceModal from './components/AddWorkspaceModal.vue'
import AppChrome from './components/AppChrome.vue'
import ApplicationUpdatesModal from './components/ApplicationUpdatesModal.vue'
import ApplyPresetModal from './components/ApplyPresetModal.vue'
import {
  GenerationQueueResultNavigator,
  resultFocusCandidate,
  smartResultFocusCandidate,
} from './components/generation-queue-result.js'
import GenerationQueueManager from './components/GenerationQueueManager.vue'
import HomeView from './components/HomeView.vue'
import ModelManager from './components/ModelManager.vue'
import MoveProjectModal from './components/MoveProjectModal.vue'
import NewProjectModal from './components/NewProjectModal.vue'
import PresetManager from './components/PresetManager.vue'
import { draftOwnerKey, ProjectDraftSync } from './components/project-draft-sync.js'
import { resolveSelectedProjectEntity } from './components/project-layer-context.js'
import { checkpointCatalog, selectableVersion } from './components/project-model-picker.js'
import { createProjectPresetIntent } from './components/project-preset-draft.js'
import {
  defaultProjectWorkspaceId,
  projectWorkspaceDestinationOptions,
  projectWorkspaceDestinationProblem,
} from './components/project-workspace-destinations.js'
import ProjectTrashModal from './components/ProjectTrashModal.vue'
import ProjectView from './components/ProjectView.vue'
import { RegionalPromptSync } from './components/regional-prompt-sync.js'
import RenameProjectModal from './components/RenameProjectModal.vue'
import {
  createResultPresetIntent,
  createSmartResultPresetIntent,
} from './components/result-preset-draft.js'
import RuntimeNotice from './components/RuntimeNotice.vue'
import RuntimeSetupModal from './components/RuntimeSetupModal.vue'
import {
  SmartPatchFreshnessReader,
  type SmartPatchFreshnessState,
} from './components/smart-patch-freshness-reader.js'
import {
  captureSmartPatchPresetApplicationOwner,
  type SmartPatchPresetApplicationOwner,
  smartPatchPresetApplicationOwnerCurrent,
  SmartPatchPresetApplicationReader,
  type SmartPatchPresetApplicationReview,
} from './components/smart-patch-preset-application.js'
import { captureSmartPatchPresetIntent } from './components/smart-patch-preset-draft.js'
import {
  captureSmartPatchVariantOwner,
  smartPatchVariantOwnerAfterFlush,
} from './components/smart-patch-variant-owner.js'
import {
  captureSmartResultPresetSource,
  type SmartResultPresetOrigin,
  type SmartResultPresetPresentation,
  smartResultPresetReplyMatches,
  type SmartResultPresetSource,
  smartResultPresetSourceCurrent,
} from './components/smart-result-preset-source.js'
import WorkspaceSettingsModal from './components/WorkspaceSettingsModal.vue'
import { imageGenNaiveTheme } from './theme/naive-theme.js'

type RecoveryDecision = Extract<ProjectOpenResult, { kind: 'recovery-required' }>
type HomePresentationIntent = {
  epoch: number
  target: 'current' | 'new'
}
type HomeOpenIntent = HomePresentationIntent & { projectId: string; trigger?: HTMLElement }
type HomeProjectRemovalFocus = {
  home: HomePresentationIntent
  projectId: string
  workspaceId: string | null
}
type ImportTransfer = Extract<ProjectImportSelection, { kind: 'transfer-required' }>
type ImportPresentation = {
  destinationId: string
  homeIntent: HomePresentationIntent | null
  selection: ProjectImportSelection
}
type CandidateSelection = { candidateIds: string[]; focusedCandidateId: string | null }
type PendingAcceptance = {
  candidateIds: string[]
  expectedCandidateIds: string[]
  expectedUnfinishedJobIds: string[]
  focusedCandidateId: string | null
  tabId: string
  uncheckedCandidateIds: string[]
}
type PendingGeneration = {
  candidateIds: string[]
  documentId: string
  iterations: number
  tabId: string
  unfinishedJobIds: string[]
}
type SmartCandidateSelection = {
  candidateIds: string[]
  documentId: string
  focusedCandidateId: string | null
  layerId: string
}
type PendingSmartReview =
  | {
      candidateIds: string[]
      kind: 'generate'
      request: ProjectSmartPatchGenerateOptions
      tabId: string
      unfinishedJobIds: string[]
    }
  | { kind: 'accept-raster'; request: ProjectSmartPatchRasterAcceptRequest; tabId: string }
  | { kind: 'accept'; request: ProjectSmartPatchAcceptRequest; tabId: string }
  | { kind: 'discard'; request: ProjectSmartPatchDiscardRequest; tabId: string }
type PendingProjectAction =
  | { kind: 'open' | 'rebuild'; projectId: string }
  | {
      kind:
        | 'accept-candidate'
        | 'bbox'
        | 'clear-history'
        | 'close'
        | 'discard'
        | 'export-candidate'
        | 'export-image'
        | 'generate'
        | 'history'
        | 'import-image'
        | 'layer'
        | 'model'
        | 'preset'
        | 'redo'
        | 'save'
        | 'undo'
      tabId: string
    }
  | {
      kind:
        | 'create'
        | 'import-cancel'
        | 'import-finish'
        | 'import-select'
        | 'recover'
        | 'workspace-add'
        | 'workspace-locate'
        | 'workspace-remove'
        | 'workspace-reveal'
        | 'workspace-update'
    }
  | {
      kind:
        | 'delete-project'
        | 'locate-project'
        | 'move-project'
        | 'remove-missing-project'
        | 'rename-project'
        | 'restore-trash'
        | 'reveal-project'
        | 'trash'
      projectId: string
    }

const homeOpen = ref(true)
const activeDocument = ref<string | null>('home')
const modelManagerOpen = ref(false)
const presetManagerOpen = ref(false)
const presetManagerInitialId = ref<string | null>(null)
const presetManagerCreateIntent = ref<PresetCreateIntent | null>(null)
let presetCreateEpoch = 0
let smartPresetReturnFocus: {
  epoch: number
  restore: () => void
  source: SmartResultPresetSource
} | null = null
let currentSmartPresetReturnFocus: {
  documentId: string
  epoch: number
  layerId: string
  tabId: string
} | null = null
const presetCatalog = ref<PresetRecord[]>([])
const presetCatalogLoading = ref(false)
const presetCatalogError = ref<string | null>(null)
let presetCatalogEpoch = 0
let presetOpeningEpoch = 0
type PresetApplication = {
  documentId: string
  smartPatch?: {
    owner: SmartPatchPresetApplicationOwner
    review: SmartPatchPresetApplicationReview
  }
  source: PresetRecord
  tabId: string
}
const presetApplication = ref<PresetApplication | null>(null)
const presetApplyOpen = ref(false)
const presetApplyError = ref<string | null>(null)
const presetApplyBusy = ref(false)
let pendingSmartPresetOwner: SmartPatchPresetApplicationOwner | null = null
let presetApplyReturnFocus: PresetApplication | null = null
const smartPresetReader = new SmartPatchPresetApplicationReader({
  current: (owner) => smartPresetOwnerCurrent(owner),
  readPreset: async (id) => {
    const api = globalThis.window.api?.presets
    if (!api) {
      throw new Error('The desktop preset connection is unavailable.')
    }
    return await apiValue(() => api.get(id))
  },
  readReview: (owner) =>
    apiValue(() =>
      projectApi().getSmartPatchPresetApplicationReview(owner.tabId, {
        documentId: owner.documentId,
        documentRevision: owner.documentRevision,
        layerId: owner.layerId,
      }),
    ),
})
const presetModelHandoff = ref<
  | ({
      catalogSettled: boolean
      focus: ModelManagerFocus
      managerHidden: boolean
      phase: 'models' | 'refreshing' | 'suspending'
    } & (
      | { application: NonNullable<typeof presetApplication.value>; origin: 'apply' }
      | { comparison: GenerationComparisonModelsRequest; origin: 'comparison' }
      | { managerEpoch: number; origin: 'manager' }
      | { newProjectEpoch: number; origin: 'new-project' }
    ))
  | null
>(null)
let presetManagerModelsEpoch = 0
let newProjectModelsEpoch = 0
const presetApplyTab = computed(() => {
  const application = presetApplication.value
  return application
    ? (projectTabs.value.find(
        (tab) => tab.id === application.tabId && tab.documentId === application.documentId,
      ) ?? null)
    : null
})
const presetApplyCurrent = computed(() => {
  const smartPatch = presetApplication.value?.smartPatch
  return smartPatch
    ? {
        generationDraft: smartPatch.review.generationDraft,
        primaryBbox: smartPatch.owner.primaryBbox,
      }
    : presetApplyTab.value && {
        generationDraft:
          generationDraftOverlays.value[presetApplyTab.value.id] ??
          presetApplyTab.value.generationDraft,
        primaryBbox: presetApplyTab.value.primaryBbox,
      }
})
const presetManager = ref<InstanceType<typeof PresetManager> | null>(null)
const projectView = ref<InstanceType<typeof ProjectView> | null>(null)
const generationQueueOpen = ref(false)
const generationQueueEpoch = ref(0)
const queueResultOpeningId = ref<string | null>(null)
const queueResultNavigationError = ref<string | null>(null)
const generationResultFocusByTab = ref<Record<string, GenerationResultFocusRequest>>({})
const modelManagerFocus = ref<ModelManagerFocus | null>(null)
const homeProjectSummaries = ref<ProjectSummary[]>([])
let hasCompleteHomeCatalog = false
let initialHomeWorkspaceId: string | null = null
// Home is remounted on Project navigation; browse controls belong to the app session.
const homeProjectSearch = ref('')
const homeView = ref<InstanceType<typeof HomeView> | null>(null)
const homeSelectedProjectId = ref<string | null>(null)
const homeProjectSort = ref<HomeProjectSort>('lastOpened')
const homeProjectStatus = ref<HomeProjectStatus>('all')
const homeInspectorCollapsed = ref(false)
const homeViewMode = ref<'grid' | 'list'>('grid')
const homeSidebarPaneSize = ref(0.18)
const homeBrowserPaneSize = ref(0.67)
const trashProjects = ref<ProjectTrashSummary[]>([])
const trashLoading = ref(false)
const trashError = ref<string | null>(null)
const selectedTrashView = ref(false)
const workspaces = ref<ProjectWorkspaceSummary[]>([])
const workspaceMarkerColors: ReadonlySet<string> = new Set(PROJECT_WORKSPACE_COLORS)
const workspacesLoading = ref(false)
const workspacesError = ref<string | null>(null)
const selectedWorkspaceId = ref<string | null>(null)
const projects = computed(() => {
  const workspaceId = selectedWorkspaceId.value
  return workspaceId === null
    ? homeProjectSummaries.value
    : homeProjectSummaries.value.filter((project) => project.workspaceId === workspaceId)
})
watch([selectedWorkspaceId, selectedTrashView], () => {
  homeSelectedProjectId.value = null
})
const browseWorkspaceId = computed({
  get: () => selectedWorkspaceId.value,
  set: (id: string | null) => {
    if (!pendingProjectAction.value && !windowClosePending.value) {
      void selectWorkspace(id)
    }
  },
})
const projectTabs = ref<ProjectTab[]>([])
const modelCatalog = ref<ModelCatalogItem[]>([])
const modelCatalogError = ref<string | null>(null)
const modelCatalogLoaded = ref(false)
const modelCatalogLoading = ref(false)
const homeHasGenerationModel = computed(() =>
  !modelCatalogLoaded.value || modelCatalogLoading.value || modelCatalogError.value
    ? null
    : checkpointCatalog(modelCatalog.value).some((resource) =>
        resource.versions.some(selectableVersion),
      ),
)
const generationDraftOverlays = ref<Record<string, ProjectTab['generationDraft']>>({})
const regionalPromptOverlays = ref<Record<string, Record<string, IgsRegionalGuidanceV1>>>({})
const regionalPromptErrors = ref<Record<string, string | null>>({})
const selectedProjectLayerIds = ref<Record<string, string | null>>({})
const promptHistoryEpochs = ref<Record<string, number>>({})
const generationResultsByTab = ref<Record<string, ProjectGenerationResultsSnapshot>>({})
const smartPatchResultsByTab = ref<Record<string, ProjectSmartPatchResultsSnapshot>>({})
const smartPatchResultsErrors = ref<Record<string, string | null>>({})
const smartPatchResultsLoading = ref<Record<string, boolean>>({})
const smartPatchResultRequests = new Map<string, number>()
const pendingSmartReview = ref<PendingSmartReview | null>(null)
const smartReviewError = ref<string | null>(null)
const generationResultsErrors = ref<Record<string, string | null>>({})
const generationResultsLoading = ref<Record<string, boolean>>({})
const generationResultsRequests = new Map<string, number>()
const generationStatesByTab = ref<Record<string, ProjectGenerationActionState>>({})
const generationStateErrors = ref<Record<string, string | null>>({})
const generationStateLoading = ref<Record<string, boolean>>({})
const generationNotices = ref<Record<string, string | null>>({})
const generationCanceling = ref<Record<string, boolean>>({})
const imagesPerClickByTab = ref<Record<string, number | null>>({})
const generationStateRequests = new Map<string, number>()
const generationCommandRequests = new Map<string, number>()
const generationCancelRequests = new Map<string, number>()
const draftValidity = ref<Record<string, boolean>>({})
const projectsLoading = ref(false)
const homeError = ref<string | null>(null)
const tabErrors = ref<Record<string, string | null>>({})
const exportFeedbackByTab = ref<Record<string, CandidateExportFeedback | null>>({})
const exportFeedbackTimers = new Map<string, ReturnType<typeof setTimeout>>()
const saveNotices = ref<Record<string, string | null>>({})
const reloadRequiredIds = ref<Set<string>>(new Set())
const globalNotice = ref<string | null>(null)
const pendingProjectAction = ref<PendingProjectAction | null>(null)
const imageExportNotice = ref<{ message: string; tabId: string } | null>(null)
const pendingAcceptance = ref<PendingAcceptance | null>(null)
const pendingGeneration = ref<PendingGeneration | null>(null)
const generationCommitting = ref(false)
// Survives keyed ProjectView remounts: tab navigation keeps only the latest waiting read.
const patchFreshness = shallowRef<SmartPatchFreshnessState>({
  error: null,
  inspection: null,
  loading: false,
  owner: null,
})
const patchFreshnessReader = new SmartPatchFreshnessReader({
  onState: (state) => {
    patchFreshness.value = state
  },
  read: async ({ documentId, documentRevision, layerId, tabId }) => {
    const result = await projectApi().getSmartPatchVariants(
      tabId,
      layerId,
      documentId,
      documentRevision,
    )
    if (!result.ok) {
      throw new Error(result.error.message)
    }
    return result.value
  },
})
const variantDiagnosticsEpoch = ref(0)
const variantDiagnosticsPending = computed(
  () => runtimePending.value !== null || modelCatalogLoading.value,
)
const generationConfirmationNotice = ref<string | null>(null)
const acceptanceActionLabel = computed(() => {
  const decision = pendingAcceptance.value
  if (!decision) {
    return 'Add'
  }
  const actions = [`Add ${decision.candidateIds.length}`]
  if (decision.expectedUnfinishedJobIds.length) {
    actions.push(`Cancel ${decision.expectedUnfinishedJobIds.length}`)
  }
  if (decision.uncheckedCandidateIds.length) {
    actions.push(`Discard ${decision.uncheckedCandidateIds.length}`)
  }
  return actions.join(', ')
})
const acceptanceCommitting = ref(false)
const acceptanceNotice = ref<{ message: string; type: 'error' | 'warning' } | null>(null)
const recoveryDecision = ref<RecoveryDecision | null>(null)
const homeRecoveryIntent = ref<HomeOpenIntent | null>(null)
let homePresentationEpoch = 0
const recoveryError = ref<string | null>(null)
const closingTabId = ref<string | null>(null)
const closeImpact = ref<ProjectCloseImpact | null>(null)
const closeError = ref<string | null>(null)
const showNewProject = ref(false)
const newProjectHomeIntent = ref<HomePresentationIntent | null>(null)
watch(showNewProject, (visible) => {
  if (!visible) {
    newProjectHomeIntent.value = null
  }
})
watch(
  showNewProject,
  (visible) => {
    ++newProjectModelsEpoch
    if (!visible && presetModelHandoff.value?.origin === 'new-project') {
      presetModelHandoff.value = null
      modelManagerOpen.value = false
    }
  },
  { flush: 'sync' },
)
const newProjectError = ref<string | null>(null)
const newProjectWorkspaceId = ref(DEFAULT_PROJECT_WORKSPACE_ID)
const showMoveProject = ref(false)
const movingProject = ref<ProjectSummary | null>(null)
const moveWorkspaceId = ref<string | null>(null)
const frozenMoveWorkspace = ref<Pick<ProjectWorkspaceSummary, 'displayName' | 'id'> | null>(null)
const moveProjectError = ref<string | null>(null)
const movePendingMessage = ref<string | null>(null)
const moveProjectBlocked = computed(() =>
  projectTabs.value.some(
    ({ dirty, id }) => id === movingProject.value?.id && (dirty || projectHasPendingDraft(id)),
  ),
)
const showRenameProject = ref(false)
const renamingProject = ref<ProjectSummary | null>(null)
const projectRenameName = ref('')
const frozenProjectRenameName = ref<string | null>(null)
const projectRenameError = ref<string | null>(null)
const renamePendingMessage = ref<string | null>(null)
const renameProjectBlocked = computed(() =>
  projectTabs.value.some(
    ({ dirty, id }) => id === renamingProject.value?.id && (dirty || projectHasPendingDraft(id)),
  ),
)
const showProjectTrashAction = ref(false)
const trashActionProject = ref<ProjectSummary | ProjectTrashSummary | null>(null)
const trashDialogKind = ref<'delete' | 'trash'>('trash')
const trashActionError = ref<string | null>(null)
const trashPendingMessage = ref<string | null>(null)
let trashedProjectReturnFocus: HomeProjectRemovalFocus | null = null
const trashActionBlocked = computed(
  () =>
    trashDialogKind.value === 'trash' &&
    projectTabs.value.some(({ id }) => id === trashActionProject.value?.id),
)
const showAddWorkspace = ref(false)
const addWorkspaceError = ref<string | null>(null)
const showWorkspaceSettings = ref(false)
const settingsWorkspace = ref<ProjectWorkspaceSummary | null>(null)
const workspaceSettingsError = ref<string | null>(null)
const showRemoveWorkspace = ref(false)
const removingWorkspace = ref<ProjectWorkspaceSummary | null>(null)
const removeWorkspaceError = ref<string | null>(null)
let workspaceRemovalHomeIntent: HomePresentationIntent | null = null
const showRemoveMissingProject = ref(false)
const removingMissingProject = ref<ProjectSummary | null>(null)
const removeMissingProjectError = ref<string | null>(null)
let missingProjectReturnFocus: HomeProjectRemovalFocus | null = null
const removeMissingProjectEligible = computed(() => {
  const captured = removingMissingProject.value
  const current = projects.value.find(({ id }) => id === captured?.id)
  return Boolean(current && canManageMissingProject(current))
})
const importTransfer = ref<ImportTransfer | null>(null)
const importDialogVisible = ref(false)
const importHomeIntent = ref<HomePresentationIntent | null>(null)
const launchImportRequested = ref(false)
const launchImportWaitingForDraft = ref(false)
const deferredLaunchImport = shallowRef<ImportPresentation | null>(null)
let unsubscribeLaunchImport: (() => void) | undefined
const importChoice = ref<'copy' | 'move'>('move')
const importWorkspaceId = ref(DEFAULT_PROJECT_WORKSPACE_ID)
const importWorkspaceOptions = computed(() =>
  projectWorkspaceDestinationOptions(workspaces.value, importWorkspaceId.value),
)
const importWorkspaceProblem = computed(() =>
  workspacesLoading.value
    ? null
    : (workspacesError.value ??
      projectWorkspaceDestinationProblem(workspaces.value, importWorkspaceId.value)),
)

const status = ref<RuntimeStatus | null>(null)
const runtimeError = ref<string | null>(null)
const runtimeActionError = ref<string | null>(null)
const runtimePending = ref<'check' | 'install' | 'repair' | null>(null)
const applicationUpdatesOpen = ref(false)
let applicationUpdatesTrigger: HTMLButtonElement | null = null
const applicationUpdatesPending = ref(false)
const applicationUpdatesDownloadPending = ref(false)
const applicationUpdatesSnapshot = shallowRef<ApplicationUpdateSnapshot | null>(null)
const applicationUpdatesError = ref<string | null>(null)
const applicationUpdatesRecovery = shallowRef<ApplicationUpdateRecoverySnapshot | null>(null)
const applicationUpdatesRecoveryPending = ref(false)
const applicationUpdatesRecoveryError = ref<string | null>(null)
const applicationRecoverySavePending = ref(false)
const applicationRecoverySaveError = ref<string | null>(null)
const applicationRecoverySaved = ref(false)
const applicationUpdateRecoveryAllowsInstallation = computed(
  () =>
    !applicationUpdatesRecoveryPending.value &&
    applicationUpdatesRecoveryError.value === null &&
    applicationUpdatesRecovery.value !== null &&
    applicationUpdatesRecovery.value.status !== 'required',
)
const applicationUpdateInstallPreview = shallowRef<ApplicationUpdateInstallPreview | null>(null)
const applicationUpdatePreviewPending = ref(false)
const applicationUpdatePreviewError = ref<string | null>(null)
const applicationUpdateInstallError = ref<string | null>(null)
const applicationUpdateInstallPending = ref(false)
let applicationUpdateInstallRequest = 0
let applicationUpdatesEpoch = 0
let applicationUpdatesRecoveryEpoch = 0
let applicationUpdatesPollEpoch = 0
let applicationUpdatesPollTimer: ReturnType<typeof setTimeout> | null = null
const runtimeSetupOpen = ref(false)
const runtimeSetupMode = ref<RuntimeSetupMode>('install')
const runtimeSetupReview = shallowRef<RuntimeSetupReview | null>(null)
const runtimeSetupSubmitting = ref(false)
const runtimeSetupProgress = shallowRef<RuntimeSetupProgress | null>(null)
const runtimeSetupCancelPending = ref(false)
const runtimeSetupOperationError = ref<string | null>(null)
let runtimeSetupOperationId: string | null = null
let runtimeSetupResponsePendingFor: string | null = null
let runtimeSetupFinishedOperationId: string | null = null
let runtimeSetupProgressRevision = -1
let unsubscribeSetupProgress: (() => void) | undefined
let runtimeSetupEpoch = 0
let runtimeSetupPreviewSettled: Promise<void> | null = null
let runtimeSetupTrigger: HTMLButtonElement | null = null
const windowClosePending = ref(false)
let unsubscribeStatus: (() => void) | undefined
let unsubscribeProjectTabs: (() => void) | undefined
let unsubscribeBeforeWindowClose: (() => void) | undefined
let unsubscribeModelInstall: (() => void) | undefined
let unsubscribeModelCatalog: (() => void) | undefined
const generationProgress = ref<GenerationProgressSnapshot>({ current: null, revision: 0 })
let unsubscribeProgress: (() => void) | undefined
let unsubscribeGeneration: (() => void) | undefined
let projectListRequest = 0
let workspacesRequest = 0
let trashRequest = 0
let modelCatalogRequest = 0
let rendererDisposed = false

const activeTab = computed(
  () => projectTabs.value.find((tab) => tab.id === activeDocument.value) ?? null,
)
const activeImagesPerClick = computed<number | null>({
  get: () => {
    const id = activeTab.value?.id
    return id && Object.hasOwn(imagesPerClickByTab.value, id) ? imagesPerClickByTab.value[id] : 4
  },
  set: (value) => {
    if (activeTab.value) {
      imagesPerClickByTab.value = { ...imagesPerClickByTab.value, [activeTab.value.id]: value }
    }
  },
})
const runtimeUnavailableReason = computed(() => {
  if (runtimeError.value) {
    return 'Check the image generation connection with Check again above.'
  }
  switch (status.value?.kind) {
    case 'checking': {
      return 'Wait for the image engine to finish starting.'
    }
    case 'needs-repair': {
      return 'Use Repair in the image generation notice above before generating.'
    }
    case 'not-installed': {
      return 'Use Set up in the image generation notice above before generating.'
    }
    case 'ready': {
      return null
    }
    case 'unsupported': {
      return 'Generation is unavailable on this computer. See the image generation notice above.'
    }
    default: {
      return 'Wait for the image generation check above.'
    }
  }
})
const closingTab = computed(
  () => projectTabs.value.find((tab) => tab.id === closingTabId.value) ?? null,
)
const closeHasGeneration = computed(() => hasGenerationCloseImpact(closeImpact.value))

function hasGenerationCloseImpact(impact: ProjectCloseImpact | null): boolean {
  return Boolean(
    impact &&
    (impact.generationStorageUnavailable ||
      impact.completedCandidateCount > 0 ||
      impact.unfinishedJobCount > 0),
  )
}

function openModelManager(focus: ModelManagerFocus | null = null, fromPresetHandoff = false) {
  if (
    (presetModelHandoff.value?.origin === 'new-project' ||
      presetModelHandoff.value?.origin === 'comparison') &&
    !fromPresetHandoff
  ) {
    return
  }
  if (presetModelHandoff.value && !fromPresetHandoff) {
    if (presetModelHandoff.value.origin === 'apply') {
      presetApplyOpen.value = false
    }
    presetModelHandoff.value = null
  }
  modelManagerFocus.value = focus
  modelManagerOpen.value = true
}
function smartPresetOwnerCurrent(owner: SmartPatchPresetApplicationOwner, applying = false) {
  const action = pendingProjectAction.value
  const ownAction =
    applying && presetApplyBusy.value && action?.kind === 'preset' && action.tabId === owner.tabId
  return smartPatchPresetApplicationOwnerCurrent(owner, {
    activeTabId: activeTab.value?.id,
    blocked: Boolean(
      rendererDisposed ||
      windowClosePending.value ||
      (action && !ownAction) ||
      reloadRequiredIds.value.has(owner.tabId) ||
      presetManagerOpen.value ||
      (modelManagerOpen.value && !presetModelHandoff.value) ||
      showNewProject.value ||
      showAddWorkspace.value ||
      showProjectTrashAction.value ||
      showMoveProject.value ||
      showRenameProject.value ||
      showWorkspaceSettings.value ||
      showRemoveWorkspace.value ||
      showRemoveMissingProject.value ||
      importDialogVisible.value ||
      recoveryDecision.value ||
      closingTabId.value ||
      pendingAcceptance.value ||
      pendingGeneration.value ||
      pendingSmartReview.value,
    ),
    pendingDraft: projectHasPendingDraft(owner.tabId),
    selectedLayerId: selectedProjectLayerIds.value[owner.tabId] ?? null,
    tab: projectTabs.value.find(({ id }) => id === owner.tabId),
  })
}
function presetApplicationTargetCurrent(application: PresetApplication) {
  return application.smartPatch
    ? smartPresetOwnerCurrent(application.smartPatch.owner, presetApplyBusy.value)
    : !patchTargetId(application.tabId)
}
function presetApplyClosed() {
  const application = presetApplyReturnFocus
  presetApplyReturnFocus = null
  if (
    !application ||
    presetApplyOpen.value ||
    rendererDisposed ||
    presetManagerOpen.value ||
    modelManagerOpen.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    activeTab.value?.id !== application.tabId ||
    activeTab.value.documentId !== application.documentId ||
    patchTargetId(application.tabId) !== application.smartPatch?.owner.layerId
  ) {
    return
  }
  projectView.value?.focusPresetApply()
}
function currentPresetModelHandoff(request: NonNullable<typeof presetModelHandoff.value>) {
  if (request.origin === 'comparison') {
    return !modelManagerOpen.value && currentComparisonModelsOwner(request.comparison)
  }
  if (request.origin === 'new-project') {
    return (
      presetModelHandoff.value === request &&
      showNewProject.value &&
      request.newProjectEpoch === newProjectModelsEpoch &&
      !modelManagerOpen.value &&
      !rendererDisposed &&
      !pendingProjectAction.value &&
      !windowClosePending.value
    )
  }
  if (request.origin === 'manager') {
    return (
      presetModelHandoff.value === request &&
      presetManagerOpen.value &&
      request.managerEpoch === presetManagerModelsEpoch &&
      !modelManagerOpen.value &&
      !rendererDisposed &&
      !pendingProjectAction.value &&
      !windowClosePending.value
    )
  }
  return (
    presetModelHandoff.value === request &&
    presetApplication.value === request.application &&
    presetApplyOpen.value &&
    !modelManagerOpen.value &&
    activeTab.value?.id === request.application.tabId &&
    activeTab.value.documentId === request.application.documentId &&
    presetApplicationTargetCurrent(request.application) &&
    presetApplyTab.value !== null &&
    !pendingProjectAction.value &&
    !windowClosePending.value &&
    !reloadRequiredIds.value.has(request.application.tabId)
  )
}
function openPresetResourceModels(focus: ModelManagerFocus) {
  const application = presetApplication.value
  if (
    !application ||
    !presetApplyOpen.value ||
    presetApplyBusy.value ||
    presetModelHandoff.value ||
    modelManagerOpen.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    activeTab.value?.id !== application.tabId ||
    activeTab.value.documentId !== application.documentId ||
    !presetApplicationTargetCurrent(application) ||
    reloadRequiredIds.value.has(application.tabId)
  ) {
    return
  }
  presetModelHandoff.value = {
    application,
    catalogSettled: false,
    focus: JSON.parse(JSON.stringify(focus)) as ModelManagerFocus,
    managerHidden: false,
    origin: 'apply',
    phase: 'suspending',
  }
}
function openManagerResourceModels(focus: ModelManagerFocus) {
  if (
    !presetManagerOpen.value ||
    presetModelHandoff.value ||
    modelManagerOpen.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    rendererDisposed
  ) {
    return
  }
  presetModelHandoff.value = {
    catalogSettled: false,
    focus: JSON.parse(JSON.stringify(focus)) as ModelManagerFocus,
    managerEpoch: presetManagerModelsEpoch,
    managerHidden: false,
    origin: 'manager',
    phase: 'suspending',
  }
}
function openSuspendedPresetModels() {
  const request = presetModelHandoff.value
  if (!request || request.phase !== 'suspending') {
    return
  }
  if (!currentPresetModelHandoff(request)) {
    if (request.origin === 'apply') {
      presetApplyOpen.value = false
    }
    presetModelHandoff.value = null
    if (request.origin === 'comparison') {
      request.comparison.cancel()
    }
    return
  }
  request.phase = 'models'
  openModelManager(request.focus, true)
}
function openNewProjectResourceModels(focus: ModelManagerFocus) {
  if (
    !showNewProject.value ||
    presetModelHandoff.value ||
    modelManagerOpen.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    rendererDisposed
  ) {
    return
  }
  presetModelHandoff.value = {
    catalogSettled: false,
    focus: JSON.parse(JSON.stringify(focus)) as ModelManagerFocus,
    managerHidden: false,
    newProjectEpoch: newProjectModelsEpoch,
    origin: 'new-project',
    phase: 'suspending',
  }
}
function resumePresetAfterModels() {
  const request = presetModelHandoff.value
  if (
    !request ||
    request.phase !== 'refreshing' ||
    !request.managerHidden ||
    !request.catalogSettled
  ) {
    return
  }
  if (request.origin === 'comparison') {
    const current = currentPresetModelHandoff(request)
    presetModelHandoff.value = null
    if (current) {
      request.comparison.resume()
    } else {
      request.comparison.cancel()
    }
    return
  }
  if (!currentPresetModelHandoff(request)) {
    if (request.origin === 'apply') {
      presetApplyOpen.value = false
    }
  }
  presetModelHandoff.value = null
}
function presetModelsDismissed() {
  const request = presetModelHandoff.value
  if (request?.phase === 'refreshing') {
    request.managerHidden = true
    resumePresetAfterModels()
  }
}

function currentComparisonModelsOwner(request: GenerationComparisonModelsRequest) {
  return (
    !rendererDisposed &&
    activeTab.value?.id === request.source.tabId &&
    activeTab.value.documentId === request.source.request.documentId &&
    activeTab.value.documentRevision === request.source.request.documentRevision &&
    !pendingProjectAction.value &&
    !windowClosePending.value &&
    !reloadRequiredIds.value.has(request.source.tabId) &&
    !projectHasPendingDraft(request.source.tabId) &&
    request.isCurrent()
  )
}
function openComparisonResourceModels(request: GenerationComparisonModelsRequest) {
  if (
    presetModelHandoff.value ||
    modelManagerOpen.value ||
    !currentComparisonModelsOwner(request)
  ) {
    request.cancel()
    return
  }
  presetModelHandoff.value = {
    catalogSettled: false,
    comparison: request,
    focus: JSON.parse(JSON.stringify(request.focus)) as ModelManagerFocus,
    managerHidden: false,
    origin: 'comparison',
    phase: 'suspending',
  }
}
function openSuspendedComparisonModels(token: symbol) {
  const request = presetModelHandoff.value
  if (request?.origin === 'comparison' && request.comparison.token === token) {
    openSuspendedPresetModels()
  }
}
watch(
  () => {
    const request = presetModelHandoff.value
    return request?.origin === 'comparison'
      ? currentComparisonModelsOwner(request.comparison)
      : true
  },
  (current) => {
    const request = presetModelHandoff.value
    if (!current && request?.origin === 'comparison') {
      presetModelHandoff.value = null
      request.comparison.cancel()
    }
  },
  { flush: 'sync' },
)

function openPresetManager() {
  ++presetCreateEpoch
  smartPresetReturnFocus = null
  presetManagerCreateIntent.value = null
  presetManagerInitialId.value = null
  presetManagerOpen.value = true
  void refreshModelCatalog()
}
async function saveCurrentAsPreset(tabId: string, target: ProjectGenerationTargetState | null) {
  if (patchTargetId(tabId)) {
    saveSmartPatchCurrentAsPreset(tabId)
    return
  }
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    presetManagerOpen.value ||
    generationDraftOverlays.value[tabId] ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (!tab || activeTab.value?.id !== tabId) {
    return
  }
  const epoch = ++presetCreateEpoch
  smartPresetReturnFocus = null
  const snapshot: ProjectTab = JSON.parse(JSON.stringify(tab))
  const capturedTarget = target ? { ...target } : null
  try {
    const signature = generationTargetSignature(snapshot)
    const mode =
      capturedTarget?.documentId === snapshot.documentId &&
      signature &&
      capturedTarget.targetKey === (await hashGenerationTargetSignature(signature))
        ? capturedTarget.mode
        : null
    if (
      epoch !== presetCreateEpoch ||
      windowClosePending.value ||
      pendingProjectAction.value ||
      activeTab.value?.id !== tabId ||
      activeTab.value.documentId !== snapshot.documentId ||
      patchTargetId(tabId) ||
      presetManagerOpen.value
    ) {
      return
    }
    presetManagerCreateIntent.value = createProjectPresetIntent({
      catalog:
        modelCatalogLoaded.value && !modelCatalogLoading.value && !modelCatalogError.value
          ? modelCatalog.value
          : null,
      mode,
      project: snapshot,
    })
    presetManagerInitialId.value = null
    presetManagerOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    if (epoch === presetCreateEpoch) {
      setTabError(tabId, errorMessage(cause))
    }
  }
}
function saveSmartPatchCurrentAsPreset(tabId: string) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  try {
    const captured = captureSmartPatchPresetIntent({
      blocked: Boolean(
        rendererDisposed ||
        activeTab.value?.id !== tabId ||
        pendingProjectAction.value ||
        windowClosePending.value ||
        presetManagerOpen.value ||
        presetApplyOpen.value ||
        modelManagerOpen.value ||
        showNewProject.value ||
        showAddWorkspace.value ||
        showProjectTrashAction.value ||
        showMoveProject.value ||
        showRenameProject.value ||
        showWorkspaceSettings.value ||
        showRemoveWorkspace.value ||
        showRemoveMissingProject.value ||
        importDialogVisible.value ||
        recoveryDecision.value ||
        closingTabId.value ||
        pendingAcceptance.value ||
        pendingGeneration.value ||
        pendingSmartReview.value ||
        reloadRequiredIds.value.has(tabId),
      ),
      catalog:
        modelCatalogLoaded.value && !modelCatalogLoading.value && !modelCatalogError.value
          ? modelCatalog.value
          : null,
      pendingDraft: projectHasPendingDraft(tabId),
      selectedLayerId: selectedProjectLayerIds.value[tabId] ?? null,
      tab,
    })
    if (!captured) {
      return
    }
    const epoch = ++presetCreateEpoch
    smartPresetReturnFocus = null
    currentSmartPresetReturnFocus = {
      documentId: captured.owner.documentId,
      epoch,
      layerId: captured.owner.layerId,
      tabId: captured.owner.tabId,
    }
    presetManagerCreateIntent.value = captured.intent
    presetManagerInitialId.value = null
    presetManagerOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  }
}
async function saveResultAsPreset(tabId: string, layerId: string) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    presetManagerOpen.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  const layer = tab?.layers.find((candidate) => candidate.id === layerId)
  const accepted = tab?.acceptedResults.find((candidate) => candidate.layerId === layerId)
  if (!tab || !layer || !accepted || activeTab.value?.id !== tabId) {
    return
  }
  const epoch = ++presetCreateEpoch
  smartPresetReturnFocus = null
  const documentId = tab.documentId
  const layerIdentity = JSON.stringify(layer)
  const acceptedIdentity = JSON.stringify(accepted)
  const layerName = layer.name
  const projectName = tab.title
  const current = () => {
    const owner = projectTabs.value.find((candidate) => candidate.id === tabId)
    return (
      epoch === presetCreateEpoch &&
      !windowClosePending.value &&
      !pendingProjectAction.value &&
      !presetManagerOpen.value &&
      !reloadRequiredIds.value.has(tabId) &&
      activeTab.value?.id === tabId &&
      owner?.documentId === documentId &&
      JSON.stringify(owner.layers.find((candidate) => candidate.id === layerId)) ===
        layerIdentity &&
      JSON.stringify(owner.acceptedResults.find((candidate) => candidate.layerId === layerId)) ===
        acceptedIdentity
    )
  }
  try {
    const result = await projectApi().getRasterPresetData(tabId, documentId, layerId)
    if (!current()) {
      return
    }
    if (!result.ok) {
      throw new Error(result.error.message)
    }
    if (result.value.documentId !== documentId || result.value.layerId !== layerId) {
      throw new Error('The saved generation settings belong to another result.')
    }
    presetManagerCreateIntent.value = createResultPresetIntent({
      data: result.value,
      layerName,
      projectName,
    })
    presetManagerInitialId.value = null
    presetManagerOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    if (current()) {
      setTabError(tabId, errorMessage(cause))
    }
  }
}
async function saveSmartResultAsPreset(
  tabId: string,
  owner: ProjectAcceptedResultTarget,
  origin: SmartResultPresetOrigin,
  presentation: SmartResultPresetPresentation,
) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    presetManagerOpen.value ||
    reloadRequiredIds.value.has(tabId) ||
    activeTab.value?.id !== tabId ||
    !presentation.current()
  ) {
    return
  }
  const tab = projectTabs.value.find(({ id }) => id === tabId)
  if (!tab) {
    return
  }
  // Capture the exact result and copied display names before the first asynchronous read.
  const source = captureSmartResultPresetSource(
    tab,
    owner,
    origin,
    selectedProjectLayerIds.value[tabId] ?? null,
  )
  if (!source) {
    setTabError(
      tabId,
      'This saved Smart result is no longer available. Review its owner and retry.',
    )
    return
  }
  const epoch = ++presetCreateEpoch
  smartPresetReturnFocus = null
  const current = () =>
    epoch === presetCreateEpoch &&
    presentation.current() &&
    activeTab.value?.id === tabId &&
    !pendingProjectAction.value &&
    !windowClosePending.value &&
    !presetManagerOpen.value &&
    !reloadRequiredIds.value.has(tabId) &&
    smartResultPresetSourceCurrent(
      source,
      projectTabs.value.find(({ id }) => id === tabId),
      selectedProjectLayerIds.value[tabId] ?? null,
    )
  try {
    const result = await projectApi().getSmartResultPresetData(tabId, source.request)
    if (!current()) {
      return
    }
    if (!result.ok) {
      throw new Error(result.error.message)
    }
    if (!smartResultPresetReplyMatches(source.request, result.value)) {
      throw new Error('The saved generation settings belong to another Smart result.')
    }
    presetManagerCreateIntent.value = createSmartResultPresetIntent({
      data: result.value,
      layerName: source.layerName,
      projectName: source.projectName,
    })
    presetManagerInitialId.value = null
    smartPresetReturnFocus = { epoch, restore: presentation.restoreFocus, source }
    presetManagerOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    if (current()) {
      setTabError(tabId, errorMessage(cause))
    }
  }
}

function presetManagerAfterLeave() {
  const focus = smartPresetReturnFocus
  const currentFocus = currentSmartPresetReturnFocus
  if (presetManagerOpen.value) {
    return
  }
  smartPresetReturnFocus = null
  currentSmartPresetReturnFocus = null
  if (currentFocus) {
    const tab = projectTabs.value.find(({ id }) => id === currentFocus.tabId)
    if (
      currentFocus.epoch === presetCreateEpoch &&
      !rendererDisposed &&
      !pendingProjectAction.value &&
      !windowClosePending.value &&
      !modelManagerOpen.value &&
      !reloadRequiredIds.value.has(currentFocus.tabId) &&
      activeTab.value?.id === currentFocus.tabId &&
      tab?.documentId === currentFocus.documentId &&
      patchTargetId(currentFocus.tabId) === currentFocus.layerId
    ) {
      projectView.value?.focusPresetSave()
    }
    return
  }
  if (
    !focus ||
    focus.epoch !== presetCreateEpoch ||
    activeTab.value?.id !== focus.source.tabId ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(focus.source.tabId) ||
    !smartResultPresetSourceCurrent(
      focus.source,
      projectTabs.value.find(({ id }) => id === focus.source.tabId),
      selectedProjectLayerIds.value[focus.source.tabId] ?? null,
    )
  ) {
    return
  }
  focus.restore()
}

async function refreshPresetCatalog() {
  const epoch = ++presetCatalogEpoch
  presetCatalogLoading.value = true
  presetCatalogError.value = null
  try {
    const api = globalThis.window.api?.presets
    if (!api) {
      throw new Error('The desktop preset connection is unavailable.')
    }
    const records = await apiValue(() => api.list())
    if (epoch === presetCatalogEpoch) {
      presetCatalog.value = records
    }
  } catch (cause) {
    if (epoch === presetCatalogEpoch) {
      presetCatalog.value = []
      presetCatalogError.value = errorMessage(cause)
    }
  } finally {
    if (epoch === presetCatalogEpoch) {
      presetCatalogLoading.value = false
    }
  }
}
async function chooseProjectPreset(tabId: string, id: string) {
  if (patchTargetId(tabId)) {
    await chooseSmartPatchPreset(tabId, id)
    return
  }
  const tab = projectTabs.value.find((item) => item.id === tabId)
  if (
    !tab ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const epoch = ++presetOpeningEpoch
  presetApplyError.value = null
  try {
    const api = globalThis.window.api?.presets
    if (!api) {
      throw new Error('The desktop preset connection is unavailable.')
    }
    const source = await apiValue(() => api.get(id))
    if (
      epoch !== presetOpeningEpoch ||
      activeTab.value?.id !== tabId ||
      activeTab.value.documentId !== tab.documentId ||
      patchTargetId(tabId) ||
      pendingProjectAction.value ||
      windowClosePending.value ||
      reloadRequiredIds.value.has(tabId)
    ) {
      return
    }
    if (!source) {
      throw new Error('This preset is no longer active. Refresh the preset list.')
    }
    presetApplication.value = { documentId: tab.documentId, source, tabId }
    presetApplyReturnFocus = presetApplication.value
    presetApplyOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    if (epoch === presetOpeningEpoch) {
      presetCatalogError.value = errorMessage(cause)
    }
  }
}
async function chooseSmartPatchPreset(tabId: string, id: string) {
  const tab = projectTabs.value.find((item) => item.id === tabId)
  const owner =
    tab &&
    captureSmartPatchPresetApplicationOwner(tab, selectedProjectLayerIds.value[tabId] ?? null)
  if (!owner || presetApplyBusy.value || !smartPresetOwnerCurrent(owner)) {
    return
  }
  const epoch = ++presetOpeningEpoch
  pendingSmartPresetOwner = owner
  presetApplyError.value = null
  try {
    const captured = await smartPresetReader.open(owner, id)
    if (!captured || epoch !== presetOpeningEpoch || !smartPresetOwnerCurrent(owner)) {
      return
    }
    presetApplication.value = {
      documentId: owner.documentId,
      smartPatch: { owner, review: captured.review },
      source: captured.source,
      tabId,
    }
    presetApplyReturnFocus = presetApplication.value
    presetApplyOpen.value = true
    void refreshModelCatalog()
  } catch (cause) {
    if (epoch === presetOpeningEpoch && smartPresetOwnerCurrent(owner)) {
      presetCatalogError.value = errorMessage(cause)
    }
  } finally {
    if (pendingSmartPresetOwner === owner) {
      pendingSmartPresetOwner = null
    }
  }
}
async function applyProjectPreset(
  selection: Pick<PresetApplicationRequest, 'payload' | 'selectedSections'>,
) {
  const application = presetApplication.value
  if (application?.smartPatch) {
    await applySmartProjectPreset(application, selection)
    return
  }
  if (
    !application ||
    !presetApplyTab.value ||
    patchTargetId(application.tabId) ||
    presetApplyBusy.value ||
    presetModelHandoff.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(application.tabId)
  ) {
    return
  }
  const request: PresetApplicationRequest = {
    ...JSON.parse(JSON.stringify(selection)),
    documentId: application.documentId,
    sourcePresetId: application.source.id,
  }
  presetApplyBusy.value = true
  presetApplyError.value = null
  pendingProjectAction.value = { kind: 'preset', tabId: application.tabId }
  try {
    await flushProjectDraft(application.tabId)
    replaceTab(await apiValue(() => projectApi().applyPreset(application.tabId, request)))
    saveNotices.value = { ...saveNotices.value, [application.tabId]: null }
    presetApplyOpen.value = false
  } catch (cause) {
    presetApplyError.value = errorMessage(cause)
  } finally {
    presetApplyBusy.value = false
    pendingProjectAction.value = null
  }
}
async function applySmartProjectPreset(
  application: PresetApplication,
  selection: Pick<PresetApplicationRequest, 'payload' | 'selectedSections'>,
) {
  const smartPatch = application.smartPatch
  if (
    !smartPatch ||
    presetApplication.value !== application ||
    !presetApplyOpen.value ||
    presetApplyBusy.value ||
    presetModelHandoff.value ||
    !smartPresetOwnerCurrent(smartPatch.owner)
  ) {
    return
  }
  const request: Parameters<ProjectApi['applySmartPatchPreset']>[1] = {
    ...JSON.parse(JSON.stringify(selection)),
    documentId: application.documentId,
    documentRevision: smartPatch.review.documentRevision,
    layerId: smartPatch.review.layerId,
    reviewToken: smartPatch.review.reviewToken,
    sourcePresetId: application.source.id,
  }
  presetApplyBusy.value = true
  presetApplyError.value = null
  pendingProjectAction.value = { kind: 'preset', tabId: application.tabId }
  const action = pendingProjectAction.value
  try {
    // Reviewed Smart Apply never flushes or seals another draft owner.
    const result = await apiValue(() =>
      projectApi().applySmartPatchPreset(application.tabId, request),
    )
    if (result.id !== application.tabId || result.documentId !== application.documentId) {
      throw new Error('The applied preset response belongs to a different Project.')
    }
    const current = projectTabs.value.find(({ id }) => id === application.tabId)
    if (
      rendererDisposed ||
      presetApplication.value !== application ||
      !presetApplyOpen.value ||
      current?.documentId !== application.documentId ||
      !smartPresetOwnerCurrent(smartPatch.owner, true)
    ) {
      return
    }
    const returnFocus = presetApplyReturnFocus
    replaceTab(result)
    presetApplyReturnFocus = returnFocus
    saveNotices.value = { ...saveNotices.value, [application.tabId]: null }
    presetApplyOpen.value = false
  } catch (cause) {
    if (
      presetApplication.value === application &&
      presetApplyOpen.value &&
      smartPresetOwnerCurrent(smartPatch.owner, true)
    ) {
      presetApplyError.value = errorMessage(cause)
    }
  } finally {
    if (pendingProjectAction.value === action) {
      pendingProjectAction.value = null
    }
    presetApplyBusy.value = false
  }
}
function editPresetOriginal(id: string) {
  ++presetCreateEpoch
  smartPresetReturnFocus = null
  presetManagerCreateIntent.value = null
  presetManagerInitialId.value = id
  presetManagerOpen.value = true
  void refreshModelCatalog()
}
watch(presetManagerOpen, (open) => {
  if (!open) {
    presetManagerCreateIntent.value = null
    void refreshPresetCatalog()
  }
})
watch(
  presetManagerOpen,
  (open) => {
    ++presetManagerModelsEpoch
    if (!open && presetModelHandoff.value?.origin === 'manager') {
      presetModelHandoff.value = null
      modelManagerOpen.value = false
    }
  },
  { flush: 'sync' },
)
watch(
  [
    () => activeTab.value?.id,
    () => activeTab.value?.documentId,
    () => (activeTab.value ? patchTargetId(activeTab.value.id) : undefined),
  ],
  () => {
    ++presetCreateEpoch
    ++presetOpeningEpoch
    if (!presetApplyBusy.value) {
      presetApplyOpen.value = false
      if (presetModelHandoff.value?.origin === 'apply') {
        presetModelHandoff.value = null
      }
    }
    if (activeTab.value) {
      void refreshPresetCatalog()
    }
  },
)
const pendingHomeAction = computed(() => {
  const action = pendingProjectAction.value
  return action?.kind === 'open' || action?.kind === 'rebuild' ? action : null
})
const activeTabPending = computed<
  'bbox' | 'clear-history' | 'import-image' | 'model' | 'redo' | 'save' | 'undo' | null
>(() => {
  const action = pendingProjectAction.value
  if (
    !activeTab.value ||
    !action ||
    (action.kind !== 'bbox' &&
      action.kind !== 'clear-history' &&
      action.kind !== 'import-image' &&
      action.kind !== 'model' &&
      action.kind !== 'redo' &&
      action.kind !== 'save' &&
      action.kind !== 'undo') ||
    action.tabId !== activeTab.value.id
  ) {
    return null
  }
  return action.kind
})
const showRuntimeNotice = computed(
  () =>
    status.value?.kind !== 'ready' ||
    status.value.outpaintInfill === 'needs-repair' ||
    runtimeError.value !== null,
)

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'An unexpected error occurred.'
}

async function apiValue<T>(operation: () => Promise<ApiResult<T>>): Promise<T> {
  const result = await operation()
  if (!result.ok) {
    throw new Error(result.error.message)
  }
  return result.value
}

function projectApi() {
  const api = globalThis.window.api?.projects
  if (!api) {
    throw new Error('The desktop application connection is unavailable.')
  }
  return api
}

async function refreshModelCatalog() {
  const request = ++modelCatalogRequest
  modelCatalogLoading.value = true
  modelCatalogError.value = null
  try {
    const api = globalThis.window.api?.models
    if (!api) {
      throw new Error('The desktop application connection is unavailable.')
    }
    const catalog = await apiValue(() => api.getCatalog())
    if (request === modelCatalogRequest) {
      modelCatalog.value = catalog
      modelCatalogLoaded.value = true
    }
  } catch (cause) {
    if (request === modelCatalogRequest) {
      modelCatalogError.value = errorMessage(cause)
    }
  } finally {
    if (request === modelCatalogRequest) {
      modelCatalogLoading.value = false
      variantDiagnosticsEpoch.value += 1
      const handoff = presetModelHandoff.value
      if (handoff?.phase === 'refreshing' && !modelManagerOpen.value) {
        handoff.catalogSettled = true
        resumePresetAfterModels()
      }
    }
  }
}

watch([() => activeTab.value?.id, () => activeTab.value?.documentId], ([tabId]) => {
  if (tabId) {
    void refreshModelCatalog()
    void refreshGenerationResults(tabId)
    void refreshGenerationState(tabId)
  }
})

watch(activeDocument, (documentId) => {
  if (documentId === 'home') {
    void refreshModelCatalog()
  }
})

async function readGenerationResults(tabId: string): Promise<ProjectGenerationResultsSnapshot> {
  const documentId = projectTabs.value.find((tab) => tab.id === tabId)?.documentId
  const request = (generationResultsRequests.get(tabId) ?? 0) + 1
  generationResultsRequests.set(tabId, request)
  generationResultsLoading.value = { ...generationResultsLoading.value, [tabId]: true }
  generationResultsErrors.value = { ...generationResultsErrors.value, [tabId]: null }
  try {
    const snapshot = await apiValue(() => projectApi().listGenerationResults(tabId))
    if (
      generationResultsRequests.get(tabId) === request &&
      projectTabs.value.some((tab) => tab.id === tabId && tab.documentId === documentId)
    ) {
      generationResultsByTab.value = { ...generationResultsByTab.value, [tabId]: snapshot }
    }
    return snapshot
  } catch (cause) {
    if (
      generationResultsRequests.get(tabId) === request &&
      projectTabs.value.some((tab) => tab.id === tabId && tab.documentId === documentId)
    ) {
      const { [tabId]: _stale, ...remaining } = generationResultsByTab.value
      generationResultsByTab.value = remaining
      generationResultsErrors.value = {
        ...generationResultsErrors.value,
        [tabId]: errorMessage(cause),
      }
    }
    throw cause
  } finally {
    if (
      generationResultsRequests.get(tabId) === request &&
      projectTabs.value.some((tab) => tab.id === tabId && tab.documentId === documentId)
    ) {
      generationResultsLoading.value = { ...generationResultsLoading.value, [tabId]: false }
    }
  }
}

async function refreshGenerationResults(tabId: string) {
  await readGenerationResults(tabId).catch(() => undefined)
}

async function readSmartPatchResults(tabId: string): Promise<ProjectSmartPatchResultsSnapshot> {
  const owner = projectTabs.value.find((tab) => tab.id === tabId)
  if (!owner) {
    throw new Error('Open the Project before reading Smart Patch results.')
  }
  const request = (smartPatchResultRequests.get(tabId) ?? 0) + 1
  smartPatchResultRequests.set(tabId, request)
  smartPatchResultsLoading.value = { ...smartPatchResultsLoading.value, [tabId]: true }
  smartPatchResultsErrors.value = { ...smartPatchResultsErrors.value, [tabId]: null }
  const current = () =>
    !rendererDisposed &&
    smartPatchResultRequests.get(tabId) === request &&
    projectTabs.value.some(
      (tab) =>
        tab.id === tabId &&
        tab.documentId === owner.documentId &&
        tab.documentRevision === owner.documentRevision,
    )
  try {
    const snapshot = await apiValue(() => projectApi().listSmartPatchGenerationResults(tabId))
    if (
      snapshot.documentId !== owner.documentId ||
      snapshot.documentRevision !== owner.documentRevision
    ) {
      throw new Error(
        'The Project changed while Smart Patch results were being read. Refresh to retry.',
      )
    }
    if (current()) {
      smartPatchResultsByTab.value = { ...smartPatchResultsByTab.value, [tabId]: snapshot }
    }
    return snapshot
  } catch (cause) {
    if (current()) {
      smartPatchResultsErrors.value = {
        ...smartPatchResultsErrors.value,
        [tabId]: errorMessage(cause),
      }
    }
    throw cause
  } finally {
    if (current()) {
      smartPatchResultsLoading.value = { ...smartPatchResultsLoading.value, [tabId]: false }
    }
  }
}
async function refreshSmartPatchResults(tabId: string) {
  await readSmartPatchResults(tabId).catch(() => undefined)
}
watch(
  [
    () => activeTab.value?.id,
    () => activeTab.value?.documentId,
    () => activeTab.value?.documentRevision,
  ],
  ([tabId]) => {
    if (tabId) {
      void refreshSmartPatchResults(tabId)
    }
  },
)

function generationDocumentIsOpen(tabId: string, documentId: string): boolean {
  return (
    !rendererDisposed &&
    projectTabs.value.some((tab) => tab.id === tabId && tab.documentId === documentId)
  )
}

async function refreshGenerationState(tabId: string) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (!tab) {
    return
  }
  const documentId = tab.documentId
  const request = (generationStateRequests.get(tabId) ?? 0) + 1
  generationStateRequests.set(tabId, request)
  generationStateLoading.value = { ...generationStateLoading.value, [tabId]: true }
  generationStateErrors.value = { ...generationStateErrors.value, [tabId]: null }
  const current = () =>
    generationStateRequests.get(tabId) === request && generationDocumentIsOpen(tabId, documentId)
  try {
    const state = await apiValue(() => projectApi().getGenerationState(tabId))
    if (state.documentId !== documentId) {
      throw new Error(
        'The Project changed while its queue was being read. Open the queue to retry.',
      )
    }
    if (current()) {
      generationStatesByTab.value = { ...generationStatesByTab.value, [tabId]: state }
    }
  } catch (cause) {
    if (current()) {
      const { [tabId]: _stale, ...remaining } = generationStatesByTab.value
      generationStatesByTab.value = remaining
      generationStateErrors.value = { ...generationStateErrors.value, [tabId]: errorMessage(cause) }
    }
  } finally {
    if (current()) {
      generationStateLoading.value = { ...generationStateLoading.value, [tabId]: false }
    }
  }
}

function refreshOpenGeneration() {
  generationQueueEpoch.value += 1
  // Main also emits after dispatch has physically closed its worker and settled the lease.
  variantDiagnosticsEpoch.value += 1
  for (const tab of projectTabs.value) {
    void refreshGenerationState(tab.id)
    void refreshGenerationResults(tab.id)
    void refreshSmartPatchResults(tab.id)
  }
}

function openGenerationQueue() {
  cancelAcceptedHistoryNavigation()
  queueResultNavigator.cancelProjectOpen()
  queueResultNavigationError.value = null
  generationQueueOpen.value = true
  refreshOpenGeneration()
}

function refreshQueueResults() {
  queueResultNavigationError.value = null
  for (const tab of projectTabs.value) {
    void refreshGenerationState(tab.id)
    void refreshGenerationResults(tab.id)
    void refreshSmartPatchResults(tab.id)
  }
}

const savedAcceptedResultsOpen = ref(false)
const acceptedHistoryError = ref<string | null>(null)
const acceptedHistoryOpening = ref(false)
const acceptedHistoryFocus = ref<AcceptedHistoryFocusRequest | null>(null)
let acceptedHistoryRequest = 0
let pendingAcceptedHistory: {
  reference: AcceptedResultHistoryReference
  requestId: number
} | null = null
let closingAcceptedHistoryForNavigation = false
let acceptedHistoryModalSettled = true

function cancelAcceptedHistoryNavigation() {
  acceptedHistoryRequest += 1
  pendingAcceptedHistory = null
  acceptedHistoryFocus.value = null
  closingAcceptedHistoryForNavigation = false
}

function openSavedAcceptedResults() {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  queueResultNavigator.cancel()
  cancelAcceptedHistoryNavigation()
  acceptedHistoryError.value = null
  acceptedHistoryModalSettled = false
  savedAcceptedResultsOpen.value = true
}

async function readAcceptedHistoryPage(
  cursor: AcceptedResultHistoryCursor | null,
  refresh: boolean,
) {
  if (refresh) {
    // History scans all workspaces, while Home keeps its independently selected scope.
    await apiValue(() => projectApi().list())
    await refreshProjects()
  }
  return await apiValue(() => projectApi().getAcceptedResultHistory(cursor))
}

watch(savedAcceptedResultsOpen, (open) => {
  if (!open && !closingAcceptedHistoryForNavigation) {
    cancelAcceptedHistoryNavigation()
  }
  closingAcceptedHistoryForNavigation = false
})
watch(windowClosePending, (closing) => {
  if (closing) {
    cancelAcceptedHistoryNavigation()
  }
})

async function continueAcceptedHistoryOpen(projectKey: string) {
  const intent = pendingAcceptedHistory
  if (
    !intent ||
    intent.reference.projectKey !== projectKey ||
    intent.requestId !== acceptedHistoryRequest ||
    rendererDisposed ||
    pendingProjectAction.value ||
    recoveryDecision.value ||
    windowClosePending.value ||
    !acceptedHistoryModalSettled
  ) {
    return
  }
  const tab = projectTabs.value.find((item) => item.id === projectKey)
  pendingAcceptedHistory = null
  if (
    !tab ||
    reloadRequiredIds.value.has(projectKey) ||
    !acceptedHistoryLayerAvailable(tab, intent.reference)
  ) {
    globalNotice.value =
      'This saved result is not available in the current project. Your unsaved changes were preserved.'
    return
  }
  focusCurrentAcceptedResult(intent.reference, intent.requestId)
}

/** History focus changes only renderer selection; ordinary layer selection seals prompt history. */
function focusCurrentAcceptedResult(reference: AcceptedResultHistoryReference, requestId: number) {
  const tab = activeTab.value
  if (
    !tab ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tab.id)
  ) {
    return
  }
  if (projectHasPendingDraft(tab.id)) {
    globalNotice.value =
      'Wait for the current settings to finish updating before navigating accepted results.'
    return
  }
  const target = resolveAcceptedHistoryTarget(tab, reference)
  if (!target) {
    return
  }
  selectedProjectLayerIds.value = { ...selectedProjectLayerIds.value, [tab.id]: target.layerId }
  acceptedHistoryFocus.value = { ...reference, requestId }
}

function focusProjectAcceptedResult(reference: AcceptedResultHistoryReference) {
  if (
    !activeTab.value ||
    activeTab.value.id !== reference.projectKey ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  cancelAcceptedHistoryNavigation()
  focusCurrentAcceptedResult(reference, acceptedHistoryRequest)
}

function projectHasPendingDraft(tabId: string): boolean {
  return (
    generationDraftPending(tabId) ||
    Boolean(regionalPromptOverlays.value[tabId]) ||
    regionalPromptSync.hasPending(tabId)
  )
}

function generationDraftPending(tabId: string): boolean {
  // Read overlays too so rendering tracks acknowledgements for every Project draft owner.
  return (
    Object.keys(generationDraftOverlays.value).some(
      (key) => key === tabId || key.startsWith(`${tabId}:patch:`),
    ) || draftSync.hasPending(tabId)
  )
}

function acceptedHistoryClosed() {
  acceptedHistoryModalSettled = true
  const key = pendingAcceptedHistory?.reference.projectKey
  if (key) {
    void continueAcceptedHistoryOpen(key)
  }
}

async function openSavedAcceptedResult(reference: AcceptedResultHistoryReference) {
  if (pendingProjectAction.value || windowClosePending.value || acceptedHistoryOpening.value) {
    return
  }
  cancelAcceptedHistoryNavigation()
  const requestId = acceptedHistoryRequest
  pendingAcceptedHistory = { reference: { ...reference }, requestId }
  acceptedHistoryError.value = null
  acceptedHistoryOpening.value = true
  try {
    const available = await apiValue(() => projectApi().reviewAcceptedResult({ ...reference }))
    if (
      requestId !== acceptedHistoryRequest ||
      rendererDisposed ||
      !savedAcceptedResultsOpen.value ||
      windowClosePending.value
    ) {
      return
    }
    if (!available) {
      acceptedHistoryError.value =
        'This saved result changed or is unavailable. Refresh saved generations.'
      pendingAcceptedHistory = null
      return
    }
    const previous = activeTab.value
    if (
      (previous && projectHasPendingDraft(previous.id)) ||
      projectHasPendingDraft(reference.projectKey)
    ) {
      acceptedHistoryError.value =
        'Wait for the current settings to finish updating before navigating accepted results.'
      pendingAcceptedHistory = null
      return
    }
    if (requestId !== acceptedHistoryRequest || !savedAcceptedResultsOpen.value) {
      return
    }
    closingAcceptedHistoryForNavigation = true
    savedAcceptedResultsOpen.value = false
    await openProject(reference.projectKey, true, () => requestId === acceptedHistoryRequest)
    if (requestId !== acceptedHistoryRequest || rendererDisposed || windowClosePending.value) {
      return
    }
    if (homeError.value) {
      cancelAcceptedHistoryNavigation()
      globalNotice.value = homeError.value
    } else if (!recoveryDecision.value) {
      await continueAcceptedHistoryOpen(reference.projectKey)
    }
  } catch (cause) {
    if (requestId === acceptedHistoryRequest) {
      cancelAcceptedHistoryNavigation()
      acceptedHistoryError.value = errorMessage(cause)
      globalNotice.value = acceptedHistoryError.value
    }
  } finally {
    acceptedHistoryOpening.value = false
  }
}

async function openQueueProject(projectKey: string, reference?: QueueResultOpenReference | null) {
  cancelAcceptedHistoryNavigation()
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    queueResultOpeningId.value !== null
  ) {
    return
  }
  queueResultNavigator.cancel()
  if (reference && reference.projectKey === projectKey) {
    queueResultNavigator.beginProjectOpen(reference)
    queueResultOpeningId.value = reference.queueItemId
  }
  generationQueueOpen.value = false
  try {
    await openProject(projectKey, Boolean(reference))
    if (homeError.value) {
      queueResultNavigator.cancelProjectOpen()
      globalNotice.value = homeError.value
    } else if (!recoveryDecision.value) {
      await continueQueueResultOpen(projectKey)
    }
  } finally {
    queueResultOpeningId.value = null
  }
}

const queueResultNavigator = new GenerationQueueResultNavigator({
  canContinueProjectOpen: () =>
    !rendererDisposed &&
    pendingProjectAction.value === null &&
    recoveryDecision.value === null &&
    closingTabId.value === null &&
    !windowClosePending.value,
  canNavigate: () =>
    !rendererDisposed &&
    generationQueueOpen.value &&
    pendingProjectAction.value === null &&
    !windowClosePending.value,
  getOpenDocumentId: (projectKey) =>
    reloadRequiredIds.value.has(projectKey)
      ? null
      : (projectTabs.value.find((tab) => tab.id === projectKey)?.documentId ?? null),
  readResults: readGenerationResults,
  readSmartResults: readSmartPatchResults,
})

watch(generationQueueOpen, (open) => {
  if (!open) {
    queueResultNavigator.cancelView()
  }
})

function applyQueueResultFocus(focus: GenerationResultFocusRequest): boolean {
  const tab = projectTabs.value.find(
    (item) => item.id === focus.projectKey && item.documentId === focus.openDocumentId,
  )
  if (
    !tab ||
    !(focus.targetKind === 'smart-patch'
      ? smartResultFocusCandidate(focus, smartPatchResultsByTab.value[tab.id]?.candidates ?? [], {
          documentId: tab.documentId,
          projectKey: tab.id,
        })
      : resultFocusCandidate(focus, generationResultsByTab.value[tab.id]?.candidates ?? [], {
          documentId: tab.documentId,
          projectKey: tab.id,
        }))
  ) {
    return false
  }
  generationResultFocusByTab.value = {
    ...generationResultFocusByTab.value,
    [tab.id]: focus,
  }
  focusTab(tab)
  return true
}

async function continueQueueResultOpen(projectKey: string) {
  const intent = queueResultNavigator.getPendingProjectOpen()
  if (!intent || intent.projectKey !== projectKey || recoveryDecision.value) {
    return
  }
  queueResultOpeningId.value = intent.queueItemId
  try {
    const result = await queueResultNavigator.continueProjectOpen()
    if (result.kind === 'superseded') {
      return
    }
    if (result.kind === 'unavailable' || !applyQueueResultFocus(result.focus)) {
      const message =
        result.kind === 'unavailable'
          ? result.reason
          : 'The temporary result changed. The Project is open; refresh the queue.'
      queueResultNavigationError.value = message
      globalNotice.value = message
    }
  } catch (cause) {
    if (!rendererDisposed && !windowClosePending.value) {
      queueResultNavigationError.value = errorMessage(cause)
      globalNotice.value = queueResultNavigationError.value
    }
  } finally {
    queueResultOpeningId.value = null
  }
}

async function openQueueResult(reference: QueueResultReference) {
  if (queueResultOpeningId.value !== null) {
    return
  }
  queueResultOpeningId.value = reference.queueItemId
  queueResultNavigationError.value = null
  try {
    const result = await queueResultNavigator.open(reference)
    if (result.kind === 'superseded') {
      return
    }
    if (result.kind === 'unavailable') {
      queueResultNavigationError.value = result.reason
      return
    }
    // A newer background refresh may have revoked a candidate while this read was pending.
    if (!applyQueueResultFocus(result.focus)) {
      queueResultNavigationError.value =
        'The temporary result changed. Refresh the queue before viewing it.'
      return
    }
    generationQueueOpen.value = false
  } catch (cause) {
    if (!rendererDisposed && generationQueueOpen.value) {
      queueResultNavigationError.value = errorMessage(cause)
    }
  } finally {
    queueResultOpeningId.value = null
  }
}

function clearResultFocus(tabId: string, revision: number) {
  if (generationResultFocusByTab.value[tabId]?.revision === revision) {
    const { [tabId]: _handled, ...remaining } = generationResultFocusByTab.value
    generationResultFocusByTab.value = remaining
  }
}

watch(modelManagerOpen, (open, previous) => {
  if (previous && !open) {
    const request = presetModelHandoff.value
    if (request?.phase === 'models') {
      request.phase = 'refreshing'
    }
    void refreshModelCatalog()
  }
})

const draftSync = new ProjectDraftSync({
  onAcknowledged(tab) {
    replaceTab(tab)
    setTabError(tab.id, null)
    saveNotices.value = { ...saveNotices.value, [tab.id]: null }
  },
  onError(tabId, error) {
    setTabError(tabId, error.message)
  },
  onOverlay(tabId, draft, targetLayerId) {
    const ownerKey = draftOwnerKey(tabId, targetLayerId)
    const next = { ...generationDraftOverlays.value }
    if (draft) {
      next[ownerKey] = draft
    } else {
      delete next[ownerKey]
    }
    generationDraftOverlays.value = next
  },
  seal: (tabId, historyGroupId) =>
    apiValue(() => projectApi().sealPromptHistory(tabId, historyGroupId)),
  send: (tabId, change, historyGroupId, targetLayerId) =>
    apiValue(() =>
      projectApi().updateGenerationDraft(tabId, change, historyGroupId, targetLayerId),
    ),
})

const regionalPromptSync = new RegionalPromptSync({
  current: (tabId) => projectTabs.value.find((tab) => tab.id === tabId),
  onAcknowledged(tab) {
    replaceTab(tab)
    saveNotices.value = { ...saveNotices.value, [tab.id]: null }
  },
  onError(tabId, error) {
    regionalPromptErrors.value = { ...regionalPromptErrors.value, [tabId]: error?.message ?? null }
  },
  onOverlay(tabId, overlay) {
    const next = { ...regionalPromptOverlays.value }
    if (overlay) {
      next[tabId] = overlay
    } else {
      delete next[tabId]
    }
    regionalPromptOverlays.value = next
  },
  seal: (tabId, groupId) => apiValue(() => projectApi().sealPromptHistory(tabId, groupId)),
  send: (tabId, owner, change) =>
    apiValue(() => projectApi().updateRegionalGuidancePrompt(tabId, owner, change)),
})

watch(
  [
    () => activeTab.value?.id,
    () => activeTab.value?.documentId,
    () => activeTab.value?.documentRevision,
    () => (activeTab.value ? (selectedProjectLayerIds.value[activeTab.value.id] ?? null) : null),
    () => (activeTab.value ? reloadRequiredIds.value.has(activeTab.value.id) : false),
    () => (activeTab.value ? projectHasPendingDraft(activeTab.value.id) : false),
    () => {
      const action = pendingProjectAction.value
      return Boolean(
        action &&
        !(
          presetApplyBusy.value &&
          action.kind === 'preset' &&
          action.tabId === presetApplication.value?.tabId
        ),
      )
    },
    () => windowClosePending.value,
    () => presetManagerOpen.value,
    () => modelManagerOpen.value && !presetModelHandoff.value,
    () => showNewProject.value,
    () => showAddWorkspace.value,
    () => showProjectTrashAction.value,
    () => showMoveProject.value,
    () => showRenameProject.value,
    () => showWorkspaceSettings.value,
    () => showRemoveWorkspace.value,
    () => showRemoveMissingProject.value,
    () => importDialogVisible.value,
    () => recoveryDecision.value,
    () => closingTabId.value,
    () => pendingAcceptance.value,
    () => pendingGeneration.value,
    () => pendingSmartReview.value,
  ],
  () => {
    const application = presetApplication.value
    const owner =
      pendingSmartPresetOwner ??
      (presetApplyOpen.value ||
      presetApplyBusy.value ||
      presetModelHandoff.value?.origin === 'apply'
        ? application?.smartPatch?.owner
        : null)
    if (!owner || smartPresetOwnerCurrent(owner, presetApplyBusy.value)) {
      return
    }
    smartPresetReader.invalidate()
    ++presetOpeningEpoch
    pendingSmartPresetOwner = null
    presetApplyReturnFocus = null
    if (application?.smartPatch) {
      presetApplyOpen.value = false
      if (presetModelHandoff.value?.origin === 'apply') {
        presetModelHandoff.value = null
      }
    }
  },
  { flush: 'sync' },
)
watch(
  presetApplyOpen,
  (open, previous) => {
    if (!open && previous && presetApplication.value?.smartPatch) {
      smartPresetReader.invalidate()
      ++presetOpeningEpoch
      pendingSmartPresetOwner = null
      if (presetModelHandoff.value?.origin === 'apply') {
        presetModelHandoff.value = null
      }
    }
  },
  { flush: 'sync' },
)

function updateGenerationDraft(
  tabId: string,
  change: ProjectGenerationDraftChange,
  historyGroupId?: string,
) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    regionalPromptSync.hasPending(tabId) ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (!tab) {
    return
  }
  draftSync.change(editorTab(tab), change, historyGroupId, patchTargetId(tabId))
}

function updateActiveGenerationDraft(
  change: ProjectGenerationDraftChange,
  historyGroupId?: string,
) {
  if (activeTab.value) {
    updateGenerationDraft(activeTab.value.id, change, historyGroupId)
  }
}

function sealPromptHistory(tabId: string, historyGroupId: string) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (tab) {
    draftSync.sealPromptHistory(editorTab(tab), historyGroupId, patchTargetId(tabId))
  }
}

function rotatePromptHistoryGroup(tabId: string) {
  promptHistoryEpochs.value = {
    ...promptHistoryEpochs.value,
    [tabId]: (promptHistoryEpochs.value[tabId] ?? 0) + 1,
  }
}

async function flushProjectDraft(tabId: string) {
  if (projectTabs.value.find((tab) => tab.id === tabId)?.relocationPending) {
    // File operations admit only a settled clean tab, now fenced until Retry/Close.
    if (projectHasPendingDraft(tabId)) {
      throw new Error('Resolve the pending Project draft before closing this tab.')
    }
    return
  }
  await regionalPromptSync.flush(tabId)
  await draftSync.flush(tabId)
  replaceTab(await apiValue(() => projectApi().sealPromptHistory(tabId)))
  rotatePromptHistoryGroup(tabId)
}

async function generateProject(tabId: string, iterations: number) {
  const layerId = patchTargetId(tabId)
  if (layerId) {
    await generateSmartPatchProject(tabId, layerId, iterations)
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  const state = generationStatesByTab.value[tabId]
  if (
    !tab ||
    tab.relocationPending ||
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    draftValidity.value[tabId] === false ||
    runtimeUnavailableReason.value !== null ||
    state?.documentId !== tab.documentId ||
    (state.phase !== 'idle' && state.phase !== 'processing') ||
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > 100
  ) {
    return
  }
  await requestGeneration(tabId, iterations)
}

function smartOwnerCurrent(
  tabId: string,
  documentId: string,
  documentRevision: string,
  layerId: string,
  requireEligible = true,
): boolean {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  const layer = tab?.layers.find((candidate) => candidate.id === layerId)
  return Boolean(
    tab &&
    tab.documentId === documentId &&
    tab.documentRevision === documentRevision &&
    layer?.kind === 'smart-patch' &&
    (!requireEligible || (!layer.locked && layer.visible)),
  )
}
async function generateSmartPatchProject(tabId: string, layerId: string, iterations: number) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (
    !tab ||
    tab.relocationPending ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    draftValidity.value[tabId] === false ||
    runtimeUnavailableReason.value !== null ||
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > 100 ||
    !smartOwnerCurrent(tabId, tab.documentId, tab.documentRevision, layerId)
  ) {
    return
  }
  await submitSmartPatchGeneration(tabId, {
    documentId: tab.documentId,
    documentRevision: tab.documentRevision,
    iterations,
    kind: 'smart-patch',
    layerId,
  })
}
async function submitSmartPatchGeneration(
  tabId: string,
  request: ProjectSmartPatchGenerateOptions,
) {
  pendingProjectAction.value = { kind: 'generate', tabId }
  generationCommitting.value = true
  setTabError(tabId, null)
  smartReviewError.value = null
  try {
    await flushProjectDraft(tabId)
    if (
      activeTab.value?.id !== tabId ||
      !smartOwnerCurrent(tabId, request.documentId, request.documentRevision, request.layerId) ||
      patchTargetId(tabId) !== request.layerId
    ) {
      throw new Error(
        'Project inputs were saved to the draft or changed. Review this Smart Patch and try Generate again.',
      )
    }
    const result = await apiValue(() => projectApi().generateSmartPatch(tabId, request))
    if (!generationDocumentIsOpen(tabId, request.documentId) || windowClosePending.value) {
      return
    }
    if (result.documentId !== request.documentId || result.layerId !== request.layerId) {
      throw new Error('Generation returned a different Smart Patch owner.')
    }
    if (result.kind === 'confirmation-required') {
      pendingSmartReview.value = {
        candidateIds: [...result.candidateIds],
        kind: 'generate',
        request: { ...request, confirmation: undefined },
        tabId,
        unfinishedJobIds: [...result.unfinishedJobIds],
      }
    } else {
      pendingSmartReview.value = null
      generationNotices.value = {
        ...generationNotices.value,
        [tabId]: result.truncated
          ? 'Max prompts limited the concrete prompts in this Smart Patch batch.'
          : null,
      }
    }
  } catch (cause) {
    if (pendingSmartReview.value) {
      smartReviewError.value = errorMessage(cause)
    } else {
      setTabError(tabId, errorMessage(cause))
    }
  } finally {
    generationCommitting.value = false
    if (!pendingSmartReview.value) {
      pendingProjectAction.value = null
    }
    refreshOpenGeneration()
  }
}

function cancelSmartReview() {
  if (generationCommitting.value || acceptanceCommitting.value) {
    return
  }
  pendingSmartReview.value = null
  smartReviewError.value = null
  pendingProjectAction.value = null
}
async function confirmSmartReview() {
  const pending = pendingSmartReview.value
  if (
    !pending ||
    generationCommitting.value ||
    acceptanceCommitting.value ||
    windowClosePending.value
  ) {
    return
  }
  // Vue wraps the pending review in proxies; Electron requires detached cloneable IPC data.
  const review = structuredClone(toRaw(pending))
  await (review.kind === 'generate'
    ? submitSmartPatchGeneration(review.tabId, {
        ...review.request,
        confirmation: {
          candidateIds: [...review.candidateIds],
          unfinishedJobIds: [...review.unfinishedJobIds],
        },
      })
    : commitSmartPatchResults(review))
}

async function acceptSmartPatchResults(
  tabId: string,
  selection: SmartCandidateSelection,
  kind: 'accept-raster' | 'accept' = 'accept',
) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    selection.candidateIds.length === 0
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'accept-candidate', tabId }
  setTabError(tabId, null)
  try {
    const snapshot = await readSmartPatchResults(tabId)
    if (snapshot.recoveryUnavailable) {
      throw new Error('Smart Patch result recovery is unavailable.')
    }
    const target = snapshot.targets.find(
      (candidate) =>
        candidate.documentId === selection.documentId && candidate.layerId === selection.layerId,
    )
    const candidates = snapshot.candidates.filter(
      (candidate) =>
        candidate.documentId === selection.documentId && candidate.layerId === selection.layerId,
    )
    if (
      target?.disposition !== (kind === 'accept-raster' ? 'orphaned' : 'available') ||
      selection.documentId !== snapshot.documentId ||
      new Set(selection.candidateIds).size !== selection.candidateIds.length ||
      selection.candidateIds.some(
        (id) =>
          !candidates.some(
            (candidate) =>
              candidate.candidateId === id &&
              (kind !== 'accept-raster' || candidate.rasterConversionUnavailableReason === null),
          ),
      )
    ) {
      throw new Error(
        'The selected Smart Patch results changed or their target is unavailable. Review them before Add.',
      )
    }
    const reviewed = {
      candidateIds: [...selection.candidateIds],
      documentId: snapshot.documentId,
      documentRevision: snapshot.documentRevision,
      expectedAvailableIds: candidates.map(({ candidateId }) => candidateId),
      expectedUnfinishedJobIds: [...target.unfinishedJobIds],
      focusedCandidateId: selection.focusedCandidateId,
      layerId: selection.layerId,
    }
    const review: Extract<PendingSmartReview, { kind: 'accept-raster' | 'accept' }> =
      kind === 'accept-raster'
        ? { kind, request: { ...reviewed, kind: 'smart-patch-raster' }, tabId }
        : { kind, request: { ...reviewed, kind: 'smart-patch' }, tabId }
    if (
      review.request.expectedAvailableIds.length > review.request.candidateIds.length ||
      review.request.expectedUnfinishedJobIds.length
    ) {
      pendingSmartReview.value = review
    } else {
      await commitSmartPatchResults(review)
    }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    if (!pendingSmartReview.value && !acceptanceCommitting.value) {
      pendingProjectAction.value = null
    }
  }
}

async function discardSmartPatchResults(
  tabId: string,
  scope: { documentId: string; layerId: string },
) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'accept-candidate', tabId }
  setTabError(tabId, null)
  try {
    const snapshot = await readSmartPatchResults(tabId)
    if (snapshot.recoveryUnavailable) {
      throw new Error('Smart Patch result recovery is unavailable.')
    }
    const target = snapshot.targets.find(
      (candidate) =>
        candidate.documentId === scope.documentId && candidate.layerId === scope.layerId,
    )
    if (!target) {
      throw new Error('These Smart Patch results changed. Refresh and review them again.')
    }
    pendingSmartReview.value = {
      kind: 'discard',
      request: {
        documentId: snapshot.documentId,
        documentRevision: snapshot.documentRevision,
        expectedAvailableIds: snapshot.candidates
          .filter(
            (candidate) =>
              candidate.documentId === scope.documentId && candidate.layerId === scope.layerId,
          )
          .map(({ candidateId }) => candidateId),
        expectedUnfinishedJobIds: [...target.unfinishedJobIds],
        kind: 'smart-patch',
        layerId: scope.layerId,
        sourceDocumentId: scope.documentId,
      },
      tabId,
    }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
    pendingProjectAction.value = null
  }
}

async function commitSmartPatchResults(
  review: Extract<PendingSmartReview, { kind: 'accept-raster' | 'accept' | 'discard' }>,
) {
  acceptanceCommitting.value = true
  smartReviewError.value = null
  try {
    await flushProjectDraft(review.tabId)
    const tab = projectTabs.value.find((candidate) => candidate.id === review.tabId)
    if (
      !tab ||
      tab.documentId !== review.request.documentId ||
      tab.documentRevision !== review.request.documentRevision
    ) {
      throw new Error(
        'Project inputs were saved to the draft or changed. Review the results and try again.',
      )
    }
    if (review.kind === 'accept') {
      if (
        !smartOwnerCurrent(
          review.tabId,
          review.request.documentId,
          review.request.documentRevision,
          review.request.layerId,
        )
      ) {
        throw new Error(
          'Unlock and show the exact Smart Patch before Add. Temporary results were kept.',
        )
      }
      replaceTab(
        await apiValue(() => projectApi().acceptSmartPatchVariants(review.tabId, review.request)),
      )
      saveNotices.value = { ...saveNotices.value, [review.tabId]: null }
    } else if (review.kind === 'accept-raster') {
      if (tab.layers.some((layer) => layer.id === review.request.layerId)) {
        throw new Error(
          'The original Smart Patch target is present again. Review its temporary results before Add.',
        )
      }
      replaceTab(
        await apiValue(() => projectApi().acceptSmartPatchRaster(review.tabId, review.request)),
      )
      saveNotices.value = { ...saveNotices.value, [review.tabId]: null }
    } else {
      const result = await apiValue(() =>
        projectApi().discardSmartPatchGenerationResults(review.tabId, review.request),
      )
      if (result.cleanupDeferred) {
        generationNotices.value = {
          ...generationNotices.value,
          [review.tabId]:
            'Smart Patch results were discarded. Temporary file cleanup will retry later.',
        }
      }
    }
  } catch (cause) {
    if (review.kind !== 'discard') {
      try {
        const opened = await apiValue(() => projectApi().open(review.tabId))
        if (opened.kind === 'opened') {
          replaceTab(opened.tab)
        }
      } catch {
        /* Preserve the authoritative operation error. */
      }
    }
    setTabError(
      review.tabId,
      `${review.kind !== 'discard' ? 'Smart Patch acceptance could not be confirmed. Check the layer stack and temporary results before retrying. ' : ''}${errorMessage(cause)}`,
    )
  } finally {
    pendingSmartReview.value = null
    acceptanceCommitting.value = false
    pendingProjectAction.value = null
    refreshOpenGeneration()
  }
}

async function exportSmartPatchCandidate(
  tabId: string,
  request: ProjectSmartPatchCandidateExportRequest,
) {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'export-candidate', tabId }
  clearExportFeedback(tabId)
  try {
    const result = await apiValue(() => projectApi().saveSmartPatchCandidateImage(tabId, request))
    if (result.kind === 'saved') {
      exportFeedbackByTab.value = {
        ...exportFeedbackByTab.value,
        [tabId]: {
          kind: 'success',
          message: `Saved ${result.fileName}. The candidate remains temporary.`,
        },
      }
    }
  } catch (cause) {
    exportFeedbackByTab.value = {
      ...exportFeedbackByTab.value,
      [tabId]: {
        kind: 'error',
        message: `Candidate image could not be saved. ${errorMessage(cause)}`,
      },
    }
  } finally {
    pendingProjectAction.value = null
  }
}

async function requestGeneration(tabId: string, iterations: number, decision?: PendingGeneration) {
  const request = (generationCommandRequests.get(tabId) ?? 0) + 1
  generationCommandRequests.set(tabId, request)
  pendingProjectAction.value = { kind: 'generate', tabId }
  generationCommitting.value = true
  generationConfirmationNotice.value = null
  generationNotices.value = { ...generationNotices.value, [tabId]: null }
  setTabError(tabId, null)
  let documentId: string | null = null
  const currentRequest = () => !rendererDisposed && generationCommandRequests.get(tabId) === request
  try {
    await flushProjectDraft(tabId)
    // Acknowledgement can replace the tab DTO; use its current document identity after flush.
    const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (!tab || windowClosePending.value || !currentRequest()) {
      return
    }
    documentId = tab.documentId
    if (decision && decision.documentId !== documentId) {
      throw new Error('The Project changed. Keep these results and review the reopened Project.')
    }
    const options: ProjectGenerateOptions = { documentId, iterations }
    if (decision) {
      options.confirmation = {
        candidateIds: [...decision.candidateIds],
        unfinishedJobIds: [...decision.unfinishedJobIds],
      }
    }
    const result = await apiValue(() => projectApi().generate(tabId, options))
    if (
      !currentRequest() ||
      !generationDocumentIsOpen(tabId, documentId) ||
      windowClosePending.value
    ) {
      return
    }
    if (result.documentId !== documentId) {
      throw new Error('The Project changed while generation was being prepared. Review it again.')
    }
    if (result.kind === 'confirmation-required') {
      pendingGeneration.value = {
        candidateIds: [...result.candidateIds],
        documentId,
        iterations,
        tabId,
        unfinishedJobIds: [...result.unfinishedJobIds],
      }
      generationConfirmationNotice.value = decision
        ? 'Temporary results or unfinished jobs changed. Review the counts and confirm again.'
        : null
    } else {
      pendingGeneration.value = null
      generationNotices.value = {
        ...generationNotices.value,
        [tabId]: result.truncated
          ? 'Max prompts limited the concrete prompts in this batch.'
          : null,
      }
    }
  } catch (cause) {
    if (
      currentRequest() &&
      !windowClosePending.value &&
      (!documentId || generationDocumentIsOpen(tabId, documentId))
    ) {
      if (decision && pendingGeneration.value) {
        generationConfirmationNotice.value = errorMessage(cause)
      } else {
        setTabError(tabId, errorMessage(cause))
      }
    }
  } finally {
    if (currentRequest()) {
      generationCommitting.value = false
      if (!pendingGeneration.value || windowClosePending.value) {
        pendingProjectAction.value = null
      }
      refreshOpenGeneration()
    }
  }
}

function keepGenerationResults() {
  if (generationCommitting.value) {
    return
  }
  pendingGeneration.value = null
  generationConfirmationNotice.value = null
  if (pendingProjectAction.value?.kind === 'generate') {
    pendingProjectAction.value = null
  }
}

async function confirmGenerationReplacement() {
  const decision = pendingGeneration.value
  if (!decision || generationCommitting.value || windowClosePending.value) {
    return
  }
  await requestGeneration(decision.tabId, decision.iterations, decision)
}

async function cancelCurrentGeneration(tabId: string) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  const state = generationStatesByTab.value[tabId]
  if (
    !tab ||
    !state?.runningJobId ||
    state.documentId !== tab.documentId ||
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    generationCanceling.value[tabId] ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const documentId = tab.documentId
  const jobId = state.runningJobId
  const request = (generationCancelRequests.get(tabId) ?? 0) + 1
  generationCancelRequests.set(tabId, request)
  generationCanceling.value = { ...generationCanceling.value, [tabId]: true }
  setTabError(tabId, null)
  const current = () =>
    generationCancelRequests.get(tabId) === request && generationDocumentIsOpen(tabId, documentId)
  try {
    const next = await apiValue(() =>
      projectApi().cancelCurrentGeneration(tabId, documentId, jobId),
    )
    if (current() && next.documentId === documentId) {
      // Supersede reads that began before the cancellation acknowledgement.
      generationStateRequests.set(tabId, (generationStateRequests.get(tabId) ?? 0) + 1)
      generationStatesByTab.value = { ...generationStatesByTab.value, [tabId]: next }
      generationStateErrors.value = { ...generationStateErrors.value, [tabId]: null }
      generationStateLoading.value = { ...generationStateLoading.value, [tabId]: false }
    }
  } catch (cause) {
    if (current()) {
      setTabError(tabId, errorMessage(cause))
    }
  } finally {
    if (current()) {
      generationCanceling.value = { ...generationCanceling.value, [tabId]: false }
      refreshOpenGeneration()
    }
  }
}

function forgetGenerationUi(tabId: string, forgetCount: boolean) {
  smartPatchResultRequests.set(tabId, (smartPatchResultRequests.get(tabId) ?? 0) + 1)
  const { [tabId]: _closedSmartResults, ...smartResults } = smartPatchResultsByTab.value
  const { [tabId]: _closedSmartError, ...smartErrors } = smartPatchResultsErrors.value
  const { [tabId]: _closedSmartLoading, ...smartLoading } = smartPatchResultsLoading.value
  smartPatchResultsByTab.value = smartResults
  smartPatchResultsErrors.value = smartErrors
  smartPatchResultsLoading.value = smartLoading
  if (pendingSmartReview.value?.tabId === tabId) {
    pendingSmartReview.value = null
    smartReviewError.value = null
  }
  generationStateRequests.set(tabId, (generationStateRequests.get(tabId) ?? 0) + 1)
  generationCommandRequests.set(tabId, (generationCommandRequests.get(tabId) ?? 0) + 1)
  generationCancelRequests.set(tabId, (generationCancelRequests.get(tabId) ?? 0) + 1)
  delete generationStatesByTab.value[tabId]
  delete generationStateErrors.value[tabId]
  delete generationStateLoading.value[tabId]
  delete generationNotices.value[tabId]
  delete generationCanceling.value[tabId]
  if (forgetCount) {
    delete imagesPerClickByTab.value[tabId]
  }
  if (
    pendingGeneration.value?.tabId === tabId ||
    (pendingProjectAction.value?.kind === 'generate' && pendingProjectAction.value.tabId === tabId)
  ) {
    pendingGeneration.value = null
    generationConfirmationNotice.value = null
    generationCommitting.value = false
    pendingProjectAction.value = null
  }
}

async function runGenerationModelAction(
  tabId: string,
  request: () => Promise<ApiResult<ProjectTab>>,
) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'model', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(request))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
    void refreshModelCatalog()
  } finally {
    pendingProjectAction.value = null
  }
}

function addGenerationLora(tabId: string, identity: ProjectLoraIdentity) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().addGenerationLora(tabId, identity, targetLayerId),
  )
}

function removeGenerationLora(tabId: string, identity: ProjectLoraIdentity) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().removeGenerationLora(tabId, identity, targetLayerId),
  )
}

function setGenerationModel(
  tabId: string,
  selection: { resourceId: string; versionId: string } | null,
) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().setGenerationModel(tabId, selection, targetLayerId),
  )
}

function relinkGenerationLora(tabId: string, identity: ProjectLoraIdentity) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().relinkGenerationLora(tabId, identity, targetLayerId),
  )
}

function relinkGenerationModel(tabId: string) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().relinkGenerationModel(tabId, targetLayerId),
  )
}

function setGenerationVae(
  tabId: string,
  selection: { resourceId: string; versionId: string } | null,
) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().setGenerationVae(tabId, selection, targetLayerId),
  )
}

function relinkGenerationVae(tabId: string) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().relinkGenerationVae(tabId, targetLayerId),
  )
}

function relinkGenerationEmbedding(tabId: string, identity: ProjectEmbeddingIdentity) {
  const targetLayerId = patchTargetId(tabId)
  return runGenerationModelAction(tabId, () =>
    projectApi().relinkGenerationEmbedding(tabId, identity, targetLayerId),
  )
}

function setDraftValidity(tabId: string, valid: boolean) {
  draftValidity.value = { ...draftValidity.value, [tabId]: valid }
}

function patchTargetId(tabId: string): string | undefined {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  const selected = tab
    ? resolveSelectedProjectEntity(tab, selectedProjectLayerIds.value[tabId] ?? null)
    : null
  return selected?.kind === 'compositing-layer' && selected.layer.kind === 'smart-patch'
    ? selected.layer.id
    : undefined
}

function editorTab(tab: ProjectTab): ProjectTab {
  const layerId = patchTargetId(tab.id)
  const layer = layerId && tab.layers.find((candidate) => candidate.id === layerId)
  return layer && layer.kind === 'smart-patch'
    ? { ...tab, generationDraft: toRaw(layer.generationDraft) }
    : { ...tab, generationDraft: toRaw(tab.generationDraft) }
}

const activeSelectedLayerId = computed({
  get: () => (activeTab.value ? (selectedProjectLayerIds.value[activeTab.value.id] ?? null) : null),
  set: (layerId: string | null) => {
    if (activeTab.value) {
      void selectProjectLayer(activeTab.value.id, layerId)
    }
  },
})
const activeDraftOwnerKey = computed(() =>
  activeTab.value ? draftOwnerKey(activeTab.value.id, patchTargetId(activeTab.value.id)) : '',
)
const activeGenerationDraft = computed(() =>
  activeTab.value
    ? (generationDraftOverlays.value[activeDraftOwnerKey.value] ??
      editorTab(activeTab.value).generationDraft)
    : null,
)

type RegionalGuidanceAction =
  | { change: ProjectRegionalGuidanceChange; kind: 'update'; owner: ProjectRegionalGuidanceOwner }
  | { kind: 'add' }
  | { kind: 'delete' | 'duplicate'; owner: ProjectRegionalGuidanceOwner }

async function selectProjectLayer(tabId: string, layerId: string | null) {
  if (
    selectedProjectLayerIds.value[tabId] === layerId ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (!tab || (layerId !== null && !resolveSelectedProjectEntity(tab, layerId))) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  try {
    await flushProjectDraft(tabId)
    const current = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (!current || (layerId !== null && !resolveSelectedProjectEntity(current, layerId))) {
      return
    }
    selectedProjectLayerIds.value = { ...selectedProjectLayerIds.value, [tabId]: layerId }
    rotatePromptHistoryGroup(tabId)
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function runRegionalGuidanceAction(tabId: string, action: RegionalGuidanceAction) {
  if (
    pendingProjectAction.value ||
    regionalPromptSync.hasPending(tabId) ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    activeTab.value?.id !== tabId
  ) {
    return
  }
  const captured = structuredClone(toRaw(action))
  const initial = projectTabs.value.find((tab) => tab.id === tabId)
  if (!initial) {
    return
  }
  const documentId = initial.documentId
  pendingProjectAction.value = { kind: 'layer', tabId }
  try {
    await flushProjectDraft(tabId)
    const current = projectTabs.value.find((tab) => tab.id === tabId)
    if (!current || current.documentId !== documentId || reloadRequiredIds.value.has(tabId)) {
      return
    }
    if (
      'owner' in captured &&
      (captured.owner.documentId !== current.documentId ||
        captured.owner.documentRevision !== current.documentRevision ||
        !(current.regionalGuidance ?? []).some((region) => region.id === captured.owner.regionId))
    ) {
      throw new Error(
        'The Project changed. Review the Regional Guidance layer before trying again.',
      )
    }
    const previousIds = new Set((current.regionalGuidance ?? []).map((region) => region.id))
    const result = await apiValue(() => {
      switch (captured.kind) {
        case 'add': {
          return projectApi().addRegionalGuidance(tabId, {
            documentId: current.documentId,
            documentRevision: current.documentRevision,
          })
        }
        case 'delete': {
          return projectApi().deleteRegionalGuidance(tabId, captured.owner)
        }
        case 'duplicate': {
          return projectApi().duplicateRegionalGuidance(tabId, captured.owner)
        }
        case 'update': {
          return projectApi().updateRegionalGuidance(tabId, captured.owner, captured.change)
        }
      }
    })
    // A late mutation reply may update only the still-open document which issued it.
    if (!projectTabs.value.some((tab) => tab.id === tabId && tab.documentId === documentId)) {
      return
    }
    replaceTab(result)
    if (captured.kind === 'add' || captured.kind === 'duplicate') {
      const added = (result.regionalGuidance ?? []).find((region) => !previousIds.has(region.id))
      if (added) {
        selectedProjectLayerIds.value = { ...selectedProjectLayerIds.value, [tabId]: added.id }
      }
    }
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
    rotatePromptHistoryGroup(tabId)
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}
function addRegionalGuidance(tabId: string) {
  return runRegionalGuidanceAction(tabId, { kind: 'add' })
}
function updateRegionalGuidance(
  tabId: string,
  owner: ProjectRegionalGuidanceOwner,
  change: ProjectRegionalGuidanceChange,
) {
  return runRegionalGuidanceAction(tabId, {
    change: { ...change },
    kind: 'update',
    owner: { ...owner },
  })
}
function duplicateRegionalGuidance(tabId: string, owner: ProjectRegionalGuidanceOwner) {
  return runRegionalGuidanceAction(tabId, { kind: 'duplicate', owner: { ...owner } })
}
function deleteRegionalGuidance(tabId: string, owner: ProjectRegionalGuidanceOwner) {
  return runRegionalGuidanceAction(tabId, { kind: 'delete', owner: { ...owner } })
}

async function runRegionalReferenceImageAction(
  tabId: string,
  owner: ProjectRegionalGuidanceOwner,
  change?: ProjectRegionalGuidanceReferenceImageChange,
) {
  const initial = projectTabs.value.find((tab) => tab.id === tabId)
  if (
    !initial ||
    rendererDisposed ||
    activeTab.value?.id !== tabId ||
    pendingProjectAction.value ||
    projectHasPendingDraft(tabId) ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const capturedOwner = structuredClone(toRaw(owner))
  const capturedChange = change === undefined ? undefined : structuredClone(toRaw(change))
  const capturedView = projectView.value
  const matches = (tab: ProjectTab | undefined): boolean => {
    const region = tab?.regionalGuidance?.find((item) => item.id === capturedOwner.regionId)
    return (
      tab?.documentId === capturedOwner.documentId &&
      tab.documentRevision === capturedOwner.documentRevision &&
      region !== undefined &&
      !region.locked &&
      (capturedChange !== undefined || tab.generationDraft.model?.baseModelFamily === 'illustrious')
    )
  }
  if (!matches(initial)) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  const pendingIdentity = pendingProjectAction.value
  const contextCurrent = (): boolean =>
    !rendererDisposed &&
    !windowClosePending.value &&
    activeTab.value?.id === tabId &&
    projectView.value === capturedView &&
    !reloadRequiredIds.value.has(tabId)
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    if (!contextCurrent() || !matches(projectTabs.value.find((tab) => tab.id === tabId))) {
      throw new Error(
        'The Project changed. Review the region before importing or editing a reference.',
      )
    }
    const result = await apiValue(() =>
      capturedChange === undefined
        ? projectApi().importRegionalGuidanceReferenceImage(tabId, capturedOwner)
        : projectApi().updateRegionalGuidanceReferenceImage(tabId, capturedOwner, capturedChange),
    )
    if (result === null || !contextCurrent()) {
      return
    }
    const latest = projectTabs.value.find((tab) => tab.id === tabId)
    if (latest?.documentId !== capturedOwner.documentId) {
      return
    }
    if (
      latest.documentRevision !== capturedOwner.documentRevision &&
      latest.documentRevision !== result.documentRevision
    ) {
      throw new Error('The Project changed after the reference edit. Review its current state.')
    }
    replaceTab(result)
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
    rotatePromptHistoryGroup(tabId)
  } catch (cause) {
    if (contextCurrent()) {
      setTabError(tabId, errorMessage(cause))
    }
  } finally {
    if (pendingProjectAction.value === pendingIdentity) {
      pendingProjectAction.value = null
      await nextTick()
      if (capturedChange === undefined && contextCurrent()) {
        capturedView?.focusRegionalReferenceImport(capturedOwner)
      }
    }
  }
}

function importRegionalReferenceImage(tabId: string, owner: ProjectRegionalGuidanceOwner) {
  return runRegionalReferenceImageAction(tabId, owner)
}

function updateRegionalReferenceImage(
  tabId: string,
  owner: ProjectRegionalGuidanceOwner,
  change: ProjectRegionalGuidanceReferenceImageChange,
) {
  return runRegionalReferenceImageAction(tabId, owner, change)
}

function updateRegionalGuidancePrompt(
  tabId: string,
  owner: ProjectRegionalGuidanceOwner,
  change: ProjectRegionalGuidancePromptChange,
) {
  if (
    rendererDisposed ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    activeTab.value?.id !== tabId ||
    generationDraftPending(tabId)
  ) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (tab) {
    regionalPromptSync.change(
      structuredClone(toRaw(tab)),
      structuredClone(toRaw(owner)),
      structuredClone(toRaw(change)),
    )
  }
}

function sealRegionalGuidancePromptHistory(
  tabId: string,
  owner: ProjectRegionalGuidanceOwner,
  groupId: string,
) {
  if (rendererDisposed || windowClosePending.value) {
    return
  }
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (
    tab?.documentId === owner.documentId &&
    tab.regionalGuidance?.some((r) => r.id === owner.regionId)
  ) {
    regionalPromptSync.seal(structuredClone(toRaw(tab)), structuredClone(toRaw(owner)), groupId)
  }
}

async function retryRegionalPrompts(tabId: string) {
  try {
    await regionalPromptSync.flush(tabId)
  } catch (cause) {
    regionalPromptErrors.value = { ...regionalPromptErrors.value, [tabId]: errorMessage(cause) }
  }
}

function discardRegionalPrompts(tabId: string) {
  try {
    regionalPromptSync.discard(tabId)
  } catch (cause) {
    regionalPromptErrors.value = { ...regionalPromptErrors.value, [tabId]: errorMessage(cause) }
  }
}

async function addSmartPatchLayer(tabId: string) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  try {
    await flushProjectDraft(tabId)
    const previousIds = new Set(
      projectTabs.value.find((tab) => tab.id === tabId)?.layers.map((layer) => layer.id),
    )
    const result = await apiValue(() => projectApi().addSmartPatchLayer(tabId))
    replaceTab(result)
    const added = result.layers.find(
      (layer) => layer.kind === 'smart-patch' && !previousIds.has(layer.id),
    )
    if (added) {
      selectedProjectLayerIds.value = { ...selectedProjectLayerIds.value, [tabId]: added.id }
    }
    rotatePromptHistoryGroup(tabId)
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function editRegionalGuidanceMask(
  tabId: string,
  regionId: string,
  input: ProjectRegionalGuidanceMaskEditRequest,
) {
  const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
  if (
    !tab ||
    activeTab.value?.id !== tabId ||
    selectedProjectLayerIds.value[tabId] !== regionId ||
    pendingProjectAction.value ||
    projectHasPendingDraft(tabId) ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  const request = structuredClone(toRaw(input))
  const matches = (candidate: ProjectTab | undefined): boolean => {
    const region = candidate?.regionalGuidance?.find((value) => value.id === regionId)
    return (
      candidate?.documentId === request.documentId &&
      candidate.documentRevision === request.documentRevision &&
      region?.mask.id === request.maskId &&
      region.mask.revision === request.maskRevision &&
      !region.locked
    )
  }
  if (!matches(tab)) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    const current = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (
      rendererDisposed ||
      windowClosePending.value ||
      activeTab.value?.id !== tabId ||
      selectedProjectLayerIds.value[tabId] !== regionId ||
      reloadRequiredIds.value.has(tabId) ||
      !matches(current)
    ) {
      throw new Error('The Project changed. Start a new Regional Guidance mask gesture.')
    }
    const result = await apiValue(() =>
      projectApi().editRegionalGuidanceMask(tabId, regionId, request),
    )
    const latest = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (!rendererDisposed && latest?.documentId === request.documentId) {
      if (
        latest.documentRevision !== request.documentRevision &&
        latest.documentRevision !== result.documentRevision
      ) {
        throw new Error('The Project changed after the mask edit. Review its current state.')
      }
      replaceTab(result)
      saveNotices.value = { ...saveNotices.value, [tabId]: null }
    }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function editActiveSmartPatchMask(
  layerId: string,
  request: ProjectSmartPatchMaskEditRequest,
) {
  const tab = activeTab.value
  if (
    !tab ||
    patchTargetId(tab.id) !== layerId ||
    tab.documentId !== request.documentId ||
    tab.documentRevision !== request.documentRevision ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tab.id)
  ) {
    return
  }
  const tabId = tab.id
  pendingProjectAction.value = { kind: 'layer', tabId }
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(() => projectApi().editSmartPatchMask(tabId, layerId, request)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function updateActiveSmartPatchLayer(layerId: string, change: ProjectSmartPatchLayerChange) {
  if (activeTab.value) {
    void updateSmartPatchLayer(activeTab.value.id, layerId, change)
  }
}

async function updateActiveSmartPatchVariant(
  layerId: string,
  change: ProjectSmartPatchVariantChange,
) {
  const tab = activeTab.value
  if (
    !tab ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tab.id)
  ) {
    return
  }
  const owner = captureSmartPatchVariantOwner(tab, layerId, change)
  if (!owner) {
    setTabError(tab.id, 'The Project changed. Review the variants and try again.')
    return
  }
  const tabId = tab.id
  pendingProjectAction.value = { kind: 'layer', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    const current = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (activeTab.value?.id !== tabId || !smartPatchVariantOwnerAfterFlush(owner, current)) {
      throw new Error(
        'Project inputs were saved to the draft or changed. Review the variants and try again.',
      )
    }
    if (!current) {
      return
    }
    const request = {
      ...change,
      documentId: current.documentId,
      documentRevision: current.documentRevision,
    }
    replaceTab(await apiValue(() => projectApi().updateSmartPatchVariant(tabId, layerId, request)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function updateSmartPatchLayer(
  tabId: string,
  layerId: string,
  change: ProjectSmartPatchLayerChange,
) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(() => projectApi().updateSmartPatchLayer(tabId, layerId, change)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function replaceTab(tab: ProjectTab) {
  regionalPromptSync.observe(tab)
  const selected = selectedProjectLayerIds.value[tab.id]
  if (selected && !resolveSelectedProjectEntity(tab, selected)) {
    selectedProjectLayerIds.value = { ...selectedProjectLayerIds.value, [tab.id]: null }
  }
  const index = projectTabs.value.findIndex((candidate) => candidate.id === tab.id)
  if (index >= 0) {
    projectTabs.value.splice(index, 1, tab)
  } else {
    projectTabs.value.push(tab)
  }
}

function projectTabWorkspace(tab: ProjectTab): ProjectWorkspaceSummary | null {
  const workspace = workspaces.value.find(({ id }) => id === tab.workspaceId)
  return workspace && workspaceMarkerColors.has(workspace.color) ? workspace : null
}

function focusTab(tab: ProjectTab, preserveResultOpen = false) {
  if (!preserveResultOpen) {
    cancelAcceptedHistoryNavigation()
    queueResultNavigator.cancelProjectOpen()
  }
  replaceTab(tab)
  activeDocument.value = tab.id
  tabErrors.value = { ...tabErrors.value, [tab.id]: null }
}

function removeTab(tabId: string) {
  if (
    pendingAcceptedHistory?.reference.projectKey === tabId ||
    acceptedHistoryFocus.value?.projectKey === tabId
  ) {
    cancelAcceptedHistoryNavigation()
  }
  if (queueResultNavigator.getPendingProjectOpen()?.projectKey === tabId) {
    queueResultNavigator.cancelProjectOpen()
  }
  const { [tabId]: _closedFocus, ...remainingFocus } = generationResultFocusByTab.value
  generationResultFocusByTab.value = remainingFocus
  forgetGenerationUi(tabId, true)
  stopExportFeedbackTimer(tabId)
  draftSync.forget(tabId)
  regionalPromptSync.forget(tabId)
  const { [tabId]: _closedRegionalError, ...remainingRegionalErrors } = regionalPromptErrors.value
  regionalPromptErrors.value = remainingRegionalErrors
  const { [tabId]: _closedPromptEpoch, ...remainingPromptEpochs } = promptHistoryEpochs.value
  promptHistoryEpochs.value = remainingPromptEpochs
  generationResultsRequests.set(tabId, (generationResultsRequests.get(tabId) ?? 0) + 1)
  const { [tabId]: _closedResults, ...remainingResults } = generationResultsByTab.value
  const { [tabId]: _closedResultsError, ...remainingResultsErrors } = generationResultsErrors.value
  const { [tabId]: _closedResultsLoading, ...remainingResultsLoading } =
    generationResultsLoading.value
  generationResultsByTab.value = remainingResults
  generationResultsErrors.value = remainingResultsErrors
  generationResultsLoading.value = remainingResultsLoading
  const { [tabId]: _closedValidity, ...remainingValidity } = draftValidity.value
  draftValidity.value = remainingValidity
  projectTabs.value = projectTabs.value.filter((tab) => tab.id !== tabId)
  if (activeDocument.value === tabId) {
    activeDocument.value = homeOpen.value ? 'home' : (projectTabs.value.at(-1)?.id ?? null)
  }
  const nextReloadRequired = new Set(reloadRequiredIds.value)
  nextReloadRequired.delete(tabId)
  reloadRequiredIds.value = nextReloadRequired
  const { [tabId]: _closedError, ...remainingErrors } = tabErrors.value
  const { [tabId]: _closedExportFeedback, ...remainingExportFeedback } = exportFeedbackByTab.value
  const { [tabId]: _closedNotice, ...remainingNotices } = saveNotices.value
  tabErrors.value = remainingErrors
  exportFeedbackByTab.value = remainingExportFeedback
  saveNotices.value = remainingNotices
}

function reconcileProjectTabs(nextTabs: ProjectTab[]) {
  const nextTabsById = new Map(nextTabs.map((tab) => [tab.id, tab]))
  const openIds = new Set(nextTabsById.keys())
  // Main owns tab lifetimes and snapshots; Renderer owns their presentation order.
  const orderedTabs: ProjectTab[] = []
  for (const tab of projectTabs.value) {
    const next = nextTabsById.get(tab.id)
    if (next) {
      orderedTabs.push(next)
      nextTabsById.delete(tab.id)
    }
    if (!next || next.documentId !== tab.documentId) {
      if (queueResultNavigator.getPendingProjectOpen()?.projectKey === tab.id) {
        queueResultNavigator.cancelProjectOpen()
      }
      forgetGenerationUi(tab.id, !next)
      stopExportFeedbackTimer(tab.id)
      draftSync.forget(tab.id)
      regionalPromptSync.forget(tab.id)
      generationResultsRequests.set(tab.id, (generationResultsRequests.get(tab.id) ?? 0) + 1)
      delete generationResultsByTab.value[tab.id]
      delete generationResultsErrors.value[tab.id]
      delete generationResultsLoading.value[tab.id]
    }
  }
  for (const tab of nextTabs) {
    regionalPromptSync.observe(tab)
  }
  orderedTabs.push(...nextTabsById.values())
  projectTabs.value = orderedTabs
  if (
    activeDocument.value !== null &&
    activeDocument.value !== 'home' &&
    !openIds.has(activeDocument.value)
  ) {
    activeDocument.value = homeOpen.value ? 'home' : (orderedTabs.at(-1)?.id ?? null)
  }
  if (closingTabId.value && !openIds.has(closingTabId.value)) {
    closingTabId.value = null
    closeError.value = null
  }
  reloadRequiredIds.value = new Set([...reloadRequiredIds.value].filter((id) => openIds.has(id)))
  tabErrors.value = Object.fromEntries(
    Object.entries(tabErrors.value).filter(([id]) => openIds.has(id)),
  )
  exportFeedbackByTab.value = Object.fromEntries(
    Object.entries(exportFeedbackByTab.value).filter(([id]) => openIds.has(id)),
  )
  saveNotices.value = Object.fromEntries(
    Object.entries(saveNotices.value).filter(([id]) => openIds.has(id)),
  )
  draftValidity.value = Object.fromEntries(
    Object.entries(draftValidity.value).filter(([id]) => openIds.has(id)),
  )
  promptHistoryEpochs.value = Object.fromEntries(
    Object.entries(promptHistoryEpochs.value).filter(([id]) => openIds.has(id)),
  )
  generationResultsByTab.value = Object.fromEntries(
    Object.entries(generationResultsByTab.value).filter(([id]) => openIds.has(id)),
  )
  generationResultFocusByTab.value = Object.fromEntries(
    Object.entries(generationResultFocusByTab.value).filter(([id, request]) =>
      nextTabs.some((tab) => tab.id === id && tab.documentId === request.openDocumentId),
    ),
  )
  generationResultsErrors.value = Object.fromEntries(
    Object.entries(generationResultsErrors.value).filter(([id]) => openIds.has(id)),
  )
  generationResultsLoading.value = Object.fromEntries(
    Object.entries(generationResultsLoading.value).filter(([id]) => openIds.has(id)),
  )
}

function openHome() {
  if (!homeOpen.value) {
    homePresentationEpoch += 1
  }
  homeOpen.value = true
  void activateDocument('home')
}

function closeHome() {
  homePresentationEpoch += 1
  cancelAcceptedHistoryNavigation()
  homeOpen.value = false
  if (activeDocument.value === 'home') {
    activeDocument.value = projectTabs.value.at(-1)?.id ?? null
  }
}

async function settleProjectDraftBeforeSwitch(tabId: string): Promise<boolean> {
  try {
    await flushProjectDraft(tabId)
    return true
  } catch (cause) {
    setTabError(
      tabId,
      `Could not finish the Project draft before switching tabs. ${errorMessage(cause)}`,
    )
    return false
  }
}

async function activateDocument(documentId: string): Promise<boolean> {
  const switchingDuringHistoryOpen =
    acceptedHistoryOpening.value && pendingProjectAction.value?.kind === 'open'
  cancelAcceptedHistoryNavigation()
  queueResultNavigator.cancelProjectOpen()
  if (activeDocument.value === documentId) {
    return true
  }
  if (
    (pendingProjectAction.value !== null && !switchingDuringHistoryOpen) ||
    windowClosePending.value
  ) {
    return false
  }
  if (switchingDuringHistoryOpen) {
    // History navigation required settled drafts before Main Open began.
    activeDocument.value = documentId
    if (documentId === 'home' && initialHomeWorkspaceId === null) {
      void refreshProjects()
    }
    return true
  }
  const previous = activeTab.value
  if (previous) {
    pendingProjectAction.value = { kind: 'history', tabId: previous.id }
    try {
      if (!(await settleProjectDraftBeforeSwitch(previous.id))) {
        return false
      }
    } finally {
      pendingProjectAction.value = null
    }
  }
  activeDocument.value = documentId
  if (documentId === 'home' && initialHomeWorkspaceId === null) {
    void refreshProjects()
  }
  return true
}

async function onTabKeydown(event: KeyboardEvent, documentId: string) {
  if (event.target !== event.currentTarget) {
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    activateDocument(documentId)
    return
  }
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
    return
  }
  event.preventDefault()
  const ids = [...(homeOpen.value ? ['home'] : []), ...projectTabs.value.map((tab) => tab.id)]
  const index = ids.indexOf(documentId)
  const direction = event.key === 'ArrowRight' ? 1 : -1
  const nextIndex = (index + direction + ids.length) % ids.length
  const nextId = ids[nextIndex]
  if (nextId) {
    const tabList = (event.currentTarget as HTMLElement).parentElement
    if (await activateDocument(nextId)) {
      tabList?.querySelectorAll<HTMLElement>('[role="tab"]')[nextIndex]?.focus()
    }
  }
}

async function refreshProjects() {
  const request = ++projectListRequest
  const workspaceId = selectedWorkspaceId.value
  const trashView = selectedTrashView.value
  let acceptInitial =
    request === 1 && !trashView && workspaceId === null && homeProjectSummaries.value.length === 0
  hasCompleteHomeCatalog = false
  initialHomeWorkspaceId = null
  projectsLoading.value = true
  homeError.value = null
  const current = () =>
    !rendererDisposed &&
    request === projectListRequest &&
    (selectedWorkspaceId.value === workspaceId || initialHomeWorkspaceId !== null) &&
    selectedTrashView.value === trashView
  const publishInitial = (catalog: ProjectHomeCatalog) => {
    // The combined request and sidebar read acquire their epochs in the same turn.
    queueMicrotask(() => {
      if (
        !acceptInitial ||
        !current() ||
        workspaceRequest !== workspacesRequest ||
        !homeOpen.value ||
        activeDocument.value !== 'home' ||
        windowClosePending.value
      ) {
        return
      }
      acceptInitial = false
      initialHomeWorkspaceId = catalog.workspaces[0].id
      workspaces.value = catalog.workspaces
      homeProjectSummaries.value = catalog.projects
    })
  }
  // Active Home reads share discovery in Main. On failure the existing independent
  // requests recover whichever lists are still available to the current view.
  const combined = trashView
    ? undefined
    : apiValue(() =>
        projectApi().listHomeCatalog(undefined, acceptInitial ? publishInitial : undefined),
      ).catch(() => null)
  const catalogRefresh = refreshWorkspaces(combined)
  const workspaceRequest = workspacesRequest
  const trashRefresh = refreshTrash()
  try {
    if (trashView) {
      await trashRefresh
    } else {
      const catalog = await combined
      acceptInitial = false
      if (!current()) {
        return
      }
      const list =
        catalog?.projects ?? (await apiValue(() => projectApi().list(workspaceId ?? undefined)))
      if (current()) {
        homeProjectSummaries.value = list
        hasCompleteHomeCatalog =
          catalog !== null && catalog !== undefined && workspacesRequest === workspaceRequest
      }
    }
  } catch (cause) {
    if (current()) {
      homeError.value = errorMessage(cause)
    }
  } finally {
    if (current()) {
      initialHomeWorkspaceId = null
      projectsLoading.value = false
    }
    await Promise.all([catalogRefresh, trashRefresh])
  }
}

function refreshHome() {
  void refreshModelCatalog()
  return refreshProjects()
}

async function refreshTrash() {
  const request = ++trashRequest
  trashLoading.value = true
  trashError.value = null
  try {
    const list = await apiValue(() => projectApi().listTrash())
    if (!rendererDisposed && request === trashRequest) {
      trashProjects.value = list
    }
  } catch (cause) {
    if (!rendererDisposed && request === trashRequest) {
      trashError.value = errorMessage(cause)
    }
  } finally {
    if (!rendererDisposed && request === trashRequest) {
      trashLoading.value = false
    }
  }
}

async function refreshWorkspaces(combined?: Promise<ProjectHomeCatalog | null>) {
  const request = ++workspacesRequest
  if (!combined) {
    hasCompleteHomeCatalog = false
  }
  workspacesLoading.value = true
  workspacesError.value = null
  try {
    const snapshot = combined ? await combined : null
    if (rendererDisposed || request !== workspacesRequest) {
      return
    }
    const catalog = snapshot?.workspaces ?? (await apiValue(() => projectApi().listWorkspaces()))
    if (!rendererDisposed && request === workspacesRequest) {
      workspaces.value = catalog
    }
  } catch (cause) {
    if (!rendererDisposed && request === workspacesRequest) {
      workspacesError.value = errorMessage(cause)
    }
  } finally {
    if (!rendererDisposed && request === workspacesRequest) {
      workspacesLoading.value = false
    }
  }
}

async function selectWorkspace(id: string | null, forceRefresh = false) {
  if (id === selectedWorkspaceId.value && !selectedTrashView.value && !forceRefresh) {
    return
  }
  selectedTrashView.value = false
  selectedWorkspaceId.value = id
  const withinInitialCatalog =
    initialHomeWorkspaceId !== null && (id === null || id === initialHomeWorkspaceId)
  if ((hasCompleteHomeCatalog || withinInitialCatalog) && !forceRefresh) {
    homeError.value = null
    return
  }
  homeProjectSummaries.value = []
  await refreshProjects()
}

async function selectTrash() {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  selectedTrashView.value = true
  selectedWorkspaceId.value = null
  await refreshProjects()
}

function beginRenameProject(project: ProjectSummary) {
  if (
    showRemoveMissingProject.value ||
    showRenameProject.value ||
    showMoveProject.value ||
    showProjectTrashAction.value ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    project.pendingMove ||
    (!project.pendingRename &&
      !projectTabs.value.some(({ id }) => id === project.id) &&
      (project.health !== 'ready' || project.recoveryStatus !== 'none'))
  ) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  renamingProject.value = { ...project }
  frozenProjectRenameName.value = project.pendingRename?.name ?? null
  projectRenameName.value = project.pendingRename?.name ?? project.title
  projectRenameError.value = null
  renamePendingMessage.value = project.pendingRename?.message ?? null
  showRenameProject.value = true
}

async function switchRenamingProject() {
  const project = renamingProject.value
  if (!project || pendingProjectAction.value || windowClosePending.value) {
    return
  }
  showRenameProject.value = false
  await openProject(project.id)
}

async function confirmRenameProject() {
  const project = renamingProject.value
  if (
    !showRenameProject.value ||
    !project ||
    renameProjectBlocked.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const name = frozenProjectRenameName.value ?? projectRenameName.value.trim()
  const validationError = validateProjectRenameName(name)
  if (validationError) {
    projectRenameError.value = validationError
    return
  }
  // Retry the same Project/name even if the first reply is lost in transport.
  frozenProjectRenameName.value = name
  projectRenameName.value = name
  const projectId = project.id
  pendingProjectAction.value = { kind: 'rename-project', projectId }
  projectRenameError.value = null
  try {
    const result = await apiValue(() => projectApi().renameProject(projectId, name))
    if (result.kind === 'pending') {
      renamePendingMessage.value = result.message
    } else {
      showRenameProject.value = false
      if (projectTabs.value.some(({ id }) => id === projectId)) {
        rotatePromptHistoryGroup(projectId)
      }
    }
    await refreshProjects()
  } catch (cause) {
    projectRenameError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function beginMoveProject(project: ProjectSummary) {
  if (
    showRemoveMissingProject.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    showProjectTrashAction.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  movingProject.value = { ...project }
  const pending = project.pendingMove
  const pendingDestination = pending
    ? workspaces.value.find(({ id }) => id === pending.workspaceId)
    : null
  frozenMoveWorkspace.value = pending
    ? {
        displayName: pendingDestination?.displayName ?? 'Unavailable workspace',
        id: pending.workspaceId,
      }
    : null
  moveWorkspaceId.value =
    pending?.workspaceId ??
    workspaces.value.find(
      (workspace) =>
        workspace.id !== project.workspaceId &&
        workspace.availability === 'available' &&
        workspace.writable,
    )?.id ??
    null
  moveProjectError.value =
    pending && !pendingDestination
      ? 'The destination workspace is unavailable. Restore its registration before retrying this move.'
      : null
  movePendingMessage.value = pending?.message ?? null
  showMoveProject.value = true
  void refreshWorkspaces()
}

async function switchMovingProject() {
  const project = movingProject.value
  if (!project || pendingProjectAction.value || windowClosePending.value) {
    return
  }
  showMoveProject.value = false
  await openProject(project.id)
}

async function confirmMoveProject() {
  const project = movingProject.value
  if (
    !showMoveProject.value ||
    !project ||
    moveProjectBlocked.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const destination =
    frozenMoveWorkspace.value ??
    workspaces.value.find(
      (workspace) =>
        workspace.id === moveWorkspaceId.value &&
        workspace.id !== project.workspaceId &&
        workspace.availability === 'available' &&
        workspace.writable,
    )
  if (!destination) {
    moveProjectError.value = 'Choose an available writable destination workspace.'
    return
  }
  // The ID and destination remain the same across retries, including a transport error.
  frozenMoveWorkspace.value = { displayName: destination.displayName, id: destination.id }
  const projectId = project.id
  const destinationId = destination.id
  pendingProjectAction.value = { kind: 'move-project', projectId }
  moveProjectError.value = null
  try {
    const result = await apiValue(() => projectApi().moveProject(projectId, destinationId))
    if (result.kind === 'pending') {
      movePendingMessage.value = result.message
    } else {
      showMoveProject.value = false
    }
    await refreshProjects()
  } catch (cause) {
    moveProjectError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function beginTrashProject(project: ProjectSummary) {
  if (
    showRemoveMissingProject.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  trashActionProject.value = { ...project }
  trashDialogKind.value = 'trash'
  trashActionError.value = null
  trashPendingMessage.value = null
  trashedProjectReturnFocus = null
  showProjectTrashAction.value = true
}

function canManageMissingProject(project: ProjectSummary) {
  return (
    !selectedTrashView.value &&
    project.health === 'missing' &&
    !project.pendingMove &&
    !project.pendingRename &&
    !projectTabs.value.some(({ id }) => id === project.id) &&
    workspaces.value.some(
      (workspace) => workspace.id === project.workspaceId && workspace.availability === 'available',
    )
  )
}

function captureHomeChooserReturnFocus(): () => void {
  const homeIntent = captureHomePresentationIntent()
  const scope = browseWorkspaceId.value
  const focused = document.activeElement
  const trigger = focused instanceof HTMLElement && focused.closest('.home-view') ? focused : null
  return () => {
    if (!homeIntent || !trigger) {
      return
    }
    // Home disables the invoking action while the system chooser is open.
    void nextTick(() => {
      if (
        homeOpenIntentCurrent(homeIntent) &&
        browseWorkspaceId.value === scope &&
        !pendingProjectAction.value &&
        document.activeElement === document.body &&
        trigger.isConnected &&
        !trigger.matches(':disabled, [aria-disabled="true"]')
      ) {
        trigger.focus({ preventScroll: true })
      }
    })
  }
}

async function locateProject(project: ProjectSummary) {
  const current = projects.value.find(({ id }) => id === project.id)
  if (
    !current ||
    !canManageMissingProject(current) ||
    showRemoveMissingProject.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const returnFocus = captureHomeChooserReturnFocus()
  let located = false
  queueResultNavigator.cancelProjectOpen()
  const projectId = current.id
  pendingProjectAction.value = { kind: 'locate-project', projectId }
  homeError.value = null
  try {
    located = await apiValue(() => projectApi().locateProject(projectId))
    if (located) {
      await refreshProjects()
    }
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
    if (!located) {
      returnFocus()
    }
  }
}

function beginRemoveMissingProject(project: ProjectSummary) {
  const current = projects.value.find(({ id }) => id === project.id)
  if (
    !current ||
    !canManageMissingProject(current) ||
    showRemoveMissingProject.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  removingMissingProject.value = { ...current }
  removeMissingProjectError.value = null
  missingProjectReturnFocus = null
  showRemoveMissingProject.value = true
}

function cancelMissingProjectRemoval() {
  if (!pendingProjectAction.value && !windowClosePending.value) {
    showRemoveMissingProject.value = false
    removeMissingProjectError.value = null
  }
}

async function removeMissingProject() {
  const project = removingMissingProject.value
  if (
    !showRemoveMissingProject.value ||
    !project ||
    !removeMissingProjectEligible.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const projectId = project.id
  const workspaceId = selectedWorkspaceId.value
  const focus = document.activeElement?.closest('.remove-missing-project-dialog')
    ? captureHomePresentationIntent()
    : null
  pendingProjectAction.value = { kind: 'remove-missing-project', projectId }
  removeMissingProjectError.value = null
  try {
    await apiValue(() => projectApi().removeMissingProject(projectId, true))
    if (focus) {
      missingProjectReturnFocus = { home: focus, projectId, workspaceId }
    }
    homeProjectSummaries.value = homeProjectSummaries.value.filter(({ id }) => id !== projectId)
    showRemoveMissingProject.value = false
    await refreshProjects()
  } catch (cause) {
    removeMissingProjectError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function removeMissingProjectAfterLeave() {
  const focus = missingProjectReturnFocus
  missingProjectReturnFocus = null
  if (!showRemoveMissingProject.value) {
    focusAfterHomeProjectRemoval(focus)
  }
}

function focusAfterHomeProjectRemoval(focus: HomeProjectRemovalFocus | null) {
  if (
    focus &&
    homeOpenIntentCurrent(focus.home) &&
    !selectedTrashView.value &&
    selectedWorkspaceId.value === focus.workspaceId &&
    !projects.value.some(({ id }) => id === focus.projectId) &&
    document.hasFocus() &&
    document.activeElement === document.body
  ) {
    homeView.value?.focusProjectSearch()
  }
}

async function revealProject(projectId: string) {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'reveal-project', projectId }
  homeError.value = null
  try {
    await apiValue(() => projectApi().revealProject(projectId))
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

async function revealWorkspace(workspaceId: string) {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'workspace-reveal' }
  homeError.value = null
  try {
    await apiValue(() => projectApi().revealWorkspace(workspaceId))
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function beginDeleteProject(project: ProjectTrashSummary) {
  if (
    showRemoveMissingProject.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  trashActionProject.value = { ...project }
  trashDialogKind.value = 'delete'
  trashActionError.value = null
  trashPendingMessage.value = project.deletionStatus === 'deleting' ? project.deletionError : null
  showProjectTrashAction.value = true
}

async function switchTrashProject() {
  const project = trashActionProject.value
  if (!project || pendingProjectAction.value || windowClosePending.value) {
    return
  }
  showProjectTrashAction.value = false
  await openProject(project.id)
}

function captureTrashActionFocus(scope: '.home-view' | '.project-trash-modal') {
  if (selectedTrashView.value && document.activeElement?.closest(scope)) {
    return captureHomePresentationIntent()
  }
  return null
}

function focusAfterTrashRemoval(intent: HomePresentationIntent | null, projectId: string) {
  if (!intent) {
    return
  }
  void nextTick(() => {
    if (
      homeOpenIntentCurrent(intent) &&
      selectedTrashView.value &&
      !pendingProjectAction.value &&
      !showProjectTrashAction.value &&
      !trashProjects.value.some(({ id }) => id === projectId) &&
      document.hasFocus() &&
      document.activeElement === document.body
    ) {
      homeView.value?.focusProjectSearch()
    }
  })
}

async function confirmProjectTrashAction() {
  const project = trashActionProject.value
  const kind = trashDialogKind.value
  if (
    !showProjectTrashAction.value ||
    !project ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    (kind === 'trash' && trashActionBlocked.value)
  ) {
    return
  }
  const projectId = project.id
  const focus = kind === 'delete' ? captureTrashActionFocus('.project-trash-modal') : null
  const home =
    kind === 'trash' && document.activeElement?.closest('.project-trash-modal')
      ? captureHomePresentationIntent()
      : null
  const workspaceId = selectedWorkspaceId.value
  let deleted = false
  pendingProjectAction.value = { kind: kind === 'trash' ? 'trash' : 'delete-project', projectId }
  trashActionError.value = null
  try {
    if (kind === 'trash') {
      await apiValue(() => projectApi().trashProject(projectId))
      if (home) {
        trashedProjectReturnFocus = { home, projectId, workspaceId }
      }
      homeProjectSummaries.value = homeProjectSummaries.value.filter(({ id }) => id !== projectId)
      showProjectTrashAction.value = false
    } else {
      if (!('trashId' in project)) {
        throw new Error('Refresh Trash and select the project again.')
      }
      const result = await apiValue(() =>
        projectApi().deleteProjectPermanently(projectId, project.trashId, true),
      )
      if (result.kind === 'pending') {
        trashPendingMessage.value = result.message
      } else {
        deleted = true
        showProjectTrashAction.value = false
      }
    }
    await refreshProjects()
  } catch (cause) {
    trashActionError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
    if (deleted) {
      focusAfterTrashRemoval(focus, projectId)
    }
  }
}

function projectTrashActionAfterLeave() {
  const focus = trashedProjectReturnFocus
  trashedProjectReturnFocus = null
  if (!showProjectTrashAction.value) {
    focusAfterHomeProjectRemoval(focus)
  }
}

async function restoreTrashedProject(project: ProjectTrashSummary) {
  if (
    pendingProjectAction.value ||
    windowClosePending.value ||
    project.deletionStatus === 'deleting'
  ) {
    return
  }
  const projectId = project.id
  const trashId = project.trashId
  const focus = captureTrashActionFocus('.home-view')
  let restored = false
  pendingProjectAction.value = { kind: 'restore-trash', projectId }
  homeError.value = null
  try {
    await apiValue(() => projectApi().restoreProject(projectId, trashId))
    restored = true
    await refreshProjects()
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
    if (restored) {
      focusAfterTrashRemoval(focus, projectId)
    }
  }
}

function beginAddWorkspace() {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  addWorkspaceError.value = null
  showAddWorkspace.value = true
}

async function addWorkspace(input: ProjectWorkspaceAddInput) {
  if (
    !showAddWorkspace.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    showWorkspaceSettings.value ||
    showRemoveWorkspace.value ||
    showRemoveMissingProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'workspace-add' }
  addWorkspaceError.value = null
  try {
    const workspace = await apiValue(() => projectApi().addWorkspace({ ...input }))
    if (!workspace) {
      return
    }
    workspaces.value = [...workspaces.value.filter(({ id }) => id !== workspace.id), workspace]
    showAddWorkspace.value = false
    await selectWorkspace(workspace.id, true)
  } catch (cause) {
    addWorkspaceError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

async function locateWorkspace(workspaceId: string) {
  const workspace = workspaces.value.find(({ id }) => id === workspaceId)
  if (
    !workspace ||
    workspace.isDefault ||
    workspace.availability === 'available' ||
    showAddWorkspace.value ||
    showWorkspaceSettings.value ||
    showRemoveWorkspace.value ||
    showRemoveMissingProject.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const returnFocus = captureHomeChooserReturnFocus()
  let located = false
  queueResultNavigator.cancelProjectOpen()
  pendingProjectAction.value = { kind: 'workspace-locate' }
  homeError.value = null
  try {
    located = await apiValue(() => projectApi().locateWorkspace(workspaceId))
    if (located) {
      await refreshProjects()
    }
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
    if (!located) {
      returnFocus()
    }
  }
}

function beginWorkspaceSettings(workspaceId: string) {
  if (pendingProjectAction.value || windowClosePending.value) {
    return
  }
  const workspace = workspaces.value.find(({ id }) => id === workspaceId)
  if (!workspace) {
    homeError.value = 'This workspace is no longer registered. Refresh the workspace list.'
    return
  }
  queueResultNavigator.cancelProjectOpen()
  settingsWorkspace.value = { ...workspace }
  workspaceSettingsError.value = null
  showWorkspaceSettings.value = true
}

async function saveWorkspaceSettings(input: ProjectWorkspaceAddInput) {
  const workspace = settingsWorkspace.value
  if (
    !showWorkspaceSettings.value ||
    !workspace ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const workspaceId = workspace.id
  pendingProjectAction.value = { kind: 'workspace-update' }
  workspaceSettingsError.value = null
  try {
    const updated = await apiValue(() => projectApi().updateWorkspace(workspaceId, { ...input }))
    workspaces.value = workspaces.value.map((item) => (item.id === workspaceId ? updated : item))
    settingsWorkspace.value = { ...updated }
    showWorkspaceSettings.value = false
    await refreshProjects()
  } catch (cause) {
    workspaceSettingsError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function requestWorkspaceRemoval() {
  const workspace = settingsWorkspace.value
  if (showWorkspaceSettings.value && workspace) {
    beginWorkspaceRemoval(workspace.id)
  }
}

function beginWorkspaceRemoval(workspaceId: string) {
  const workspace = workspaces.value.find(({ id }) => id === workspaceId)
  if (!workspace || workspace.isDefault || pendingProjectAction.value || windowClosePending.value) {
    return
  }
  queueResultNavigator.cancelProjectOpen()
  workspaceRemovalHomeIntent = captureHomePresentationIntent()
  removingWorkspace.value = { ...workspace }
  removeWorkspaceError.value = null
  showWorkspaceSettings.value = false
  showRemoveWorkspace.value = true
}

function cancelWorkspaceRemoval() {
  if (!pendingProjectAction.value && !windowClosePending.value) {
    showRemoveWorkspace.value = false
    removeWorkspaceError.value = null
  }
}

async function removeWorkspaceAfterLeave() {
  const intent = workspaceRemovalHomeIntent
  if (!intent || showRemoveWorkspace.value) {
    return
  }
  const workspaceId = removingWorkspace.value?.id
  // The modal body can still own focus until Naive's post-transition render.
  await nextTick()
  if (workspaceRemovalHomeIntent !== intent || showRemoveWorkspace.value) {
    return
  }
  workspaceRemovalHomeIntent = null
  if (
    !workspaceId ||
    !homeOpenIntentCurrent(intent) ||
    !document.hasFocus() ||
    document.activeElement !== document.body
  ) {
    return
  }
  if (workspaces.value.some(({ id }) => id === workspaceId)) {
    homeView.value?.focusWorkspaceActions(workspaceId)
  } else if (
    !selectedTrashView.value &&
    selectedWorkspaceId.value === DEFAULT_PROJECT_WORKSPACE_ID
  ) {
    homeView.value?.focusProjectSearch()
  }
}

async function removeWorkspace() {
  const workspace = removingWorkspace.value
  if (
    !showRemoveWorkspace.value ||
    !workspace ||
    workspace.isDefault ||
    pendingProjectAction.value ||
    windowClosePending.value
  ) {
    return
  }
  const workspaceId = workspace.id
  pendingProjectAction.value = { kind: 'workspace-remove' }
  removeWorkspaceError.value = null
  try {
    await apiValue(() => projectApi().removeWorkspace(workspaceId, true))
    workspaces.value = workspaces.value.filter(({ id }) => id !== workspaceId)
    showRemoveWorkspace.value = false
    await selectWorkspace(DEFAULT_PROJECT_WORKSPACE_ID, true)
  } catch (cause) {
    removeWorkspaceError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function beginNewProject() {
  queueResultNavigator.cancelProjectOpen()
  newProjectHomeIntent.value = captureHomePresentationIntent()
  newProjectError.value = null
  newProjectWorkspaceId.value = defaultProjectWorkspaceId(
    workspaces.value,
    selectedTrashView.value ? null : selectedWorkspaceId.value,
  )
  showNewProject.value = true
  void refreshWorkspaces()
  void refreshPresetCatalog()
  void refreshModelCatalog()
}

async function createProject(input: ProjectCreateInput) {
  if (
    !showNewProject.value ||
    presetModelHandoff.value?.origin === 'new-project' ||
    pendingProjectAction.value !== null ||
    windowClosePending.value
  ) {
    return
  }
  const captured: ProjectCreateInput = JSON.parse(JSON.stringify(input))
  const homeIntent = newProjectHomeIntent.value
  const destinationProblem = captured.workspaceId
    ? projectWorkspaceDestinationProblem(workspaces.value, captured.workspaceId)
    : 'Choose a workspace before creating the project.'
  if (workspacesLoading.value || workspacesError.value || destinationProblem) {
    newProjectError.value =
      workspacesError.value ?? destinationProblem ?? 'Wait for workspaces to finish loading.'
    return
  }
  pendingProjectAction.value = { kind: 'create' }
  newProjectError.value = null
  try {
    const tab = await apiValue(() => projectApi().create(captured))
    showNewProject.value = false
    if (homeIntent) {
      focusHomeOpenedTab(tab, homeIntent)
    } else {
      focusTab(tab)
    }
    if (tab.storageWarning) {
      globalNotice.value = tab.storageWarning
    }
    await refreshProjects()
  } catch (cause) {
    newProjectError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

function captureHomePresentationIntent(): HomePresentationIntent | null {
  return homeOpen.value && activeDocument.value === 'home'
    ? { epoch: homePresentationEpoch, target: 'current' }
    : null
}

function homeOpenIntentCurrent(intent: HomePresentationIntent): boolean {
  return (
    !rendererDisposed &&
    !windowClosePending.value &&
    homeOpen.value &&
    activeDocument.value === 'home' &&
    intent.epoch === homePresentationEpoch
  )
}

function focusHomeOpenedTab(tab: ProjectTab, intent: HomePresentationIntent) {
  if (!homeOpenIntentCurrent(intent)) {
    if (!rendererDisposed && !windowClosePending.value) {
      replaceTab(tab)
    }
    return
  }
  const alreadyOpen = projectTabs.value.some(({ id }) => id === tab.id)
  focusTab(tab)
  if (alreadyOpen) {
    return
  }
  const index = projectTabs.value.findIndex(({ id }) => id === tab.id)
  if (index > 0) {
    projectTabs.value.splice(index, 1)
    projectTabs.value.unshift(tab)
  }
  if (intent.target === 'current') {
    closeHome()
  }
}

async function openHomeProject(projectId: string, target: 'current' | 'new' = 'current') {
  if (
    pendingProjectAction.value ||
    recoveryDecision.value ||
    windowClosePending.value ||
    !homeOpen.value ||
    activeDocument.value !== 'home'
  ) {
    return
  }
  const focused = document.activeElement
  const trigger =
    focused instanceof HTMLElement && focused.closest('.home-view') ? focused : undefined
  const intent: HomeOpenIntent = { epoch: homePresentationEpoch, projectId, target, trigger }
  await openProject(projectId, false, () => homeOpenIntentCurrent(intent), intent)
}

async function openProject(
  projectId: string,
  preserveResultOpen = false,
  isCurrent?: () => boolean,
  homeIntent?: HomeOpenIntent,
) {
  if (!preserveResultOpen) {
    cancelAcceptedHistoryNavigation()
    queueResultNavigator.cancelProjectOpen()
  }
  if (pendingProjectAction.value !== null) {
    return
  }
  homeRecoveryIntent.value = null
  homeError.value = null
  const existing = projectTabs.value.find((tab) => tab.id === projectId)
  if (existing) {
    focusTab(existing, preserveResultOpen)
    return
  }
  const initialCatalogRequest =
    homeIntent && initialHomeWorkspaceId !== null ? projectListRequest : null
  pendingProjectAction.value = { kind: 'open', projectId }
  homeError.value = null
  try {
    const result = await apiValue(() => projectApi().open(projectId))
    if (isCurrent && !isCurrent()) {
      // Main may already own this tab; retain it in the strip without stealing the new context.
      if (result.kind === 'opened' && !rendererDisposed && !windowClosePending.value) {
        replaceTab(result.tab)
      }
      return
    }
    if (result.kind === 'recovery-required') {
      recoveryDecision.value = result
      homeRecoveryIntent.value = homeIntent ?? null
      recoveryError.value = null
    } else {
      if (homeIntent) {
        focusHomeOpenedTab(result.tab, homeIntent)
      } else {
        focusTab(result.tab, preserveResultOpen)
      }
      if (result.tab.storageWarning) {
        globalNotice.value = result.tab.storageWarning
      }
      if (initialCatalogRequest === null) {
        await refreshProjects()
      } else if (initialHomeWorkspaceId === null && projectListRequest === initialCatalogRequest) {
        // The first catalog settled during Open. Refresh its last-opened metadata in the background.
        void refreshProjects()
      }
    }
  } catch (cause) {
    if (isCurrent && !isCurrent()) {
      return
    }
    if (preserveResultOpen) {
      queueResultNavigator.cancelProjectOpen()
    }
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

async function rebuildProjectPreview(projectId: string) {
  if (pendingProjectAction.value !== null) {
    return
  }
  const openTab = projectTabs.value.find((tab) => tab.id === projectId)
  if (openTab?.dirty) {
    focusTab(openTab)
    globalNotice.value = 'Save Project to rebuild its preview.'
    return
  }

  pendingProjectAction.value = { kind: 'rebuild', projectId }
  homeError.value = null
  try {
    const result = await projectApi().rebuildPreview(projectId)
    if (!result.ok) {
      if (result.error.code === 'PROJECT_DIRTY') {
        const dirtyTab = projectTabs.value.find((tab) => tab.id === projectId)
        if (dirtyTab) {
          focusTab(dirtyTab)
          globalNotice.value = 'Save Project to rebuild its preview.'
        } else {
          homeError.value = 'Save Project to rebuild its preview.'
        }
      } else if (result.error.code === 'PROJECT_WORKER_UNAVAILABLE') {
        homeError.value = `Rebuild Preview needs an available image worker. ${result.error.message}`
      } else {
        homeError.value = result.error.message
      }
      return
    }

    await refreshProjects()
    const warnings: string[] = []
    if (!result.value.directorySynced) {
      warnings.push('The preview was rebuilt, but disk synchronization could not be confirmed.')
    }
    if (result.value.indexWarning) {
      warnings.push(
        `The preview was rebuilt. Home may show outdated project details. ${result.value.indexWarning}`,
      )
    }
    if (warnings.length > 0) {
      globalNotice.value = warnings.join(' ')
    }
  } catch (cause) {
    homeError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
}

const launchImportInteractionBlocked = computed(() =>
  Boolean(
    windowClosePending.value ||
    importTransfer.value ||
    recoveryDecision.value ||
    closingTabId.value ||
    showNewProject.value ||
    showAddWorkspace.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    showProjectTrashAction.value ||
    showWorkspaceSettings.value ||
    showRemoveWorkspace.value ||
    showRemoveMissingProject.value ||
    modelManagerOpen.value ||
    presetManagerOpen.value ||
    presetApplyOpen.value ||
    presetModelHandoff.value ||
    applicationUpdatesOpen.value ||
    runtimeSetupOpen.value ||
    savedAcceptedResultsOpen.value ||
    projectView.value?.hasOpenDialog() ||
    acceptedHistoryOpening.value ||
    generationQueueOpen.value ||
    queueResultOpeningId.value ||
    pendingSmartReview.value ||
    pendingAcceptance.value ||
    pendingGeneration.value,
  ),
)
const activeLaunchDraftInvalid = computed(() =>
  Boolean(activeTab.value && draftValidity.value[activeTab.value.id] === false),
)
const launchImportReady = computed(
  () =>
    (launchImportRequested.value || deferredLaunchImport.value !== null) &&
    !launchImportWaitingForDraft.value &&
    !activeLaunchDraftInvalid.value &&
    !launchImportInteractionBlocked.value &&
    pendingProjectAction.value === null,
)

function requestLaunchImport() {
  launchImportWaitingForDraft.value = false
  launchImportRequested.value = true
}

watch(
  launchImportReady,
  (ready) => {
    if (ready) {
      void selectProjectImport('launch')
    }
  },
  { flush: 'post' },
)

watch([() => activeTab.value?.id, activeLaunchDraftInvalid], ([, invalid]) => {
  if (!invalid) {
    launchImportWaitingForDraft.value = false
  }
})

watch(windowClosePending, (closing) => {
  // A take refused by the close gate leaves its path queued in Main.
  if (!closing && unsubscribeLaunchImport) {
    requestLaunchImport()
  }
})

function showProjectImportError(message: string) {
  if (activeDocument.value === 'home') {
    homeError.value = message
  } else {
    globalNotice.value = message
  }
}

async function presentProjectImport(
  { destinationId, homeIntent, selection }: ImportPresentation,
  fromLaunch: boolean,
) {
  if (selection.kind === 'opened') {
    if (selection.result.kind === 'opened') {
      const responseTab = selection.result.tab
      // An intervening modal can delay presentation while Main publishes a newer snapshot.
      const currentTab = fromLaunch
        ? projectTabs.value.find((tab) => tab.id === responseTab.id)
        : undefined
      if (!currentTab || currentTab.documentId === responseTab.documentId) {
        const tab = currentTab ?? responseTab
        if (homeIntent) {
          focusHomeOpenedTab(tab, homeIntent)
        } else {
          focusTab(tab)
        }
      }
      if (responseTab.storageWarning) {
        globalNotice.value = responseTab.storageWarning
      }
    } else {
      recoveryDecision.value = selection.result
      homeRecoveryIntent.value = homeIntent
        ? { ...homeIntent, projectId: selection.result.projectId }
        : null
      recoveryError.value = null
    }
    await refreshProjects()
    return
  }
  importChoice.value = 'move'
  importWorkspaceId.value = destinationId
  importTransfer.value = selection
  importHomeIntent.value = homeIntent
  importDialogVisible.value = true
}

function selectImport() {
  return selectProjectImport('picker')
}

async function selectProjectImport(origin: 'launch' | 'picker') {
  const fromLaunch = origin === 'launch'
  if (
    rendererDisposed ||
    pendingProjectAction.value !== null ||
    importTransfer.value ||
    recoveryDecision.value ||
    windowClosePending.value ||
    (fromLaunch ? !launchImportReady.value : deferredLaunchImport.value)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'import-select' }
  try {
    if (fromLaunch && activeTab.value) {
      // Keep the request in Main if the current Project cannot finish its draft.
      launchImportWaitingForDraft.value = true
      if (!(await settleProjectDraftBeforeSwitch(activeTab.value.id))) {
        return
      }
      launchImportWaitingForDraft.value = false
    }
    if (
      fromLaunch &&
      (rendererDisposed || launchImportInteractionBlocked.value || activeLaunchDraftInvalid.value)
    ) {
      return
    }
    let presentation = fromLaunch ? deferredLaunchImport.value : null
    if (!presentation) {
      const homeIntent = captureHomePresentationIntent()
      const destinationId = defaultProjectWorkspaceId(
        workspaces.value,
        selectedTrashView.value ? null : selectedWorkspaceId.value,
      )
      if (!fromLaunch) {
        void refreshWorkspaces()
        homeError.value = null
      } else {
        // Notifications arriving while this take is in flight request the next path.
        launchImportRequested.value = false
      }
      const selection = await apiValue(() =>
        fromLaunch ? projectApi().takeLaunchImport() : projectApi().selectImport(),
      )
      if (rendererDisposed || !selection) {
        return
      }
      presentation = { destinationId, homeIntent, selection }
    }
    if (fromLaunch) {
      if (
        launchImportInteractionBlocked.value ||
        activeLaunchDraftInvalid.value ||
        (activeTab.value && projectHasPendingDraft(activeTab.value.id))
      ) {
        deferredLaunchImport.value = presentation
        return
      }
      deferredLaunchImport.value = null
      if (presentation.selection.kind === 'transfer-required') {
        void refreshWorkspaces()
      }
      homeError.value = null
    }
    await presentProjectImport(presentation, fromLaunch)
  } catch (cause) {
    if (!rendererDisposed && !windowClosePending.value) {
      showProjectImportError(errorMessage(cause))
    }
  } finally {
    pendingProjectAction.value = null
  }
}

async function cancelImport() {
  const transfer = importTransfer.value
  if (!transfer || !importDialogVisible.value || pendingProjectAction.value !== null) {
    return
  }
  pendingProjectAction.value = { kind: 'import-cancel' }
  importDialogVisible.value = false
  importHomeIntent.value = null
  try {
    const result = await projectApi().cancelImport(transfer.importId)
    if (!result.ok) {
      showProjectImportError(result.error.message)
    }
  } catch (cause) {
    showProjectImportError(errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function clearImportTransfer() {
  importTransfer.value = null
  importHomeIntent.value = null
}

async function finishImport() {
  const transfer = importTransfer.value
  if (!transfer || pendingProjectAction.value !== null) {
    return
  }
  if (workspacesLoading.value || workspacesError.value || importWorkspaceProblem.value) {
    return
  }
  const workspaceId = importWorkspaceId.value
  const choice = importChoice.value
  const homeIntent = importHomeIntent.value
  pendingProjectAction.value = { kind: 'import-finish' }
  try {
    const finished = await apiValue(() =>
      projectApi().finishImport(transfer.importId, choice, workspaceId),
    )
    importDialogVisible.value = false
    const warning = [
      finished.warning,
      finished.result.kind === 'opened' ? finished.result.tab.storageWarning : undefined,
    ]
      .filter(Boolean)
      .join(' ')
    if (warning) {
      globalNotice.value = warning
    }
    if (finished.result.kind === 'opened') {
      if (homeIntent) {
        focusHomeOpenedTab(finished.result.tab, homeIntent)
      } else {
        focusTab(finished.result.tab)
      }
    } else {
      recoveryDecision.value = finished.result
      homeRecoveryIntent.value = homeIntent
        ? { ...homeIntent, projectId: finished.result.projectId }
        : null
      recoveryError.value = null
    }
    await refreshProjects()
  } catch (cause) {
    // Import selections are one-use in main, including failed attempts. Return to the picker.
    importDialogVisible.value = false
    showProjectImportError(errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function cancelRecovery() {
  if (pendingProjectAction.value?.kind === 'recover') {
    return
  }
  const intent = homeRecoveryIntent.value
  const focused = document.activeElement
  queueResultNavigator.cancelProjectOpen()
  cancelAcceptedHistoryNavigation()
  recoveryDecision.value = null
  homeRecoveryIntent.value = null
  recoveryError.value = null
  if (intent?.trigger) {
    const { trigger } = intent
    // Opening the Project temporarily disables its trigger before the modal captures focus.
    void nextTick(() => {
      const currentFocus = document.activeElement
      if (
        homeOpenIntentCurrent(intent) &&
        !pendingProjectAction.value &&
        !recoveryDecision.value &&
        (currentFocus === document.body || currentFocus === focused) &&
        trigger.isConnected &&
        !trigger.matches(':disabled, [aria-disabled="true"]')
      ) {
        trigger.focus({ preventScroll: true })
      }
    })
  }
}

async function resolveRecovery(decision: 'discard' | 'recover') {
  const pendingRecovery = recoveryDecision.value
  if (!pendingRecovery || pendingProjectAction.value !== null) {
    return
  }
  if (decision === 'recover' && pendingRecovery.recoveryStatus !== 'recoverable') {
    return
  }
  const homeIntent =
    homeRecoveryIntent.value?.projectId === pendingRecovery.projectId
      ? homeRecoveryIntent.value
      : null
  if (decision === 'discard') {
    cancelAcceptedHistoryNavigation()
    // This explicit recovery decision discards temporary results as well as the document shadow.
    queueResultNavigator.cancelProjectOpen()
  }
  pendingProjectAction.value = { kind: 'recover' }
  recoveryError.value = null
  try {
    const tab = await apiValue(() =>
      projectApi().resolveRecovery(pendingRecovery.projectId, decision),
    )
    recoveryDecision.value = null
    homeRecoveryIntent.value = null
    if (homeIntent) {
      focusHomeOpenedTab(tab, homeIntent)
    } else {
      focusTab(
        tab,
        queueResultNavigator.getPendingProjectOpen()?.projectKey === pendingRecovery.projectId ||
          pendingAcceptedHistory?.reference.projectKey === pendingRecovery.projectId,
      )
    }
    if (tab.storageWarning) {
      globalNotice.value = tab.storageWarning
    }
    await refreshProjects()
  } catch (cause) {
    queueResultNavigator.cancelProjectOpen()
    cancelAcceptedHistoryNavigation()
    recoveryError.value = errorMessage(cause)
  } finally {
    pendingProjectAction.value = null
  }
  if (!recoveryDecision.value) {
    await continueQueueResultOpen(pendingRecovery.projectId)
    await continueAcceptedHistoryOpen(pendingRecovery.projectId)
  }
}

function setTabError(tabId: string, message: string | null) {
  tabErrors.value = { ...tabErrors.value, [tabId]: message }
}

function stopExportFeedbackTimer(tabId: string) {
  const timer = exportFeedbackTimers.get(tabId)
  if (timer !== undefined) {
    clearTimeout(timer)
    exportFeedbackTimers.delete(tabId)
  }
}

function clearExportFeedback(tabId: string) {
  stopExportFeedbackTimer(tabId)
  exportFeedbackByTab.value = { ...exportFeedbackByTab.value, [tabId]: null }
}

async function exportProjectImage(region: ProjectImageExportRegion) {
  const tab = activeTab.value
  if (
    !tab ||
    tab.relocationPending ||
    pendingProjectAction.value ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tab.id)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'export-image', tabId: tab.id }
  imageExportNotice.value = null
  setTabError(tab.id, null)
  try {
    await flushProjectDraft(tab.id)
    const result = await apiValue(() => projectApi().exportImage(tab.id, region))
    if (result.kind === 'exported') {
      imageExportNotice.value = {
        message: `Exported ${result.fileName} (${result.rect.width} × ${result.rect.height}).`,
        tabId: tab.id,
      }
    }
  } catch (cause) {
    setTabError(tab.id, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function saveCandidateImage(tabId: string, candidateId: string) {
  if (pendingProjectAction.value !== null || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'export-candidate', tabId }
  setTabError(tabId, null)
  clearExportFeedback(tabId)
  try {
    const outcome = await apiValue(() =>
      projectApi().saveGenerationCandidateImage(tabId, candidateId),
    )
    if (outcome.kind === 'saved') {
      exportFeedbackByTab.value = {
        ...exportFeedbackByTab.value,
        [tabId]: {
          kind: 'success',
          message: `Saved ${outcome.fileName}. Candidate stays in temporary results; not added to Project.`,
        },
      }
      const timer = setTimeout(() => clearExportFeedback(tabId), 6000)
      exportFeedbackTimers.set(tabId, timer)
    }
  } catch (cause) {
    exportFeedbackByTab.value = {
      ...exportFeedbackByTab.value,
      [tabId]: {
        kind: 'error',
        message: `Candidate image could not be saved. ${errorMessage(cause)}`,
      },
    }
  } finally {
    pendingProjectAction.value = null
  }
}

function candidateSetsForAcceptance(
  snapshot: ProjectGenerationResultsSnapshot,
  selection: CandidateSelection,
): {
  expectedCandidateIds: string[]
  expectedUnfinishedJobIds: string[]
  uncheckedCandidateIds: string[]
} {
  if (snapshot.recoveryUnavailable) {
    throw new Error('Temporary result recovery is unavailable. Repair it before adding results.')
  }
  const selected = new Set(selection.candidateIds)
  const eligible = snapshot.candidates.filter((candidate) => !candidate.sourceDocumentMismatch)
  const expectedCandidateIds = eligible.map((candidate) => candidate.candidateId)
  const available = new Set(expectedCandidateIds)
  if (
    selected.size === 0 ||
    selected.size !== selection.candidateIds.length ||
    [...selected].some((candidateId) => !available.has(candidateId))
  ) {
    throw new Error('Selected results changed. Review the current results and try Add again.')
  }
  return {
    expectedCandidateIds,
    expectedUnfinishedJobIds: [...snapshot.unfinishedSiblingJobIds],
    uncheckedCandidateIds: expectedCandidateIds.filter((candidateId) => !selected.has(candidateId)),
  }
}

function sameIds(left: string[], right: string[]): boolean {
  const other = new Set(right)
  return left.length === right.length && left.every((candidateId) => other.has(candidateId))
}

async function commitGenerationCandidates(decision: PendingAcceptance) {
  acceptanceCommitting.value = true
  try {
    await flushProjectDraft(decision.tabId)
    const result = await projectApi().acceptGenerationCandidates(
      decision.tabId,
      [...decision.candidateIds],
      decision.focusedCandidateId,
      [...decision.expectedCandidateIds],
      [...decision.expectedUnfinishedJobIds],
    )
    if (!result.ok && result.error.code === 'ACCEPTANCE_SELECTION_STALE') {
      setTabError(
        decision.tabId,
        'Generation results or unfinished jobs changed before Add. Review them and confirm Add again.',
      )
      return
    }
    if (!result.ok) {
      throw new Error(result.error.message)
    }
    replaceTab(result.value)
    saveNotices.value = { ...saveNotices.value, [decision.tabId]: null }
  } catch (cause) {
    // The shadow may already contain the accepted layers if only staging cleanup failed.
    // Re-read the open document instead of assuming that an error means no mutation occurred.
    try {
      const opened = await apiValue(() => projectApi().open(decision.tabId))
      if (opened.kind === 'opened') {
        replaceTab(opened.tab)
      }
    } catch {
      // Keep the original acceptance error visible; the next Project refresh can retry.
    }
    setTabError(
      decision.tabId,
      `Acceptance could not be confirmed. Check the layer stack and temporary results before retrying. ${errorMessage(cause)}`,
    )
  } finally {
    await refreshGenerationResults(decision.tabId)
    pendingAcceptance.value = null
    acceptanceNotice.value = null
    acceptanceCommitting.value = false
    pendingProjectAction.value = null
  }
}

async function acceptGenerationCandidates(tabId: string, selection: CandidateSelection) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId) ||
    selection.candidateIds.length === 0
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'accept-candidate', tabId }
  setTabError(tabId, null)
  acceptanceNotice.value = null
  try {
    const snapshot = await readGenerationResults(tabId)
    if (windowClosePending.value || !projectTabs.value.some((tab) => tab.id === tabId)) {
      return
    }
    const { expectedCandidateIds, expectedUnfinishedJobIds, uncheckedCandidateIds } =
      candidateSetsForAcceptance(snapshot, selection)
    const decision: PendingAcceptance = {
      candidateIds: [...selection.candidateIds],
      expectedCandidateIds,
      expectedUnfinishedJobIds,
      focusedCandidateId: selection.focusedCandidateId,
      tabId,
      uncheckedCandidateIds,
    }
    if (uncheckedCandidateIds.length > 0 || expectedUnfinishedJobIds.length > 0) {
      pendingAcceptance.value = decision
    } else {
      await commitGenerationCandidates(decision)
    }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    if (!pendingAcceptance.value && !acceptanceCommitting.value) {
      pendingProjectAction.value = null
    }
  }
}

function cancelAcceptance() {
  if (acceptanceCommitting.value) {
    return
  }
  pendingAcceptance.value = null
  acceptanceNotice.value = null
  pendingProjectAction.value = null
}

async function confirmAcceptance() {
  const decision = pendingAcceptance.value
  if (!decision || acceptanceCommitting.value || windowClosePending.value) {
    return
  }
  acceptanceCommitting.value = true
  acceptanceNotice.value = null
  try {
    const snapshot = await readGenerationResults(decision.tabId)
    if (windowClosePending.value) {
      return
    }
    const eligibleIds = new Set(
      snapshot.candidates
        .filter((candidate) => !candidate.sourceDocumentMismatch)
        .map((candidate) => candidate.candidateId),
    )
    if (decision.candidateIds.some((candidateId) => !eligibleIds.has(candidateId))) {
      pendingAcceptance.value = null
      pendingProjectAction.value = null
      setTabError(
        decision.tabId,
        'Selected results changed. Review the refreshed results and try Add again.',
      )
      return
    }
    const current = candidateSetsForAcceptance(snapshot, decision)
    if (
      !sameIds(decision.expectedCandidateIds, current.expectedCandidateIds) ||
      !sameIds(decision.expectedUnfinishedJobIds, current.expectedUnfinishedJobIds)
    ) {
      pendingAcceptance.value = { ...decision, ...current }
      acceptanceNotice.value = {
        message:
          'Results or unfinished jobs changed while this dialog was open. Review the counts and confirm again.',
        type: 'warning',
      }
      return
    }
    await commitGenerationCandidates(decision)
  } catch (cause) {
    acceptanceNotice.value = { message: errorMessage(cause), type: 'error' }
  } finally {
    acceptanceCommitting.value = false
    if (windowClosePending.value) {
      pendingAcceptance.value = null
      acceptanceNotice.value = null
      pendingProjectAction.value = null
    }
  }
}

async function applyBbox(tabId: string, rect: IgsRectV1) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'bbox', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(() => projectApi().setPrimaryBbox(tabId, rect)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function updateRasterLayer(
  tabId: string,
  layerId: string,
  change: Parameters<ProjectApi['updateRasterLayer']>[2],
) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(() => projectApi().updateRasterLayer(tabId, layerId, change)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

async function importRasterImage(tabId: string) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'import-image', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    const tab = await apiValue(() => projectApi().importRasterImage(tabId))
    if (tab) {
      replaceTab(tab)
      saveNotices.value = { ...saveNotices.value, [tabId]: null }
    }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function importActiveRasterImage() {
  if (activeTab.value) {
    void importRasterImage(activeTab.value.id)
  }
}

async function moveRasterLayer(tabId: string, layerId: string, targetIndex: number) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: 'layer', tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    replaceTab(await apiValue(() => projectApi().moveRasterLayer(tabId, layerId, targetIndex)))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function moveActiveRasterLayer(layerId: string, targetIndex: number) {
  if (activeTab.value) {
    void moveRasterLayer(activeTab.value.id, layerId, targetIndex)
  }
}

function updateActiveRasterLayer(
  layerId: string,
  change: Parameters<ProjectApi['updateRasterLayer']>[2],
) {
  if (activeTab.value) {
    void updateRasterLayer(activeTab.value.id, layerId, change)
  }
}

function saveWarning(outcome: ProjectSaveResult): string | null {
  const warnings: string[] = []
  if (!outcome.directorySynced) {
    warnings.push('The file was saved, but disk synchronization could not be confirmed.')
  }
  if (outcome.indexWarning) {
    warnings.push(`Home may show outdated project details. ${outcome.indexWarning}`)
  }
  if (outcome.recoveryError || outcome.recoveryStatus === 'failed') {
    warnings.push(`The recovery copy still needs attention. ${outcome.recoveryError ?? ''}`.trim())
  }
  if (outcome.reloadRequired) {
    warnings.push('Reopen this project before editing further.')
  }
  return warnings.length > 0 ? warnings.join(' ') : null
}

async function runProjectHistoryAction(tabId: string, action: 'clear-history' | 'redo' | 'undo') {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    reloadRequiredIds.value.has(tabId)
  ) {
    return
  }
  pendingProjectAction.value = { kind: action, tabId }
  setTabError(tabId, null)
  try {
    await flushProjectDraft(tabId)
    const request =
      action === 'undo'
        ? projectApi().undo(tabId)
        : action === 'redo'
          ? projectApi().redo(tabId)
          : projectApi().clearHistory(tabId)
    replaceTab(await apiValue(() => request))
    saveNotices.value = { ...saveNotices.value, [tabId]: null }
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
  } finally {
    pendingProjectAction.value = null
  }
}

function runActiveProjectHistoryAction(action: 'redo' | 'undo') {
  if (activeTab.value) {
    void runProjectHistoryAction(activeTab.value.id, action)
  }
}

async function closeProjectTab(
  tabId: string,
  discardChanges: boolean,
  confirmCloseImpact: boolean,
): Promise<boolean> {
  const result = discardChanges
    ? await projectApi().discardAndClose(tabId, confirmCloseImpact)
    : await projectApi().close(tabId, confirmCloseImpact)
  if (!result.ok) {
    if (result.error.code === 'PROJECT_CLOSE_CONFIRMATION_REQUIRED') {
      closeImpact.value = await apiValue(() => projectApi().getCloseImpact(tabId))
      closingTabId.value = tabId
      activeDocument.value = tabId
      closeError.value = 'Generation activity changed. Review what closing will discard or cancel.'
      return false
    }
    throw new Error(result.error.message)
  }
  removeTab(tabId)
  closingTabId.value = null
  closeImpact.value = null
  closeError.value = null
  await refreshProjects()
  return true
}

async function saveProject(tabId: string, closeAfter = false) {
  if (
    pendingProjectAction.value !== null ||
    windowClosePending.value ||
    projectTabs.value.find(({ id }) => id === tabId)?.relocationPending
  ) {
    return
  }
  if (draftValidity.value[tabId] === false) {
    const message = 'Correct invalid generation settings before saving this Project.'
    setTabError(tabId, message)
    if (closeAfter) {
      closeError.value = message
    }
    activeDocument.value = tabId
    return
  }
  pendingProjectAction.value = { kind: 'save', tabId }
  setTabError(tabId, null)
  closeError.value = null
  const confirmCloseImpact = closeAfter && closeHasGeneration.value
  try {
    await flushProjectDraft(tabId)
    const outcome = await apiValue(() => projectApi().save(tabId))
    replaceTab(outcome.tab)
    // Save may snapshot a candidate completed since the last Results read. Refresh the local
    // cursor before the Seed control can offer a stale Reuse value.
    await refreshGenerationResults(tabId)
    const warning = saveWarning(outcome)
    saveNotices.value = { ...saveNotices.value, [tabId]: warning }
    if (outcome.reloadRequired) {
      reloadRequiredIds.value = new Set([...reloadRequiredIds.value, tabId])
    }
    await refreshProjects()
    if (closeAfter) {
      if (outcome.tab.dirty) {
        closeError.value = 'New changes remain after Save. Review them before closing.'
        return
      }
      try {
        const closed = await closeProjectTab(tabId, false, confirmCloseImpact)
        if (closed && warning) {
          globalNotice.value = warning
        }
      } catch (cause) {
        const message = `The project was saved, but the tab could not close. ${errorMessage(cause)}`
        setTabError(tabId, message)
        closeError.value = message
        activeDocument.value = tabId
      }
    }
  } catch (cause) {
    const message = errorMessage(cause)
    setTabError(tabId, message)
    if (closeAfter) {
      closeError.value = message
    }
  } finally {
    pendingProjectAction.value = null
  }
}

async function requestClose(tabId: string) {
  queueResultNavigator.cancelProjectOpen()
  if (pendingProjectAction.value !== null || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'close', tabId }
  setTabError(tabId, null)
  closeError.value = null
  closeImpact.value = null
  try {
    try {
      await flushProjectDraft(tabId)
    } catch (cause) {
      const message = `The draft could not be updated. Retry closing after fixing the error. ${errorMessage(cause)}`
      setTabError(tabId, message)
      activeDocument.value = tabId
      return
    }
    const tab = projectTabs.value.find((candidate) => candidate.id === tabId)
    if (!tab) {
      return
    }
    const impact = await apiValue(() => projectApi().getCloseImpact(tabId))
    closeImpact.value = impact
    if (tab.dirty || hasGenerationCloseImpact(impact)) {
      closingTabId.value = tabId
      return
    }
    await closeProjectTab(tabId, false, false)
  } catch (cause) {
    setTabError(tabId, errorMessage(cause))
    activeDocument.value = tabId
  } finally {
    pendingProjectAction.value = null
  }
}

function cancelClose() {
  if (pendingProjectAction.value !== null) {
    return
  }
  closingTabId.value = null
  closeImpact.value = null
  closeError.value = null
}

async function confirmCleanClose() {
  const tabId = closingTabId.value
  if (!tabId || pendingProjectAction.value !== null || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'close', tabId }
  closeError.value = null
  try {
    await closeProjectTab(tabId, false, closeHasGeneration.value)
  } catch (cause) {
    closeError.value = errorMessage(cause)
    activeDocument.value = tabId
  } finally {
    pendingProjectAction.value = null
  }
}

async function discardAndClose() {
  const tabId = closingTabId.value
  if (!tabId || pendingProjectAction.value !== null || windowClosePending.value) {
    return
  }
  pendingProjectAction.value = { kind: 'discard', tabId }
  closeError.value = null
  try {
    await closeProjectTab(tabId, true, closeHasGeneration.value)
  } catch (cause) {
    closeError.value = errorMessage(cause)
    activeDocument.value = tabId
  } finally {
    pendingProjectAction.value = null
  }
}

function applyRuntimeResult(result: ApiResult<RuntimeStatus>) {
  if (result.ok) {
    status.value = result.value
    runtimeError.value = null
  } else {
    runtimeError.value = result.error.message
  }
}

function currentApplicationUpdatesRequest(epoch: number): boolean {
  return !rendererDisposed && applicationUpdatesOpen.value && epoch === applicationUpdatesEpoch
}

async function readApplicationUpdateRecovery() {
  const epoch = ++applicationUpdatesRecoveryEpoch
  const current = () =>
    !rendererDisposed && applicationUpdatesOpen.value && epoch === applicationUpdatesRecoveryEpoch
  applicationUpdatesRecovery.value = null
  applicationUpdatesRecoveryPending.value = true
  applicationUpdatesRecoveryError.value = null
  try {
    const updates = globalThis.window.api?.applicationUpdates
    if (!updates?.getRecoveryStatus) {
      throw new Error('Application update recovery status is unavailable.')
    }
    // This is the immutable Main startup observation, read once per dialog opening. Update
    // checks/downloads and their progress polling do not refresh or reinterpret this snapshot.
    const result = await updates.getRecoveryStatus()
    if (!current()) {
      return
    }
    if (!result.ok || !isApplicationUpdateRecoverySnapshot(result.value)) {
      throw new Error('Invalid application update recovery status.')
    }
    applicationUpdatesRecovery.value = structuredClone(result.value)
  } catch {
    if (current()) {
      applicationUpdatesRecoveryError.value =
        'Application update recovery status could not be read. Close and reopen this dialog to try again.'
    }
  } finally {
    if (current()) {
      applicationUpdatesRecoveryPending.value = false
    }
  }
}

function stopApplicationUpdatesPolling() {
  ++applicationUpdatesPollEpoch
  if (applicationUpdatesPollTimer !== null) {
    clearTimeout(applicationUpdatesPollTimer)
    applicationUpdatesPollTimer = null
  }
}

function pollApplicationUpdates(epoch: number) {
  stopApplicationUpdatesPolling()
  if (
    !currentApplicationUpdatesRequest(epoch) ||
    applicationUpdatesSnapshot.value?.status !== 'downloading'
  ) {
    return
  }
  const pollEpoch = applicationUpdatesPollEpoch
  // This is a UI refresh interval, not a transport retry or a download deadline.
  applicationUpdatesPollTimer = setTimeout(() => {
    applicationUpdatesPollTimer = null
    void (async () => {
      const current = () =>
        currentApplicationUpdatesRequest(epoch) && pollEpoch === applicationUpdatesPollEpoch
      try {
        const updates = globalThis.window.api?.applicationUpdates
        if (!updates?.getStatus) {
          throw new Error('Application update status is unavailable.')
        }
        const result = await updates.getStatus()
        if (!current()) {
          return
        }
        if (!result.ok) {
          applicationUpdatesError.value = result.error.message
          return
        }
        applicationUpdatesError.value = null
        applicationUpdatesSnapshot.value = result.value
        pollApplicationUpdates(epoch)
      } catch {
        if (current()) {
          applicationUpdatesError.value =
            'Could not read download progress. Close and reopen this dialog to try again.'
        }
      }
    })()
  }, 1000)
}

function applicationUpdateFailureMessage(error: ApiError): string {
  return error.code === 'APPLICATION_UPDATE_RECOVERY_REQUIRED'
    ? 'Application update recovery is required. Save your work, restart ImageGen Studio, then open Application Updates again.'
    : error.message
}

function clearApplicationUpdatePreview() {
  applicationUpdateInstallPreview.value = null
  applicationUpdatePreviewPending.value = false
  applicationUpdatePreviewError.value = null
  applicationUpdateInstallError.value = null
}

function clearApplicationRecoverySaveFeedback() {
  applicationRecoverySaveError.value = null
  applicationRecoverySaved.value = false
}

async function reviewApplicationUpdateInstallation(availableVersion: string) {
  if (
    !applicationUpdatesOpen.value ||
    !applicationUpdateRecoveryAllowsInstallation.value ||
    applicationUpdatesPending.value ||
    applicationUpdatePreviewPending.value ||
    applicationUpdateInstallPending.value ||
    windowClosePending.value ||
    applicationUpdatesSnapshot.value?.status !== 'downloaded' ||
    applicationUpdatesSnapshot.value.verification !== 'signed-release' ||
    applicationUpdatesSnapshot.value.availableVersion !== availableVersion
  ) {
    return
  }
  const epoch = ++applicationUpdatesEpoch
  stopApplicationUpdatesPolling()
  applicationUpdateInstallPreview.value = null
  applicationUpdatePreviewError.value = null
  applicationUpdateInstallError.value = null
  applicationUpdatePreviewPending.value = true
  try {
    const api = globalThis.window.api?.applicationUpdates
    if (!api?.reviewInstallation) {
      throw new Error('Preview unavailable')
    }
    const result = await api.reviewInstallation(availableVersion)
    if (!currentApplicationUpdatesRequest(epoch)) {
      return
    }
    if (result.ok && result.value.availableVersion === availableVersion) {
      applicationUpdateInstallPreview.value = result.value
    } else {
      applicationUpdatePreviewError.value = result.ok
        ? 'Could not review installation impact. Please try again.'
        : applicationUpdateFailureMessage(result.error)
    }
  } catch {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationUpdatePreviewError.value =
        'Could not review installation impact. Please try again.'
    }
  } finally {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationUpdatePreviewPending.value = false
    }
  }
}

function dismissApplicationUpdates(force = false) {
  if ((applicationUpdateInstallPending.value || applicationRecoverySavePending.value) && !force) {
    return
  }
  if (force) {
    applicationUpdatesTrigger = null
  }
  ++applicationUpdateInstallRequest
  applicationUpdateInstallPending.value = false
  applicationRecoverySavePending.value = false
  clearApplicationRecoverySaveFeedback()
  ++applicationUpdatesEpoch
  ++applicationUpdatesRecoveryEpoch
  stopApplicationUpdatesPolling()
  applicationUpdatesOpen.value = false
  applicationUpdatesPending.value = false
  applicationUpdatesDownloadPending.value = false
  clearApplicationUpdatePreview()
}

async function restoreApplicationUpdatesFocus() {
  if (applicationUpdatesOpen.value) {
    return
  }
  const trigger = applicationUpdatesTrigger
  applicationUpdatesTrigger = null
  const epoch = applicationUpdatesEpoch
  // Naive's trap can return to its mount-time element again on unmount.
  await nextTick()
  if (
    !rendererDisposed &&
    !windowClosePending.value &&
    !applicationUpdatesOpen.value &&
    epoch === applicationUpdatesEpoch &&
    trigger?.isConnected &&
    !trigger.disabled
  ) {
    trigger.focus({ preventScroll: true })
  }
}

async function saveApplicationRecovery(version: string) {
  if (
    !version ||
    rendererDisposed ||
    !applicationUpdatesOpen.value ||
    applicationUpdatesRecoveryPending.value ||
    applicationUpdatesRecoveryError.value !== null ||
    applicationUpdatesPending.value ||
    applicationUpdatesDownloadPending.value ||
    applicationUpdateInstallPending.value ||
    applicationRecoverySavePending.value ||
    applicationRecoverySaved.value ||
    windowClosePending.value ||
    applicationUpdateRecoverySaveVersion(
      applicationUpdatesSnapshot.value,
      applicationUpdatesRecovery.value,
    ) !== version
  ) {
    return
  }
  const requestedDownload = applicationUpdatesSnapshot.value?.status === 'downloaded'
  const epoch = ++applicationUpdatesEpoch
  applicationRecoverySavePending.value = true
  clearApplicationRecoverySaveFeedback()
  const failure = 'The recovery AppImage could not be saved. Try again.'
  try {
    const updates = globalThis.window.api?.applicationUpdates
    const result = await updates?.saveRecovery?.(version)
    if (!currentApplicationUpdatesRequest(epoch)) {
      return
    }
    if (result?.ok && isApplicationUpdateRecoverySaveResult(result.value)) {
      applicationRecoverySaved.value = result.value.status === 'saved'
    } else {
      applicationRecoverySaveError.value = result && !result.ok ? result.error.message : failure
      if (
        requestedDownload &&
        updates?.getStatus &&
        result &&
        !result.ok &&
        (result.error.code === 'APPLICATION_UPDATE_RECOVERY_STALE' ||
          result.error.code === 'APPLICATION_UPDATE_RECOVERY_UNAVAILABLE')
      ) {
        // Main can retire the downloaded artifact while refusing publication.
        // Read its settled state without starting a new publisher check.
        try {
          const status = await updates.getStatus()
          if (
            currentApplicationUpdatesRequest(epoch) &&
            status.ok &&
            isApplicationUpdateSnapshot(status.value) &&
            status.value.availableVersion === version &&
            status.value.verification === 'signed-release' &&
            status.value.status === 'download-error'
          ) {
            applicationUpdatesSnapshot.value = status.value
            applicationRecoverySaveError.value =
              'The verified download is no longer available. Download it again before saving.'
          }
        } catch {
          // Keep the original Save diagnostic if the status read fails.
        }
      }
    }
  } catch {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationRecoverySaveError.value = failure
    }
  } finally {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationRecoverySavePending.value = false
    }
  }
}

async function installApplicationUpdate(availableVersion: string) {
  if (
    rendererDisposed ||
    !applicationUpdatesOpen.value ||
    !applicationUpdateRecoveryAllowsInstallation.value ||
    applicationUpdatesPending.value ||
    applicationUpdatePreviewPending.value ||
    applicationUpdateInstallPending.value ||
    windowClosePending.value ||
    applicationUpdatesSnapshot.value?.status !== 'downloaded' ||
    applicationUpdatesSnapshot.value.verification !== 'signed-release' ||
    applicationUpdatesSnapshot.value.availableVersion !== availableVersion ||
    applicationUpdateInstallPreview.value?.availableVersion !== availableVersion ||
    !applicationUpdateInstallPreview.value.installationAvailable
  ) {
    return
  }
  const request = ++applicationUpdateInstallRequest
  const current = () => !rendererDisposed && request === applicationUpdateInstallRequest
  const failed = (message: string) => {
    clearApplicationUpdatePreview()
    applicationUpdateInstallError.value = message
    applicationUpdateInstallPending.value = false
  }
  stopApplicationUpdatesPolling()
  applicationUpdateInstallPending.value = true
  applicationUpdateInstallError.value = null
  try {
    const updates = globalThis.window.api?.applicationUpdates
    if (!updates?.install) {
      throw new Error('Application installation is unavailable.')
    }
    const result = await updates.install(availableVersion)
    if (!current()) {
      return
    }
    if (
      !result.ok ||
      result.value.availableVersion !== availableVersion ||
      result.value.status !== 'close-requested'
    ) {
      failed(
        result.ok
          ? 'The application could not start installation. Review the update and try again.'
          : applicationUpdateFailureMessage(result.error),
      )
    }
    // close-requested is not an installation/startup acknowledgement. Keep preflight controls
    // sealed until the normal before-window-close event dismisses this presentation. Its Cancel
    // release restores ordinary editing without retaining any automatic installation intent.
  } catch {
    if (current()) {
      failed('The application could not start installation. Review the update and try again.')
    }
  }
}

async function checkApplicationUpdates(readCurrentVersion = false) {
  if (
    !applicationUpdatesOpen.value ||
    applicationUpdatesPending.value ||
    applicationUpdateInstallPending.value ||
    applicationRecoverySavePending.value ||
    applicationUpdatesSnapshot.value?.status === 'downloading' ||
    windowClosePending.value
  ) {
    return
  }
  const epoch = ++applicationUpdatesEpoch
  stopApplicationUpdatesPolling()
  applicationUpdatesPending.value = true
  clearApplicationUpdatePreview()
  clearApplicationRecoverySaveFeedback()
  applicationUpdatesError.value = null
  try {
    const updates = globalThis.window.api?.applicationUpdates
    if (!updates?.getStatus || !updates?.check) {
      applicationUpdatesSnapshot.value = null
      return
    }
    if (readCurrentVersion) {
      const statusResult = await updates.getStatus()
      if (!currentApplicationUpdatesRequest(epoch)) {
        return
      }
      if (!statusResult.ok) {
        applicationUpdatesError.value = statusResult.error.message
        return
      }
      applicationUpdatesSnapshot.value = statusResult.value
      if (['download-error', 'downloaded', 'downloading'].includes(statusResult.value.status)) {
        pollApplicationUpdates(epoch)
        return
      }
    }
    const result = await updates.check()
    if (!currentApplicationUpdatesRequest(epoch)) {
      return
    }
    if (result.ok) {
      applicationUpdatesSnapshot.value = result.value
      pollApplicationUpdates(epoch)
    } else {
      applicationUpdatesError.value = result.error.message
    }
  } catch {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationUpdatesError.value =
        'The application could not check for updates. Please try again.'
    }
  } finally {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationUpdatesPending.value = false
    }
  }
}

async function downloadApplicationUpdate(availableVersion: string) {
  const previous = applicationUpdatesSnapshot.value
  if (
    !applicationUpdatesOpen.value ||
    applicationUpdatesPending.value ||
    applicationUpdateInstallPending.value ||
    applicationRecoverySavePending.value ||
    windowClosePending.value ||
    !previous ||
    previous.availableVersion !== availableVersion ||
    !['available', 'download-error', 'downloaded'].includes(previous.status)
  ) {
    return
  }
  const epoch = ++applicationUpdatesEpoch
  stopApplicationUpdatesPolling()
  applicationUpdatesPending.value = true
  applicationUpdatesDownloadPending.value = true
  clearApplicationUpdatePreview()
  clearApplicationRecoverySaveFeedback()
  applicationUpdatesError.value = null
  applicationUpdatesSnapshot.value = {
    ...previous,
    downloadedBytes: null,
    status: 'downloading',
    totalBytes: null,
  }
  try {
    const updates = globalThis.window.api?.applicationUpdates
    if (!updates?.download) {
      throw new Error('Application update download is unavailable.')
    }
    const operation = updates.download(availableVersion)
    pollApplicationUpdates(epoch)
    const result = await operation
    if (!currentApplicationUpdatesRequest(epoch)) {
      return
    }
    stopApplicationUpdatesPolling()
    if (result.ok) {
      applicationUpdatesError.value = null
      applicationUpdatesSnapshot.value = result.value
    } else {
      applicationUpdatesError.value = result.error.message
      applicationUpdatesSnapshot.value = previous
    }
  } catch {
    if (currentApplicationUpdatesRequest(epoch)) {
      stopApplicationUpdatesPolling()
      applicationUpdatesSnapshot.value = previous
      applicationUpdatesError.value =
        'The application could not download the update. Please try again.'
    }
  } finally {
    if (currentApplicationUpdatesRequest(epoch)) {
      applicationUpdatesPending.value = false
      applicationUpdatesDownloadPending.value = false
      pollApplicationUpdates(epoch)
    }
  }
}

function openApplicationUpdates(trigger: HTMLButtonElement | null) {
  if (
    rendererDisposed ||
    windowClosePending.value ||
    applicationUpdatesOpen.value ||
    applicationUpdateInstallPending.value
  ) {
    return
  }
  applicationUpdatesTrigger = trigger
  applicationUpdatesOpen.value = true
  clearApplicationUpdatePreview()
  applicationUpdatesSnapshot.value = null
  applicationUpdatesError.value = null
  void readApplicationUpdateRecovery()
  void checkApplicationUpdates(true)
}

function applyRuntimeSetupFailure(action: RuntimeSetupMode, result: { error: ApiError }) {
  if (
    action === 'repair' &&
    status.value?.kind === 'ready' &&
    status.value.outpaintInfill === 'needs-repair' &&
    result.error.code === 'RUNTIME_INSTALL_UNAVAILABLE'
  ) {
    // A refused setup does not change ordinary readiness; connection/status errors still block it.
    runtimeActionError.value = result.error.message
  } else {
    runtimeError.value = result.error.message
  }
}

async function dismissRuntimeSetup() {
  if (runtimeSetupSubmitting.value) {
    return
  }
  const epoch = ++runtimeSetupEpoch
  const trigger = runtimeSetupTrigger
  runtimeSetupTrigger = null
  runtimeSetupOpen.value = false
  runtimeSetupReview.value = null
  const previewSettled = runtimeSetupPreviewSettled
  try {
    const result = await globalThis.window.api?.runtime.discardInstallationReview()
    if (!rendererDisposed && epoch === runtimeSetupEpoch && result && !result.ok) {
      runtimeError.value = result.error.message
    }
  } catch (cause) {
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      runtimeError.value = errorMessage(cause)
    }
  } finally {
    // Do not let a late dismissal revoke a newly opened review, or overlap the old preview.
    await previewSettled
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      runtimePending.value = null
      // Naive can attempt to return focus while the notice button is still disabled.
      await nextTick()
      const active = document.activeElement
      if (
        !rendererDisposed &&
        epoch === runtimeSetupEpoch &&
        !windowClosePending.value &&
        trigger?.isConnected &&
        !trigger.disabled &&
        (active === document.body || active?.closest('.runtime-setup-modal'))
      ) {
        trigger.focus({ preventScroll: true })
      }
    }
  }
}

function runtimeSetupActive(operation: RuntimeSetupProgress): boolean {
  return operation.state === 'running' || operation.state === 'cancelling'
}

function clearRuntimeSetupControl(operationId: string) {
  if (runtimeSetupOperationId !== operationId) {
    return
  }
  runtimeSetupFinishedOperationId = operationId
  runtimeSetupOperationId = null
  runtimeSetupResponsePendingFor = null
  runtimeSetupProgress.value = null
  runtimeSetupCancelPending.value = false
  runtimeSetupOperationError.value = null
  runtimeSetupReview.value = null
  runtimeSetupTrigger = null
  runtimeSetupOpen.value = false
  runtimeSetupSubmitting.value = false
  runtimePending.value = null
  variantDiagnosticsEpoch.value += 1
}

async function finishObservedRuntimeSetup(operation: RuntimeSetupProgress) {
  const operationId = operation.operationId
  if (runtimeSetupOperationId !== operationId || runtimeSetupResponsePendingFor === operationId) {
    return
  }
  clearRuntimeSetupControl(operationId)
  const epoch = ++runtimeSetupEpoch
  runtimePending.value = 'check'
  if (operation.state === 'recovery-required') {
    runtimeError.value = 'Runtime setup needs recovery. Check runtime status before trying again.'
  } else if (operation.state === 'failed') {
    runtimeError.value =
      'Image setup could not be completed. Check runtime status before trying again.'
  }
  try {
    const runtimeApi = globalThis.window.api?.runtime
    if (!runtimeApi) {
      throw new Error('The desktop application connection is unavailable.')
    }
    const result = await runtimeApi.getStatus()
    if (rendererDisposed || epoch !== runtimeSetupEpoch || runtimeSetupOperationId !== null) {
      return
    }
    applyRuntimeResult(result)
    switch (operation.state) {
      case 'canceled': {
        globalNotice.value = 'Runtime setup was canceled.'

        break
      }
      case 'failed': {
        runtimeError.value =
          'Image setup could not be completed. Check runtime status before trying again.'

        break
      }
      case 'recovery-required': {
        runtimeError.value =
          'Runtime setup needs recovery. Check runtime status before trying again.'

        break
      }
      // No default
    }
  } catch (cause) {
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      runtimeError.value = errorMessage(cause)
    }
  } finally {
    if (!rendererDisposed && epoch === runtimeSetupEpoch && runtimeSetupOperationId === null) {
      runtimePending.value = null
    }
  }
}

function updateRuntimeSetupProgress(snapshot: RuntimeSetupProgressSnapshot) {
  if (rendererDisposed || snapshot.revision <= runtimeSetupProgressRevision) {
    return
  }
  runtimeSetupProgressRevision = snapshot.revision
  const operation = snapshot.operation
  if (!operation || operation.operationId === runtimeSetupFinishedOperationId) {
    return
  }
  if (runtimeSetupActive(operation)) {
    if (runtimeSetupOperationId !== operation.operationId) {
      // A trusted current snapshot can restore accepted work after reload. An older invoke's
      // reply/finalizer must not close this new operation's dialog.
      ++runtimeSetupEpoch
      runtimeSetupFinishedOperationId = runtimeSetupOperationId
      runtimeSetupOperationId = operation.operationId
      runtimeSetupResponsePendingFor = null
      runtimeSetupReview.value = null
      runtimeSetupCancelPending.value = false
      runtimeSetupOperationError.value = null
    }
    runtimeSetupMode.value = operation.mode
    runtimeSetupProgress.value = operation
    runtimeSetupSubmitting.value = true
    runtimeSetupOpen.value = true
    runtimePending.value = operation.mode
  } else if (runtimeSetupOperationId === operation.operationId) {
    runtimeSetupProgress.value = operation
    void finishObservedRuntimeSetup(operation)
  }
}

async function cancelRuntimeSetupOperation() {
  const operation = runtimeSetupProgress.value
  const operationId = runtimeSetupOperationId
  if (
    !runtimeSetupSubmitting.value ||
    runtimeSetupCancelPending.value ||
    !operation ||
    !operationId ||
    operation.operationId !== operationId ||
    operation.state !== 'running'
  ) {
    return
  }
  const epoch = runtimeSetupEpoch
  runtimeSetupCancelPending.value = true
  runtimeSetupOperationError.value = null
  try {
    const runtimeApi = globalThis.window.api?.runtime
    if (!runtimeApi?.cancelInstallation) {
      throw new Error('Runtime cancellation is unavailable in this build.')
    }
    const result = await runtimeApi.cancelInstallation(operationId)
    if (
      rendererDisposed ||
      epoch !== runtimeSetupEpoch ||
      runtimeSetupOperationId !== operationId
    ) {
      return
    }
    if (result.ok) {
      updateRuntimeSetupProgress(result.value)
    } else {
      runtimeSetupOperationError.value = result.error.message
    }
  } catch (cause) {
    if (
      !rendererDisposed &&
      epoch === runtimeSetupEpoch &&
      runtimeSetupOperationId === operationId
    ) {
      runtimeSetupOperationError.value = errorMessage(cause)
    }
  } finally {
    if (
      !rendererDisposed &&
      epoch === runtimeSetupEpoch &&
      runtimeSetupOperationId === operationId
    ) {
      runtimeSetupCancelPending.value = false
    }
  }
}

async function confirmRuntimeSetup() {
  const review = runtimeSetupReview.value
  if (
    !runtimeSetupOpen.value ||
    runtimeSetupSubmitting.value ||
    !review ||
    review.mode !== runtimeSetupMode.value ||
    runtimePending.value !== review.mode
  ) {
    return
  }
  // Capture consent once, before yielding. Main remains the authority for token/currentness.
  runtimeSetupSubmitting.value = true
  runtimeSetupOperationId = review.token
  runtimeSetupResponsePendingFor = review.token
  runtimeSetupProgress.value = null
  runtimeSetupCancelPending.value = false
  runtimeSetupOperationError.value = null
  const epoch = runtimeSetupEpoch
  try {
    const runtimeApi = globalThis.window.api?.runtime
    if (!runtimeApi) {
      throw new Error('The desktop application connection is unavailable.')
    }
    const result = await runtimeApi[review.mode](review.token)
    if (
      rendererDisposed ||
      epoch !== runtimeSetupEpoch ||
      runtimeSetupOperationId !== review.token
    ) {
      return
    }
    if (result.ok) {
      applyRuntimeResult(result)
    } else if (result.error.code === 'RUNTIME_INSTALL_CANCELED') {
      const statusResult = await runtimeApi.getStatus()
      if (
        rendererDisposed ||
        epoch !== runtimeSetupEpoch ||
        runtimeSetupOperationId !== review.token
      ) {
        return
      }
      applyRuntimeResult(statusResult)
      globalNotice.value = 'Runtime setup was canceled.'
    } else {
      applyRuntimeSetupFailure(review.mode, result)
    }
  } catch (cause) {
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      runtimeError.value = errorMessage(cause)
    }
  } finally {
    if (
      !rendererDisposed &&
      epoch === runtimeSetupEpoch &&
      runtimeSetupOperationId === review.token
    ) {
      clearRuntimeSetupControl(review.token)
    }
  }
}

async function runRuntimeAction(action: 'check' | 'install' | 'repair', event?: MouseEvent) {
  if (runtimePending.value !== null) {
    return
  }
  runtimePending.value = action
  if (
    action !== 'repair' ||
    status.value?.kind !== 'ready' ||
    status.value.outpaintInfill !== 'needs-repair'
  ) {
    runtimeError.value = null
  }
  runtimeActionError.value = null
  const epoch = ++runtimeSetupEpoch
  try {
    const runtimeApi = globalThis.window.api?.runtime
    if (!runtimeApi) {
      runtimeError.value = 'The desktop application connection is unavailable.'
      return
    }
    if (action === 'check') {
      const result = await runtimeApi.getStatus()
      if (!rendererDisposed && epoch === runtimeSetupEpoch) {
        applyRuntimeResult(result)
      }
    } else {
      const trigger = event?.currentTarget
      runtimeSetupTrigger = trigger instanceof HTMLButtonElement ? trigger : null
      runtimeSetupMode.value = action
      runtimeSetupReview.value = null
      runtimeSetupOpen.value = true
      const preview = runtimeApi.previewInstallation(action)
      const settled = preview.then(
        () => undefined,
        () => undefined,
      )
      runtimeSetupPreviewSettled = settled
      try {
        const result = await preview
        if (rendererDisposed || epoch !== runtimeSetupEpoch) {
          return
        }
        if (!result.ok) {
          runtimeSetupOpen.value = false
          applyRuntimeSetupFailure(action, result)
        } else if (result.value.mode !== action) {
          await dismissRuntimeSetup()
          if (!rendererDisposed) {
            runtimeError.value = 'Review image generation setup again before continuing.'
          }
        } else {
          runtimeSetupReview.value = result.value
        }
      } finally {
        if (runtimeSetupPreviewSettled === settled) {
          runtimeSetupPreviewSettled = null
        }
      }
    }
  } catch (cause) {
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      runtimeSetupOpen.value = false
      runtimeError.value = errorMessage(cause)
    }
  } finally {
    if (!rendererDisposed && epoch === runtimeSetupEpoch) {
      if (!runtimeSetupOpen.value) {
        runtimeSetupTrigger = null
        runtimePending.value = null
      }
      variantDiagnosticsEpoch.value += 1
    }
  }
}

function onAppKeydown(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    (!event.ctrlKey && !event.metaKey) ||
    event.altKey
  ) {
    return
  }
  const tab = activeTab.value
  if (
    !tab ||
    tab.relocationPending ||
    presetModelHandoff.value?.origin === 'comparison' ||
    modelManagerOpen.value ||
    presetManagerOpen.value ||
    presetApplyOpen.value ||
    applicationUpdatesOpen.value ||
    runtimeSetupOpen.value ||
    showNewProject.value ||
    showAddWorkspace.value ||
    showProjectTrashAction.value ||
    showMoveProject.value ||
    showRenameProject.value ||
    showWorkspaceSettings.value ||
    showRemoveWorkspace.value ||
    showRemoveMissingProject.value ||
    importDialogVisible.value ||
    recoveryDecision.value ||
    closingTabId.value ||
    pendingAcceptance.value ||
    pendingGeneration.value
  ) {
    return
  }
  const target = event.target instanceof Element ? event.target : null
  if (target?.closest('[role="dialog"]')) {
    return
  }
  const key = event.key.toLowerCase()
  if (key === 's' && !event.shiftKey) {
    event.preventDefault()
    void saveProject(tab.id)
    return
  }
  const action =
    key === 'z' && !event.shiftKey
      ? 'undo'
      : (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)
        ? 'redo'
        : null
  if (!action) {
    return
  }
  if (
    target?.closest('input, textarea, [contenteditable="true"]') &&
    !target.closest('.prompt-editor .cm-content')
  ) {
    return
  }
  event.preventDefault()
  void runProjectHistoryAction(tab.id, action)
}

function updateGenerationProgress(snapshot: GenerationProgressSnapshot): void {
  if (!rendererDisposed && snapshot.revision >= generationProgress.value.revision) {
    generationProgress.value = snapshot
  }
}

onMounted(() => {
  try {
    unsubscribeProgress =
      globalThis.window.api?.projects.onGenerationProgress(updateGenerationProgress)
    void apiValue(() => projectApi().getGenerationProgress())
      .then(updateGenerationProgress)
      .catch((cause) => {
        globalNotice.value = errorMessage(cause)
      })
  } catch (cause) {
    globalNotice.value = errorMessage(cause)
  }
  try {
    unsubscribeModelInstall = globalThis.window.api?.models.onInstallChanged((job) => {
      if (job.status === 'completed') {
        void refreshModelCatalog()
      }
    })
    unsubscribeModelCatalog = globalThis.window.api?.models.onCatalogChanged(() => {
      void refreshModelCatalog()
    })
  } catch (cause) {
    modelCatalogError.value = errorMessage(cause)
  }
  try {
    const runtimeApi = globalThis.window.api?.runtime
    // Older explicit prototype API fixtures may not implement setup observation. The shipped
    // preload supplies both methods; observation never starts or cancels an operation.
    unsubscribeSetupProgress = runtimeApi?.onInstallationProgressChanged?.(
      updateRuntimeSetupProgress,
    )
    if (runtimeApi?.getInstallationProgress) {
      const observedRevision = runtimeSetupProgressRevision
      void runtimeApi
        .getInstallationProgress()
        .then((result) => {
          if (result.ok) {
            updateRuntimeSetupProgress(result.value)
          } else if (!rendererDisposed && runtimeSetupProgressRevision === observedRevision) {
            globalNotice.value = result.error.message
          }
        })
        .catch((cause) => {
          if (!rendererDisposed && runtimeSetupProgressRevision === observedRevision) {
            globalNotice.value = errorMessage(cause)
          }
        })
    }
  } catch (cause) {
    globalNotice.value = errorMessage(cause)
  }
  try {
    unsubscribeStatus = globalThis.window.api?.runtime.onStatusChanged((nextStatus) => {
      status.value = nextStatus
      variantDiagnosticsEpoch.value += 1
      if (nextStatus.kind === 'ready') {
        runtimeError.value = null
        runtimeActionError.value = null
      }
      for (const tab of projectTabs.value) {
        void refreshGenerationState(tab.id)
      }
    })
  } catch (cause) {
    runtimeError.value = errorMessage(cause)
  }
  try {
    unsubscribeProjectTabs = globalThis.window.api?.projects.onTabsChanged(reconcileProjectTabs)
  } catch (cause) {
    homeError.value = errorMessage(cause)
  }
  try {
    unsubscribeGeneration =
      globalThis.window.api?.projects.onGenerationChanged(refreshOpenGeneration)
  } catch (cause) {
    globalNotice.value = errorMessage(cause)
  }
  try {
    unsubscribeBeforeWindowClose = globalThis.window.api?.projects.onBeforeWindowClose(
      async (setDecisionPending) => {
        windowClosePending.value = true
        dismissApplicationUpdates(true)
        if (
          pendingSmartReview.value &&
          !generationCommitting.value &&
          !acceptanceCommitting.value
        ) {
          cancelSmartReview()
        }
        queueResultNavigator.cancel()
        if (pendingAcceptance.value && !acceptanceCommitting.value) {
          cancelAcceptance()
        }
        if (pendingGeneration.value) {
          if (!generationCommitting.value) {
            keepGenerationResults()
          } else {
            pendingGeneration.value = null
            generationConfirmationNotice.value = null
          }
        }
        try {
          await presetManager.value?.prepareWindowClose(setDecisionPending)
          if (Object.values(draftValidity.value).includes(false)) {
            throw new Error('Correct invalid generation settings before closing the app.')
          }
          await regionalPromptSync.flushAll()
          await draftSync.flushAll()
          for (const tab of projectTabs.value) {
            if (tab.relocationPending) {
              if (projectHasPendingDraft(tab.id)) {
                throw new Error('Resolve the pending Project draft before closing the app.')
              }
              continue
            }
            replaceTab(await apiValue(() => projectApi().sealPromptHistory(tab.id)))
            rotatePromptHistoryGroup(tab.id)
          }
        } catch (cause) {
          windowClosePending.value = false
          if (errorMessage(cause) !== WINDOW_CLOSE_CANCELED_MESSAGE) {
            globalNotice.value = `Window close was canceled. ${errorMessage(cause)}`
          }
          throw cause
        }
      },
      () => {
        windowClosePending.value = false
      },
    )
  } catch (cause) {
    globalNotice.value = errorMessage(cause)
  }
  try {
    const projects = globalThis.window.api?.projects
    if (
      typeof projects?.onLaunchImportAvailable === 'function' &&
      typeof projects.takeLaunchImport === 'function'
    ) {
      unsubscribeLaunchImport = projects.onLaunchImportAvailable(requestLaunchImport)
      requestLaunchImport()
    }
  } catch (cause) {
    homeError.value = errorMessage(cause)
  }
  globalThis.window.addEventListener('keydown', onAppKeydown)
  void runRuntimeAction('check')
  void refreshHome()
})

onBeforeUnmount(() => {
  ++applicationUpdatesEpoch
  ++applicationUpdatesRecoveryEpoch
  stopApplicationUpdatesPolling()
  if (runtimeSetupOpen.value && !runtimeSetupSubmitting.value) {
    void dismissRuntimeSetup()
  }
  ++runtimeSetupEpoch
  ++presetCreateEpoch
  currentSmartPresetReturnFocus = null
  ++presetCatalogEpoch
  ++presetOpeningEpoch
  smartPresetReader.invalidate()
  pendingSmartPresetOwner = null
  presetApplyReturnFocus = null
  rendererDisposed = true
  for (const tab of projectTabs.value) {
    regionalPromptSync.forget(tab.id)
  }
  patchFreshnessReader.dispose()
  cancelAcceptedHistoryNavigation()
  queueResultNavigator.cancel()
  pendingGeneration.value = null
  generationConfirmationNotice.value = null
  for (const tabId of exportFeedbackTimers.keys()) {
    stopExportFeedbackTimer(tabId)
  }
  unsubscribeModelInstall?.()
  unsubscribeModelCatalog?.()
  unsubscribeStatus?.()
  unsubscribeSetupProgress?.()
  unsubscribeLaunchImport?.()
  unsubscribeProjectTabs?.()
  unsubscribeBeforeWindowClose?.()
  unsubscribeGeneration?.()
  unsubscribeProgress?.()
  globalThis.window.removeEventListener('keydown', onAppKeydown)
})
</script>

<template>
  <NConfigProvider :theme="darkTheme" :themeOverrides="imageGenNaiveTheme">
    <div
      class="app-shell"
      :inert="
        presetModelHandoff?.origin === 'new-project' || presetModelHandoff?.origin === 'comparison'
      "
    >
      <AppChrome
        :canExportImage="
          Boolean(activeTab) &&
          !activeTab?.relocationPending &&
          pendingProjectAction === null &&
          !windowClosePending &&
          !reloadRequiredIds.has(activeTab?.id ?? '')
        "
        :canRedo="
          Boolean(activeTab?.canRedo) &&
          pendingProjectAction === null &&
          !windowClosePending &&
          !reloadRequiredIds.has(activeTab?.id ?? '')
        "
        :canUndo="
          Boolean(activeTab?.canUndo) &&
          pendingProjectAction === null &&
          !windowClosePending &&
          !reloadRequiredIds.has(activeTab?.id ?? '')
        "
        :homeOpen
        :projectActive="Boolean(activeTab)"
        @acceptedResults="openSavedAcceptedResults"
        @applicationUpdates="openApplicationUpdates"
        @exportImage="exportProjectImage"
        @home="openHome"
        @models="openModelManager()"
        @presets="openPresetManager"
        @queue="openGenerationQueue"
        @redo="runActiveProjectHistoryAction('redo')"
        @undo="runActiveProjectHistoryAction('undo')"
      />
      <nav aria-label="Open documents" class="document-tabs" role="tablist">
        <div
          v-if="homeOpen"
          aria-label="Home"
          :aria-selected="activeDocument === 'home'"
          class="document-tab"
          :class="{ 'document-tab--active': activeDocument === 'home' }"
          role="tab"
          tabindex="0"
          @click="activateDocument('home')"
          @keydown="onTabKeydown($event, 'home')"
        >
          <NIcon :component="HomeIcon" />
          <span>Home</span>
          <NButton
            aria-label="Close Home"
            circle
            class="tab-close"
            quaternary
            size="tiny"
            @click.stop="closeHome"
          >
            <template v-slot:icon><NIcon :component="XIcon" /></template>
          </NButton>
        </div>
        <div
          v-for="tab of projectTabs"
          :key="tab.id"
          :aria-label="tab.title"
          :aria-selected="activeDocument === tab.id"
          class="document-tab"
          :class="{ 'document-tab--active': activeDocument === tab.id }"
          role="tab"
          tabindex="0"
          @click="activateDocument(tab.id)"
          @keydown="onTabKeydown($event, tab.id)"
        >
          <span
            v-if="projectTabWorkspace(tab)"
            aria-hidden="true"
            class="project-marker"
            :class="`project-marker--${projectTabWorkspace(tab)?.color}`"
            :data-workspace-id="tab.workspaceId"
            :title="projectTabWorkspace(tab)?.displayName"
          />
          <span class="tab-title" :title="tab.title">{{ tab.title }}</span>
          <span v-if="tab.dirty" aria-label="Unsaved changes" class="tab-dirty">•</span>
          <NButton
            :aria-label="`Close ${tab.title}`"
            circle
            class="tab-close"
            :disabled="pendingProjectAction !== null || windowClosePending"
            quaternary
            size="tiny"
            @click.stop="requestClose(tab.id)"
          >
            <template v-slot:icon><NIcon :component="XIcon" /></template>
          </NButton>
        </div>
      </nav>

      <main class="app-stage">
        <ApplicationUpdatesModal
          v-model:show="applicationUpdatesOpen"
          :downloading="applicationUpdatesDownloadPending"
          :error="applicationUpdatesError"
          :installError="applicationUpdateInstallError"
          :installPending="applicationUpdateInstallPending"
          :installPreview="applicationUpdateInstallPreview"
          :pending="applicationUpdatesPending"
          :previewError="applicationUpdatePreviewError"
          :previewPending="applicationUpdatePreviewPending"
          :recovery="applicationUpdatesRecovery"
          :recoveryError="applicationUpdatesRecoveryError"
          :recoveryPending="applicationUpdatesRecoveryPending"
          :recoverySaveError="applicationRecoverySaveError"
          :recoverySavePending="applicationRecoverySavePending"
          :recoverySaved="applicationRecoverySaved"
          :snapshot="applicationUpdatesSnapshot"
          @afterLeave="restoreApplicationUpdatesFocus"
          @check="checkApplicationUpdates()"
          @dismiss="dismissApplicationUpdates"
          @download="downloadApplicationUpdate"
          @install="installApplicationUpdate"
          @reviewInstallation="reviewApplicationUpdateInstallation"
          @saveRecovery="saveApplicationRecovery"
        />
        <RuntimeSetupModal
          v-model:show="runtimeSetupOpen"
          :cancelPending="runtimeSetupCancelPending"
          :error="runtimeSetupOperationError"
          :mode="runtimeSetupMode"
          :progress="runtimeSetupProgress"
          :review="runtimeSetupReview"
          :submitting="runtimeSetupSubmitting"
          @cancelOperation="cancelRuntimeSetupOperation"
          @confirm="confirmRuntimeSetup"
          @dismiss="dismissRuntimeSetup"
        />
        <RuntimeNotice
          v-if="showRuntimeNotice"
          :error="runtimeError ?? runtimeActionError"
          :pending="runtimePending"
          :status="status?.kind === 'ready' && runtimeError ? null : status"
          @check="runRuntimeAction('check')"
          @install="runRuntimeAction('install', $event)"
          @repair="runRuntimeAction('repair', $event)"
        />
        <NAlert
          v-if="globalNotice"
          class="global-notice"
          closable
          type="warning"
          @close="globalNotice = null"
        >
          {{ globalNotice }}
        </NAlert>
        <HomeView
          v-if="activeDocument === 'home' && homeOpen"
          ref="homeView"
          v-model:browserPaneSize="homeBrowserPaneSize"
          v-model:inspectorCollapsed="homeInspectorCollapsed"
          v-model:search="homeProjectSearch"
          v-model:selectedProjectId="homeSelectedProjectId"
          v-model:sidebarPaneSize="homeSidebarPaneSize"
          v-model:sort="homeProjectSort"
          v-model:status="homeProjectStatus"
          v-model:viewMode="homeViewMode"
          v-model:workspaceId="browseWorkspaceId"
          :busy="pendingProjectAction !== null || windowClosePending"
          :error="homeError"
          :hasGenerationModel="homeHasGenerationModel"
          :loading="projectsLoading"
          :modelCatalogError
          :openProjectIds="projectTabs.map(({ id }) => id)"
          :pendingAction="pendingHomeAction"
          :projects
          :trashError
          :trashLoading
          :trashProjects
          :trashView="selectedTrashView"
          :workspaces
          :workspacesError
          :workspacesLoading
          @addWorkspace="beginAddWorkspace"
          @browseProjects="
            selectWorkspace(null, !hasCompleteHomeCatalog && initialHomeWorkspaceId === null)
          "
          @browseTrash="selectTrash"
          @createProject="beginNewProject"
          @deleteProject="beginDeleteProject"
          @importProject="selectImport"
          @locateProject="locateProject"
          @locateWorkspace="locateWorkspace"
          @manageModels="openModelManager()"
          @managePresets="openPresetManager"
          @moveProject="beginMoveProject"
          @openProject="openHomeProject"
          @rebuildPreview="rebuildProjectPreview"
          @refresh="refreshHome"
          @removeMissingProject="beginRemoveMissingProject"
          @removeWorkspace="beginWorkspaceRemoval"
          @renameProject="beginRenameProject"
          @restoreProject="restoreTrashedProject"
          @revealProject="revealProject"
          @revealWorkspace="revealWorkspace"
          @trashProject="beginTrashProject"
          @workspaceSettings="beginWorkspaceSettings"
        />
        <div v-else-if="activeTab" class="project-document">
          <NAlert
            v-if="imageExportNotice?.tabId === activeTab.id"
            closable
            type="success"
            @close="imageExportNotice = null"
          >
            {{ imageExportNotice.message }}
          </NAlert>
          <ProjectView
            :key="activeTab.id"
            ref="projectView"
            v-model:imagesPerClick="activeImagesPerClick"
            v-model:selectedLayerId="activeSelectedLayerId"
            :acceptedHistoryFocus="
              acceptedHistoryFocus?.projectKey === activeTab.id ? acceptedHistoryFocus : null
            "
            :busy="
              pendingProjectAction !== null ||
              windowClosePending ||
              Boolean(activeTab.relocationPending)
            "
            class="project-export-view"
            :draftPending="Boolean(generationDraftOverlays[activeDraftOwnerKey])"
            :error="
              activeTab.relocationPending
                ? 'This Project has a pending file operation. Finish it from Home to continue editing. You can also close this tab.'
                : (tabErrors[activeTab.id] ?? null)
            "
            :exportFeedback="exportFeedbackByTab[activeTab.id] ?? null"
            :generationCanceling="generationCanceling[activeTab.id] ?? false"
            :generationDraft="activeGenerationDraft ?? activeTab.generationDraft"
            :generationError="generationStateErrors[activeTab.id] ?? null"
            :generationNotice="generationNotices[activeTab.id] ?? null"
            :generationProgress
            :generationResultFocus="generationResultFocusByTab[activeTab.id] ?? null"
            :generationResults="generationResultsByTab[activeTab.id] ?? null"
            :generationResultsError="generationResultsErrors[activeTab.id] ?? null"
            :generationResultsLoading="generationResultsLoading[activeTab.id] ?? false"
            :generationState="generationStatesByTab[activeTab.id] ?? null"
            :generationStateLoading="generationStateLoading[activeTab.id] ?? false"
            :generationSubmitting="
              pendingProjectAction?.kind === 'generate' &&
              pendingProjectAction.tabId === activeTab.id &&
              generationCommitting
            "
            :historyDraftPending="projectHasPendingDraft(activeTab.id)"
            :maskDraftPending="projectHasPendingDraft(activeTab.id)"
            :modelCatalog
            :modelCatalogError
            :modelCatalogLoaded
            :modelCatalogLoading
            :patchFreshness
            :pending="activeTabPending"
            :presets="presetCatalog"
            :presetsError="presetCatalogError"
            :presetsLoading="presetCatalogLoading"
            :projectGenerationDraft="
              generationDraftOverlays[activeTab.id] ?? activeTab.generationDraft
            "
            :promptHistoryEpoch="promptHistoryEpochs[activeTab.id] ?? 0"
            :regionalPromptError="regionalPromptErrors[activeTab.id] ?? null"
            :regionalPromptInputBlocked="generationDraftPending(activeTab.id)"
            :regionalPromptOverlays="regionalPromptOverlays[activeTab.id]"
            :regionalPromptPending="Boolean(regionalPromptOverlays[activeTab.id])"
            :reloadRequired="reloadRequiredIds.has(activeTab.id)"
            :runtimeUnavailableReason
            :saveNotice="saveNotices[activeTab.id] ?? null"
            :smartPatchResults="smartPatchResultsByTab[activeTab.id] ?? null"
            :smartPatchResultsError="smartPatchResultsErrors[activeTab.id] ?? null"
            :smartPatchResultsLoading="smartPatchResultsLoading[activeTab.id] ?? false"
            :tab="activeTab"
            :variantDiagnosticsEpoch
            :variantDiagnosticsPending
            @acceptCandidates="acceptGenerationCandidates(activeTab.id, $event)"
            @acceptSmartPatch="acceptSmartPatchResults(activeTab.id, $event)"
            @acceptSmartPatchRaster="acceptSmartPatchResults(activeTab.id, $event, 'accept-raster')"
            @acceptedHistoryFocusHandled="
              acceptedHistoryFocus?.requestId === $event && (acceptedHistoryFocus = null)
            "
            @addLora="addGenerationLora(activeTab.id, $event)"
            @addPatch="addSmartPatchLayer(activeTab.id)"
            @addRegionalGuidance="addRegionalGuidance"
            @applyBbox="applyBbox(activeTab.id, $event)"
            @cancelGeneration="cancelCurrentGeneration(activeTab.id)"
            @choosePreset="chooseProjectPreset(activeTab.id, $event)"
            @clearExportFeedback="clearExportFeedback(activeTab.id)"
            @clearHistory="runProjectHistoryAction(activeTab.id, 'clear-history')"
            @comparisonModelsSuspended="openSuspendedComparisonModels"
            @deleteRegionalGuidance="deleteRegionalGuidance"
            @discardRegionalPrompts="discardRegionalPrompts"
            @discardSmartPatch="discardSmartPatchResults(activeTab.id, $event)"
            @duplicateRegionalGuidance="duplicateRegionalGuidance"
            @editMask="editActiveSmartPatchMask"
            @editRegionalMask="editRegionalGuidanceMask"
            @exportSmartPatch="exportSmartPatchCandidate(activeTab.id, $event)"
            @focusAcceptedResult="focusProjectAcceptedResult"
            @generate="generateProject(activeTab.id, $event)"
            @importImage="importActiveRasterImage"
            @importRegionalReferenceImage="importRegionalReferenceImage"
            @inspectPatch="patchFreshnessReader.change($event)"
            @manageComparisonModels="openComparisonResourceModels"
            @manageModels="openModelManager($event)"
            @managePresets="openPresetManager"
            @moveLayer="moveActiveRasterLayer"
            @redo="runProjectHistoryAction(activeTab.id, 'redo')"
            @refreshGenerationResults="refreshGenerationResults(activeTab.id)"
            @refreshGenerationState="refreshGenerationState(activeTab.id)"
            @refreshModels="refreshModelCatalog"
            @refreshPresets="refreshPresetCatalog"
            @refreshSmartPatch="refreshSmartPatchResults(activeTab.id)"
            @relinkEmbedding="relinkGenerationEmbedding(activeTab.id, $event)"
            @relinkLora="relinkGenerationLora(activeTab.id, $event)"
            @relinkModel="relinkGenerationModel(activeTab.id)"
            @relinkVae="relinkGenerationVae(activeTab.id)"
            @removeLora="removeGenerationLora(activeTab.id, $event)"
            @resultFocusHandled="clearResultFocus(activeTab.id, $event)"
            @retryRegionalPrompts="retryRegionalPrompts"
            @save="saveProject(activeTab.id)"
            @saveCandidateImage="saveCandidateImage(activeTab.id, $event)"
            @savePreset="saveCurrentAsPreset(activeTab.id, $event)"
            @saveResultPreset="saveResultAsPreset(activeTab.id, $event)"
            @saveSmartResultPreset="
              (owner, origin, presentation) =>
                activeTab && saveSmartResultAsPreset(activeTab.id, owner, origin, presentation)
            "
            @sealPromptHistory="sealPromptHistory(activeTab.id, $event)"
            @sealRegionalGuidancePromptHistory="sealRegionalGuidancePromptHistory"
            @selectModel="setGenerationModel(activeTab.id, $event)"
            @selectVae="setGenerationVae(activeTab.id, $event)"
            @undo="runProjectHistoryAction(activeTab.id, 'undo')"
            @updateDraft="updateActiveGenerationDraft"
            @updateLayer="updateActiveRasterLayer"
            @updatePatch="updateActiveSmartPatchLayer"
            @updatePatchVariant="updateActiveSmartPatchVariant"
            @updateRegionalGuidance="updateRegionalGuidance"
            @updateRegionalGuidancePrompt="updateRegionalGuidancePrompt"
            @updateRegionalReferenceImage="updateRegionalReferenceImage"
            @validateDraft="setDraftValidity"
          />
        </div>
        <NEmpty v-else class="empty-document" description="No document open">
          <template v-slot:extra>
            <NButton type="primary" @click="openHome">Open Home</NButton>
          </template>
        </NEmpty>
      </main>

      <ModelManager
        v-model:show="modelManagerOpen"
        :focus="modelManagerFocus"
        @afterClose="presetModelsDismissed"
      />
      <PresetManager
        ref="presetManager"
        v-model:show="presetManagerOpen"
        :catalog="modelCatalog"
        :catalogReady="modelCatalogLoaded && !modelCatalogLoading && modelCatalogError === null"
        :createIntent="presetManagerCreateIntent"
        :initialPresetId="presetManagerInitialId"
        :suspended="presetModelHandoff?.origin === 'manager'"
        @afterLeave="presetManagerAfterLeave"
        @manageModels="openManagerResourceModels"
        @suspended="openSuspendedPresetModels"
      />
      <ApplyPresetModal
        v-if="presetApplication && presetApplyTab && presetApplyCurrent"
        v-model:show="presetApplyOpen"
        :busy="presetApplyBusy"
        :catalog="modelCatalog"
        :catalogReady="modelCatalogLoaded && !modelCatalogLoading && modelCatalogError === null"
        :current="presetApplyCurrent"
        :error="presetApplyError"
        :excludeSize="Boolean(presetApplication.smartPatch)"
        :projectName="presetApplyTab.title"
        :source="presetApplication.source"
        :suspended="presetModelHandoff?.origin === 'apply'"
        :targetLabel="
          presetApplication.smartPatch
            ? `Smart Patch: ${presetApplication.smartPatch.owner.layerName}`
            : undefined
        "
        @apply="applyProjectPreset"
        @closed="presetApplyClosed"
        @editOriginal="editPresetOriginal"
        @manageModels="openPresetResourceModels"
        @suspended="openSuspendedPresetModels"
      />

      <AcceptedResultsBrowser
        v-model:show="savedAcceptedResultsOpen"
        :busy="
          acceptedHistoryOpening ||
          pendingProjectAction !== null ||
          windowClosePending ||
          Boolean(activeTab && projectHasPendingDraft(activeTab.id))
        "
        :navigationError="acceptedHistoryError"
        :readPage="readAcceptedHistoryPage"
        @closed="acceptedHistoryClosed"
        @openResult="openSavedAcceptedResult"
      />

      <GenerationQueueManager
        v-model:show="generationQueueOpen"
        :appBusy="
          pendingProjectAction !== null || windowClosePending || queueResultOpeningId !== null
        "
        :generationErrors="generationStateErrors"
        :generationLoading="generationStateLoading"
        :generationProgress
        :generationStates="generationStatesByTab"
        :projectTabs
        :refreshEpoch="generationQueueEpoch"
        :reloadRequiredIds
        :resultErrors="generationResultsErrors"
        :resultLoading="generationResultsLoading"
        :resultNavigationError="queueResultNavigationError"
        :resultOpeningId="queueResultOpeningId"
        :resultSnapshots="generationResultsByTab"
        :runtimeUnavailableReason
        :smartResultErrors="smartPatchResultsErrors"
        :smartResultLoading="smartPatchResultsLoading"
        :smartResultSnapshots="smartPatchResultsByTab"
        @changed="refreshOpenGeneration"
        @openProject="openQueueProject"
        @openResult="openQueueResult"
        @refreshResults="refreshQueueResults"
      />

      <NModal
        :closeOnEsc="pendingProjectAction?.kind !== 'import-finish'"
        :maskClosable="false"
        :show="importDialogVisible"
        @afterLeave="clearImportTransfer"
        @update:show="!$event && cancelImport()"
      >
        <NCard
          aria-label="Import Project"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          title="Import Project"
        >
          <p>
            Add
            <strong>{{ importTransfer?.title }}</strong>
            ({{ importTransfer?.fileName }}) to a workspace before opening it.
          </p>
          <NFormItem
            :feedback="importWorkspaceProblem ?? undefined"
            label="Workspace"
            :validationStatus="importWorkspaceProblem ? 'error' : undefined"
          >
            <NSelect
              v-model:value="importWorkspaceId"
              aria-label="Import workspace"
              :disabled="pendingProjectAction !== null || workspacesLoading"
              :loading="workspacesLoading"
              :options="importWorkspaceOptions"
              placeholder="Choose a writable workspace"
            />
          </NFormItem>
          <NButton
            v-if="importWorkspaceProblem"
            :disabled="pendingProjectAction !== null || workspacesLoading"
            size="tiny"
            tertiary
            @click="refreshWorkspaces()"
          >
            Refresh workspaces
          </NButton>
          <NRadioGroup
            v-model:value="importChoice"
            aria-label="Import method"
            :disabled="pendingProjectAction !== null"
          >
            <NRadio value="move">Move the file here</NRadio>
            <NRadio value="copy">Keep the original and copy it here</NRadio>
          </NRadioGroup>
          <div class="dialog-actions">
            <NButton :disabled="pendingProjectAction !== null" @click="cancelImport">
              Cancel
            </NButton>
            <NButton
              :disabled="
                pendingProjectAction !== null ||
                workspacesLoading ||
                Boolean(importWorkspaceProblem)
              "
              :loading="pendingProjectAction?.kind === 'import-finish'"
              type="primary"
              @click="finishImport"
            >
              {{ importChoice === 'move' ? 'Move and Open' : 'Copy and Open' }}
            </NButton>
          </div>
        </NCard>
      </NModal>

      <AddWorkspaceModal
        v-model:show="showAddWorkspace"
        :busy="pendingProjectAction !== null || windowClosePending"
        :error="addWorkspaceError"
        @add="addWorkspace"
      />

      <MoveProjectModal
        v-model:show="showMoveProject"
        v-model:workspaceId="moveWorkspaceId"
        :blocked="moveProjectBlocked"
        :busy="pendingProjectAction !== null || windowClosePending"
        :error="moveProjectError"
        :frozenWorkspace="frozenMoveWorkspace"
        :pendingMessage="movePendingMessage"
        :project="movingProject"
        :workspaces
        :workspacesLoading
        @move="confirmMoveProject"
        @switchProject="switchMovingProject"
      />

      <RenameProjectModal
        v-model:name="projectRenameName"
        v-model:show="showRenameProject"
        :blocked="renameProjectBlocked"
        :busy="pendingProjectAction !== null || windowClosePending"
        :error="projectRenameError"
        :frozenName="frozenProjectRenameName"
        :pendingMessage="renamePendingMessage"
        :project="renamingProject"
        @rename="confirmRenameProject"
        @switchProject="switchRenamingProject"
      />

      <ProjectTrashModal
        v-model:show="showProjectTrashAction"
        :blocked="trashActionBlocked"
        :busy="pendingProjectAction !== null || windowClosePending"
        :error="trashActionError"
        :kind="trashDialogKind"
        :pendingMessage="trashPendingMessage"
        :project="trashActionProject"
        @afterLeave="projectTrashActionAfterLeave"
        @confirm="confirmProjectTrashAction"
        @switchProject="switchTrashProject"
      />
      <WorkspaceSettingsModal
        v-model:show="showWorkspaceSettings"
        :busy="pendingProjectAction !== null || windowClosePending"
        :error="workspaceSettingsError"
        :workspace="settingsWorkspace"
        @remove="requestWorkspaceRemoval"
        @save="saveWorkspaceSettings"
      />

      <NModal
        :closeOnEsc="pendingProjectAction === null && !windowClosePending"
        :maskClosable="false"
        :show="showRemoveWorkspace"
        :zIndex="AppLayer.dialog"
        @afterLeave="removeWorkspaceAfterLeave"
        @update:show="!$event && cancelWorkspaceRemoval()"
      >
        <NCard
          aria-label="Remove Workspace"
          aria-modal="true"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          title="Remove Workspace"
        >
          <p>
            Remove
            <strong>{{ removingWorkspace?.displayName }}</strong>
            from Home? Its folder and .igs files will stay on disk. Projects from this workspace
            will no longer appear in Home.
          </p>
          <NAlert v-if="removeWorkspaceError" role="alert" type="error">
            {{ removeWorkspaceError }}
          </NAlert>
          <div class="dialog-actions">
            <NButton
              :disabled="pendingProjectAction !== null || windowClosePending"
              @click="cancelWorkspaceRemoval"
            >
              Cancel
            </NButton>
            <NButton
              :disabled="pendingProjectAction !== null || windowClosePending"
              :loading="pendingProjectAction?.kind === 'workspace-remove'"
              type="error"
              @click="removeWorkspace"
            >
              Remove Workspace
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NModal
        :closeOnEsc="pendingProjectAction === null && !windowClosePending"
        :maskClosable="false"
        :show="showRemoveMissingProject"
        :zIndex="AppLayer.dialog"
        @afterLeave="removeMissingProjectAfterLeave"
        @update:show="!$event && cancelMissingProjectRemoval()"
      >
        <NCard
          aria-label="Remove from Home"
          class="dialog-card remove-missing-project-dialog"
          contentScrollable
          role="dialog"
          size="small"
          title="Remove from Home"
        >
          <p>
            Remove the missing entry for
            <strong>{{ removingMissingProject?.title }}</strong>
            from Home? This only clears its cached listing. Project files and recovery data are
            kept. If the file returns to its workspace, Refresh can show it again.
          </p>
          <NAlert v-if="!removeMissingProjectEligible" type="warning">
            The Project or workspace state changed. Cancel and refresh Home before trying again.
          </NAlert>
          <NAlert v-if="removeMissingProjectError" key="n-alert-2" type="error">
            {{ removeMissingProjectError }}
          </NAlert>
          <div class="dialog-actions">
            <NButton
              :disabled="pendingProjectAction !== null || windowClosePending"
              @click="cancelMissingProjectRemoval"
            >
              Cancel
            </NButton>
            <NButton
              :disabled="
                !removeMissingProjectEligible || pendingProjectAction !== null || windowClosePending
              "
              :loading="pendingProjectAction?.kind === 'remove-missing-project'"
              type="error"
              @click="removeMissingProject"
            >
              Remove from Home
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NewProjectModal
        v-model:show="showNewProject"
        :busy="pendingProjectAction !== null || windowClosePending"
        :catalog="modelCatalog"
        :catalogReady="modelCatalogLoaded && !modelCatalogLoading && modelCatalogError === null"
        :createError="newProjectError"
        :initialWorkspaceId="newProjectWorkspaceId"
        :presets="presetCatalog"
        :presetsError="presetCatalogError"
        :presetsLoading="presetCatalogLoading"
        :suspended="presetModelHandoff?.origin === 'new-project'"
        :workspaces
        :workspacesError
        :workspacesLoading
        @create="createProject"
        @manageModels="openNewProjectResourceModels"
        @refreshPresets="refreshPresetCatalog"
        @refreshWorkspaces="refreshWorkspaces"
        @suspended="openSuspendedPresetModels"
      />

      <NModal
        :closeOnEsc="!generationCommitting && !acceptanceCommitting"
        :maskClosable="false"
        :show="pendingSmartReview !== null"
        @update:show="!$event && cancelSmartReview()"
      >
        <NCard
          aria-label="Review Smart Patch results"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          :title="
            pendingSmartReview?.kind === 'generate'
              ? 'Replace Smart Patch temporary results?'
              : pendingSmartReview?.kind === 'discard'
                ? 'Discard Smart Patch results?'
                : pendingSmartReview?.kind === 'accept-raster'
                  ? 'Add as Raster Layer?'
                  : 'Add selected Smart Patch variants?'
          "
        >
          <template v-if="pendingSmartReview?.kind === 'generate'">
            <p>
              This Smart Patch has {{ pendingSmartReview.candidateIds.length }} temporary results
              and {{ pendingSmartReview.unfinishedJobIds.length }} unfinished jobs. Starting again
              discards those results and cancels those jobs.
            </p>
          </template>
          <template
            v-else-if="
              pendingSmartReview?.kind === 'accept' || pendingSmartReview?.kind === 'accept-raster'
            "
          >
            <p>
              <template v-if="pendingSmartReview.kind === 'accept-raster'">
                Add the selected result as a new Raster Layer at its frozen bounds.
              </template>
              <template v-else>
                Add {{ pendingSmartReview.request.candidateIds.length }} selected results as
                variants.
              </template>
              This discards
              {{
                pendingSmartReview.request.expectedAvailableIds.length -
                pendingSmartReview.request.candidateIds.length
              }}
              unchecked results and cancels
              {{ pendingSmartReview.request.expectedUnfinishedJobIds.length }} unfinished jobs for
              this exact Smart Patch.
            </p>
          </template>
          <template v-else-if="pendingSmartReview?.kind === 'discard'">
            <p>
              Discard {{ pendingSmartReview.request.expectedAvailableIds.length }} temporary results
              and cancel {{ pendingSmartReview.request.expectedUnfinishedJobIds.length }} unfinished
              jobs for this exact Smart Patch?
            </p>
          </template>
          <p>Other Smart Patches and Project Canvas results are kept.</p>
          <NAlert v-if="smartReviewError" :showIcon="false" type="error">
            {{ smartReviewError }}
          </NAlert>
          <div class="dialog-actions">
            <NButton
              :disabled="generationCommitting || acceptanceCommitting"
              @click="cancelSmartReview"
            >
              Keep results
            </NButton>
            <NButton
              :loading="generationCommitting || acceptanceCommitting"
              :type="pendingSmartReview?.kind === 'discard' ? 'error' : 'primary'"
              @click="confirmSmartReview"
            >
              {{
                pendingSmartReview?.kind === 'generate'
                  ? 'Discard and Generate'
                  : pendingSmartReview?.kind === 'discard'
                    ? 'Discard results'
                    : pendingSmartReview?.kind === 'accept-raster'
                      ? 'Add as Raster Layer'
                      : 'Add selected variants'
              }}
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NModal
        :closeOnEsc="pendingProjectAction?.kind !== 'recover'"
        :maskClosable="false"
        :show="recoveryDecision !== null"
        @update:show="!$event && cancelRecovery()"
      >
        <NCard
          aria-label="Recovery available"
          aria-modal="true"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          title="Recovery available"
        >
          <NAlert v-if="recoveryError" class="dialog-error" type="error">
            {{ recoveryError }}
          </NAlert>
          <p>{{ recoveryDecision?.reason }}</p>
          <p v-if="recoveryDecision?.recoveryStatus !== 'recoverable'" class="dialog-secondary">
            The recovery copy cannot be opened. You can open the saved project or leave it
            unchanged.
          </p>
          <p v-else class="dialog-secondary">
            Recover restores available project changes and temporary results for review. The saved
            .igs file changes only after Save.
          </p>
          <p class="dialog-secondary">
            Discard Recovery removes this project's unsaved changes and all temporary generation
            results, then opens the saved .igs file.
          </p>
          <div class="dialog-actions">
            <NButton :disabled="pendingProjectAction !== null" @click="cancelRecovery">
              Cancel
            </NButton>
            <NButton
              :disabled="pendingProjectAction !== null"
              :loading="pendingProjectAction?.kind === 'recover'"
              @click="resolveRecovery('discard')"
            >
              Discard Recovery and Open Saved
            </NButton>
            <NButton
              v-if="recoveryDecision?.recoveryStatus === 'recoverable'"
              :disabled="pendingProjectAction !== null"
              :loading="pendingProjectAction?.kind === 'recover'"
              type="primary"
              @click="resolveRecovery('recover')"
            >
              Recover
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NModal
        :closeOnEsc="!generationCommitting"
        :maskClosable="false"
        :show="pendingGeneration !== null"
        @update:show="!$event && keepGenerationResults()"
      >
        <NCard
          aria-label="Replace temporary generation results"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          title="Replace temporary results?"
        >
          <NAlert v-if="generationConfirmationNotice" class="dialog-error" type="warning">
            {{ generationConfirmationNotice }}
          </NAlert>
          <p v-if="pendingGeneration?.candidateIds.length">
            {{ pendingGeneration.candidateIds.length }} temporary
            {{ pendingGeneration.candidateIds.length === 1 ? 'result' : 'results' }} will be
            discarded. Keep the results to add a layer or save an image first.
          </p>
          <p v-if="pendingGeneration?.unfinishedJobIds.length">
            {{ pendingGeneration.unfinishedJobIds.length }} unfinished generation
            {{ pendingGeneration.unfinishedJobIds.length === 1 ? 'job' : 'jobs' }} will be canceled.
          </p>
          <p class="dialog-secondary">Existing Project layers will remain.</p>
          <div class="dialog-actions">
            <NButton :disabled="generationCommitting" @click="keepGenerationResults">
              Keep results
            </NButton>
            <NButton
              :disabled="windowClosePending"
              :loading="generationCommitting"
              type="primary"
              @click="confirmGenerationReplacement"
            >
              Discard and Generate
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NModal
        :closeOnEsc="!acceptanceCommitting"
        :maskClosable="false"
        :show="pendingAcceptance !== null"
        @update:show="!$event && cancelAcceptance()"
      >
        <NCard
          aria-label="Accept generation results"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          title="Add selected results"
        >
          <NAlert
            v-if="acceptanceNotice"
            key="acceptance-notice"
            class="dialog-error"
            :type="acceptanceNotice.type"
          >
            {{ acceptanceNotice.message }}
          </NAlert>
          <p v-if="pendingAcceptance">
            Add {{ pendingAcceptance.candidateIds.length }} selected
            {{ pendingAcceptance.candidateIds.length === 1 ? 'result' : 'results' }} as Raster
            {{ pendingAcceptance.candidateIds.length === 1 ? 'Layer' : 'Layers' }}.
          </p>
          <NAlert
            v-if="pendingAcceptance?.expectedUnfinishedJobIds.length"
            key="cancel-jobs-warning"
            type="warning"
          >
            {{ pendingAcceptance.expectedUnfinishedJobIds.length }} unfinished generation
            {{ pendingAcceptance.expectedUnfinishedJobIds.length === 1 ? 'job' : 'jobs' }} will be
            canceled before Add.
          </NAlert>
          <NAlert
            v-if="pendingAcceptance?.uncheckedCandidateIds.length"
            key="discard-warning"
            type="warning"
          >
            {{ pendingAcceptance.uncheckedCandidateIds.length }} unchecked temporary
            {{ pendingAcceptance.uncheckedCandidateIds.length === 1 ? 'result' : 'results' }} will
            be discarded. To keep one, cancel and select it or save its image first.
          </NAlert>
          <div class="dialog-actions">
            <NButton :disabled="acceptanceCommitting" @click="cancelAcceptance">Cancel</NButton>
            <NButton :loading="acceptanceCommitting" type="primary" @click="confirmAcceptance">
              {{ acceptanceActionLabel }}
            </NButton>
          </div>
        </NCard>
      </NModal>

      <NModal
        :closeOnEsc="pendingProjectAction === null"
        :maskClosable="false"
        :show="closingTabId !== null"
        @update:show="!$event && cancelClose()"
      >
        <NCard
          aria-label="Close Project"
          class="dialog-card"
          contentScrollable
          role="dialog"
          size="small"
          :title="closingTab?.dirty ? 'Unsaved changes' : 'Close Project'"
        >
          <NAlert v-if="closeError" class="dialog-error" type="error">{{ closeError }}</NAlert>
          <p v-if="closingTab" class="dialog-secondary">{{ closingTab.title }}</p>
          <p v-if="closingTab?.dirty">
            This project has changes that are not in its saved .igs file.
          </p>
          <p v-if="closeImpact?.completedCandidateCount">
            Unaccepted generation results will be discarded when this project closes. Any jobs still
            unfinished at close will also be canceled.
          </p>
          <p v-if="closeImpact?.unfinishedJobCount">
            Unfinished generation jobs will be canceled when this project closes. Any results that
            finish before closing will also be discarded.
          </p>
          <p v-if="closeImpact?.generationStorageUnavailable">
            Generation recovery storage cannot be inspected. Closing will keep any temporary results
            on this computer for another recovery attempt.
          </p>
          <div class="dialog-actions">
            <NButton :disabled="pendingProjectAction !== null" @click="cancelClose">Cancel</NButton>
            <NButton
              v-if="closingTab?.dirty"
              :disabled="pendingProjectAction !== null"
              :loading="pendingProjectAction?.kind === 'discard'"
              secondary
              type="error"
              @click="discardAndClose"
            >
              Discard Changes
            </NButton>
            <NButton
              v-if="closingTab?.dirty"
              key="save-and-close"
              :disabled="pendingProjectAction !== null"
              :loading="pendingProjectAction?.kind === 'save'"
              type="primary"
              @click="closingTabId && saveProject(closingTabId, true)"
            >
              Save and Close
            </NButton>
            <NButton
              v-else
              key="close-with-generation"
              :disabled="pendingProjectAction !== null"
              :loading="pendingProjectAction?.kind === 'close'"
              secondary
              type="error"
              @click="confirmCleanClose"
            >
              {{
                closeImpact?.generationStorageUnavailable
                  ? 'Close and Keep Recovery'
                  : closeImpact?.completedCandidateCount
                    ? 'Discard Candidates and Close'
                    : 'Cancel Jobs and Close'
              }}
            </NButton>
          </div>
        </NCard>
      </NModal>
    </div>
  </NConfigProvider>
</template>

<style scoped>
.project-document {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.project-export-view {
  flex: 1;
  min-height: 0;
  height: auto;
}

.app-shell {
  display: grid;
  grid-template-rows: var(--app-chrome-height) var(--app-tabs-height) minmax(0, 1fr);
  height: 100vh;
}

.document-tabs {
  display: flex;
  min-width: 0;
  height: var(--app-tabs-height);
  overflow-x: auto;
  padding-left: 8px;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-chrome);
  scrollbar-width: thin;
  user-select: none;
  -webkit-app-region: drag;
}

.document-tab {
  display: flex;
  flex: 0 0 166px;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 100%;
  padding: 0 7px 0 10px;
  border: 1px solid transparent;
  border-right-color: var(--app-border);
  color: var(--app-text-muted);
  cursor: default;
  -webkit-app-region: no-drag;
}

.document-tab--active {
  border-color: var(--app-border);
  border-bottom-color: var(--app-surface);
  color: var(--app-tab-active-text);
  background: var(--app-surface);
}

.document-tab > .tab-title,
.document-tab > span:not(.project-marker, .tab-dirty) {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-marker {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}

.project-marker--green {
  background: var(--workspace-green);
}
.project-marker--blue {
  background: var(--workspace-blue);
}
.project-marker--amber {
  background: var(--workspace-amber);
}
.project-marker--violet {
  background: var(--workspace-violet);
}
.project-marker--teal {
  background: var(--workspace-teal);
}

.tab-dirty {
  flex: 0 0 auto;
  color: var(--app-tab-active-text);
  font-size: 16px;
  line-height: 1;
}

.tab-close {
  flex: 0 0 auto;
  opacity: 0.58;
}

.app-stage {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--app-surface);
}

.global-notice {
  margin: 12px 18px 0;
}

.empty-document {
  margin: auto;
}

.dialog-card {
  width: min(460px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
}

.dialog-card p {
  margin: 0 0 14px;
}

.dialog-secondary {
  color: var(--app-text-muted);
  font-size: var(--app-font-size-meta);
}

.dialog-error {
  margin-bottom: 14px;
}

.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.dialog-actions--footer {
  margin-top: 0;
}
</style>
