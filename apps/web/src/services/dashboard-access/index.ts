import api from "../api";
import type {
  Audience,
  AudienceSnapshot,
  DashboardAccessState,
  EffectiveImpact,
  ProposedChange,
  RawChange,
  StatesByAudience,
} from "@fundordonate/dashboard-access";

export interface AdminDashboardAccessSnapshot {
  version: number;
  catalogVersion: string;
  updatedAt: string;
  updatedBy: {
    id: string | null;
    name: string | null;
    email: string | null;
  };
  states: StatesByAudience;
}

export interface DashboardAccessPreviewResult {
  valid: true;
  version: number;
  catalogVersion: string;
  changes: RawChange[];
  impact: EffectiveImpact;
  noChanges: boolean;
  noImmediateChange: boolean;
}

export interface DashboardAccessSaveResult {
  noop: boolean;
  version: number;
  catalogVersion: string;
  updatedAt: string;
  updatedBy: {
    id: string | null;
    name: string | null;
    email: string | null;
  };
  states: StatesByAudience;
  rawChanges: RawChange[];
  impact: EffectiveImpact;
}

export interface DashboardAccessAuditItem {
  id: string;
  version: number;
  actor: {
    id: string | null;
    name: string | null;
    email: string | null;
  };
  catalogVersion: string;
  rawChanges: RawChange[];
  effectiveSummary: EffectiveImpact;
  createdAt: string;
}

export interface DashboardAccessAuditPage {
  items: DashboardAccessAuditItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PreviewTokenResponse {
  token: string;
  expiresAt: string;
  expiresInSeconds: number;
  previewUrl: string;
}

export interface PreviewVerifyResponse {
  valid: boolean;
  scope: "preview";
  actor: {
    id: string | null;
    email: string | null;
    name: string | null;
  };
  expiresAt: string | null;
}

export const dashboardAccessService = {
  async getMe(): Promise<AudienceSnapshot> {
    return api.get<AudienceSnapshot>("/dashboard-access/me");
  },

  async getAdminSnapshot(): Promise<AdminDashboardAccessSnapshot> {
    return api.get<AdminDashboardAccessSnapshot>("/admin/dashboard-access");
  },

  async preview(changes: ProposedChange[]): Promise<DashboardAccessPreviewResult> {
    return api.post<DashboardAccessPreviewResult>("/admin/dashboard-access/preview", {
      changes,
    });
  },

  async save(input: {
    expectedVersion: number;
    catalogVersion: string;
    changes: ProposedChange[];
  }): Promise<DashboardAccessSaveResult> {
    return api.put<DashboardAccessSaveResult>("/admin/dashboard-access", input);
  },

  async getAudit(page = 1, limit = 10): Promise<DashboardAccessAuditPage> {
    return api.get<DashboardAccessAuditPage>("/admin/dashboard-access/audit", {
      params: { page, limit },
    });
  },

  async createPreviewToken(): Promise<PreviewTokenResponse> {
    return api.post<PreviewTokenResponse>("/admin/dashboard-access/preview-token");
  },

  async verifyPreviewToken(token: string): Promise<PreviewVerifyResponse> {
    return api.post<PreviewVerifyResponse>("/dashboard-access/preview/verify", {
      token,
    });
  },
};

export type { Audience, DashboardAccessState };
