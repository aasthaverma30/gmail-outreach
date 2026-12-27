import type { MailboxAccount } from "@prisma/client";
import { decryptSecret } from "../crypto";
import type { MailboxConnector } from "./types";
import { GoogleMailboxConnector } from "./google";

export * from "./types";

/** Build the Gmail connector for a mailbox row, decrypting its refresh token just-in-time. */
export function getMailboxConnector(mailbox: MailboxAccount): MailboxConnector {
  if (!mailbox.oauthRefreshTokenEnc) {
    throw new Error(`Mailbox ${mailbox.email} has no Google OAuth refresh token`);
  }
  return new GoogleMailboxConnector({
    email: mailbox.email,
    refreshToken: decryptSecret(mailbox.oauthRefreshTokenEnc),
  });
}
