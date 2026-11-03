import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Play, Plus, RefreshCw, Square, Trash2 } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { Modal } from "../../components/Modal";
import { useToast } from "../../components/Toaster";
import { ScanProfileForm } from "./ScanProfileForm";
import {
  saveScanConfiguration,
  type BranchChange,
} from "./saveScanConfiguration";
import { useDetectedDefaultBranch } from "./useDetectedDefaultBranch";
import {
  dastPayload,
  draftFieldErrors,
  emptyDraft,
  frequencyLabel,
  profileToDraft,
  profileToInput,
  sastPayload,
  scheduleSummary,
  typeLabel,
  type DraftFieldErrors,
} from "./scanSetup";
import { projectsApi } from "../../api/endpoints/projects";
import { scansApi } from "../../api/endpoints/scans";
import type {
  ScanProfile,
  ScanSetupDraft,
  ScanTypeDefinition,
} from "./scan.types";
import type { ProjectRole, Repository } from "../../types/domain";
import "./Scans.css";

interface ProjectScansProps {
  projectId: string;
  repos: Repository[];
  profiles?: ScanProfile[];
  scanTypes?: ScanTypeDefinition[];
  role: ProjectRole;
  reload: () => Promise<unknown>;
  reloadProfiles?: () => Promise<ScanProfile[]>;
  onProfileUpdated?: (profile: ScanProfile) => void;
}

