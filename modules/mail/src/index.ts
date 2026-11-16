export type { MailProvider, AppSendEmailArgs, AppSendEmailOptions, SendEmailFn } from "./types";
export {
  emailProvider,
  emailConfigured,
  sesRegion,
  defaultFromEmail,
  sendViaSes,
  sendViaResend,
  buildRawMime,
  AUTO_SUBMITTED_HEADERS,
} from "./send";
export { createAppSendEmail } from "./create";
