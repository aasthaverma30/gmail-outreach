import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy | Gmail Outreach" };

/** Public page (see middleware.ts): Google requires a privacy policy link
 * before the OAuth app can leave "Testing". Keep it true to what the code does. */
export default function PrivacyPage() {
  return (
    <div className="max-w-2xl space-y-5 p-8 text-sm leading-relaxed text-zinc-300">
      <h1 className="text-xl font-semibold text-zinc-100">Privacy policy</h1>
      <p className="text-zinc-500">Last updated 2 January 2027</p>
      <p>
        Gmail Outreach is a private tool its owner uses to send email campaigns from their own Gmail account and read the
        replies. It is not open for public sign-up.
      </p>

      <h2 className="text-base font-medium text-zinc-100">What it accesses in Gmail</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>The address of the Gmail account that is connected.</li>
        <li>Permission to send email from that account, used only for campaigns and replies written in the app.</li>
        <li>Incoming messages, used to show replies in the app&apos;s inbox and to stop follow-ups to people who replied or whose address failed.</li>
      </ul>

      <h2 className="text-base font-medium text-zinc-100">What it stores</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Google sign-in tokens, encrypted.</li>
        <li>Copies of emails sent and of messages shown in the app&apos;s inbox.</li>
        <li>Contact details of the people emailed, and whether an email was opened, clicked, replied to or unsubscribed from.</li>
      </ul>
      <p>The website is hosted on Vercel and the data is stored in a Neon database.</p>

      <h2 className="text-base font-medium text-zinc-100">How it is used</h2>
      <p>
        Data is used only to run the features above. It is not sold, used for advertising, or used to train AI models. Use of
        information received from Google APIs follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-indigo-400 underline">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2 className="text-base font-medium text-zinc-100">Your choices</h2>
      <p>
        Every campaign email has an unsubscribe link. Gmail access can be removed at any time at{" "}
        <a href="https://myaccount.google.com/permissions" className="text-indigo-400 underline">
          myaccount.google.com/permissions
        </a>
        . To ask for your data to be deleted, reply to the email you received.
      </p>
    </div>
  );
}
