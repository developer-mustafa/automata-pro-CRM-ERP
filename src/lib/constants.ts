export const SALES_STAGE_ORDER = [
  "PROPOSAL_VISIT",
  "FIRST_FOLLOW_UP",
  "SECOND_FOLLOW_UP",
  "THIRD_FOLLOW_UP",
] as const;

export type SalesStage = (typeof SALES_STAGE_ORDER)[number];

export const SALES_STAGE_META: Record<
  SalesStage,
  {
    order: number;
    labelEn: string;
    labelBn: string;
  }
> = {
  PROPOSAL_VISIT: {
    order: 1,
    labelEn: "Proposal Visit",
    labelBn: "প্রস্তাবনা পরিদর্শন",
  },
  FIRST_FOLLOW_UP: {
    order: 2,
    labelEn: "First Follow-up (Decision)",
    labelBn: "প্রথম ফলো-আপ (সিদ্ধান্ত)",
  },
  SECOND_FOLLOW_UP: {
    order: 3,
    labelEn: "Second Follow-up (Finalization)",
    labelBn: "দ্বিতীয় ফলো-আপ (চূড়ান্তকরণ)",
  },
  THIRD_FOLLOW_UP: {
    order: 4,
    labelEn: "Third Follow-up (Voucher Submission & Sale)",
    labelBn: "তৃতীয় ফলো-আপ (ভাউচার জমা ও বিক্রয়)",
  },
};

export type PriorityLevel = "VERY_IMPORTANT" | "MEDIUM" | "LOW";

export const PRIORITY_CONFIG: Record<
  PriorityLevel,
  {
    hex: string;
    labelEn: string;
    labelBn: string;
  }
> = {
  VERY_IMPORTANT: {
    hex: "#800020",
    labelEn: "Very Important (Maroon)",
    labelBn: "অত্যন্ত গুরুত্বপূর্ণ",
  },
  MEDIUM: {
    hex: "#F28C28",
    labelEn: "Medium (Orange)",
    labelBn: "মাঝারি",
  },
  LOW: {
    hex: "#FACC15",
    labelEn: "Low (Yellow)",
    labelBn: "সাধারণ",
  },
};

export type TaskStatus = "PENDING" | "COMPLETED" | "CANCELLED";
export type DerivedTaskStatus = TaskStatus | "OVERDUE";

export const TASK_STATUS_CONFIG: Record<
  DerivedTaskStatus,
  {
    hex: string;
    labelEn: string;
    labelBn: string;
  }
> = {
  PENDING: {
    hex: "#D1D5DB",
    labelEn: "Pending",
    labelBn: "অমীমাংসিত",
  },
  COMPLETED: {
    hex: "#16A34A",
    labelEn: "Completed",
    labelBn: "সম্পন্ন",
  },
  CANCELLED: {
    hex: "#6B7280",
    labelEn: "Cancelled",
    labelBn: "বাতিল",
  },
  OVERDUE: {
    hex: "#DC2626",
    labelEn: "Overdue (Derived)",
    labelBn: "মেয়াদোত্তীর্ণ",
  },
};

export const SALE_STATUS_ORDER = [
  "NEW_LEAD",
  "IN_PROGRESS",
  "AWAITING_DECISION",
  "INTERESTED",
  "NEGOTIATION",
  "VOUCHER_SUBMITTED",
  "PARTIALLY_PAID",
  "WON",
  "LOST",
  "ON_HOLD",
] as const;

export type SaleStatus = (typeof SALE_STATUS_ORDER)[number];

export const SALE_STATUS_META: Record<
  SaleStatus,
  {
    labelEn: string;
    labelBn: string;
    tone: "slate" | "blue" | "amber" | "indigo" | "purple" | "emerald" | "rose";
  }
> = {
  NEW_LEAD: {
    labelEn: "New Lead",
    labelBn: "নতুন লিড",
    tone: "slate",
  },
  IN_PROGRESS: {
    labelEn: "In Progress",
    labelBn: "চলমান",
    tone: "blue",
  },
  AWAITING_DECISION: {
    labelEn: "Awaiting Decision",
    labelBn: "সিদ্ধান্তের অপেক্ষায়",
    tone: "amber",
  },
  INTERESTED: {
    labelEn: "Interested",
    labelBn: "আগ্রহী",
    tone: "indigo",
  },
  NEGOTIATION: {
    labelEn: "Negotiation",
    labelBn: "আলোচনাধীন",
    tone: "purple",
  },
  VOUCHER_SUBMITTED: {
    labelEn: "Voucher Submitted",
    labelBn: "ভাউচার জমা হয়েছে",
    tone: "blue",
  },
  PARTIALLY_PAID: {
    labelEn: "Partially Paid",
    labelBn: "আংশিক পরিশোধিত",
    tone: "amber",
  },
  WON: {
    labelEn: "Won",
    labelBn: "বিক্রয় সম্পন্ন",
    tone: "emerald",
  },
  LOST: {
    labelEn: "Lost",
    labelBn: "সুযোগ হারানো",
    tone: "rose",
  },
  ON_HOLD: {
    labelEn: "On Hold",
    labelBn: "স্থগিত",
    tone: "slate",
  },
};

