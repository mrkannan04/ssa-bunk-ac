import React, { useCallback, useEffect, useState } from "react";
import { Download, History, KeyRound, Save, Settings as SettingsIcon, User } from "lucide-react";
import { api } from "../api/client";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { AuditLog } from "../types/accounting";
import { getTodayIST } from "../utils/format";

export const SettingsPage: React.FC = () => {
  const { user, setUserDirect } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name || "");
  const [bunkName, setBunkName] = useState(user?.bunk_name || "SSA BUNK ACCOUNTS");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setBunkName(user.bunk_name);
    }
  }, [user]);

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const logs = await api.getRecentAuditLogs(30);
      setAuditLogs(logs);
    } catch {
      // ignore quietly on initial load
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await api.updateProfile({ name, bunk_name: bunkName });
      setUserDirect(updated);
      showToast("Profile and bunk name updated.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update profile", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPassword(true);
    try {
      await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      showToast("Password changed successfully.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to change password", "error");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleBackupDownload = async () => {
    setBackingUp(true);
    try {
      const data = await api.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `SSA-BUNK-BACKUP-${getTodayIST()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast("Full database backup downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Backup export failed", "error");
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <SettingsIcon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Settings &amp; Backup</h1>
            <p className="text-xs text-slate-500">
              Manage account details, security, full JSON backups, and audit logs
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={backingUp}
          onClick={() => void handleBackupDownload()}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {backingUp ? "Exporting..." : "Download Full Backup (JSON)"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile Form */}
        <form
          onSubmit={(e) => void handleProfileSave(e)}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Account &amp; Bunk Profile</h2>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Username
              </label>
              <input
                type="text"
                disabled
                value={user?.username || "ssa"}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Manager Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Bunk Title (Shown on Reports &amp; Exports)
              </label>
              <input
                type="text"
                required
                value={bunkName}
                onChange={(e) => setBunkName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>

        {/* Password Change */}
        <form
          onSubmit={(e) => void handlePasswordChange(e)}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <KeyRound className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Change Password</h2>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={changingPassword}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {changingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>

      {/* Audit Trail */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <History className="h-4 w-4 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Recent Audit Trail</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-600">
                <th className="px-5 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-5 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingLogs ? (
                <tr>
                  <td colSpan={3} className="px-5 py-6 text-center text-slate-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-6 text-center text-slate-500">
                    No activity recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-5 py-2.5 text-xs text-slate-500">
                      {new Intl.DateTimeFormat("en-IN", {
                        timeZone: "Asia/Kolkata",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(log.created_at))}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          log.action === "DELETED"
                            ? "bg-red-50 text-red-700"
                            : log.action === "CREATED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-700">{log.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
