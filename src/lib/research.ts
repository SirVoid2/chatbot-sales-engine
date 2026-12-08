import { lookup } from "node:dns/promises";
import https from "node:https";
import robotsParser from "robots-parser";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
export function safeAddress(ip: string) {
  const addr = ipaddr.parse(ip);
  return (
    addr.range() === "unicast" &&
    !(addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress())
  );
}
export async function publicUrl(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    url.hostname.endsWith(".local") ||
    url.hostname === "localhost"
  )
    throw new Error("Use a public HTTPS business website");
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !safeAddress(a.address)))
    throw new Error("Private or reserved network addresses are blocked");
  return { url, address: addresses[0] };
}
async function fetchPublic(value: string) {
  const { url, address } = await publicUrl(value);
  return new Promise<{ status: number; text: string; type: string }>(
    (resolve, reject) => {
      const req = https.get(
        url,
        {
          family: address.family,
          lookup: (_hostname, _options, cb) =>
            cb(null, address.address, address.family),
          timeout: 10000,
          headers: {
            "User-Agent":
              "ChatbotSalesEngine/1.0 (public business research; no crawling)",
            Accept: "text/html,text/plain",
          },
        },
        (res) => {
          if ((res.statusCode || 500) >= 300 && (res.statusCode || 500) < 400) {
            res.resume();
            reject(
              new Error(
                "Redirects are not followed; provide the final public URL",
              ),
            );
            return;
          }
          let size = 0;
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 500000) {
              req.destroy(new Error("Website exceeds research size limit"));
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () =>
            resolve({
              status: res.statusCode || 500,
              text: Buffer.concat(chunks).toString("utf8"),
              type: String(res.headers["content-type"] || ""),
            }),
          );
          res.on("error", reject);
        },
      );
      req.on("timeout", () =>
        req.destroy(new Error("Website request timed out")),
      );
      req.on("error", reject);
    },
  );
}
export async function readBusinessPage(website: string) {
  const url = new URL(website);
  const robots = await fetchPublic(new URL("/robots.txt", url).toString());
  if (robots.status !== 404 && robots.status !== 200)
    throw new Error("Unable to verify robots restrictions");
  if (
    robots.status === 200 &&
    robotsParser(new URL("/robots.txt", url).toString(), robots.text).isAllowed(
      website,
      "ChatbotSalesEngine",
    ) === false
  )
    throw new Error("Website disallows research of this path");
  const page = await fetchPublic(website);
  if (page.status !== 200 || !page.type.includes("text/html"))
    throw new Error("Only publicly accessible HTML pages are supported");
  const $ = load(page.text);
  $("script,style,nav,footer,form,iframe,noscript").remove();
  return {title:$("title").text().trim(),text:$("body").text().replace(/\s+/g," ").trim().slice(0,12000)};
}
export async function research(website:string) {
  const page=await readBusinessPage(website);
  return `Source: ${website}\nFetched: ${new Date().toISOString()}\nUntrusted source text:\n${page.text}`;
}

