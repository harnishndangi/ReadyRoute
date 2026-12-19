import { z } from "zod";

/**
 * Strict Zod schemas enforcing FR-90 (no patient PII fields accepted).
 */
export const pilotRequestSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name").max(100),
    organisation: z.string().trim().min(2, "Enter your organisation").max(120),
    role: z.string().trim().min(2, "Select or enter your role").max(80),
    city: z.string().trim().min(2, "Enter your city").max(80),
  })
  .strict();

export const loginSchema = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("crew"),
      phone: z.string().trim().min(8, "Enter a valid phone number").max(20),
      otp: z.string().trim().min(4, "Enter the one-time code").max(10),
    })
    .strict(),
  z
    .object({
      mode: z.literal("staff"),
      email: z.string().trim().email("Enter a valid email address").max(160),
      password: z.string().min(1, "Enter your password").max(128),
    })
    .strict(),
]);

export const createIncidentSchema = z
  .object({
    emergencyType: z.enum(["cardiac", "stroke", "trauma", "obstetric"]),
    severity: z.enum(["stable", "unstable", "arrest"]),
    locationLabel: z.string().trim().min(2, "Enter an incident location").max(120),
    lat: z.number().finite().min(18.85).max(19.35),
    lng: z.number().finite().min(72.72).max(73.05),
    zone: z.string().trim().min(2).max(40),
    patientCount: z.number().int().min(1).max(20),
    ambulanceId: z.string().trim().min(2).max(40).optional(),
  })
  .strict();

export const incidentActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("confirm"),
      hospitalId: z.string().trim().min(1).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("reassign"),
      hospitalId: z.string().trim().min(1, "Select a hospital"),
      reason: z.string().trim().min(2, "A reason is required").max(140),
    })
    .strict(),
  z
    .object({
      action: z.literal("reevaluate"),
    })
    .strict(),
  z
    .object({
      action: z.literal("merge"),
      targetIncidentId: z.string().trim().min(1),
    })
    .strict(),
  z
    .object({
      action: z.literal("dismiss_duplicate"),
    })
    .strict(),
  z
    .object({
      action: z.literal("close"),
      outcomeCategory: z.enum(["arrived", "diverted", "cancelled"]),
      outcomeHospitalId: z.string().trim().min(1).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("mark_arrived"),
    })
    .strict(),
]);

export const crewAcceptSchema = z
  .object({
    incidentId: z.string().trim().min(1),
    hospitalId: z.string().trim().min(1),
    clientActionId: z.string().trim().min(1).max(80).optional(),
    occurredAt: z.string().datetime().optional(),
  })
  .strict();

export const crewOverrideSchema = z
  .object({
    incidentId: z.string().trim().min(1),
    hospitalId: z.string().trim().min(1, "Choose an alternative hospital"),
    reasonCode: z.enum([
      "road_blocked",
      "hospital_refused_or_closed",
      "patient_preference",
      "already_diverted",
      "crew_clinical_judgement",
      "other",
    ]),
    note: z.string().trim().max(140, "Note must be 140 characters or fewer").optional(),
    clientActionId: z.string().trim().min(1).max(80).optional(),
    occurredAt: z.string().datetime().optional(),
  })
  .strict();

export const crewStatusSchema = z
  .object({
    incidentId: z.string().trim().min(1),
    severity: z.enum(["stable", "unstable", "arrest"]).optional(),
    stabilised: z.boolean().optional(),
    clientActionId: z.string().trim().min(1).max(80).optional(),
    occurredAt: z.string().datetime().optional(),
  })
  .strict();

export const resourceKeyEnum = z.enum([
  "icu_beds",
  "cardiology_on_duty",
  "cath_lab",
  "ct_neuro",
  "trauma_team",
  "operating_theatre",
  "ventilators",
  "obstetric_theatre",
  "blood_o_pos",
  "blood_a_pos",
  "blood_b_pos",
  "blood_ab_pos",
  "blood_o_neg",
]);

export const readinessUpdateSchema = z
  .object({
    accepting: z.boolean().optional(),
    expectedWaitMinutes: z.number().int().min(0).max(180).optional(),
    confirmAll: z.boolean().optional(),
    updates: z
      .array(
        z
          .object({
            resource: resourceKeyEnum,
            valueNum: z.number().int().min(0).max(500).nullable().optional(),
            valueBool: z.boolean().nullable().optional(),
            tier: z.enum(["live", "reported", "estimated"]).optional(),
          })
          .strict()
      )
      .optional(),
  })
  .strict();

export const simulatedFeedSchema = z
  .object({
    hospitalId: z.string().trim().min(1),
    source: z.string().trim().min(2).max(80),
    tier: z.enum(["live", "reported", "estimated"]),
    ageOffsetMinutes: z.number().min(0).max(240).optional(),
    accepting: z.boolean().optional(),
    expectedWaitMinutes: z.number().int().min(0).max(180).optional(),
    resources: z
      .array(
        z
          .object({
            resource: resourceKeyEnum,
            valueNum: z.number().int().min(0).max(500).nullable().optional(),
            valueBool: z.boolean().nullable().optional(),
          })
          .strict()
      )
      .optional(),
  })
  .strict();

export const preAlertActionSchema = z
  .object({
    state: z.enum(["acknowledged", "preparing", "ready", "unable_to_receive"]),
    unableReason: z
      .enum(["no_bed", "no_specialist", "no_equipment", "other"])
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.state !== "unable_to_receive" || Boolean(data.unableReason),
    {
      message: "Reason is required when marking Unable to receive",
      path: ["unableReason"],
    }
  );

export const trafficUpdateSchema = z
  .object({
    mode: z.enum(["normal", "peak", "heavy"]),
  })
  .strict();