export function ProjectScans({
  projectId,
  repos,
  profiles = [],
  scanTypes = [],
  role,
  reload,
  reloadProfiles,
  onProfileUpdated,
}: ProjectScansProps) {
  const projectRef = useRef(projectId);
  projectRef.current = projectId;
  const [drafts, setDrafts] = useState<Record<string, ScanSetupDraft>>({});
  const [scanType, setScanType] = useState("");
  const [listFilter, setListFilter] = useState("ALL");
  // Action results are toasts; field validation stays next to each field.
  const notify = useToast();
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [pausingId, setPausingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ScanProfile | null>(
    null,
  );
  const [retainedRepo, setRetainedRepo] = useState<{
    id: string;
    url: string;
  } | null>(null);
  const [highlightId, setHighlightId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [fieldErrors, setFieldErrors] = useState<DraftFieldErrors>({});
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  // The branch for which the user typed their own value; detection must not
  // overwrite a deliberate choice.
  const branchEditedFor = useRef<Record<string, string>>({});
  const readOnly = role === "VIEWER";
  const savingRef = useRef(false);
  savingRef.current = saving;
  const closeForm = useCallback(() => {
    if (savingRef.current) return;
    setFormOpen(false);
    setEditingId("");
  }, []);
  const closeDelete = useCallback(() => {
    if (!deletingId) setDeleteCandidate(null);
  }, [deletingId]);

  useEffect(() => {
    setDrafts({});
    setScanType("");
    setRetainedRepo(null);
    setHighlightId("");
    setEditingId("");
    setSaving(false);
    setDeletingId(null);
    setDeleteCandidate(null);
    setFieldErrors({});
    setNeedsRefresh(false);
    setFormOpen(false);
    branchEditedFor.current = {};
  }, [projectId]);

  const available = scanTypes.filter((item) => item.id);
  const selected =
    available.find((item) => item.id === scanType) ||
    available.find((item) => item.configured) ||
    available[0];
  const draft =
    (selected && drafts[selected.id]) || emptyDraft(selected?.id || "SAST");
  const detectedBranch = useDetectedDefaultBranch(
    projectId,
    draft.clone_url,
    selected?.targetKind === "repository" && !readOnly,
  );
  useEffect(() => {
    if (!selected || !detectedBranch) return;
    setDrafts((current) => {
      const currentDraft = current[selected.id];
      if (!currentDraft) return current;
      if (currentDraft.clone_url.trim() !== detectedBranch.url) return current;
      if (branchEditedFor.current[selected.id] === detectedBranch.url)
        return current;
      if (currentDraft.default_branch.trim() === detectedBranch.branch)
        return current;
      return {
        ...current,
        [selected.id]: {
          ...currentDraft,
          default_branch: detectedBranch.branch,
        },
      };
    });
    // The draft fields are dependencies because opening the edit form replaces
    // the draft after detection has already answered; without them the known
    // branch would never be applied to that draft.
  }, [detectedBranch, selected, draft.clone_url, draft.default_branch]);

  useEffect(() => {
    if (selected && !scanType) setScanType(selected.id);
  }, [selected, scanType]);

  const changeType = (next: string) => {
    setScanType(next);
  };
  const changeDraft = (next: ScanSetupDraft) => {
    const previous = drafts[next.scan_type] ?? emptyDraft(next.scan_type);
    if (next.clone_url.trim() !== previous.clone_url.trim()) {
      // A different repository is a fresh detection target.
      delete branchEditedFor.current[next.scan_type];
    } else if (next.default_branch !== previous.default_branch) {
      branchEditedFor.current[next.scan_type] = next.clone_url.trim();
    }
    if (retainedRepo && next.clone_url.trim() !== retainedRepo.url) {
      setRetainedRepo(null);
    }
    setFieldErrors({});
    setDrafts((current) => ({ ...current, [next.scan_type]: next }));
  };
  const announce = (text: string, kind: "info" | "danger" = "info") => {
    if (text) notify(text, kind);
  };
  const stillThisProject = () => projectRef.current === projectId;

  const refreshProfiles = async () => {
    const list = reloadProfiles
      ? await reloadProfiles()
      : await scansApi.profiles(projectId);
    if (stillThisProject()) setNeedsRefresh(false);
    return list;
  };

  const save = async () => {
    if (saving || !selected || readOnly) return;
    const invalid = draftFieldErrors(draft, selected.targetKind);
    if (Object.keys(invalid).length) {
      setFieldErrors(invalid);
      return;
    }
    setSaving(true);
    setFieldErrors({});
    const originType = selected.id;
    const originProject = projectId;
    let branchChange: BranchChange | undefined;
    if (editingId) {
      try {
        const current = profiles.find((item) => item.id === editingId);
        if (!current) {
          announce(
            "This configuration could not be found. Refresh and try again.",
            "danger",
          );
          return;
        }
        // The branch belongs to the source, not the profile, so the form's
        // value is applied through the repository endpoint before the PUT.
        if (selected.targetKind === "repository") {
          const repository = repos.find(
            (item) => String(item.id) === String(current.repositoryId || ""),
          );
          const branch = draft.default_branch.trim() || "main";
          if (repository && repository.defaultBranch !== branch) {
            branchChange = { from: repository.defaultBranch, to: branch };
            await projectsApi.updateRepositoryBranch(
              projectId,
              repository.id,
              branch,
            );
          }
        }
        const payload =
          selected.targetKind === "repository"
            ? sastPayload(draft, String(current.repositoryId || ""))
            : dastPayload(draft);
        const saved = await scansApi.updateProfile(
          projectId,
          editingId,
          payload,
        );
        if (!stillThisProject() || originProject !== projectRef.current) return;
        onProfileUpdated?.(saved);
        setEditingId("");
        setFormOpen(false);
        setHighlightId(saved.id);
        notify(
          branchChange
            ? `Scan configuration updated. Repository branch changed from ${branchChange.from} to ${branchChange.to}.`
            : "Scan configuration updated",
          "info",
        );
        await reload();
      } catch (error) {
        if (!stillThisProject()) return;
        announce(
          error instanceof Error
            ? error.message
            : "Could not update the scan configuration.",
          "danger",
        );
      } finally {
        if (stillThisProject()) setSaving(false);
      }
      return;
    }
    try {
      const result = await saveScanConfiguration({
        projectId,
        draft,
        targetKind: selected.targetKind,
        retainedRepositoryId:
          retainedRepo && retainedRepo.url === draft.clone_url.trim()
            ? retainedRepo.id
            : null,
        api: {
          listRepositories: projectsApi.repositories,
          createRepository: projectsApi.addRepository,
          updateRepositoryBranch: projectsApi.updateRepositoryBranch,
          listProfiles: scansApi.profiles,
          createProfile: scansApi.createProfile,
        },
      });
      if (!stillThisProject() || originProject !== projectRef.current) return;
      if (originType !== scanType && result.status !== "saved") {
        setDrafts((current) => ({ ...current, [originType]: draft }));
      }
      if (result.status === "validation" || result.status === "load-failed") {
        announce(result.error, "danger");
        return;
      }
      const branchNote =
        "branchChange" in result && result.branchChange
          ? `Repository branch changed from ${result.branchChange.from} to ${result.branchChange.to}.`
          : "";
      if (result.status === "duplicate") {
        // One configuration per source: switch the form to editing the saved one.
        beginEdit(result.profile);
        announce(
          `This source already has a scan configuration. You are now editing it; save changes to update its frequency.${branchNote ? ` ${branchNote}` : ""}`,
        );
        return;
      }
      if (result.status === "repo-saved-profile-failed") {
        setRetainedRepo({
          id: result.repository.id,
          url: result.repository.cloneUrl,
        });
        announce(
          "Repository added; scan configuration could not be saved. Retry saves only the configuration.",
          "danger",
        );
        return;
      }
      try {
        await reload();
        if (!stillThisProject()) return;
        setFormOpen(false);
        notify(
          branchNote
            ? `Scan configuration saved. ${branchNote}`
            : "Scan configuration saved",
          "info",
        );
        setHighlightId(result.profile.id);
        setDrafts((current) => ({
          ...current,
          [originType]: emptyDraft(originType),
        }));
        setRetainedRepo(null);
      } catch {
        if (!stillThisProject()) return;
        setFormOpen(false);
        setHighlightId(result.profile.id);
        setNeedsRefresh(true);
        notify(
          "Scan configuration saved; couldn't refresh the list. Retry refresh without creating another configuration.",
          "danger",
        );
      }
    } catch (error) {
      if (!stillThisProject()) return;
      announce(
        error instanceof Error
          ? error.message
          : "Could not save the scan configuration.",
        "danger",
      );
    } finally {
      if (stillThisProject()) setSaving(false);
    }
  };

  const updateEnabled = async (profile: ScanProfile) => {
    if (readOnly || pausingId) return;
    setPausingId(profile.id);
    try {
      const input = {
        ...profileToInput(profile),
        enabled: !profile.enabled,
      };
      await scansApi.updateProfile(projectId, profile.id, input);
      if (!stillThisProject()) return;
      notify(
        profile.enabled
          ? "Future scheduled scans stopped. A scan already running is not cancelled."
          : "Scheduled scans resumed.",
        "info",
      );
      await reload();
    } catch (error) {
      if (!stillThisProject()) return;
      announce(
        error instanceof Error
          ? error.message
          : "Could not update the schedule.",
        "danger",
      );
    } finally {
      if (stillThisProject()) setPausingId(null);
    }
  };

  const deleteProfile = async () => {
    if (readOnly || !deleteCandidate || deletingId) return;
    const profileToDelete = deleteCandidate;
    setDeletingId(profileToDelete.id);
    try {
      await scansApi.deleteProfile(projectId, profileToDelete.id);
      if (!stillThisProject()) return;
      setDeleteCandidate(null);
      notify("Scan configuration deleted", "info");
      try {
        await reload();
      } catch {
        setNeedsRefresh(true);
        notify(
          "Scan configuration deleted; couldn't refresh the list. Retry refresh to confirm.",
          "danger",
        );
      }
    } catch (error) {
      if (!stillThisProject()) return;
      announce(
        error instanceof Error
          ? error.message
          : "Could not delete the scan configuration.",
        "danger",
      );
    } finally {
      if (stillThisProject()) setDeletingId(null);
    }
  };

  const beginEdit = (profile: ScanProfile) => {
    const repository = repos.find(
      (item) => String(item.id) === String(profile.repositoryId || ""),
    );
    setScanType(profile.scanType);
    setDrafts((current) => ({
      ...current,
      [profile.scanType]: profileToDraft(profile, repository),
    }));
    setEditingId(profile.id);
    setHighlightId(profile.id);
    setFieldErrors({});
    setFormOpen(true);
  };

  const openCreate = () => {
    setEditingId("");
    setFieldErrors({});
    setFormOpen(true);
  };

  const run = async (profile: ScanProfile) => {
    if (readOnly || runningId) return;
    setRunningId(profile.id);
    try {
      await scansApi.runProfile(projectId, profile.id);
      if (!stillThisProject()) return;
      notify("Scan queued. Status updates automatically.", "info");
      await reload();
    } catch (error) {
      if (!stillThisProject()) return;
      notify(
        error instanceof Error ? error.message : "Could not start the scan.",
        "danger",
      );
    } finally {
      if (stillThisProject()) setRunningId(null);
    }
  };

  const visible = profiles.filter(
    (profile) => listFilter === "ALL" || profile.scanType === listFilter,
  );
  const sourceLabel = (profile: ScanProfile) => {
    if (profile.repositoryName) return profile.repositoryName;
    if (profile.repositoryId) {
      const repo = repos.find(
        (item) => String(item.id) === String(profile.repositoryId),
      );
      return repo?.name || profile.repositoryId;
    }
    return profile.targetUrl || "Website target";
  };
  const profileSchedule = (profile: ScanProfile) => {
    if (profile.frequency === "MANUAL") return "On demand";
    const summary = scheduleSummary(profile);
    if (!profile.enabled) return summary;
    return summary
      .toLowerCase()
      .startsWith(frequencyLabel(profile.frequency).toLowerCase())
      ? summary
      : `${frequencyLabel(profile.frequency)} · ${summary}`;
  };

  return (
    <>
      <section className="card savedprofiles">
        <div className="cardtitle">
          <div>
            <h2 className="card-heading">Saved scan configurations</h2>
            <p>
              Reusable SAST and DAST sources. Each row is a configuration, not a
              run.
            </p>
          </div>
          <div className="savedprofiles-tools">
            <select
              aria-label="Filter saved configurations by type"
              value={listFilter}
              onChange={(event) => setListFilter(event.target.value)}
            >
              <option value="ALL">All types</option>
              <option value="SAST">SAST</option>
              <option value="DAST">DAST</option>
            </select>
            {!readOnly && (
              <button
                className="primary page-action savedprofiles-add"
                type="button"
                onClick={openCreate}
              >
                <Plus size={16} aria-hidden="true" />
                Add configuration
              </button>
            )}
          </div>
        </div>
        {needsRefresh && (
          <IconAction
            label="Refresh list"
            onClick={() =>
              void refreshProfiles().catch(() =>
                notify(
                  "Could not refresh the saved list. Try again.",
                  "danger",
                ),
              )
            }
          >
            <RefreshCw size={18} />
          </IconAction>
        )}
        <div className="table-scroll">
          <table className="stacktable profile-table">
            <thead>
              <tr>
                <th>Name / target</th>
                <th>Scan type</th>
                <th>Run schedule</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.length ? (
                visible.map((profile) => {
                  const source = sourceLabel(profile);
                  return (
                    <tr
                      key={profile.id}
                      id={`scan-profile-${profile.id}`}
                      className={
                        highlightId === profile.id ? "profile-row-current" : ""
                      }
                    >
                      <td data-label="Name / target">
                        <b>{profile.name}</b>
                        {source !== profile.name && <small>{source}</small>}
                      </td>
                      <td data-label="Scan type">
                        {typeLabel(profile.scanType)}
                      </td>
                      <td data-label="Run schedule">
                        {profileSchedule(profile)}
                      </td>
                      <td data-label="Actions">
                        <div className="profile-actions">
                          <IconAction
                            label={`Edit ${profile.name}`}
                            disabled={readOnly}
                            onClick={() => beginEdit(profile)}
                          >
                            <Pencil size={16} />
                          </IconAction>
                          <button
                            className="secondary profile-run-button"
                            type="button"
                            aria-label={
                              runningId === profile.id
                                ? `Queuing scan for ${profile.name}`
                                : `Run now for ${profile.name}`
                            }
                            disabled={readOnly || runningId === profile.id}
                            onClick={() => void run(profile)}
                          >
                            <Play size={14} aria-hidden="true" />
                            {runningId === profile.id ? "Queuing…" : "Run now"}
                          </button>
                          {profile.frequency !== "MANUAL" && (
                            <IconAction
                              label={
                                profile.enabled
                                  ? `Stop future scans for ${profile.name}`
                                  : `Resume ${profile.name}`
                              }
                              disabled={readOnly || pausingId === profile.id}
                              onClick={() => void updateEnabled(profile)}
                            >
                              <Square size={14} />
                            </IconAction>
                          )}
                          {!readOnly && (
                            <IconAction
                              label={`Delete ${profile.name}`}
                              tone="danger"
                              disabled={Boolean(deletingId)}
                              onClick={() => setDeleteCandidate(profile)}
                            >
                              <Trash2 size={16} />
                            </IconAction>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td className="emptycell" colSpan={4}>
                    No saved configurations
                    {listFilter === "ALL" ? "" : ` for ${listFilter}`}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Modal
        title={editingId ? "Edit scan configuration" : "New scan configuration"}
        open={formOpen}
        onClose={closeForm}
      >
        <div className="scan-setup">
          <label className="scan-type-field">
            Scan type
            {!available.length ? (
              <p className="alert danger" role="status">
                Scan type metadata is unavailable. The configured scanners
                cannot be confirmed from this page.
              </p>
            ) : (
              <select
                aria-label="Scan type"
                value={selected?.id || ""}
                disabled={Boolean(editingId) || saving}
                onChange={(event) => changeType(event.target.value)}
              >
                {available.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    disabled={!item.configured}
                  >
                    {typeLabel(item.id)}
                    {item.configured ? "" : " (not configured)"}
                  </option>
                ))}
              </select>
            )}
          </label>
          {selected && (
            <p className="field-hint">
              {selected.description}. A configured scanner is not proof that its
              worker is healthy.
            </p>
          )}
          {selected && !selected.configured && (
            <div className="alert danger" role="status">
              {typeLabel(selected.id)} is not configured in this environment.
            </div>
          )}
          {selected && (
            <ScanProfileForm
              embedded
              draft={{ ...draft, scan_type: selected.id }}
              type={selected}
              repositories={repos}
              disabled={readOnly || !selected.configured}
              saving={saving}
              editing={Boolean(editingId)}
              onChange={(next) =>
                changeDraft({ ...next, scan_type: selected.id })
              }
              onSave={() => void save()}
              errors={fieldErrors}
              detectedBranch={
                detectedBranch?.url === draft.clone_url.trim()
                  ? detectedBranch.branch
                  : ""
              }
            />
          )}
        </div>
      </Modal>
      <Modal
        title="Delete scan configuration"
        open={Boolean(deleteCandidate)}
        onClose={closeDelete}
      >
        <div className="scan-setup">
          <p>
            Delete <b>{deleteCandidate?.name}</b>? This removes the saved
            configuration, cancels its queued scans, and asks running scans to
            stop. Scan history and findings are kept.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              onClick={closeDelete}
              disabled={Boolean(deletingId)}
              data-autofocus
            >
              Cancel
            </button>
            <button
              className="primary danger"
              type="button"
              onClick={() => void deleteProfile()}
              disabled={Boolean(deletingId)}
            >
              {deletingId ? "Deleting…" : "Delete configuration"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
