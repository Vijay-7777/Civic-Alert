import { useState } from "react";
import type { ReportStatus } from "@/lib/types";

const STATUSES: Record<ReportStatus, { label: string; text: string; button: string }> = {
  PENDING: { label: "Pending", text: "text-amber-400", button: "bg-amber-600 hover:bg-amber-700" },
  IN_PROGRESS: { label: "In Progress", text: "text-blue-400", button: "bg-blue-600 hover:bg-blue-700" },
  RESOLVED: { label: "Resolved", text: "text-green-400", button: "bg-green-600 hover:bg-green-700" },
  DISMISSED: { label: "Dismissed", text: "text-neutral-400", button: "bg-neutral-600 hover:bg-neutral-700" },
};

interface StatusDialogProps {
  reportId: string;
  newStatus: ReportStatus;
  onClose: () => void;
  onSaved: () => void;
}

/** Asks for confirmation, saves the status, and stays open with the reason if saving fails. */
export function StatusDialog({ reportId, newStatus, onClose, onSaved }: StatusDialogProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { label, text, button } = STATUSES[newStatus];

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "The status could not be updated. Please try again.");
      }
      onClose();
      onSaved();
    } catch (err) {
      setError(err instanceof TypeError ? "Can't reach the server. Please try again." : (err as Error).message);
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="status-dialog-title" className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 max-w-md w-full">
        <h3 id="status-dialog-title" className="text-xl font-semibold text-white mb-3">Confirm Status Update</h3>
        <p className="text-neutral-300">
          Are you sure you want to mark this report as <span className={`font-medium ${text}`}>{label}</span>?
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
        <div className="flex justify-end gap-3 pt-6">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm font-medium rounded-lg bg-neutral-700 hover:bg-neutral-600 text-white transition-colors disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className={`px-4 py-2 text-sm font-medium rounded-lg text-white transition-colors disabled:opacity-50 ${button}`}>
            {saving ? "Updating..." : `Mark as ${label}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The "Update Status" card on report detail pages. */
export function StatusUpdateCard({ report, onSaved }: { report: { reportId: string; status: ReportStatus }; onSaved: () => void }) {
  const [newStatus, setNewStatus] = useState<ReportStatus | null>(null);
  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <h3 className="text-lg font-semibold text-foreground mb-4">Update Status</h3>
      <div className="flex flex-wrap gap-3">
        {(Object.keys(STATUSES) as ReportStatus[]).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={report.status === status}
            onClick={() => report.status !== status && setNewStatus(status)}
            className={`px-4 py-2 rounded-lg border text-sm transition-all ${report.status === status ? "bg-blue-600 text-white border-blue-600" : "bg-background text-foreground border-border hover:border-blue-500"}`}
          >
            {status.replace("_", " ")}
          </button>
        ))}
      </div>
      {newStatus && <StatusDialog reportId={report.reportId} newStatus={newStatus} onClose={() => setNewStatus(null)} onSaved={onSaved} />}
    </div>
  );
}