export const CONTACT_METHOD_ORDER = [
  "IN_PERSON_VISIT",
  "PHONE",
  "WHATSAPP",
  "SMS",
  "EMAIL",
  "ONLINE_MEETING",
  "OTHER",
] as const;

export type ContactMethod = (typeof CONTACT_METHOD_ORDER)[number];

export const CONTACT_METHOD_META: Record<
  ContactMethod,
  { labelEn: string; labelBn: string }
> = {
  IN_PERSON_VISIT: {
    labelEn: "Physical Visit",
    labelBn: "সরাসরি পরিদর্শন",
  },
  PHONE: {
    labelEn: "Phone Call",
    labelBn: "ফোন কল",
  },
  WHATSAPP: {
    labelEn: "WhatsApp",
    labelBn: "হোয়াটসঅ্যাপ",
  },
  SMS: {
    labelEn: "SMS",
    labelBn: "এসএমএস",
  },
  EMAIL: {
    labelEn: "Email",
    labelBn: "ইমেইল",
  },
  ONLINE_MEETING: {
    labelEn: "Online Meeting",
    labelBn: "অনলাইন মিটিং",
  },
  OTHER: {
    labelEn: "Other",
    labelBn: "অন্যান্য",
  },
};

export const CONTACT_OUTCOME_META: Record<
  ContactOutcome,
  { labelEn: string; labelBn: string; successful: boolean }
> = {
  CONNECTED_INTERESTED: {
    labelEn: "Connected — Interested",
    labelBn: "যোগাযোগ সফল — আগ্রহী",
    successful: true,
  },
  CONNECTED_CALLBACK_REQUESTED: {
    labelEn: "Connected — Callback Requested",
    labelBn: "যোগাযোগ সফল — পরে কল করতে বলেছেন",
    successful: true,
  },
  CONNECTED_NOT_INTERESTED: {
    labelEn: "Connected — Not Interested",
    labelBn: "যোগাযোগ সফল — অনাগ্রহী",
    successful: true,
  },
  PROPOSAL_PRESENTED: {
    labelEn: "Proposal Presented",
    labelBn: "প্রস্তাবনা উপস্থাপিত",
    successful: true,
  },
  VOUCHER_DISCUSSED: {
    labelEn: "Voucher & Payment Discussed",
    labelBn: "ভাউচার ও পেমেন্ট আলোচনা হয়েছে",
    successful: true,
  },
  NO_ANSWER: {
    labelEn: "No Answer (Failed)",
    labelBn: "উত্তর মেলেনি (ব্যর্থ চেষ্টা)",
    successful: false,
  },
  PHONE_OFF: {
    labelEn: "Phone Switched Off (Failed)",
    labelBn: "ফোন বন্ধ (ব্যর্থ চেষ্টা)",
    successful: false,
  },
  WRONG_NUMBER: {
    labelEn: "Wrong Number (Failed)",
    labelBn: "ভুল নম্বর (ব্যর্থ চেষ্টা)",
    successful: false,
  },
  EMAIL_BOUNCED: {
    labelEn: "Email Bounced (Failed)",
    labelBn: "ইমেইল ফেরত এসেছে (ব্যর্থ চেষ্টা)",
    successful: false,
  },
  MEETING_CANCELLED: {
    labelEn: "Meeting Cancelled (Failed)",
    labelBn: "মিটিং বাতিল (ব্যর্থ চেষ্টা)",
    successful: false,
  },
};

export const FAILED_CONTACT_OUTCOMES = new Set([
  "NO_ANSWER",
  "PHONE_OFF",
  "WRONG_NUMBER",
  "EMAIL_BOUNCED",
  "MEETING_CANCELLED",
] as const);

export type ContactOutcome =
  | "CONNECTED_INTERESTED"
  | "CONNECTED_CALLBACK_REQUESTED"
  | "CONNECTED_NOT_INTERESTED"
  | "PROPOSAL_PRESENTED"
  | "VOUCHER_DISCUSSED"
  | "NO_ANSWER"
  | "PHONE_OFF"
  | "WRONG_NUMBER"
  | "EMAIL_BOUNCED"
  | "MEETING_CANCELLED";

