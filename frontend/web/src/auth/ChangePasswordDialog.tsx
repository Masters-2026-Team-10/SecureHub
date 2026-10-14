import React, { useCallback, useRef, useState } from "react";
import { authenticationApi } from "../api/endpoints/authentication";
import { cognitoEnabled, loadCognitoApi } from "../config/cognito";
import { Modal } from "../components/Modal";
import { PasswordInput, errorMessage } from "./LoginFields";

/** Signed-in password change; the server signs out the user's other sessions. */
export function ChangePasswordDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [changed, setChanged] = useState(false);
  // Modal refocuses its first field whenever onClose changes, so keep it stable.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const close = useCallback(() => {
    if (busyRef.current) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setChanged(false);
    onClose();
  }, [onClose]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Choose a password different from your current one.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (cognitoEnabled)
        await (
          await loadCognitoApi()
        ).changePassword(currentPassword, newPassword);
      else await authenticationApi.changePassword(currentPassword, newPassword);
      setChanged(true);
    } catch (problem: unknown) {
      setError(
        errorMessage(problem, "Your password could not be changed. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Change password" open={open} onClose={close}>
      {changed ? (
        <div className="project-create">
          <div className="alert success" role="status">
            Password changed. Other devices signed in to your account have been
            signed out.
          </div>
          <div className="modal-actions">
            <button className="primary" type="button" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="project-create"
          onSubmit={(event) => void submit(event)}
          aria-busy={busy}
        >
          <PasswordInput
            label="Current password"
            value={currentPassword}
            onChange={setCurrentPassword}
            autoComplete="current-password"
            placeholder="Enter your current password"
            disabled={busy}
          />
          <PasswordInput
            label="New password"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            disabled={busy}
          />
          <PasswordInput
            label="Confirm new password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            placeholder="Repeat the new password"
            disabled={busy}
          />
          {error && (
            <div className="alert danger" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Changing…" : "Change password"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
