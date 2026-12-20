/**
 * Details the legal pages need. Review these values (operator, email, address) and
 * replace them with your registered business details before payment-provider review. These are drafts, not legal advice.
 */
export const LEGAL = {
  serviceName: "Mystery Match",
  siteUrl: "https://getmysterymatch.online",
  /** TODO: the person or company that operates the service, exactly as on your Razorpay KYC. */
  operator: "Aniruddh Sharma",
  /** TODO: a monitored public email address for support, refunds and privacy requests. */
  contactEmail: "aniruddhsharma.techfest@gmail.com",
  /** TODO: registered or correspondence address in India. */
  address: "India (postal address available on request by email)",
  /** TODO: city whose courts will hear disputes. */
  jurisdiction: "The competent courts in India",
  /** Days a customer has to ask for a refund of an unused introduction. */
  refundWindowDays: 7,
  lastUpdated: "20 December 2026",
} as const;
