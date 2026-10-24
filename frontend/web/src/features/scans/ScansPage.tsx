import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Pencil, Play, Plus, RefreshCw, Square } from "lucide-react";
import { IconAction } from "../../components/IconAction";
import { Modal } from "../../components/Modal";
import { ScanProfileForm } from "./ScanProfileForm";
import { FrequencyEditor } from "./FrequencyEditor";
import { saveScanConfiguration } from "./saveScanConfiguration";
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
  ScanProfileInput,
  ScanSetupDraft,
  ScanTypeDefinition,
} from "./scan.types";
import type { ProjectRole, Repository } from "../../types/domain";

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
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState<"info" | "danger">("info");
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [pausingId, setPausingId] = useState<string | null>(null);
  const [retainedRepo, setRetainedRepo] = useState<{
    id: string;
    url: string;
  } | null>(null);
  const [frequencyProfile, setFrequencyProfile] = useState<ScanProfile | null>(
    null,
  );
  const [frequencyError, setFrequencyError] = useState("");
  const [frequencySaving, setFrequencySaving] = useState(false);
  const [highlightId, setHighlightId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [fieldErrors, setFieldErrors] = useState<DraftFieldErrors>({});
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [listMessage, setListMessage] = useState("");
  const [listMessageKind, setListMessageKind] = useState<"info" | "danger">(
    "info",
  );
  const [formOpen, setFormOpen] = useState(false);
  const readOnly = role === "VIEWER";
  const savingRef = useRef(false);
  savingRef.current = saving;
  const closeForm = useCallback(() => {
    if (savingRef.current) return;
    setFormOpen(false);
    setEditingId("");
  }, []);

  useEffect(() => {
    setDrafts({});
    setScanType("");
    setMessage("");
    setRetainedRepo(null);
    setFrequencyProfile(null);
    setHighlightId("");
    setEditingId("");
    setSaving(false);
    setFieldErrors({});
    setNeedsRefresh(false);
    setListMessage("");
    setFormOpen(false);
  }, [projectId]);

  const available = scanTypes.filter((item) => item.id);
  const selected =
    available.find((item) => item.id === scanType) ||
    available.find((item) => item.configured) ||
    available[0];
  const draft =
    (selected && drafts[selected.id]) || emptyDraft(selected?.id || "SAST");

  useEffect(() => {
    if (selected && !scanType) setScanType(selected.id);
  }, [selected, scanType]);

  const changeType = (next: string) => {
    setScanType(next);
    setMessage("");
  };
  const changeDraft = (next: ScanSetupDraft) => {
    if (retainedRepo && next.clone_url.trim() !== retainedRepo.url) {
      setRetainedRepo(null);
    }
    setFieldErrors({});
    setDrafts((current) => ({ ...current, [next.scan_type]: next }));
  };
  const announce = (text: string, kind: "info" | "danger" = "info") => {
    setMessage(text);
    setMessageKind(kind);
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
      announce(Object.values(invalid)[0] || "", "danger");
      return;
    }
    setSaving(true);
    announce("");
    setFieldErrors({});
    const originType = selected.id;
    const originProject = projectId;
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
        setListMessage("Scan configuration updated");
        setListMessageKind("info");
        announce("");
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
      if (result.status === "branch-mismatch") {
        announce(
          `This repository is stored on branch ${result.repository.defaultBranch}. There is no repository-update endpoint, so the branch was not changed.`,
          "danger",
        );
        return;
      }
      if (result.status === "duplicate") {
        setFormOpen(false);
        setHighlightId(result.profile.id);
        setFrequencyProfile(result.profile);
        setListMessage(
          "This source already has a scan configuration. Use Edit frequency or Run now on the saved row.",
        );
        setListMessageKind("info");
        announce("");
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
        setListMessage("Scan configuration saved");
        setListMessageKind("info");
        announce("");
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
        setListMessage(
          "Scan configuration saved; couldn't refresh the list. Retry refresh without creating another configuration.",
        );
        setListMessageKind("danger");
        announce("");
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
      setListMessage(
        profile.enabled
          ? "Future scheduled scans stopped. A scan already running is not cancelled."
          : "Scheduled scans resumed.",
      );
      setListMessageKind("info");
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
    announce(`Editing ${profile.name}. Save changes to update this row.`);
    setFormOpen(true);
  };

  const openCreate = () => {
    setEditingId("");
    setMessage("");
    setFieldErrors({});
    setFormOpen(true);
  };

  const run = async (profile: ScanProfile) => {
    if (readOnly || runningId) return;
    setRunningId(profile.id);
    try {
      await scansApi.runProfile(projectId, profile.id);
      if (!stillThisProject()) return;
      setListMessage("Scan queued. Status updates automatically.");
      setListMessageKind("info");
      await reload();
    } catch (error) {
      if (!stillThisProject()) return;
      setListMessage(
        error instanceof Error ? error.message : "Could not start the scan.",
      );
      setListMessageKind("danger");
    } finally {
      if (stillThisProject()) setRunningId(null);
    }
  };

  const saveFrequency = async (input: ScanProfileInput) => {
    if (!frequencyProfile || frequencySaving || readOnly) return;
    const current = profiles.find((item) => item.id === frequencyProfile.id);
    if (!current) {
      setFrequencyError(
        "This configuration could not be found. Refresh and try again.",
      );
      return;
    }
    setFrequencySaving(true);
    setFrequencyError("");
    const payload: ScanProfileInput = {
      ...profileToInput(current),
      frequency: input.frequency,
      schedule_hour: input.schedule_hour,
      schedule_day: input.schedule_day,
      enabled: current.enabled,
    };
    try {
      const saved = await scansApi.updateProfile(
        projectId,
        current.id,
        payload,
      );
      if (!stillThisProject()) return;
      onProfileUpdated?.(saved);
      setListMessage("Frequency updated");
      setListMessageKind("info");
      setFrequencyProfile(null);
      try {
        const fresh = await refreshProfiles();
        const row = fresh.find((item) => item.id === saved.id);
        if (
          row &&
          (row.frequency !== saved.frequency ||
            row.scheduleHour !== saved.scheduleHour ||
            row.scheduleDay !== saved.scheduleDay)
        ) {
          setListMessage(
            "Frequency saved, but the refreshed server value differs from the write response.",
          );
          setListMessageKind("danger");
        }
      } catch {
        setNeedsRefresh(true);
        setListMessage(
          "Frequency updated; couldn't refresh the list. Retry the read without saving again.",
        );
        setListMessageKind("danger");
      }
    } catch (error) {
      setFrequencyError(
        error instanceof Error ? error.message : "Could not update frequency.",
      );
    } finally {
      if (stillThisProject()) setFrequencySaving(false);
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
      return repo?.cloneUrl || profile.repositoryId;
    }
    return profile.targetUrl || "Website target";
  };

  return (
    <>
      <section className="card savedprofiles">
        <div className="cardtitle">
          <div>
            <h3>Saved scan configurations</h3>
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
              <IconAction label="Add scan configuration" onClick={openCreate}>
                <Plus size={18} />
              </IconAction>
            )}
          </div>
        </div>
        {listMessage && (
          <div className={`alert ${listMessageKind}`} role="status">
            {listMessage}
          </div>
        )}
        {frequencySaving && (
          <p className="field-hint" role="status">
            Saving frequency…
          </p>
        )}
        {needsRefresh && (
          <IconAction
            label="Refresh list"
            onClick={() =>
              void refreshProfiles().catch(() =>
                setListMessage("Could not refresh the saved list. Try again."),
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
                <th>Frequency</th>
                <th>Schedule</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.length ? (
                visible.map((profile) => (
                  <tr
                    key={profile.id}
                    id={`scan-profile-${profile.id}`}
                    className={
                      highlightId === profile.id ? "profile-row-current" : ""
                    }
                  >
                    <td data-label="Name / target">
                      <b>{profile.name}</b>
                      <small>{sourceLabel(profile)}</small>
                    </td>
                    <td data-label="Scan type">
                      {typeLabel(profile.scanType)}
                    </td>
                    <td data-label="Frequency">
                      {frequencyLabel(profile.frequency)}
                    </td>
                    <td data-label="Schedule">{scheduleSummary(profile)}</td>
                    <td data-label="Action">
                      <div className="profile-actions">
                        <IconAction
                          label={`Edit ${profile.name}`}
                          disabled={readOnly}
                          onClick={() => beginEdit(profile)}
                        >
                          <Pencil size={16} />
                        </IconAction>
                        <IconAction
                          label="Edit frequency"
                          disabled={readOnly}
                          onClick={() => {
                            setFrequencyError("");
                            setFrequencyProfile(profile);
                          }}
                        >
                          <Clock size={16} />
                        </IconAction>
                        <IconAction
                          label={
                            runningId === profile.id ? "Queuing…" : "Run now"
                          }
                          disabled={readOnly || runningId === profile.id}
                          onClick={() => void run(profile)}
                        >
                          <Play size={16} />
                        </IconAction>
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
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="emptycell" colSpan={5}>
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
              message={message}
              messageKind={messageKind}
              editing={Boolean(editingId)}
              onChange={(next) =>
                changeDraft({ ...next, scan_type: selected.id })
              }
              onSave={() => void save()}
              errors={fieldErrors}
            />
          )}
        </div>
      </Modal>
      <FrequencyEditor
        profile={frequencyProfile}
        sourceLabel={frequencyProfile ? sourceLabel(frequencyProfile) : ""}
        readOnly={readOnly}
        saving={frequencySaving}
        error={frequencyError}
        onClose={() => setFrequencyProfile(null)}
        onSave={(input) => void saveFrequency(input)}
      />
    </>
  );
}