export function isSuccessfulContactOutcome(outcome: ContactOutcome): boolean {
  return !FAILED_CONTACT_OUTCOMES.has(
    outcome as
      | "NO_ANSWER"
      | "PHONE_OFF"
      | "WRONG_NUMBER"
      | "EMAIL_BOUNCED"
      | "MEETING_CANCELLED"
  );
}

/**
 * Computes derived task status (`OVERDUE` when `PENDING` and before cutoff threshold).
 */
export function deriveTaskStatus(
  storedStatus: TaskStatus,
  dueDate: Date,
  cutoffDate: Date = getDhakaTodayStart()
): DerivedTaskStatus {
  if (storedStatus === "COMPLETED") {
    return "COMPLETED";
  }
  if (storedStatus === "CANCELLED") {
    return "CANCELLED";
  }
  return dueDate.getTime() < cutoffDate.getTime() ? "OVERDUE" : "PENDING";
}

/**
 * Returns midnight UTC timestamp strictly after today in Asia/Dhaka (end of Dhaka calendar day).
 */
export function getDhakaTodayEnd(referenceNow: Date = new Date()): Date {
  return new Date(getDhakaTodayStart(referenceNow).getTime() + 86_400_000);
}

/**
 * Formats a Date into Asia/Dhaka readable date/time strings without UTC drift.
 */
export function formatDhakaDateTime(
  value: Date | string | null | undefined,
  locale: "en" | "bn" = "en"
): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatDhakaDate(
  value: Date | string | null | undefined,
  locale: "en" | "bn" = "en"
): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(d);
}

/**
 * Returns midnight UTC timestamp corresponding to the start of today in Asia/Dhaka (UTC+06:00).
 */
export function getDhakaTodayStart(referenceNow: Date = new Date()): Date {
  const dhakaOffsetMs = 6 * 60 * 60 * 1000;
  const shifted = new Date(referenceNow.getTime() + dhakaOffsetMs);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - dhakaOffsetMs);
}

/**
 * CRM-owned columns on `institutions` that Excel imports must NEVER overwrite.
 */
export const CRM_PROTECTED_INSTITUTION_FIELDS = [
  "priority",
  "assignedToUserId",
  "assignedTeamId",
  "crmNotes",
  "deletedAt",
] as const;

export const APP_TIMEZONE = "Asia/Dhaka";

export type InstituteType =
  | "SCHOOL"
  | "MADRASHA"
  | "COLLEGE"
  | "SCHOOL_AND_COLLEGE"
  | "OTHER";

export const INSTITUTE_TYPE_ORDER = [
  "SCHOOL",
  "MADRASHA",
  "COLLEGE",
  "SCHOOL_AND_COLLEGE",
  "OTHER",
] as const;

export const INSTITUTE_TYPE_META: Record<
  InstituteType,
  { labelEn: string; labelBn: string; accent: string }
