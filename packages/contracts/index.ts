import { z } from "zod";
export const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const time = z.iso.datetime(),
  qty = z.int().positive().max(10000),
  version = z.int().positive(),
  reason = z.string().trim().min(1).max(300),
  note = z.string().trim().max(500);
const windowFields = { start: time, end: time };
const needs = {
  ...windowFields,
  targetQty: z.int().min(0).max(10000),
  status: z.enum(["OPEN", "PAUSED", "CLOSED"]),
  urgency: z.enum(["NORMAL", "HIGH"]),
  validUntil: time,
  instructions: note,
};
const check = { version };
export const commands = {
  locations: z.strictObject({
    kind: z.enum(["COLLECTION", "RECEIVING"]),
    name: z.string().trim().min(1).max(80),
    instructions: note,
    ...windowFields,
  }),
  lots: z.strictObject({
    collectionPointId: id,
    receivedQty: qty,
    accepted: z.literal(true),
    notes: note,
    ...windowFields,
  }),
  adjustments: z.strictObject({ ...check, writeOffQty: qty, reason }),
  needs: z.strictObject({ receivingSiteId: id, ...needs }),
  amend: z.strictObject({ ...needs, ...check, reason }),
  reserve: z.strictObject({
    lotId: id,
    needId: id,
    quantity: qty,
    requirementsRevision: version,
  }),
  cancel: z.strictObject(check),
  "review-need": z.strictObject({ ...check, requirementsRevision: version }),
  pickup: z.strictObject({ ...check, requirementsRevision: version }),
  "delivery-reports": z.strictObject({
    ...check,
    needId: id,
    reportedAt: time,
  }),
  receipts: z.strictObject({
    ...check,
    confirmed: z.literal(true),
    reason: reason.optional(),
  }),
  returns: z.strictObject({ ...check, confirmed: z.literal(true), reason }),
  "reroute-proposals": z.strictObject({
    ...check,
    needId: id,
    requirementsRevision: version,
    reason,
  }),
  "reroute-acceptances": z.strictObject({ ...check, proposalId: id }),
  incidents: z.strictObject({
    ...check,
    reason,
    actualQty: z.int().min(0).max(10000).optional(),
  }),
};
export type Command = keyof typeof commands;
export type Input<K extends Command> = z.infer<(typeof commands)[K]>;
export type Session = {
  organizationId: string;
  subject: string;
  name: string;
  role: "coordinator" | "volunteer" | "receiving" | "public";
  siteIds: string[];
  activeMissionId?: string;
};
type Row = {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Location = Row & Input<"locations">;
export type Lot = Row &
  Omit<Input<"lots">, "notes"> & {
    notes?: string;
    skuId: string;
    unit: string;
    availableQty: number;
    reservedQty: number;
    inTransitQty: number;
    deliveredQty: number;
    writtenOffQty: number;
  };
export type Need = Row &
  Input<"needs"> & {
    skuId: string;
    unit: string;
    confirmedAt: string;
    requirementsRevision: number;
    reservedQty: number;
    inTransitQty: number;
    fulfilledQty: number;
    openBalance: number;
  };
export type Mission = Row & {
  state:
    | "RESERVED"
    | "IN_TRANSIT"
    | "DELIVERY_REPORTED"
    | "DELIVERED"
    | "CANCELLED"
    | "EXPIRED"
    | "RETURNED";
  lotId: string;
  currentNeedId: string;
  quantity: number;
  skuId: string;
  volunteerName: string;
  acknowledgedRequirementsRevision: number;
  reviewedTargetQty?: number;
  reviewedEnd?: string;
  reservationExpiresAt: string;
  pickupConfirmedAt?: string;
  deliveryReportedAt?: string;
  receiptConfirmedAt?: string;
  returnConfirmedAt?: string;
  confirmedBy?: string;
  attentionReason?: string;
  proposal?: {
    id: string;
    originalNeedId: string;
    needId: string;
    requirementsRevision: number;
    expiresAt: string;
    proposedAt: string;
    reason: string;
  };
};
export type Activity = {
  id: string;
  at: string;
  actor: string;
  command: string;
  message: string;
  missionId?: string;
  reason?: string;
};
export type Board = {
  session: Session;
  locations: Location[];
  lots: Lot[];
  needs: Need[];
  missions: Mission[];
  suggestions: { lotId: string; needId: string; quantity: number }[];
  activity: Activity[];
  now: string;
};
export type Result = { id: string; command: string; outcome: string };
