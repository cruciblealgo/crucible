/**
 * Crucible — Legal Entity, Regulatory & Statutory Compliance Configuration
 * 
 * Complies with:
 * - Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021
 * - Digital Personal Data Protection (DPDP) Act, 2023
 * - Securities and Exchange Board of India (SEBI) Algorithmic Trading Software Guidelines
 */

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@cruciblealgo.com";
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contact@cruciblealgo.com";
const PRIYANKIT_EMAIL = process.env.NEXT_PUBLIC_FOUNDER_EMAIL || "priyankit@cruciblealgo.com";
const GRIEVANCE_EMAIL = process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || PRIYANKIT_EMAIL;

const FOUNDER_LINKEDIN = process.env.NEXT_PUBLIC_FOUNDER_LINKEDIN || "https://www.linkedin.com/in/priyankit-raj";

export const LEGAL_ENTITY = {
  name: "Crucible Technologies Private Limited",
  legalEntityName: "Crucible Technologies Private Limited",
  brandName: "Crucible",
  stage: "Production v2.0",
  founder: "Priyankit Raj",
  founderTitle: "Founder & Managing Director",
  founderBio: "Quantitative systems architect specializing in deterministic execution pipelines, vectorized backtesting engines, and low-latency broker routing infrastructure across US Cash Equities & ETFs (NYSE/NASDAQ) and Indian Cash Equities & ETFs (NSE/BSE).",
  founderLinkedIn: FOUNDER_LINKEDIN,
  founderEmail: PRIYANKIT_EMAIL,
  supportEmail: SUPPORT_EMAIL,
  contactEmail: CONTACT_EMAIL,
  cityStateCountry: "Mumbai, Maharashtra, India",
  copyrightNotice: "© 2026 Crucible Technologies Private Limited. All rights reserved.",
  cin: "U62011MH2026PTC475798",
  pan: "AAOCC2506J",
  tan: "MUMC35167G",
  gstin: process.env.NEXT_PUBLIC_CRUCIBLE_GSTIN || "27AAOCC2506J1Z5",
  sacCode: "998314",
  sacDescription: "Information Technology and Algorithmic Software Services",
  bankDetails: {
    bankName: "IDFC FIRST Bank",
    accountName: "Crucible Technologies Private Limited",
    accountType: "Current Account",
    accountNumber: process.env.NEXT_PUBLIC_IDFC_ACCOUNT_NUMBER || "10306262988",
    customerId: "6948164458",
    ifscCode: process.env.NEXT_PUBLIC_IDFC_IFSC || "IDFB0040155",
    branch: "Mumbai-Vile Parle Branch",
    upiId: process.env.NEXT_PUBLIC_IDFC_UPI || "crucibletechnologies@idfcbank",
    mid: "MID10306262988",
    tid: "TID10306262988A",
    mccCode: "5734",
  },
  registeredOffice: {
    line1: "F 3 GRD P-407 Lalbaug 5, Padamsi Mansion",
    line2: "Parel",
    city: "Mumbai",
    state: "Maharashtra",
    pincode: "400012",
    country: "India",
    fullAddress: "F 3 GRD P-407 Lalbaug 5, Padamsi Mansion, Parel, Mumbai, Maharashtra 400012, India",
  },
  contactPhone: "+91 9321462369",

  grievanceOfficer: {
    name: "Priyankit Raj",
    designation: "Founder & Platform Architect · Grievance Contact",
    email: PRIYANKIT_EMAIL,
    altEmail: CONTACT_EMAIL,
    supportEmail: SUPPORT_EMAIL,
    contactEmail: CONTACT_EMAIL,
    securityEmail: PRIYANKIT_EMAIL,
    billingEmail: SUPPORT_EMAIL,
    address: `Crucible Platform Support Desk (${PRIYANKIT_EMAIL} | ${SUPPORT_EMAIL})`,
    acknowledgementSla: "24 to 48 business hours",
    resolutionSla: "15 to 30 business days",
  },
  sebiVendorClassification: {
    category: "Quantitative Software & Technology Infrastructure Provider (Non-Advisory, Non-Broker)",
    disclaimer: "Crucible is an independent quantitative algorithmic trading software platform providing algorithmic design tools, backtesting infrastructure, and broker API execution bridging. Crucible is NOT a SEBI-registered Stock Broker, Sub-Broker, Investment Adviser (RIA), Research Analyst (RA), or Portfolio Management Service (PMS).",
  },
  secVendorClassification: {
    category: "Non-Custodial Quantitative Technology & Software Provider (US Markets)",
    disclaimer: "Crucible is NOT an SEC-registered broker-dealer, member of FINRA/SIPC, or registered investment adviser (RIA) under the U.S. Investment Advisers Act of 1940. All US order executions and custody are processed strictly through third-party registered broker-dealers (including Alpaca Securities LLC and Interactive Brokers LLC).",
  },
  empanelledBrokers: [
    // 🇺🇸 US Brokers
    {
      name: "Alpaca",
      entity: "Alpaca Securities LLC",
      market: "US Cash Equities & ETFs",
      regulatoryId: "SEC #8-70234 · CRD #299202 · FINRA/SIPC",
      grievanceUrl: "https://alpaca.markets/support",
    },
    {
      name: "Interactive Brokers",
      entity: "Interactive Brokers LLC",
      market: "US Cash Equities & ETFs",
      regulatoryId: "SEC #8-47257 · CRD #36418 · FINRA/SIPC",
      grievanceUrl: "https://www.interactivebrokers.com/en/support/complaints.php",
    },
    // 🇮🇳 Indian Brokers
    {
      name: "Dhan",
      entity: "Moneylicious Securities Private Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000006031",
      grievanceUrl: "https://dhan.co/grievance-redressal/",
    },
    {
      name: "Angel One",
      entity: "Angel One Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000161534",
      grievanceUrl: "https://www.angelone.in/investor-grievances",
    },
    {
      name: "Upstox",
      entity: "RKSV Securities India Private Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000185137",
      grievanceUrl: "https://upstox.com/investor-grievances/",
    },
    {
      name: "Fyers",
      entity: "Fyers Securities Private Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000008524",
      grievanceUrl: "https://fyers.in/support/",
    },
    {
      name: "Zerodha",
      entity: "Zerodha Broking Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000031633",
      grievanceUrl: "https://zerodha.com/complaints/",
    },
    {
      name: "Kotak Neo",
      entity: "Kotak Securities Limited",
      market: "NSE / BSE Cash Equities & ETFs",
      sebiRegNo: "INZ000200137",
      grievanceUrl: "https://www.kotaksecurities.com/support/grievances/",
    }
  ],
  affiliateDisclosure: "Affiliate & Referral Disclosure: Crucible operates strictly on a Bring Your Own Broker / Key (BYOB/BYOK) model. Crucible does not hold user funds or execute discretionary trades. All API fees charged by respective brokers/exchanges are billed directly by your broker (including Alpaca, Interactive Brokers, Dhan, Upstox, Zerodha). Crucible never charges broker markups or acts as a fund custodian.",
};