> = {
  SCHOOL: {
    labelEn: "School",
    labelBn: "স্কুল",
    accent: "bg-sky-50 text-sky-800 border-sky-200",
  },
  MADRASHA: {
    labelEn: "Madrasa",
    labelBn: "মাদ্রাসা",
    accent: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  COLLEGE: {
    labelEn: "College",
    labelBn: "কলেজ",
    accent: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  SCHOOL_AND_COLLEGE: {
    labelEn: "School & College",
    labelBn: "স্কুল এন্ড কলেজ",
    accent: "bg-amber-50 text-amber-800 border-amber-200",
  },
  OTHER: {
    labelEn: "Other",
    labelBn: "অন্যান্য",
    accent: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export const MPO_STATUS_META: Record<
  string,
  { labelEn: string; labelBn: string }
> = {
  YES: { labelEn: "MPO Listed", labelBn: "এমপিওভুক্ত" },
  NO: { labelEn: "Non-MPO", labelBn: "নন-এমপিও" },
  NOT_APPLICABLE: { labelEn: "Not Applicable", labelBn: "প্রযোজ্য নয়" },
  UNKNOWN: { labelEn: "Unknown", labelBn: "অজানা" },
};

export const DIVISION_META: Record<string, { labelEn: string; labelBn: string }> = {
  Dhaka: { labelEn: "Dhaka", labelBn: "ঢাকা" },
  Chattogram: { labelEn: "Chattogram", labelBn: "চট্টগ্রাম" },
  Rangpur: { labelEn: "Rangpur", labelBn: "রংপুর" },
  Rajshahi: { labelEn: "Rajshahi", labelBn: "রাজশাহী" },
  Khulna: { labelEn: "Khulna", labelBn: "খুলনা" },
  Barishal: { labelEn: "Barishal", labelBn: "বরিশাল" },
  Mymensingh: { labelEn: "Mymensingh", labelBn: "ময়মনসিংহ" },
  Sylhet: { labelEn: "Sylhet", labelBn: "সিলেট" },
};

export const BANBEIS_VALUE_BN: Record<string, string> = {
  // Management types
  "NON-GOVERNMENT": "বেসরকারি",
  GOVERNMENT: "সরকারি",
  AUTONOMOUS: "স্বায়ত্তশাসিত",
  "CRISTIAN MISSIONARY": "খ্রিস্টান মিশনারি",
  "LOCAL GOVERNMENT": "স্থানীয় সরকার",
  "CANTONMENT BOARD": "ক্যান্টনমেন্ট বোর্ড",
  NGO: "এনজিও",
  OTHER: "অন্যান্য",
  // Co-ed
  "CO-EDUCATION": "সহশিক্ষা",
  GIRLS: "বালিকা",
  BOYS: "বালক",
  "CO-EDUCATION-SEPERATE SHIFT": "সহশিক্ষা (পৃথক শিফট)",
  // Area status
  RURAL: "গ্রামীণ",
  "UPAZILA SADAR POURA": "উপজেলা সদর পৌর",
  "CITY CORPORATION": "সিটি কর্পোরেশন",
  "UPAZILA SADAR NOT POURA": "উপজেলা সদর (পৌর বহির্ভূত)",
  "DISTRICT SADAR POURA": "জেলা সদর পৌর",
  "OTHER POURA AREAS": "অন্যান্য পৌর এলাকা",
  // Geographical position
  "PLAIN LAND": "সমতল ভূমি",
  "RIVER SIDE": "নদী তীরবর্তী",
  "COASTAL AREA (INSIDE EMBANKMENT)": "উপকূলীয় (বেড়িবাঁধের ভেতরে)",
  "COASTAL AREA (OUTSIDE EMBANKMENT)": "উপকূলীয় (বেড়িবাঁধের বাইরে)",
  "HILLY AREA": "পার্বত্য এলাকা",
  "TEA GARDEN": "চা বাগান এলাকা",
  "HAOR/BIL (INSIDE EMBANKMENT)": "হাওর/বিল (বাঁধের ভেতরে)",
  "HAOR/BILL (OUTSIDE EMBANKMENT)": "হাওর/বিল (বাঁধের বাইরে)",
  "INDUSTRIAL AREA": "শিল্প এলাকা",
  "SALINE AREA": "লবণাক্ত এলাকা",
  "BORDER AREA": "সীমান্ত এলাকা",
  CHAR: "চর এলাকা",
  "WATER LOGGED": "জলাবদ্ধ এলাকা",
  "ISLAND (DWIP)": "দ্বীপ এলাকা",
  // Education levels
  Secondary: "মাধ্যমিক",
  "Junior Secondary": "নিম্ন মাধ্যমিক",
  "Higher Secondary": "উচ্চ মাধ্যমিক",
  "Degree (Pass)": "ডিগ্রি (পাস)",
  "Degree (Honors)": "ডিগ্রি (সম্মান)",
  Masters: "মাস্টার্স",
  "Govt. Primary (pre to Eight)": "সরকারি প্রাথমিক (অষ্টম পর্যন্ত)",
  Dakhil: "দাখিল",
  Alim: "আলিম",
  Fazil: "ফাজিল",
  "Fazil (Pass)": "ফাজিল (পাস)",
  Kamil: "কামিল",
};

export function getInstituteTypeLabel(
  type: string,
  locale: "en" | "bn"
): string {
  const meta = INSTITUTE_TYPE_META[type as InstituteType];
  if (meta) return locale === "bn" ? meta.labelBn : meta.labelEn;
  return type;
}

export function getMpoLabel(isMpo: string, locale: "en" | "bn"): string {
  const meta = MPO_STATUS_META[isMpo];
  if (meta) return locale === "bn" ? meta.labelBn : meta.labelEn;
  return isMpo;
}

export function getDivisionLabel(
  division: string,
  locale: "en" | "bn"
): string {
  const meta = DIVISION_META[division];
  if (meta) return locale === "bn" ? meta.labelBn : meta.labelEn;
  return division;
}

export function getBanbeisLabel(
  raw: string | null | undefined,
  locale: "en" | "bn"
): string {
  if (!raw) return "—";
  if (locale === "bn") {
    return BANBEIS_VALUE_BN[raw] ?? BANBEIS_VALUE_BN[raw.toUpperCase()] ?? raw;
  }
  return raw;
}

export function formatNumberLocale(
  value: number,
  locale: "en" | "bn"
): string {
  return new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-US").format(
    value
  );
}

export function formatBdtFromPaisa(
  paisa: number,
  locale: "en" | "bn"
): string {
  const amount = paisa / 100;
  return `৳${new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-US", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}
