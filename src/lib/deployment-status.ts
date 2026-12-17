export type DeploymentStatus = 'ACTIVE' | 'QUEUED' | 'FAILED' | 'PAUSED' | 'STOPPED';

export interface DeploymentDispatchResult {
  dispatched: boolean;
  status: DeploymentStatus;
  error?: string;
  deployment?: Record<string, any>;
}

/** Only the requested deployment's exact engine acknowledgement may activate it. */
export function resolveDeploymentDispatch(
  payload: unknown,
  expected?: { deploymentId: string; ownerId: string; mode: 'PAPER' | 'LIVE' | 'LIVE_AUTO' },
): DeploymentDispatchResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { dispatched: false, status: 'FAILED', error: 'Execution engine returned an invalid response.' };
  }
  const response = payload as Record<string, any>;
  const deployment = response.deployment && typeof response.deployment === 'object' && !Array.isArray(response.deployment)
    ? response.deployment as Record<string, any>
    : undefined;
  const topStatus = typeof response.status === 'string' ? response.status.toUpperCase() : '';
  const nestedStatus = typeof deployment?.status === 'string' ? deployment.status.toUpperCase() : '';
  const statuses = [topStatus, nestedStatus].filter(Boolean);
  const recognized = statuses.filter(status => ['ACTIVE', 'QUEUED', 'FAILED', 'PAUSED', 'STOPPED'].includes(status)) as DeploymentStatus[];
  const deploymentId = deployment?.deployment_id ?? deployment?.id ?? response.deploymentId ?? response.deployment_id;
  const identityConfirmed = !expected || (
    String(deploymentId) === expected.deploymentId
    && deployment?.user_id === expected.ownerId
    && String(deployment?.mode).toUpperCase() === expected.mode
    && Number.isSafeInteger(deployment?.state_revision)
    && Number(deployment.state_revision) >= 0
  );
  const activeConfirmed = response.success === true && identityConfirmed && topStatus === 'ACTIVE' && nestedStatus === 'ACTIVE';
  if (activeConfirmed) return { dispatched: true, status: 'ACTIVE', deployment };

  const explicitStatus: DeploymentStatus = recognized.find(status => status !== 'ACTIVE') || 'FAILED';
  const failure = response.success === false || explicitStatus === 'FAILED' || response.error
    ? String(response.error || response.message || 'Execution engine rejected the deployment.')
    : 'Execution engine did not explicitly confirm the requested PAPER deployment, owner, and revision as ACTIVE.';
  return { dispatched: false, status: explicitStatus, error: failure, deployment };
}
