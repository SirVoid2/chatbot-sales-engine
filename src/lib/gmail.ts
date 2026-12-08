import { appUrl, externalOperations, mock, required } from "./env";
import { decrypt, unsubscribeToken } from "./security";
import { list } from "./db";
export function mime(
  to: string,
  subject: string,
  body: string,
  owner: string,
  sender: { name: string; email: string; address: string },
  commercial = true,
) {
  for (const h of [to, subject, sender.name, sender.email])
    if (/[\r\n]/.test(h)) throw new Error("Invalid email header");
  if (!sender.name || !sender.email || !sender.address)
    throw new Error("Configure sender identity and mailing address");
  const unsubscribe = `${appUrl()}/unsubscribe?token=${unsubscribeToken(owner, to)}`;
  const text = `${body}\n\n${sender.name}\n${sender.address}${commercial ? `\nCommercial email. Unsubscribe: ${unsubscribe}` : ""}`;
  return [
    `From: =?UTF-8?B?${Buffer.from(sender.name).toString("base64")}?= <${sender.email}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
    `MIME-Version: 1.0`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    ...(commercial ? [`List-Unsubscribe: <${unsubscribe}>`] : []),
    "",
    Buffer.from(text)
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") || "",
  ].join("\r\n");
}
export class MailNotAccepted extends Error {}
export class OptedOut extends Error {}
export async function sendMail(
  owner: string,
  to: string,
  subject: string,
  body: string,
  commercial = true,
  beforeTransmit?:()=>Promise<void>,
) {
  if (mock()){await beforeTransmit?.();return { id: `mock-${crypto.randomUUID()}` };}
  externalOperations();
  const {raw,accessToken}=await prepareMessage(owner,to,subject,body,commercial).catch(()=>{throw new MailNotAccepted('Gmail preparation failed. Check sender settings and reconnect if needed.');});
  await beforeTransmit?.();
  const result = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json"},
      body: JSON.stringify({raw:Buffer.from(raw).toString("base64url")}),
      signal: AbortSignal.timeout(20000),
    },
  );
  if([400,401,403,429].includes(result.status))throw new MailNotAccepted('Gmail rejected the request');
  if (!result.ok) throw new Error("Gmail send outcome requires review");
  const data=await result.json();
  if(typeof data.id!=='string'||!data.id)throw Error('Gmail did not return a message ID');
  return {id:data.id as string};
}
async function prepareMessage(owner:string,to:string,subject:string,body:string,commercial:boolean){
  const profile = (await list("profiles", owner, true))[0];
  const connection = (await list("gmail_connections", owner, true))[0];
  if (!profile || !connection)
    throw new Error("Connect Gmail and configure sender identity first");
  if (profile.sender_email !== connection.email)
    throw new Error("Sender must match the connected verified Google email");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: required("GOOGLE_CLIENT_ID"),
      client_secret: required("GOOGLE_CLIENT_SECRET"),
      refresh_token: decrypt(String(connection.encrypted_refresh_token)),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error("Gmail token refresh failed; reconnect Gmail");
  const token = await response.json();
  const raw = mime(
    to,
    subject,
    body,
    owner,
    {
      name: String(profile.sender_name || ""),
      email: String(profile.sender_email || ""),
      address: String(profile.mailing_address || ""),
    },
    commercial,
  );
  return {raw,accessToken:token.access_token as string};
}
