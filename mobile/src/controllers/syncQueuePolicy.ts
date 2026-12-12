import type { SyncJob } from "../types";

export function getSyncEntity(job: SyncJob) {
  return job.entity ?? job.type;
}

export function isAuditOrder(job: SyncJob): boolean {
  return getSyncEntity(job) === "ORDER" && job.referenceId.startsWith("audit_");
}

export function settlementDependencyKey(job: SyncJob): string {
  const payload = job.payload as { storeId?: unknown } | null | undefined;
  const storeId = typeof payload?.storeId === "string" ? payload.storeId : "";
  return JSON.stringify([storeId, job.createdAt]);
}

// Retain the queue's original order except where an audit must wait for its settlement.
export function getRunnableSyncJobs(queue: SyncJob[]): SyncJob[] {
  const settlements = new Map<string, SyncJob>();
  for (const job of queue) {
    if (getSyncEntity(job) === "DAILY_SETTLEMENT") {
      settlements.set(settlementDependencyKey(job), job);
    }
  }
  const result: SyncJob[] = [];
  const added = new Set<string>();
  const append = (job: SyncJob) => {
    if (!job.permanentFailure && !added.has(job.id)) {
      result.push(job);
      added.add(job.id);
    }
  };
  for (const job of queue) {
    if (isAuditOrder(job)) {
      const settlement = settlements.get(settlementDependencyKey(job));
      if (settlement) {
        if (settlement.permanentFailure) continue;
        append(settlement);
      }
    }
    append(job);
  }
  return result;
}

function readConflictMessage(bodyText: string): string {
  try {
    const body: unknown = JSON.parse(bodyText);
    if (typeof body === "object" && body !== null && "message" in body) {
      return typeof body.message === "string" ? body.message : "";
    }
  } catch {
    // Older servers can return a plain-text message.
  }
  return bodyText.trim();
}

export function isExistingSettlementConflict(status: number, bodyText: string): boolean {
  return status === 409 &&
    readConflictMessage(bodyText) === "Daily settlement already exists for this store and business date.";
}

export function isClientIdentifierConflict(status: number, bodyText: string): boolean {
  if (status !== 409) return false;
  const message = readConflictMessage(bodyText);
  return message === "Client identifier is already in use." ||
    message === "Order identifier is already in use.";
}
