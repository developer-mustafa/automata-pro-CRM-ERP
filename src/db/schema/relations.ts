import { relations } from "drizzle-orm";
import { auditLogs } from "./audit";
import {
  importBatches,
  importErrors,
  importStagingRows,
  institutionSourceRecords,
} from "./imports";
import {
  institutionContacts,
  institutionLocations,
  institutions,
} from "./institutions";
import { notifications } from "./notifications";
import {
  actionPlanReschedules,
  actionPlans,
  followupActivities,
  saleCompletionRules,
  salesRecords,
  salesStageHistory,
} from "./pipeline";
import {
  accounts,
  passwordResetTokens,
  permissions,
  rolePermissions,
  roles,
  sessions,
  teamMembers,
  teams,
  userRoles,
  users,
} from "./users";
import { voucherPayments, vouchers } from "./vouchers";

export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  passwordResetTokens: many(passwordResetTokens),
  userRoles: many(userRoles, { relationName: "roleAssignee" }),
  teamMemberships: many(teamMembers),
  ledTeams: many(teams),
  assignedInstitutions: many(institutions),
  assignedSalesRecords: many(salesRecords, { relationName: "dealOwner" }),
  assignedActionPlans: many(actionPlans, { relationName: "assignee" }),
  followupActivities: many(followupActivities),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.userId],
      references: [users.id],
    }),
  })
);

export const rolesRelations = relations(roles, ({ many }) => ({
  rolePermissions: many(rolePermissions),
  userRoles: many(userRoles),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(
  rolePermissions,
  ({ one }) => ({
    role: one(roles, {
      fields: [rolePermissions.roleId],
      references: [roles.id],
    }),
    permission: one(permissions, {
      fields: [rolePermissions.permissionId],
      references: [permissions.id],
    }),
  })
);

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, {
    fields: [userRoles.userId],
    references: [users.id],
    relationName: "roleAssignee",
  }),
  role: one(roles, {
    fields: [userRoles.roleId],
    references: [roles.id],
  }),
  assignedBy: one(users, {
    fields: [userRoles.assignedByUserId],
    references: [users.id],
    relationName: "roleAssigner",
  }),
}));

export const teamsRelations = relations(teams, ({ one, many }) => ({
  leadUser: one(users, {
    fields: [teams.leadUserId],
    references: [users.id],
  }),
  members: many(teamMembers),
  assignedInstitutions: many(institutions),
  salesRecords: many(salesRecords),
}));

export const teamMembersRelations = relations(teamMembers, ({ one }) => ({
  team: one(teams, {
    fields: [teamMembers.teamId],
    references: [teams.id],
  }),
  user: one(users, {
    fields: [teamMembers.userId],
    references: [users.id],
  }),
}));

export const institutionsRelations = relations(
  institutions,
  ({ one, many }) => ({
    assignedToUser: one(users, {
      fields: [institutions.assignedToUserId],
      references: [users.id],
    }),
    assignedTeam: one(teams, {
      fields: [institutions.assignedTeamId],
      references: [teams.id],
    }),
    contacts: many(institutionContacts),
    locations: many(institutionLocations),
    sourceRecords: many(institutionSourceRecords),
    salesRecords: many(salesRecords),
    actionPlans: many(actionPlans),
    followupActivities: many(followupActivities),
    vouchers: many(vouchers),
    voucherPayments: many(voucherPayments),
    notifications: many(notifications),
  })
);

export const institutionContactsRelations = relations(
  institutionContacts,
  ({ one, many }) => ({
    institution: one(institutions, {
      fields: [institutionContacts.institutionId],
      references: [institutions.id],
    }),
    createdBy: one(users, {
      fields: [institutionContacts.createdByUserId],
      references: [users.id],
    }),
    followupActivities: many(followupActivities),
  })
);

export const institutionLocationsRelations = relations(
  institutionLocations,
  ({ one }) => ({
    institution: one(institutions, {
      fields: [institutionLocations.institutionId],
      references: [institutions.id],
    }),
    verifiedBy: one(users, {
      fields: [institutionLocations.verifiedByUserId],
      references: [users.id],
    }),
  })
);

export const importBatchesRelations = relations(
  importBatches,
  ({ one, many }) => ({
    uploadedBy: one(users, {
      fields: [importBatches.uploadedByUserId],
      references: [users.id],
    }),
    stagingRows: many(importStagingRows),
    errors: many(importErrors),
    sourceRecords: many(institutionSourceRecords),
  })
);

export const importStagingRowsRelations = relations(
  importStagingRows,
  ({ one }) => ({
    batch: one(importBatches, {
      fields: [importStagingRows.batchId],
      references: [importBatches.id],
    }),
  })
);

export const importErrorsRelations = relations(importErrors, ({ one }) => ({
  batch: one(importBatches, {
    fields: [importErrors.batchId],
    references: [importBatches.id],
  }),
}));

