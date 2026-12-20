/**
 * Details the legal pages need. Replace every value marked TODO before relying
 * on these pages for payment-provider review. These are drafts, not legal advice.
 */
export const LEGAL = {
  serviceName: "Mystery Match",
  siteUrl: "https://getmysterymatch.online",
  /** TODO: the person or company that operates the service, exactly as on your Razorpay KYC. */
  operator: "[TODO: legal name of the operator]",
  /** TODO: a monitored public email address for support, refunds and privacy requests. */
  contactEmail: "[TODO: support email address]",
  /** TODO: registered or correspondence address in India. */
  address: "[TODO: postal address]",
  /** TODO: city whose courts will hear disputes. */
  jurisdiction: "[TODO: city], India",
  /** Days a customer has to ask for a refund of an unused introduction. */
  refundWindowDays: 7,
  lastUpdated: "20 December 2026",
} as const;