export const institutionSourceRecordsRelations = relations(
  institutionSourceRecords,
  ({ one }) => ({
    institution: one(institutions, {
      fields: [institutionSourceRecords.institutionId],
      references: [institutions.id],
    }),
    importBatch: one(importBatches, {
      fields: [institutionSourceRecords.importBatchId],
      references: [importBatches.id],
    }),
  })
);

export const salesRecordsRelations = relations(
  salesRecords,
  ({ one, many }) => ({
    institution: one(institutions, {
      fields: [salesRecords.institutionId],
      references: [institutions.id],
    }),
    assignedToUser: one(users, {
      fields: [salesRecords.assignedToUserId],
      references: [users.id],
      relationName: "dealOwner",
    }),
    assignedTeam: one(teams, {
      fields: [salesRecords.assignedTeamId],
      references: [teams.id],
    }),
    rule: one(saleCompletionRules, {
      fields: [salesRecords.ruleId],
      references: [saleCompletionRules.id],
    }),
    closedByUser: one(users, {
      fields: [salesRecords.closedByUserId],
      references: [users.id],
      relationName: "dealCloser",
    }),
    followupActivities: many(followupActivities),
    actionPlans: many(actionPlans),
    stageHistory: many(salesStageHistory),
    vouchers: many(vouchers),
  })
);

export const actionPlansRelations = relations(actionPlans, ({ one, many }) => ({
  institution: one(institutions, {
    fields: [actionPlans.institutionId],
    references: [institutions.id],
  }),
  salesRecord: one(salesRecords, {
    fields: [actionPlans.salesRecordId],
    references: [salesRecords.id],
  }),
  assignedTo: one(users, {
    fields: [actionPlans.assignedToUserId],
    references: [users.id],
    relationName: "assignee",
  }),
  assignedBy: one(users, {
    fields: [actionPlans.assignedByUserId],
    references: [users.id],
    relationName: "assigner",
  }),
  followupActivities: many(followupActivities),
  reschedules: many(actionPlanReschedules),
}));

export const actionPlanReschedulesRelations = relations(
  actionPlanReschedules,
  ({ one }) => ({
    actionPlan: one(actionPlans, {
      fields: [actionPlanReschedules.actionPlanId],
      references: [actionPlans.id],
    }),
    rescheduledBy: one(users, {
      fields: [actionPlanReschedules.rescheduledByUserId],
      references: [users.id],
    }),
  })
);

export const salesStageHistoryRelations = relations(
  salesStageHistory,
  ({ one }) => ({
    salesRecord: one(salesRecords, {
      fields: [salesStageHistory.salesRecordId],
      references: [salesRecords.id],
    }),
    institution: one(institutions, {
      fields: [salesStageHistory.institutionId],
      references: [institutions.id],
    }),
    changedBy: one(users, {
      fields: [salesStageHistory.changedByUserId],
      references: [users.id],
    }),
    followupActivity: one(followupActivities, {
      fields: [salesStageHistory.followupActivityId],
      references: [followupActivities.id],
    }),
  })
);

export const followupActivitiesRelations = relations(
  followupActivities,
  ({ one }) => ({
    institution: one(institutions, {
      fields: [followupActivities.institutionId],
      references: [institutions.id],
    }),
    salesRecord: one(salesRecords, {
      fields: [followupActivities.salesRecordId],
      references: [salesRecords.id],
    }),
    contact: one(institutionContacts, {
      fields: [followupActivities.contactId],
      references: [institutionContacts.id],
    }),
    actionPlan: one(actionPlans, {
      fields: [followupActivities.actionPlanId],
      references: [actionPlans.id],
    }),
    performedBy: one(users, {
      fields: [followupActivities.performedByUserId],
      references: [users.id],
    }),
  })
);

export const vouchersRelations = relations(vouchers, ({ one, many }) => ({
  institution: one(institutions, {
    fields: [vouchers.institutionId],
    references: [institutions.id],
  }),
  salesRecord: one(salesRecords, {
    fields: [vouchers.salesRecordId],
    references: [salesRecords.id],
  }),
  createdBy: one(users, {
    fields: [vouchers.createdByUserId],
    references: [users.id],
  }),
  approvedBy: one(users, {
    fields: [vouchers.approvedByUserId],
    references: [users.id],
  }),
  payments: many(voucherPayments),
}));

export const voucherPaymentsRelations = relations(
  voucherPayments,
  ({ one }) => ({
    voucher: one(vouchers, {
      fields: [voucherPayments.voucherId],
      references: [vouchers.id],
    }),
    institution: one(institutions, {
      fields: [voucherPayments.institutionId],
      references: [institutions.id],
    }),
    recordedBy: one(users, {
      fields: [voucherPayments.recordedByUserId],
      references: [users.id],
    }),
  })
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  institution: one(institutions, {
    fields: [notifications.institutionId],
    references: [institutions.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));
